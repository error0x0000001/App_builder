import { config } from '../../shared/config.js';
import { db } from '../../shared/db/index.js';
import { logger } from '../../shared/logger.js';
import { createMailer } from '../../shared/mail/mailer.js';
import { QUEUES } from '../../shared/queue.js';
import { CleanupService } from '../../modules/maintenance/cleanup.service.js';
import { createRepositories } from '../../modules/repositories.js';
import { OneTimeTokenService } from '../../modules/authTokens/oneTimeToken.service.js';
import { MailService } from '../../modules/mail/mail.service.js';
import { createCache } from '../../shared/cache/redis.js';
import { PasswordExpiryService } from '../../modules/security/passwordExpiry.service.js';
import { ChatRetentionService } from '../../modules/chat/retention.service.js';
import { LocalStorageDriver } from '../../shared/storage/localStorage.js';
import { createCleanupJob } from './jobs/cleanup.js';
import { createSendEmailJob } from './jobs/sendEmail.js';
import { ChannelNotifier, createNotifyJob } from '../../modules/integrations/channelNotifier.js';
import { createDeployments } from '../../modules/deployments/index.js';
import { SecretBox } from '../../shared/security/crypto.js';
import { ScriptService } from '../../modules/scripts/script.service.js';
import { RecordService } from '../../modules/records/record.service.js';
import { ObjectService } from '../../modules/objects/object.service.js';
import { SequenceService } from '../../modules/objects/sequence.service.js';
import { AccessService } from '../../modules/access/access.service.js';
import { createAccessAddons } from '../../modules/access/addons.service.js';
import { IntegrationsService } from '../../modules/integrations/integrations.service.js';

/**
 * The queue consumers (pg-boss workers) and the recurring schedules. They run in the worker service (`services/worker/index.js`)
 * or — WORKER_EMBEDDED=true — inside every API process (one small box, no separate worker). pg-boss hands a job to exactly one
 * worker, so any number of processes can run this at once; schedules are de-duplicated by pg-boss as well.
 * `only` limits it to some queues (tests); `mailer` replaces the SMTP/log mailer.
 */
export async function startWorkers({ boss, cache = createCache(), mailer = createMailer(), schedule = true, only = null } = {}) {
  const repos = createRepositories(db);
  const secretBox = new SecretBox(config.ENCRYPTION_KEY);
  const integrations = new IntegrationsService({ db, secretBox, repos, allowPrivate: config.INTEGRATIONS_ALLOW_PRIVATE_HOSTS });
  const cleanup = new CleanupService({ repos, logger, db });
  const chatRetention = new ChatRetentionService({ db, storage: new LocalStorageDriver(config.STORAGE_DIR), logger });
  const notifier = new ChannelNotifier({ boss, integrations, logger });
  const deployments = createDeployments({ enabled: config.DEPLOYMENTS_ENABLED, db, secretBox, repos, integrations, notifier, boss, logger });
  // scripts: the same record stack as the API, so a script run in the background saves records through the same rules and access checks
  const sequences = new SequenceService({ db });
  const objectDefs = new ObjectService({ repos, cache, sequences });
  const access = new AccessService({ repos, cache, addons: createAccessAddons({ enabled: config.ACCESS_ADDONS_ENABLED, db, repos, changed: (tenantId) => access.changed(tenantId) }) });
  const records = new RecordService({ db, repos, objectDefs, sequences, access, cache });
  const scripts = new ScriptService({ db, repos, records, objectDefs, cache, boss, notifier, allowPrivateHosts: config.INTEGRATIONS_ALLOW_PRIVATE_HOSTS, logger });
  records.scripts = scripts;
  const passwordExpiry = new PasswordExpiryService({ repos, oneTime: new OneTimeTokenService({ repos, pepper: config.JWT_SECRET }), mail: new MailService({ boss }), logger });

  // Register new jobs here: queue name -> handler (one job per call, parallelism via batchSize).
  const handlers = {
    [QUEUES.SEND_EMAIL]: createSendEmailJob(mailer, { tenantMailer: integrations.mailerFor() }),
    [QUEUES.NOTIFY_CHANNELS]: createNotifyJob(integrations, { allowPrivate: config.INTEGRATIONS_ALLOW_PRIVATE_HOSTS }),
    ...(deployments ? {
      [QUEUES.DEPLOY]: (job) => (job.data.jobId ? deployments.runJobDeployment(job.data) : deployments.run(job.data)),
      [QUEUES.DEPLOY_TICK]: () => deployments.tick(),
    } : {}),
    [QUEUES.SCRIPT_EVENT]: (job) => scripts.onRecordEvent(job),
    [QUEUES.SCRIPT_RUN]: (job) => scripts.execute(job.data),
    [QUEUES.SCRIPT_CRON]: (job) => scripts.execute({ ...job.data, trigger: 'schedule' }),
    [QUEUES.CLEANUP]: createCleanupJob(cleanup),
    [QUEUES.PURGE_CHAT]: () => chatRetention.purgeExpired(),
    [QUEUES.EXPIRE_PASSWORDS]: (job) => passwordExpiry.run(job.data),
  };

  /**
   * One batch, handled with at most WORKER_CONCURRENCY jobs at a time. A job that throws fails ALONE (pg-boss then retries it with backoff
   * and keeps the reason in its output); throwing out of the batch would fail — and repeat — every job in it.
   */
  const handleBatch = (queue, handler) => async (jobs) => {
    let next = 0; const failed = [];
    const lane = async () => { while (next < jobs.length) { const job = jobs[next++]; try { await handler(job); } catch (error) { failed.push([job, error]); } } };
    await Promise.all(Array.from({ length: Math.min(config.WORKER_CONCURRENCY, jobs.length) }, lane));
    for (const [job, error] of failed) await boss.fail(queue, job.id, { message: String(error?.message ?? error).slice(0, 500) });
  };

  const workerIds = [];
  for (const [queue, handler] of Object.entries(handlers)) {
    if (only && !only.includes(queue)) continue;
    // Deployments take minutes: each gets its own worker loop (a batch would hold every job in it until the slowest finishes).
    const loops = queue === QUEUES.DEPLOY ? Math.max(2, config.WORKER_CONCURRENCY) : 1;
    for (let i = 0; i < loops; i += 1) {
      workerIds.push(await boss.work(queue, { batchSize: queue === QUEUES.DEPLOY ? 1 : config.WORKER_BATCH, pollingIntervalSeconds: config.WORKER_POLL_SECONDS }, handleBatch(queue, handler)));
    }
    logger.info(`Worker listening on queue "${queue}"`);
  }
  if (schedule) {
    await scripts.syncAllSchedules();
    if (deployments) await boss.schedule(QUEUES.DEPLOY_TICK, '* * * * *'); // scheduled commands and backups
    await boss.schedule(QUEUES.CLEANUP, '0 3 * * *'); // daily at 03:00
    await boss.unschedule('escalate-cases').catch(() => {}); // the case-escalation job no longer exists
    await boss.schedule(QUEUES.PURGE_CHAT, '* * * * *'); // disappearing messages, every minute
  }
  return { scripts, stop: async () => { for (const id of workerIds) await boss.offWork({ id }).catch(() => {}); } };
}
