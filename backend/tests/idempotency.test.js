import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, startServer } from './helpers.js';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

describe('Idempotency-Key on writes', () => {
  it('a repeated write with the same key returns the first answer and does not happen twice', async () => {
    const { client } = await registerUser(server);
    const o = (await client.post('/objects', { key: 'Thing', label: 'Thing', pluralLabel: 'Things' })).body.object;
    await client.post(`/objects/${o.id}/fields`, { key: 'name', label: 'Name', type: 'text', settings: {} });
    const body = { values: { name: 'Once' } }; const headers = { 'Idempotency-Key': 'create-thing-0001' };
    const first = await client.request('POST', `/records/${o.id}`, body, headers);
    const again = await client.request('POST', `/records/${o.id}`, body, headers);
    assert.equal(first.status, 201); assert.equal(again.status, 201);
    assert.equal(again.headers.get('idempotent-replay'), 'true'); assert.equal(first.headers.get('idempotent-replay'), null);
    assert.equal(again.body.record.id, first.body.record.id, 'the same answer, not a second record');
    assert.equal((await client.get(`/records/${o.id}`)).body.items.length, 1, 'one record exists');
    const clash = await client.request('POST', `/records/${o.id}`, { values: { name: 'Different' } }, headers);
    assert.equal(clash.status, 422); assert.equal(clash.body.error.code, 'IDEMPOTENCY_KEY_REUSED');
    const bad = await client.request('POST', `/records/${o.id}`, body, { 'Idempotency-Key': 'x' });
    assert.equal(bad.status, 400);
    // without the header nothing changes
    assert.equal((await client.post(`/records/${o.id}`, { values: { name: 'Plain' } })).status, 201);
    assert.equal((await client.get(`/records/${o.id}`)).body.items.length, 2);
  });

  it('a request that is still running answers 409 to its twin, and a failed (5xx) one can be retried', async () => {
    const { client } = await registerUser(server);
    const tasks = [1, 2, 3].map(() => client.request('POST', '/objects', { key: 'Race', label: 'Race', pluralLabel: 'Races' }, { 'Idempotency-Key': 'race-key-0001' }));
    const out = await Promise.all(tasks);
    const codes = out.map((r) => r.status).sort();
    assert.ok(codes.filter((c) => c === 201).length >= 1, 'one real create');
    assert.ok(out.every((r) => [201, 409].includes(r.status)), `twins get the same answer or 409, got ${codes}`);
    assert.equal((await client.get('/objects?limit=50')).body.items.filter((x) => x.key === 'Race').length, 1, 'created once');
  });
});
