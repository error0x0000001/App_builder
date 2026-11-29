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
const script = (c, body) => c.post('/scripts', { description: '', enabled: true, changedFields: [], preCondition: null, condition: null, timeoutMs: 3000, ...body });
const eventually = async (fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };

describe('scripts: code with a trigger', () => {
  it('saves a script, refuses a typo with its line, keeps names unique, and is for administrators', async () => {
    const c = await boss();
    const ok = await script(c, { name: 'Hello', code: 'return 1 + 1;', triggerKind: 'manual' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const typo = await script(c, { name: 'Broken', code: 'const a = 1;\nreturn a +;', triggerKind: 'manual' });
    assert.equal(typo.status, 400); assert.match(JSON.stringify(typo.body), /line 2/);
    assert.equal((await script(c, { name: 'hello', code: 'return 1;', triggerKind: 'manual' })).status, 409);
    assert.equal((await script(c, { name: 'Needs object', code: 'return 1;', triggerKind: 'before_create' })).status, 400, 'a record trigger needs an object');
    assert.equal((await script(c, { name: 'Needs workspace', code: 'return 1;', triggerKind: 'schedule', cron: '0 9 * * *' })).status, 400);
    const m = await member(c); assert.equal((await m.get('/scripts')).status, 403);
    assert.equal((await c.get('/scripts')).body.scripts.length, 1);
  });

  it('runs in a sandbox: records through the API, logs, and no way out', async () => {
    const c = await boss(); const d = await deal(c);
    await c.post(`/records/${d.id}`, { values: { name: 'Acme', amount: '10', stage: 'open' } });
    const run = async (code, extra = {}) => { const s = (await script(c, { name: `s${Math.random()}`, code, triggerKind: 'manual', ...extra })).body.script; return (await c.post(`/scripts/${s.id}/run`, {})).body; };
    const a = await run('console.log("hello", {a: 1}); const r = db.find("Deal", { filter: { ref: "this.stage", operator: "eq", value: "open" } }); return { n: r.items.length, name: r.items[0].name };');
    assert.equal(a.ok, true, JSON.stringify(a)); assert.deepEqual(a.value, { n: 1, name: 'Acme' }); assert.equal(a.logs[0].text, 'hello {"a":1}');
    const b = await run('const x = await db.create("Deal", { name: "Made by script", stage: "won" }); return x.stage;'); assert.equal(b.value, 'won');
    const e = await run('try { db.create("Deal", { stage: "nope" }); } catch (err) { return err.message; }'); assert.match(String(e.value), /available|value/i, 'the field engine still validates what a script saves');
    const esc = await run('return [typeof process, typeof require, typeof fetch, typeof setTimeout].join(",");'); assert.equal(esc.value, 'undefined,undefined,undefined,undefined');
    const loop = await run('while (true) {}', { timeoutMs: 200 }); assert.equal(loop.ok, false); assert.equal(loop.status, 'timeout');
    const many = await run('let n = 0; for (let i = 0; i < 150; i++) { try { db.count("Deal"); n++; } catch (e) { return n + ":" + e.message; } } return "no limit";'); assert.match(String(many.value), /^100:.*100 database calls/);
    const thrown = await run('throw new Error("boom");'); assert.equal(thrown.status, 'error'); assert.equal(thrown.error.message, 'boom');
    const runs = (await c.get(`/scripts/${(await c.get('/scripts')).body.scripts[0].id}/runs`)).body.runs; assert.ok(runs.length >= 1, 'every run is recorded');
  });

  it('before triggers refuse or change a save, as the person who saves; update triggers see what changed', async () => {
    const c = await boss(); const d = await deal(c);
    await script(c, { name: 'No negatives', triggerKind: 'before_create', objectId: d.id, code: 'if (Number(record.amount) < 0) reject("The amount can not be negative");' });
    await script(c, { name: 'Default stage', triggerKind: 'before_create', objectId: d.id, code: 'return { values: { stage: record.stage ?? "open" } };' });
    await script(c, { name: 'No way back', triggerKind: 'before_update', objectId: d.id, changedFields: ['stage'], preCondition: { ref: 'this.stage', operator: 'eq', value: 'won' }, code: 'reject("A won deal stays won");' });
    const R = `/records/${d.id}`;
    const bad = await c.post(R, { values: { name: 'x', amount: '-5' } }); assert.equal(bad.status, 400); assert.match(JSON.stringify(bad.body), /can not be negative/);
    const made = (await c.post(R, { values: { name: 'Acme', amount: '5' } })).body.record; assert.equal(made.values.stage, 'open', 'a before script can fill a value');
    assert.equal((await c.patch(`${R}/${made.id}`, { values: { name: 'Renamed' } })).status, 200, 'a change to another field does not fire it');
    assert.equal((await c.patch(`${R}/${made.id}`, { values: { stage: 'won' } })).status, 200);
    const back = await c.patch(`${R}/${made.id}`, { values: { stage: 'open' } }); assert.equal(back.status, 400); assert.match(JSON.stringify(back.body), /stays won/);
    assert.equal((await c.get(`${R}/${made.id}`)).body.record.values.stage, 'won');
    // acting as the person: a member may not delete, and neither may a script of theirs
    await script(c, { name: 'Sneaky', triggerKind: 'before_create', objectId: d.id, code: 'try { db.delete("Deal", "' + made.id + '"); } catch (e) { reject(e.name); }' });
    const m = await member(c); const refused = await m.post(R, { values: { name: 'y' } });
    assert.equal(refused.status, 400); assert.match(JSON.stringify(refused.body), /Forbidden|Error/);
    assert.equal((await c.get(`${R}/${made.id}`)).status, 200, 'the record survived');
  });

  it('after triggers run once the record is saved, only when the condition holds, and cannot loop for ever', async () => {
    const c = await boss(); const d = await deal(c); const n = await note(c);
    await script(c, { name: 'Log a note', triggerKind: 'after_create', objectId: d.id, condition: { ref: 'this.stage', operator: 'eq', value: 'won' }, code: 'db.create("Note", { text: "Won: " + record.name });' });
    await c.post(`/records/${d.id}`, { values: { name: 'Small', stage: 'open' } });
    await c.post(`/records/${d.id}`, { values: { name: 'Big', stage: 'won' } });
    const notes = await eventually(async () => { const r = (await c.get(`/records/${n.id}`)).body; return r.items.length >= 1 ? r.items : null; });
    assert.deepEqual(notes.map((x) => x.values.text), ['Won: Big'], 'only the deal that matched the condition');
    // a script that creates the record that triggers it stops at the depth limit
    await script(c, { name: 'Echo', triggerKind: 'after_create', objectId: d.id, condition: { ref: 'this.name', operator: 'startsWith', value: 'echo' }, code: 'db.create("Deal", { name: "echo again", stage: "open" });' });
    await c.post(`/records/${d.id}`, { values: { name: 'echo', stage: 'open' } });
    await new Promise((r) => setTimeout(r, 1500));
    const echoes = (await c.get(`/records/${d.id}?pageSize=50&q=echo`)).body.items.length; assert.ok(echoes >= 2 && echoes <= 5, `bounded, got ${echoes}`);
  });

  it('a button runs a script for the record it was clicked on', async () => {
    const c = await boss(); const d = await deal(c); const R = `/records/${d.id}`;
    await c.post('/apps', { key: 'sales', label: 'Sales' });
    const page = (await c.get(`/apps/pages/${(await c.get('/apps/sales')).body.routes[0].id}`)).body;
    const tableBlock = (await c.post(`/apps/tabs/${page.tabId}/blocks`, { kind: 'table', objectId: d.id })).body;
    const rec = (await c.post(R, { values: { name: 'Acme', amount: '100', stage: 'open' } })).body.record;
    const s = (await script(c, { name: 'Discount', triggerKind: 'button', objectId: d.id, code: 'const r = db.update("Deal", record.id, { amount: String(Number(record.amount) * 0.9) }); return { message: "Now " + r.amount };' })).body.script;
    const made = (await c.post(`/apps/blocks/${tableBlock.id}/actions`, { scope: 'row', kind: 'custom', label: 'Discount' })).body; const act = made.action ?? made;
    assert.equal((await c.patch(`/apps/actions/${act.id}`, { behavior: 'script' })).status, 400, 'a script button needs a script');
    assert.equal((await c.patch(`/apps/actions/${act.id}`, { behavior: 'script', scriptId: s.id })).status, 200);
    const out = await c.post(`/apps/actions/${act.id}/run`, { recordId: rec.id });
    assert.equal(out.status, 200, JSON.stringify(out.body)); assert.equal(out.body.result.message, 'Now 90');
    assert.equal((await c.get(`${R}/${rec.id}`)).body.record.values.amount, '90');
    assert.equal((await c.patch(`/scripts/${s.id}`, { code: 'reject("Not today");' })).status, 200);
    const refused = await c.post(`/apps/actions/${act.id}/run`, { recordId: rec.id }); assert.equal(refused.status, 400); assert.match(JSON.stringify(refused.body), /Not today/);
  });

  it('saves a schedule script with its workspace and refuses one without', async () => {
    const c = await boss(); const me = (await c.get('/me')).body;
    const bad = await script(c, { name: 'Nightly', code: 'return 1;', triggerKind: 'schedule', cron: '0 3 * * *' });
    assert.equal(bad.status, 400);
    const ok = await script(c, { name: 'Nightly', code: 'return 1;', triggerKind: 'schedule', cron: '0 3 * * *', timezone: 'UTC', workspaceId: me.activeWorkspaceId });
    assert.equal(ok.status, 201);
    const run = await c.post(`/scripts/${ok.body.script.id}/run`, {}); assert.equal(run.status, 200); assert.equal(run.body.ok, true); assert.equal(run.body.value, 1);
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
