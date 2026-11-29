import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from '../../../shared/db/index.js';

const TTL_HOURS = 24;
const MAX_BODY = 256 * 1024;
const KEY = /^[\w.:=-]{8,128}$/;
const sha = (v) => createHash('sha256').update(v).digest('hex');

/**
 * `Idempotency-Key` on a write (POST / PUT / PATCH / DELETE): the first request runs and its answer is stored; a repeat with the same
 * key gets that answer back (`Idempotent-Replay: true`) and the write does not happen again. Same key with a different request → 422;
 * the same request still running → 409 (retry in a moment). A 5xx is not stored, so the client can retry it for real.
 * Costs nothing for requests without the header. Auth flows are excluded (they set cookies and must always run).
 */
export const idempotency = (tokens) => async (req, res, next) => {
  const key = req.get('idempotency-key');
  if (!key || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || req.path.startsWith('/api/v1/auth')) return next();
  if (!KEY.test(key)) return res.status(400).json({ error: { code: 'IDEMPOTENCY_KEY_INVALID', message: 'Idempotency-Key must be 8–128 letters, digits or . _ : = -' } });
  let userId;
  try { userId = (await tokens.verifyAccess(req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1] ?? '')).userId ?? null; } catch { userId = null; }
  if (!userId) return next(); // not signed in: the route will refuse it
  const hash = sha(`${req.method} ${req.originalUrl} ${JSON.stringify(req.body ?? {})}`);
  try {
    const made = await db.execute(sql`insert into idempotency_keys (user_id, key, method, path, request_hash, expires_at) values (${userId}, ${key}, ${req.method}, ${req.originalUrl}, ${hash}, now() + ${TTL_HOURS}::int * interval '1 hour') on conflict do nothing returning key`);
    if (!made.rows[0]) {
      const old = (await db.execute(sql`select request_hash, status, response_status, response_body, created_at from idempotency_keys where user_id = ${userId} and key = ${key}`)).rows[0];
      if (!old) return next(); // expired between the two statements: treat as new
      if (old.request_hash !== hash) return res.status(422).json({ error: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'This Idempotency-Key was already used for a different request.' } });
      if (old.status === 'done') { res.set('Idempotent-Replay', 'true'); return res.status(old.response_status).type('application/json').send(old.response_body ?? ''); }
      if (Date.now() - new Date(old.created_at).getTime() < 60_000) { res.set('Retry-After', '1'); return res.status(409).json({ error: { code: 'IDEMPOTENCY_IN_PROGRESS', message: 'The first request with this key is still running.' } }); }
      await db.execute(sql`update idempotency_keys set created_at = now() where user_id = ${userId} and key = ${key}`); // the first attempt died: this one takes over
    }
  } catch { return next(); } // never block a write because the bookkeeping failed

  let body = null; const send = res.send.bind(res);
  res.send = (b) => { if (body === null) body = typeof b === 'string' ? b : Buffer.isBuffer(b) ? b.toString('utf8') : b === undefined ? '' : JSON.stringify(b); return send(b); };
  res.on('finish', () => {
    const keep = res.statusCode < 500 && body !== null && body.length <= MAX_BODY;
    (keep
      ? db.execute(sql`update idempotency_keys set status = 'done', response_status = ${res.statusCode}, response_body = ${body} where user_id = ${userId} and key = ${key}`)
      : db.execute(sql`delete from idempotency_keys where user_id = ${userId} and key = ${key}`)).catch(() => {});
  });
  next();
};
