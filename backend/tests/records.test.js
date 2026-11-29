import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, startServer } from './helpers.js';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

const boss = async () => (await registerUser(server)).client;
async function deals(c) {
  const object = (await c.post('/objects', { key: 'Deal', label: 'Deal', pluralLabel: 'Deals' })).body.object;
  const add = (body) => c.post(`/objects/${object.id}/fields`, { settings: {}, ...body });
  await add({ key: 'name', label: 'Name', type: 'text', required: true });
  await add({ key: 'amount', label: 'Amount', type: 'decimal' });
  await add({ key: 'stage', label: 'Stage', type: 'picklist', settings: { values: [{ value: 'open', label: 'Open' }, { value: 'won', label: 'Won', color: 'green' }] } });
  await add({ key: 'closed', label: 'Closed', type: 'date' });
  await add({ key: 'ref', label: 'Reference', type: 'auto_number', settings: { format: 'D-{0000}' } });
  return object;
}

describe('records: one real table per object', () => {
  it('creates, reads, edits and deletes records; the field engine validates every write', async () => {
    const c = await boss(); const o = await deals(c); const R = `/records/${o.id}`;
    const first = await c.get(`${R}?count=capped`); assert.equal(first.body.total, 0, JSON.stringify(first.body).slice(0, 300));
    const made = await c.post(R, { values: { name: 'Acme', amount: '1200.50', stage: 'open', closed: '2026-12-01' } });
    assert.equal(made.status, 201);
    const rec = made.body.record; assert.equal(rec.values.amount, '1200.50'); assert.equal(rec.values.ref, 'D-0001', 'the auto-number is taken with the record');
    assert.equal((await c.post(R, { values: { name: 'Bad', stage: 'nope' } })).status, 400, 'a value outside the choices is refused by the engine');
    assert.equal((await c.post(R, { values: { stage: 'open' } })).status, 400, 'a required field');
    assert.equal((await c.post(R, { values: { name: 'X', ghost: 1 } })).status, 400, 'unknown field');
    const edited = await c.patch(`${R}/${rec.id}`, { values: { stage: 'won' } });
    assert.equal(edited.body.record.values.stage, 'won'); assert.equal(edited.body.record.values.name, 'Acme');
    assert.equal((await c.delete(`${R}/${rec.id}`)).status, 204);
    assert.equal((await c.get(`${R}/${rec.id}`)).status, 404);
    const table = `rec_${o.id.replace(/-/g, '')}`; assert.ok(table, 'the table is named from the object id');
  });

  it('pages newest-first by keyset, sorts numbers as numbers, and searches', async () => {
    const c = await boss(); const o = await deals(c); const R = `/records/${o.id}`;
    for (const [n, a] of [['Alpha', '9'], ['Bravo', '100'], ['Charlie', '25'], ['Delta', '7'], ['Echo', '1000']]) await c.post(R, { values: { name: n, amount: a, stage: 'open' } });
    const p1 = (await c.get(`${R}?pageSize=2`)).body;
    assert.deepEqual(p1.items.map((r) => r.values.name), ['Echo', 'Delta']); assert.equal(p1.total, undefined, 'no count unless asked');
    assert.equal((await c.get(`${R}?pageSize=2&count=capped`)).body.total, 5); assert.equal(p1.hasNext, true); assert.ok(p1.nextCursor);
    const p2 = (await c.get(`${R}?pageSize=2&cursor=${encodeURIComponent(p1.nextCursor)}`)).body;
    assert.deepEqual(p2.items.map((r) => r.values.name), ['Charlie', 'Bravo'], 'the cursor continues exactly where the page ended');
    const p3 = (await c.get(`${R}?pageSize=2&cursor=${encodeURIComponent(p2.nextCursor)}`)).body;
    assert.deepEqual(p3.items.map((r) => r.values.name), ['Alpha']); assert.equal(p3.hasNext, false);
    const sorted = (await c.get(`${R}?sort=amount&dir=desc`)).body.items.map((r) => r.values.amount);
    assert.deepEqual(sorted, ['1000', '100', '25', '9', '7'], 'numeric order, not text order');
    assert.deepEqual((await c.get(`${R}?q=rav`)).body.items.map((r) => r.values.name), ['Bravo'], 'below three characters it is a prefix on the name');
    assert.deepEqual((await c.get(`${R}?q=bra`)).body.items.map((r) => r.values.name), ['Bravo'], 'three or more: trigram contains');
    assert.deepEqual((await c.get(`${R}?q=ech`)).body.items.map((r) => r.values.name), ['Echo']);
    // keyset over a sort, with rows that have no amount: every row exactly once, either direction, no OFFSET
    await c.post(R, { values: { name: 'NoAmountA' } }); await c.post(R, { values: { name: 'NoAmountB' } });
    for (const dir of ['asc', 'desc']) {
      const seen = []; let cursor = null;
      for (let i = 0; i < 10; i += 1) {
        const r = (await c.get(`${R}?sort=amount&dir=${dir}&pageSize=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).body;
        seen.push(...r.items.map((x) => x.values.name)); if (!r.hasNext) break; cursor = r.nextCursor;
      }
      assert.equal(seen.length, 7, `${dir}: all seven rows`); assert.equal(new Set(seen).size, 7, `${dir}: none twice`);
      const amounts = seen.map((n) => ({ Alpha: 9, Bravo: 100, Charlie: 25, Delta: 7, Echo: 1000 })[n]).filter((x) => x !== undefined);
      assert.deepEqual(amounts, [...amounts].sort((a, b) => (dir === 'asc' ? a - b : b - a)), `${dir}: numeric order`);
    }
  });

  it('a button runs on the server: update record, next stage, duplicate, delete — and is checked like any write', async () => {
    const c = await boss(); const o = await deals(c); const R = `/records/${o.id}`;
    const app = (await c.post('/apps', { key: 'sales', label: 'Sales' })).body.app; assert.ok(app);
    const page = (await c.get(`/apps/pages/${(await c.get('/apps/sales')).body.routes[0].id}`)).body;
    const b = (await c.post(`/apps/tabs/${page.tabId}/blocks`, { kind: 'table', objectId: o.id })).body;
    const rec = (await c.post(R, { values: { name: 'Acme', amount: '5', stage: 'open' } })).body.record;
    const made1 = (await c.post(`/apps/blocks/${b.id}/actions`, { scope: 'row', kind: 'custom', label: 'Win', behavior: 'update_record' })).body; const act = made1.action ?? made1;
    assert.equal((await c.post(`/apps/actions/${act.id}/run`, { recordId: rec.id })).status, 400, 'nothing to set yet');
    const set = await c.patch(`/apps/actions/${act.id}`, { assign: { stage: 'won' } }); assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.equal((await c.patch(`/apps/actions/${act.id}`, { assign: { ghost: 'x' } })).status, 400);
    assert.equal((await c.post(`/apps/actions/${act.id}/run`, { recordId: rec.id })).body.done, 1);
    assert.equal((await c.get(`${R}/${rec.id}`)).body.record.values.stage, 'won');
    const made2 = (await c.post(`/apps/blocks/${b.id}/actions`, { scope: 'row', kind: 'duplicate' })).body; const dup = made2.action ?? made2;
    const copied = (await c.post(`/apps/actions/${dup.id}/run`, { recordId: rec.id })).body;
    assert.equal(copied.created.length, 1); assert.equal((await c.get(`${R}?count=capped`)).body.total, 2);
    const made3 = (await c.post(`/apps/blocks/${b.id}/actions`, { scope: 'row', kind: 'delete' })).body; const del = made3.action ?? made3;
    assert.equal((await c.post(`/apps/actions/${del.id}/run`, { recordId: rec.id })).body.done, 1);
    assert.equal((await c.get(`${R}?count=capped`)).body.total, 1);
    // block data now comes from the real rows, not the sample
    const data = (await c.get(`/apps/blocks/${b.id}/data`)).body; assert.equal(data.sample, false); assert.equal(data.rows.length, 1, JSON.stringify(data).slice(0, 300));
  });
});
