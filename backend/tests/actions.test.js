import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Client, PASSWORD, registerUser, startServer, uniqueEmail } from './helpers.js';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

const boss = async () => (await registerUser(server)).client;
async function member(c) {
  const tenantId = (await c.get('/me')).body.activeTenantId; const email = uniqueEmail();
  await c.post(`/tenants/${tenantId}/invitations`, { invitations: [{ email, role: 'member' }] });
  const token = new URL(server.mailTo(email, 'invitation').data.url).searchParams.get('token');
  const m = new Client(server.base);
  await m.post('/invitations/accept', { token, firstName: 'Meera', lastName: 'Iyer', password: PASSWORD, acceptTerms: true });
  await m.post(`/tenants/${tenantId}/switch`);
  return m;
}
async function model(c, key, fields) {
  const o = (await c.post('/objects', { key, label: key, pluralLabel: `${key}s` })).body.object;
  for (const f of fields) await c.post(`/objects/${o.id}/fields`, { settings: {}, ...f });
  return o;
}
const deal = (c) => model(c, 'Deal', [{ key: 'name', label: 'Name', type: 'text' }, { key: 'amount', label: 'Amount', type: 'decimal' }, { key: 'stage', label: 'Stage', type: 'picklist', settings: { values: [{ value: 'open', label: 'Open' }, { value: 'won', label: 'Won' }, { value: 'lost', label: 'Lost' }] } }]);
const note = (c) => model(c, 'Note', [{ key: 'text', label: 'Text', type: 'text' }]);
const eventually = async (fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };

describe('buttons run generic server actions', () => {
  async function setup(c, key) {
    const d = await deal(c); const R = `/records/${d.id}`;
    await c.post('/apps', { key, label: 'Sales' });
    const page = (await c.get(`/apps/pages/${(await c.get(`/apps/${key}`)).body.routes[0].id}`)).body;
    const table = (await c.post(`/apps/tabs/${page.tabId}/blocks`, { kind: 'table', objectId: d.id })).body;
    const button = async (body, patch) => { const made = (await c.post(`/apps/blocks/${table.id}/actions`, body)).body; const a = made.action ?? made; const r = await c.patch(`/apps/actions/${a.id}`, patch); assert.equal(r.status, 200, JSON.stringify(r.body)); return a; };
    return { d, R, page, table, button };
  }

  it('a button sets values on the record it is clicked on, with variables filled in by the server; a script behaviour no longer exists', async () => {
    const c = await boss(); const { R, button } = await setup(c, 'sales1');
    const rec = (await c.post(R, { values: { name: 'Acme', amount: '100', stage: 'open' } })).body.record;
    const archive = await button({ scope: 'row', kind: 'custom', label: 'Archive' }, { behavior: 'update_record', assign: { stage: 'lost', name: '{{this.name}} (archived)' } });
    assert.equal((await c.post(`/apps/actions/${archive.id}/run`, { recordId: rec.id })).status, 200);
    const after = (await c.get(`${R}/${rec.id}`)).body.record.values; assert.equal(after.stage, 'lost'); assert.equal(after.name, 'Acme (archived)');
    assert.equal((await c.patch(`/apps/actions/${archive.id}`, { behavior: 'script' })).status, 400, 'buttons do not run scripts');
  });

  it('upsert: finds the record by its key fields and updates it, otherwise creates it', async () => {
    const c = await boss(); const { R, button } = await setup(c, 'sales2');
    const act = await button({ scope: 'block', kind: 'custom', label: 'Log deal' }, { behavior: 'upsert', matchFields: ['name'], assign: { name: 'Daily {{today}}', amount: '5', stage: 'open' } });
    const first = await c.post(`/apps/actions/${act.id}/run`, {}); assert.equal(first.status, 200, JSON.stringify(first.body)); assert.equal(first.body.created.length, 1);
    const second = await c.post(`/apps/actions/${act.id}/run`, {}); assert.equal(second.status, 200); assert.equal(second.body.updated.length, 1, 'the second click updates the same record');
    assert.equal((await c.get(R)).body.items.filter((r) => String(r.values?.name ?? r.name).startsWith('Daily')).length, 1);
    assert.equal((await c.patch(`/apps/actions/${act.id}`, { matchFields: [] })).status, 200);
    assert.equal((await c.post(`/apps/actions/${act.id}/run`, {})).status, 400, 'an upsert needs its key fields');
  });

  it('button settings: linkage rules decide per record (and the server enforces them), a link button stores its address', async () => {
    const c = await boss(); const d = await deal(c); const R = `/records/${d.id}`;
    await c.post('/apps', { key: 'sales2', label: 'Sales' });
    const page = (await c.get(`/apps/pages/${(await c.get('/apps/sales2')).body.routes[0].id}`)).body;
    const table = (await c.post(`/apps/tabs/${page.tabId}/blocks`, { kind: 'table', objectId: d.id })).body;
    const won = (await c.post(R, { values: { name: 'Won deal', amount: '5', stage: 'won' } })).body.record;
    const open = (await c.post(R, { values: { name: 'Open deal', amount: '5', stage: 'open' } })).body.record;
    const made = (await c.post(`/apps/blocks/${table.id}/actions`, { scope: 'row', kind: 'custom', label: 'Touch' })).body; const act = made.action ?? made;
    const rule = { condition: { ref: 'this.stage', operator: 'eq', value: 'won' }, effect: 'disabled' };
    assert.equal((await c.patch(`/apps/actions/${act.id}`, { behavior: 'update_record', assign: { amount: '9' }, linkage: [rule], confirmEnabled: true, confirmTitle: 'Sure?', popupSize: 'large', iconOnly: true })).status, 200);
    // the table says, per row, what the button may do
    const dataRes = await c.get(`/apps/blocks/${table.id}/data`); const rows = dataRes.body.rows;
    assert.equal(rows.find((r) => r.id === won.id).actionState[act.id].disabled, true);
    assert.equal(rows.find((r) => r.id === open.id).actionState, undefined);
    // and the server refuses what the rule disables, even when the browser is bypassed
    assert.equal((await c.post(`/apps/actions/${act.id}/run`, { recordId: won.id })).status, 400);
    assert.equal((await c.post(`/apps/actions/${act.id}/run`, { recordId: open.id })).status, 200);
    assert.equal((await c.patch(`/apps/tabs/${page.tabId}`, { title: 'Pipeline' })).status, 200, 'renaming a tab works'); // regression: an older edit made this fail
    // a link button keeps its address
    const link = (await c.post(`/apps/blocks/${table.id}/actions`, { scope: 'row', kind: 'link', label: 'Open site' })).body; const l = link.action ?? link;
    assert.equal((await c.patch(`/apps/actions/${l.id}`, { linkUrl: 'https://example.com/deals/{{id}}', linkNewWindow: true })).status, 200);
    const bundle = (await c.get(`/apps/pages/${page.routeId ?? (await c.get('/apps/sales2')).body.routes[0].id}`)).body;
    const stored = JSON.stringify(bundle).includes('https://example.com/deals/{{id}}'); assert.equal(stored, true);
  });
});
