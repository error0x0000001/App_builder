import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { QUEUES } from '../src/shared/queue.js';
import { registerUser, startServer } from './helpers.js';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });
const eventually = async (fn, ms = 6000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, 150)); } };

describe('background jobs: what is queued, done and failed, and why', () => {
  it('shows an organisation its own jobs with their state and the reason a job failed, and nobody else\'s', async () => {
    const { client } = await registerUser(server); const other = await registerUser(server);
    const tenantId = (await client.get('/me')).body.activeTenantId; const otherTenant = (await other.client.get('/me')).body.activeTenantId;
    await server.boss.send(QUEUES.SCRIPT_RUN, { tenantId, scriptId: '00000000-0000-0000-0000-000000000000' }); // a script that does not exist: finishes quietly
    await server.boss.send(QUEUES.SCRIPT_EVENT, { tenantId, userId: 'not-a-uuid', mode: 'create' }); // cannot be handled: fails with a reason, then retries
    await server.boss.send(QUEUES.SCRIPT_RUN, { tenantId: otherTenant, scriptId: '00000000-0000-0000-0000-000000000000' });
    const rows = await eventually(async () => {
      const r = (await client.get('/setup/pages/background-jobs/records?limit=50')).body.items;
      return r.some((x) => /^(Retrying|Failed) — /.test(x.status)) && r.some((x) => x.status === 'Completed') ? r : null;
    });
    assert.ok(rows, 'the failing and the finished job are both listed');
    const bad = rows.find((x) => /^(Retrying|Failed) — /.test(x.status));
    assert.match(bad.job, /^scripts-event · /); assert.match(bad.status, /— .{5,}/, 'it says why'); assert.match(bad.type, /^attempt \d of \d$/);
    assert.equal(rows.filter((x) => x.job.startsWith('scripts-run')).length, 1, 'only this organisation\'s own jobs');
  });

  it('a job that fails in a batch fails alone: the others in the same batch are not repeated', async () => {
    const { client } = await registerUser(server); const tenantId = (await client.get('/me')).body.activeTenantId;
    const nobody = '00000000-0000-0000-0000-0000000000aa';
    const marks = [];
    for (let i = 0; i < 6; i += 1) marks.push(await server.boss.send(QUEUES.SCRIPT_EVENT, { tenantId, userId: nobody, mode: 'create', mark: i })); // handled quietly (the person is not a member)
    const bad = await server.boss.send(QUEUES.SCRIPT_EVENT, { tenantId, userId: 'not-a-uuid', mode: 'create' }); // throws
    const rows = await eventually(async () => {
      const r = (await client.get('/setup/pages/background-jobs/records?limit=50')).body.items;
      return r.filter((x) => x.job.startsWith('scripts-event')).length >= 7 && r.some((x) => /^(Retrying|Failed)/.test(x.status)) ? r : null;
    });
    assert.ok(rows, 'all seven were handled');
    const ev = rows.filter((x) => x.job.startsWith('scripts-event'));
    assert.equal(ev.filter((x) => x.status === 'Completed').length, 6, 'the six good ones completed');
    assert.equal(ev.filter((x) => x.type !== 'attempt 1 of 4' && x.status === 'Completed').length, 0, 'none of them was run a second time');
    assert.ok(bad && marks.every(Boolean));
  });
});
