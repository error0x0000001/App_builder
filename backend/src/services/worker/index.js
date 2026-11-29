import { pool } from '../../shared/db/index.js';
import { logger } from '../../shared/logger.js';
import { createBoss } from '../../shared/queue.js';
import { createCache } from '../../shared/cache/redis.js';
import { startWorkers } from './workers.js';

// The worker service: the same consumers and schedules the API can embed (WORKER_EMBEDDED), as its own process.
const boss = await createBoss();
const cache = createCache();
await startWorkers({ boss, cache });

async function shutdown() {
  logger.info('Worker shutting down');
  await boss.stop();
  await cache.close?.();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
