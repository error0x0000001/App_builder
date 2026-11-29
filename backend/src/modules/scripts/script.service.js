import { sql } from 'drizzle-orm';
import { QUEUES, txDb } from '../../shared/queue.js';
import { v7 as uuidv7 } from 'uuid';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { safeRequest } from '../../shared/net/safeRequest.js';
import { boundedCondition, evaluateCondition } from '../objects/engine/conditions.js';
import { parseFilter } from '../records/filter.js';
import { checkSyntax, runInSandbox } from './sandbox.js';
import { RECORD_TRIGGERS, scriptBodySchema } from './schemas.js';

const NS = (tenantId) => `scripts:${tenantId}`;
const MAX_DEPTH = 3; // a script that saves a record can fire scripts; this stops them from calling each other for ever
const LIMITS = { db: 100, http: 10, notify: 10, timeoutMs: 30_000 };
// A before-save script runs inside the person's save: it gets a short time limit and a small call budget (Salesforce gives synchronous Apex a third of what async gets).
const SYNC_LIMITS = { db: 20, http: 2, notify: 3, timeoutMs: 1000 };
const dto = (r) => ({
  id: r.id, tenantId: r.tenant_id, name: r.name, description: r.description, code: r.code, enabled: r.enabled, triggerKind: r.trigger_kind, objectId: r.object_id, workspaceId: r.workspace_id,
  changedFields: r.changed_fields ?? [], preCondition: r.pre_condition ?? null, condition: r.condition ?? null, cron: r.cron, timezone: r.timezone, timeoutMs: r.timeout_ms,
  createdBy: r.created_by, updatedBy: r.updated_by, createdAt: r.created_at, updatedAt: r.updated_at, ...(r.last_status !== undefined ? { lastStatus: r.last_status, lastRunAt: r.last_run_at } : {}),
});

/**
 * Scripts: code with a trigger — what NocoBase does with workflows and Odoo with automated actions + server actions, in one thing.
 *  · BEFORE a record is created / changed / deleted (NocoBase's request interception, Odoo's `create`/`write` overrides): runs inside the request; it may
 *    return `{ values }` to change what is saved, or `reject(...)` / throw to refuse it;
 *  · AFTER (NocoBase's collection trigger, Odoo's on_create / on_write / on_unlink): queued and run by the worker, only when one of `changedFields` changed
 *    and the record matched `preCondition` before and `condition` after (Odoo's pre / post domains);
 *  · SCHEDULE (cron) and MANUAL (the editor's Run, optionally against a record).
 * Every script runs in a WebAssembly sandbox (`sandbox.js`) and acts as the PERSON who caused it, through the same RecordService as the UI — so field
 * rules, validation and access all apply; schedules act as the person who last saved the script.
 */
export class ScriptService {
  constructor({ db, repos, records, objectDefs, cache, boss = null, notifier = null, allowPrivateHosts = false, logger = null }) {
    Object.assign(this, { db, repos, records, objectDefs, cache, boss, notifier, allowPrivateHosts, logger });
  }

  // ---------------------------------------------------------------------------------------------------------- definitions

  async list(tenantId) {
    const r = await this.db.execute(sql`select s.*, (select status from script_runs x where x.script_id = s.id order by started_at desc limit 1) as last_status,
      (select started_at from script_runs x where x.script_id = s.id order by started_at desc limit 1) as last_run_at from scripts s where s.tenant_id = ${tenantId} order by lower(s.name)`);
    return r.rows.map(dto);
  }
  async get(tenantId, id) {
    const r = await this.db.execute(sql`select * from scripts where tenant_id = ${tenantId} and id = ${id}`);
    if (!r.rows[0]) throw new NotFoundError('Script not found');
    return dto(r.rows[0]);
  }
  async #validate(tenantId, body) {
    if (RECORD_TRIGGERS.includes(body.triggerKind) || body.triggerKind === 'manual' && body.objectId) {
      if (!body.objectId) throw new ValidationError({ objectId: 'Choose the object this script reacts to' });
      await this.objectDefs.get(tenantId, body.objectId).catch(() => { throw new ValidationError({ objectId: 'Unknown object' }); });
    }
    if (body.triggerKind === 'schedule' && !body.cron) throw new ValidationError({ cron: 'A schedule needs a cron expression' });
    if (body.triggerKind === 'schedule' && !body.workspaceId) throw new ValidationError({ workspaceId: 'Choose the workspace this schedule works in' });
    if (body.changedFields.length && body.triggerKind !== 'after_update' && body.triggerKind !== 'before_update') throw new ValidationError({ changedFields: 'Changed fields only apply to update triggers' });
    const check = await checkSyntax(body.code);
    if (!check.ok) throw new ValidationError({ code: `${check.error.message}${check.error.line ? ` (line ${check.error.line})` : ''}` });
  }
  async create({ tenantId, userId, body }) {
    await this.#validate(tenantId, body);
    const id = uuidv7();
    await this.db.execute(sql`insert into scripts (id, tenant_id, name, description, code, enabled, trigger_kind, object_id, workspace_id, changed_fields, pre_condition, condition, cron, timezone, timeout_ms, created_by, updated_by)
      values (${id}, ${tenantId}, ${body.name}, ${body.description}, ${body.code}, ${body.enabled}, ${body.triggerKind}, ${body.objectId}, ${body.workspaceId}, ${sql.raw(`array[${body.changedFields.map((f) => `'${f}'`).join(',')}]::text[]`)},
      ${body.preCondition === null ? null : JSON.stringify(body.preCondition)}::jsonb, ${body.condition === null ? null : JSON.stringify(body.condition)}::jsonb, ${body.cron}, ${body.timezone}, ${body.timeoutMs}, ${userId}, ${userId})`).catch(this.#conflict);
    await this.#changed(tenantId, userId, 'create', `Created script ${body.name}`);
    const script = await this.get(tenantId, id); await this.syncSchedule(script); return script;
  }
  async update({ tenantId, userId, id, patch }) {
    const current = await this.get(tenantId, id);
    const { name, description, code, enabled, triggerKind, objectId, workspaceId, changedFields, preCondition, condition, cron, timezone, timeoutMs } = current;
    const body = scriptBodySchema.parse({ name, description, code, enabled, triggerKind, objectId, workspaceId, changedFields, preCondition, condition, cron, timezone, timeoutMs, ...patch });
    await this.#validate(tenantId, body);
    await this.db.execute(sql`update scripts set name = ${body.name}, description = ${body.description}, code = ${body.code}, enabled = ${body.enabled}, trigger_kind = ${body.triggerKind}, object_id = ${body.objectId}, workspace_id = ${body.workspaceId},
      changed_fields = ${sql.raw(`array[${body.changedFields.map((f) => `'${f}'`).join(',')}]::text[]`)}, pre_condition = ${body.preCondition === null ? null : JSON.stringify(body.preCondition)}::jsonb, condition = ${body.condition === null ? null : JSON.stringify(body.condition)}::jsonb,
      cron = ${body.cron}, timezone = ${body.timezone}, timeout_ms = ${body.timeoutMs}, updated_by = ${userId}, updated_at = now() where tenant_id = ${tenantId} and id = ${id}`).catch(this.#conflict);
    await this.#changed(tenantId, userId, 'update', `Changed script ${body.name}`);
    const script = await this.get(tenantId, id); await this.syncSchedule(script); return script;
  }
  async remove({ tenantId, userId, id }) {
    const s = await this.get(tenantId, id);
    await this.db.execute(sql`delete from scripts where tenant_id = ${tenantId} and id = ${id}`);
    await this.syncSchedule({ ...s, enabled: false });
    await this.#changed(tenantId, userId, 'delete', `Deleted script ${s.name}`);
  }
  #conflict = (e) => { if (e?.code === '23505' || e?.cause?.code === '23505') throw new ConflictError('A script with that name already exists'); throw e; };
  async #changed(tenantId, userId, action, summary) { await Promise.all([this.cache.bump(NS(tenantId)), this.repos.auditLog.record(tenantId, userId, 'scripts', action, summary)]); }
  check(code) { return checkSyntax(code); }

  /** Cron scripts live in pg-boss schedules, one per script (`key`), so the worker fires them and nothing runs twice. */
  async syncSchedule(script) {
    if (!this.boss) return;
    const key = script.id;
    try {
      if (script.enabled && script.triggerKind === 'schedule' && script.cron) await this.boss.schedule('scripts-cron', script.cron, { tenantId: script.tenantId ?? null, scriptId: script.id }, { tz: script.timezone, key });
      else await this.boss.unschedule('scripts-cron', key);
    } catch (e) { this.logger?.warn({ err: e.message }, 'script schedule not updated'); }
  }

  /** At worker start: every enabled cron script has its schedule (pg-boss keeps them, this just repairs any that are missing or changed). */
  async syncAllSchedules() {
    const r = await this.db.execute(sql`select * from scripts where trigger_kind = 'schedule' and enabled and cron is not null`);
    for (const row of r.rows) await this.syncSchedule(dto(row));
  }

  // ---------------------------------------------------------------------------------------------------------- running

  async #runs(tenantId, id, limit = 50) {
    const r = await this.db.execute(sql`select id, trigger, status, record_id, user_id, started_at, ms, error, result, logs from script_runs where tenant_id = ${tenantId} and script_id = ${id} order by started_at desc limit ${limit}`);
    return r.rows.map((x) => ({ id: x.id, trigger: x.trigger, status: x.status, recordId: x.record_id, userId: x.user_id, startedAt: x.started_at, ms: x.ms, error: x.error, result: x.result, logs: x.logs ?? [] }));
  }
  runs(tenantId, id, limit) { return this.#runs(tenantId, id, limit); }

  /** One script, one run: the sandbox with the records API acting as `ctx`; the outcome is stored (the last 200 runs of a script are kept). */
  async run({ script, ctx, record = null, records = null, params = {}, trigger, original = null, changes = null }) {
    const limits = trigger?.startsWith('before_') ? SYNC_LIMITS : LIMITS;
    const state = { db: 0, http: 0, notify: 0, limits };
    const depth = (ctx.scriptDepth ?? 0);
    const host = (name, args) => this.#host(name, args, { ctx: { ...ctx, scriptDepth: depth + 1 }, state, script });
    const out = await runInSandbox({
      code: script.code, host, timeoutMs: Math.min(script.timeoutMs, limits.timeoutMs), tenantKey: ctx.tenantId,
      globals: { record, records, original, changes, params, user: { id: ctx.userId, role: ctx.role, workspaceId: ctx.workspaceId }, trigger: { kind: trigger, script: script.name, object: script.objectId } },
    });
    const status = out.ok ? 'success' : out.error.name === 'Reject' ? 'rejected' : out.error.name === 'Timeout' ? 'timeout' : 'error';
    const run = { id: uuidv7(), status, ms: out.ms };
    try {
      await this.db.execute(sql`insert into script_runs (id, tenant_id, script_id, trigger, status, record_id, user_id, ms, error, result, logs)
        values (${run.id}, ${ctx.tenantId}, ${script.id}, ${trigger}, ${status}, ${record?.id ?? null}, ${ctx.userId ?? null}, ${out.ms}, ${out.ok ? null : out.error.message}, ${out.ok && out.value !== null ? JSON.stringify(out.value) : null}::jsonb, ${JSON.stringify(out.logs)}::jsonb)`);
      await this.db.execute(sql`delete from script_runs where script_id = ${script.id} and id in (select id from script_runs where script_id = ${script.id} order by started_at desc offset 200)`);
    } catch (e) { this.logger?.warn({ err: e.message }, 'script run not stored'); }
    return { ...out, status, runId: run.id };
  }

  async #objectId(tenantId, name) {
    const o = await this.repos.objects.findObjectByKey(tenantId, String(name));
    if (!o) throw new ValidationError({ object: `There is no object called ${name}` });
    return o.id;
  }
  /** What a script can reach. Everything goes through RecordService as the acting person, with call limits per run. */
  async #host(name, args, { ctx, state, script }) {
    const [group] = name.split('.');
    if (group === 'db' && ++state.db > state.limits.db) throw new Error(`A ${state.limits === SYNC_LIMITS ? 'before-save ' : ''}script may make ${state.limits.db} database calls per run`);
    if (group === 'http' && ++state.http > state.limits.http) throw new Error(`A ${state.limits === SYNC_LIMITS ? 'before-save ' : ''}script may make ${state.limits.http} web requests per run`);
    const rec = (r) => ({ id: r.id, ...r.values });
    switch (name) {
      case 'db.find': {
        const [object, o = {}] = args; const id = await this.#objectId(ctx.tenantId, object);
        const filter = o.filter ? (boundedCondition.safeParse(o.filter).data ?? (() => { throw new ValidationError({ filter: 'The filter isn’t valid' }); })()) : null;
        const r = await this.records.list(ctx, id, { q: o.q ?? '', sort: o.sort, dir: o.dir === 'asc' ? 'asc' : 'desc', pageSize: Math.min(100, Math.max(1, Number(o.limit) || 20)), cursor: o.cursor ?? null, filter });
        return { items: r.items.map(rec), nextCursor: r.nextCursor };
      }
      case 'db.count': { const [object, o = {}] = args; const id = await this.#objectId(ctx.tenantId, object); return (await this.records.list(ctx, id, { pageSize: 1, count: 'capped', filter: o.filter ? parseFilter(JSON.stringify(o.filter)) : null })).total; }
      case 'db.get': { const [object, rid] = args; return rec(await this.records.get(ctx, await this.#objectId(ctx.tenantId, object), rid)); }
      case 'db.create': { const [object, values] = args; return rec(await this.records.create(ctx, await this.#objectId(ctx.tenantId, object), values ?? {})); }
      case 'db.update': { const [object, rid, values] = args; return rec(await this.records.update(ctx, await this.#objectId(ctx.tenantId, object), rid, values ?? {})); }
      case 'db.delete': { const [object, rid] = args; await this.records.remove(ctx, await this.#objectId(ctx.tenantId, object), rid); return true; }
      case 'http.request': {
        const [o = {}] = args; const res = await safeRequest(String(o.url), { method: o.method ?? 'GET', headers: o.headers ?? {}, body: o.body, timeoutMs: Math.min(10_000, Number(o.timeoutMs) || 8000), maxBytes: 256 * 1024, allowPrivate: this.allowPrivateHosts });
        let json = null; try { json = JSON.parse(res.body); } catch { /* not JSON */ }
        return { status: res.status, ok: res.status >= 200 && res.status < 300, headers: res.headers, body: res.body, json };
      }
      case 'notify': {
        if (++state.notify > state.limits.notify) throw new Error(`A ${state.limits === SYNC_LIMITS ? 'before-save ' : ''}script may send ${state.limits.notify} notifications per run`);
        const [m = {}] = args; await this.notifier?.post(ctx.tenantId, { kind: 'scripts', title: String(m.title ?? script.name).slice(0, 120), text: String(m.text ?? '').slice(0, 1000), link: m.link }); return true;
      }
      default: throw new Error(`Unknown call ${name}`);
    }
  }

  /** Who a script acts as when nobody clicked anything: the person who last saved it, with their role and profile today. */
  async #actingAs(tenantId, script, workspaceId) {
    const m = await this.repos.memberships.find(tenantId, script.updatedBy ?? script.createdBy);
    if (!m) throw new ValidationError({ script: 'The person who last saved this script is no longer in the organisation' });
    return { tenantId, userId: m.userId, role: m.role, profileId: m.profileId, workspaceId };
  }

  async #matching(tenantId, kind, objectId) {
    return this.cache.rememberValue(NS(tenantId), `m:${kind}:${objectId}`, { ttlMs: 30_000 }, async () => {
      const r = await this.db.execute(sql`select * from scripts where tenant_id = ${tenantId} and trigger_kind = ${kind} and object_id = ${objectId} and enabled order by lower(name)`);
      return r.rows.map(dto);
    });
  }
  #matches(script, { record, original, changedKeys, mode }) {
    if (script.changedFields.length && mode === 'update' && !script.changedFields.some((f) => changedKeys.includes(f))) return false;
    const at = (values) => ({ this: values ?? {}, original: original ?? {}, now: new Date() });
    if (script.preCondition && !evaluateCondition(script.preCondition, at(original))) return false;
    if (script.condition && !evaluateCondition(script.condition, at(record))) return false;
    return true;
  }

  /**
   * Before a record is saved. `values` are what the person sent (create) or the fields they change (update); `current` is the record as it is now.
   * Returns the values to save. A script may return `{ values }` to change them, or refuse with reject("…") / throw.
   */
  async before(mode, ctx, objectId, { values = {}, current = null, id = null }) {
    if ((ctx.scriptDepth ?? 0) >= MAX_DEPTH) return values;
    const scripts = await this.#matching(ctx.tenantId, `before_${mode}`, objectId); let pending = { ...values };
    for (const script of scripts) {
      const merged = { ...(current?.values ?? {}), ...pending };
      if (!this.#matches(script, { record: merged, original: current?.values, changedKeys: Object.keys(pending), mode })) continue;
      const out = await this.run({ script, ctx, record: { id, ...merged }, original: current?.values ?? null, changes: pending, trigger: `before_${mode}` });
      if (out.busy) throw new AppError(503, 'SCRIPTS_BUSY', 'Scripts are busy right now, please try again in a moment.'); // load, not a mistake in the data
      if (!out.ok) throw new ValidationError({ script: `${script.name}: ${out.error.message}` });
      if (out.value && typeof out.value === 'object' && out.value.values && typeof out.value.values === 'object') pending = { ...pending, ...out.value.values };
    }
    return pending;
  }

  /** Is there any enabled after-script for this event? (one cached lookup — objects without scripts queue nothing) */
  async hasAfter(tenantId, mode, objectId) { return (await this.#matching(tenantId, `after_${mode}`, objectId)).length > 0; }

  /**
   * Called INSIDE the record's own transaction: pg-boss inserts the job through that transaction (`txDb`), so it is committed with the
   * change — never lost, never describing a rolled-back change (the transactional outbox, with pg-boss's job table as the outbox).
   * The consumer (`onRecordEvent`) reads the saved record, picks the matching scripts and queues one `scripts-run` each.
   */
  async enqueueAfter(tx, mode, ctx, objectId, { recordId, record = null, original = null, changedKeys = [] }) {
    if (!this.boss || (ctx.scriptDepth ?? 0) >= MAX_DEPTH) return;
    if (!(await this.hasAfter(ctx.tenantId, mode, objectId))) return;
    await this.boss.send(QUEUES.SCRIPT_EVENT, { tenantId: ctx.tenantId, objectId, mode, recordId, record, original: original ? { id: original.id, values: original.values } : null, changedKeys, userId: ctx.userId, workspaceId: ctx.workspaceId ?? null, depth: (ctx.scriptDepth ?? 0) + 1 }, { db: txDb(tx) });
  }

  /** Consumer of `scripts-event`. One `scripts-run` per matching script, de-duplicated by key, so a retried event never runs a script twice. */
  async onRecordEvent(job) {
    const p = job.data;
    const member = await this.repos.memberships.find(p.tenantId, p.userId); if (!member) return;
    const ctx = { tenantId: p.tenantId, userId: member.userId, role: member.role, profileId: member.profileId, workspaceId: p.workspaceId, scriptDepth: p.depth };
    const record = p.mode === 'delete' ? p.record : await this.records.get(ctx, p.objectId, p.recordId).catch(() => null);
    if (!record) return; // gone since (deleted, or no longer visible to the person who changed it)
    const scripts = (await this.#matching(p.tenantId, `after_${p.mode}`, p.objectId)).filter((sc) => this.#matches(sc, { record: record.values, original: p.original?.values, changedKeys: p.changedKeys ?? [], mode: p.mode }));
    for (const script of scripts) {
      await this.boss.send(QUEUES.SCRIPT_RUN, { tenantId: p.tenantId, scriptId: script.id, userId: p.userId, workspaceId: p.workspaceId, trigger: `after_${p.mode}`, record: { id: record.id, ...record.values }, original: p.original ? { id: p.original.id, ...p.original.values } : null, changes: Object.fromEntries((p.changedKeys ?? []).map((k) => [k, record.values[k]])), depth: p.depth }, { singletonKey: `${job.id}:${script.id}` });
    }
  }

  /** A queued job: an after-trigger (as the person who caused it) or a schedule (as the person who last saved the script). */
  async execute(job) {
    const script = await this.get(job.tenantId, job.scriptId).catch(() => null);
    if (!script || !script.enabled) return null;
    if (job.trigger?.startsWith('after_')) {
      const m = await this.repos.memberships.find(job.tenantId, job.userId); if (!m) return null;
      const ctx = { tenantId: job.tenantId, userId: m.userId, role: m.role, profileId: m.profileId, workspaceId: job.workspaceId, scriptDepth: job.depth ?? 1 };
      return this.run({ script, ctx, record: job.record, original: job.original, changes: job.changes, trigger: job.trigger });
    }
    const ctx = await this.#actingAs(job.tenantId, script, script.workspaceId);
    return this.run({ script, ctx, trigger: 'schedule' });
  }

  /** The editor's Run: runs the script for a record (or none). */
  async runNow({ tenantId, id, who, recordId = null, recordIds = null, params = {}, trigger = 'manual' }) {
    const script = await this.get(tenantId, id);
    if (!script.enabled && trigger !== 'manual') throw new ValidationError({ script: 'This script is switched off' });
    const ctx = { tenantId, ...who };
    let record = null; let list = null;
    if (recordIds?.length) { if (!script.objectId) throw new ValidationError({ recordId: 'This script is not tied to an object' }); list = []; for (const rid of recordIds.slice(0, 200)) { const r = await this.records.get(ctx, script.objectId, rid); list.push({ id: r.id, ...r.values }); } record = list[0]; }
    else if (recordId) { if (!script.objectId) throw new ValidationError({ recordId: 'This script is not tied to an object' }); const r = await this.records.get(ctx, script.objectId, recordId); record = { id: r.id, ...r.values }; }
    return this.run({ script, ctx, record, records: list, params, trigger });
  }
}
