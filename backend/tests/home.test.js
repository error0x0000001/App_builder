import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Client, PASSWORD, registerUser, startServer, uniqueEmail } from './helpers.js';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

const A = '/apps';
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
const page = async (c, home) => (await c.get(`${A}/pages/${home.routeId}`)).body;
const kinds = (p) => p.layout.rows.flatMap((r) => r.columns.flatMap((col) => col.blocks.map((b) => b.kind)));

describe('home dashboard (a Studio page the owner designs)', () => {
  it('is made on first visit from the one clean layout, once, and is not a launcher app', async () => {
    const c = await boss();
    const [a, b] = await Promise.all([c.get(`${A}/home`), c.get(`${A}/home`)]);
    assert.equal(a.status, 200);
    assert.equal(a.body.routeId, b.body.routeId, 'two racing first visits share one page');
    const p = await page(c, a.body);
    assert.deepEqual(kinds(p), ['home_hero', 'home_apps', 'home_recent'], 'one clean layout: banner, one Apps card, recent pages');
    assert.deepEqual((await c.get(A)).body.apps, [], 'the system app never shows up as a tile');
    assert.equal((await c.get(`${A}/admin/all`)).body.apps.length, 0);
  });

  it('is editable like any page and can’t be deleted', async () => {
    const c = await boss();
    const h = (await c.get(`${A}/home`)).body;
    const p = await page(c, h);
    assert.equal(kinds(p).filter((k) => k === 'home_apps').length, 1, 'apps are ONE section, not split into apps and tools');
    const apps = p.layout.rows[1].columns[0].blocks[0];
    assert.deepEqual([apps.settings.source, apps.settings.style, apps.settings.columns, apps.settings.filterable], ['both', 'grid', 6, true]);
    assert.equal((await c.post(`${A}/tabs/${p.tabId}/blocks`, { kind: 'markdown', settings: { content: 'Hi' } })).status, 201);
    assert.ok(kinds(await page(c, h)).includes('markdown'));
    assert.equal((await c.delete(`${A}/system-home`)).status, 409, 'the home app can’t be deleted');
    assert.equal((await c.put(`${A}/home/layout`, { layout: 'dashboard' })).status, 404, 'there is only one layout');
    const hero = p.layout.rows[0].columns[0].blocks[0];
    assert.deepEqual(Object.keys(hero.settings).sort(), ['showDate', 'subtitle', 'title'], 'no search button, no pictures: just the greeting');
  });

  it('everyone reads it, only admins change it', async () => {
    const c = await boss(); const m = await member(c);
    const h = (await m.get(`${A}/home`)).body;
    assert.ok(h.routeId);
    const tab = (await page(m, h)).tabId;
    assert.equal((await m.post(`${A}/tabs/${tab}/blocks`, { kind: 'markdown' })).status, 403, 'only admins edit the page');
    assert.equal('homeLayouts' in (await m.get(`${A}/meta`)).body, false);
    assert.ok((await m.get(`${A}/meta`)).body.blockKinds.find((k) => k.id === 'home_hero').home);
  });
});
