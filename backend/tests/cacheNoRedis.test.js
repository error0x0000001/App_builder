import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { pool } from '../src/shared/db/index.js';
import { TieredCache } from '../src/shared/cache/tieredCache.js';

const logger = { warn() {}, error() {}, info() {} };
after(async () => { await pool.end(); });
const until = async (fn, ms = 2000) => { const end = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, 20)); } };

describe('cache without Redis (L2_CACHE=off)', () => {
  it('two processes with in-memory caches stay in step: a write in one invalidates the other, over Postgres NOTIFY', async () => {
    const a = new TieredCache({ logger, pgPool: pool }); const b = new TieredCache({ logger, pgPool: pool });
    await new Promise((r) => setTimeout(r, 150)); // both are listening
    let calls = 0; const load = async () => { calls += 1; return { n: calls }; };
    assert.equal((await b.rememberValue('rec:x', 'list', { ttlMs: 60_000 }, load)).n, 1);
    assert.equal((await b.rememberValue('rec:x', 'list', { ttlMs: 60_000 }, load)).n, 1, 'cached in B');
    await a.bump('rec:x'); // a write in process A
    assert.ok(await until(async () => (await b.rememberValue('rec:x', 'list', { ttlMs: 60_000 }, load)).n === 2), 'B drops its copy and reloads');
    a.stop(); b.stop();
  });
});
