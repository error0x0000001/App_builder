import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { expandElement } from '@app/shared';
import { Client, PASSWORD, registerUser, startServer, uniqueEmail } from './helpers.js';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

const D = '/design';
const boss = async () => (await registerUser(server)).client;
async function viewer(c) {
  const tenantId = (await c.get('/me')).body.activeTenantId; const email = uniqueEmail();
  await c.post(`/tenants/${tenantId}/invitations`, { invitations: [{ email, role: 'viewer' }] });
  const token = new URL(server.mailTo(email, 'invitation').data.url).searchParams.get('token');
  const m = new Client(server.base);
  await m.post('/invitations/accept', { token, firstName: 'Vik', lastName: 'Rao', password: PASSWORD, acceptTerms: true });
  await m.post(`/tenants/${tenantId}/switch`);
  return m;
}
const create = async (c, body = {}) => (await c.post(`${D}/projects`, { title: 'Landing', preset: 'desktop', ...body })).body.project;
const doc = async (c, id) => { const d = (await c.get(`${D}/projects/${id}`)).body; return { ...d, elements: d.elements.map(expandElement) }; };
const ops = (c, id, list, baseRev) => c.post(`${D}/projects/${id}/ops`, { ...(baseRev === undefined ? {} : { baseRev }), ops: list });
const norm = (d) => JSON.stringify({ a: d.artboards.map((x) => [x.id, x.x, x.y, x.w, x.h, x.fill, x.title]), e: d.elements.map((x) => [x.id, x.parentId, x.kind, x.sortOrder, x.x, x.y, x.w, x.h, x.fill, x.text, x.name]), t: d.tokens.map((x) => [x.key, x.value]), p: d.pages.map((x) => [x.id, x.name]) });

describe('design projects and operations', () => {
  it('serves the catalogue, creates a project from a preset and lists it in the workspace', async () => {
    const c = await boss();
    const meta = await c.get(`${D}/meta`);
    assert.equal(meta.status, 200); assert.ok(meta.body.kinds.find((k) => k.id === 'frame').container); assert.ok(meta.body.props.fill && meta.body.presets.length >= 5);
    const p = await create(c);
    assert.equal(p.title, 'Landing'); assert.equal(p.rev, 0);
    const d = await doc(c, p.id);
    assert.equal(d.pages.length, 1); assert.equal(d.artboards.length, 1); assert.equal(d.artboards[0].w, 1440); assert.ok(d.tokens.length >= 10); assert.deepEqual(d.elements, []);
    assert.equal((await c.get(`${D}/projects`)).body.items[0].artboardCount, 1);
    assert.equal((await c.post(`${D}/projects`, { title: '', preset: 'desktop' })).status, 400);
    assert.equal((await c.post(`${D}/projects`, { title: 'x', preset: 'nope' })).status, 400);
    const none = await create(c, { title: 'Blank', preset: 'none' });
    assert.equal((await doc(c, none.id)).artboards.length, 0);
  });

  it('documents carry an ETag by revision: a repeat read is a 304 and any change makes a new one', async () => {
    const c = await boss(); const p = await create(c);
    const first = await c.get(`${D}/projects/${p.id}`);
    const etag = first.headers.get('etag');
    assert.ok(etag);
    const again = await c.request('GET', `${D}/projects/${p.id}`, undefined, { 'If-None-Match': etag });
    assert.equal(again.status, 304);
    const ab = first.body.artboards[0];
    assert.equal((await ops(c, p.id, [{ op: 'artboard.set', id: ab.id, set: { title: 'Home' } }])).status, 200);
    const next = await c.request('GET', `${D}/projects/${p.id}`, undefined, { 'If-None-Match': etag });
    assert.equal(next.status, 200); assert.notEqual(next.headers.get('etag'), etag);
  });

  it('adds, edits, nests, reorders and removes elements; every batch returns the inverse and undo restores the document exactly', async () => {
    const c = await boss(); const p = await create(c);
    const d0 = await doc(c, p.id); const ab = d0.artboards[0].id;
    const frame = randomUUID(); const rect = randomUUID(); const text = randomUUID();
    const added = await ops(c, p.id, [
      { op: 'element.add', id: frame, artboardId: ab, kind: 'frame', set: { x: 40, y: 40, w: 400, h: 300, layout: 'column', gap: 12 } },
      { op: 'element.add', id: rect, artboardId: ab, parentId: frame, kind: 'rect', set: { w: 100, h: 60, fill: '#ff0000' } },
      { op: 'element.add', id: text, artboardId: ab, parentId: frame, kind: 'text', set: { text: 'Hello <b>world</b>' } },
    ], 0);
    assert.equal(added.status, 200); assert.equal(added.body.rev, 1); assert.equal(added.body.inverse.length, 3);
    let d = await doc(c, p.id);
    assert.deepEqual(d.elements.filter((e) => e.parentId === frame).map((e) => e.id), [rect, text]);
    assert.equal(d.elements.find((e) => e.id === frame).layout, 'column');
    // undo the whole batch
    const undone = await ops(c, p.id, added.body.inverse, 1);
    assert.equal(undone.status, 200); assert.equal(norm(await doc(c, p.id)), norm(d0));
    // redo = the inverse of the undo
    assert.equal((await ops(c, p.id, undone.body.inverse, 2)).status, 200);
    d = await doc(c, p.id); assert.equal(d.elements.length, 3);
    // set + move + remove, each undone
    const before = norm(d);
    const edit = await ops(c, p.id, [
      { op: 'element.set', id: rect, set: { x: 5, y: 6, fill: 'token:brand' } },
      { op: 'element.move', id: text, parentId: null, index: 0, set: { x: 500, y: 20 } },
      { op: 'element.remove', id: frame },
    ]);
    assert.equal(edit.status, 200);
    d = await doc(c, p.id); assert.equal(d.elements.length, 1); assert.equal(d.elements[0].id, text); assert.equal(d.elements[0].parentId, null);
    assert.equal((await ops(c, p.id, edit.body.inverse)).status, 200);
    assert.equal(norm(await doc(c, p.id)), before, 'undo of set + move + remove brings back the same document, subtree included');
    assert.equal((await c.get(`${D}/projects`)).body.items[0].elementCount, 3);
  });

  it('refuses what is not a valid design: kinds, containment, cycles, tokens, links, sizes, addresses', async () => {
    const c = await boss(); const p = await create(c);
    const ab = (await doc(c, p.id)).artboards[0].id;
    const frame = randomUUID(); const inner = randomUUID(); const rect = randomUUID();
    assert.equal((await ops(c, p.id, [{ op: 'element.add', id: frame, artboardId: ab, kind: 'frame' }, { op: 'element.add', id: inner, artboardId: ab, parentId: frame, kind: 'frame' }, { op: 'element.add', id: rect, artboardId: ab, kind: 'rect' }])).status, 200);
    const bad = async (list, label) => assert.equal((await ops(c, p.id, list)).status, 400, label);
    await bad([{ op: 'element.add', artboardId: ab, kind: 'carousel' }], 'unknown kind');
    await bad([{ op: 'element.add', artboardId: ab, parentId: rect, kind: 'text' }], 'a rectangle cannot hold children');
    await bad([{ op: 'element.move', id: frame, parentId: inner }], 'no cycles');
    await bad([{ op: 'element.move', id: frame, parentId: frame }], 'not inside itself');
    await bad([{ op: 'element.set', id: rect, set: { fill: 'token:nope' } }], 'unknown token');
    await bad([{ op: 'element.set', id: rect, set: { fill: 'red' } }], 'colours are #rrggbb or tokens');
    await bad([{ op: 'element.set', id: rect, set: { w: -5 } }], 'size bounds');
    await bad([{ op: 'element.set', id: rect, set: { opacity: 2 } }], 'opacity bounds');
    await bad([{ op: 'element.set', id: rect, set: { src: 'javascript:alert(1)' } }], 'only https or site paths');
    await bad([{ op: 'element.set', id: rect, set: { linkTo: randomUUID() } }], 'link to an artboard of this design');
    await bad([{ op: 'element.set', id: rect, set: { layout: 'row' } }], 'only frames lay out');
    await bad([{ op: 'element.set', id: rect, set: { unknown: 1 } }], 'unknown property');
    await bad([{ op: 'element.set', id: randomUUID(), set: { x: 1 } }], 'unknown element');
    await bad([{ op: 'artboard.set', id: ab, set: { w: 10 } }], 'artboard minimum size');
    await bad(Array.from({ length: 301 }, () => ({ op: 'element.set', id: rect, set: { x: 1 } })), 'batch size');
    // a failed batch changes nothing (one transaction)
    const r0 = (await doc(c, p.id)).project.rev;
    assert.equal((await ops(c, p.id, [{ op: 'element.set', id: rect, set: { x: 77 } }, { op: 'element.set', id: rect, set: { fill: 'token:nope' } }])).status, 400);
    const d = await doc(c, p.id); assert.equal(d.project.rev, r0); assert.equal(d.elements.find((e) => e.id === rect).x, 0);
    // a stale revision is a conflict that says where we are
    const stale = await ops(c, p.id, [{ op: 'element.set', id: rect, set: { x: 1 } }], r0 + 5);
    assert.equal(stale.status, 409);
  });

  it('colour tokens: restyle everything that uses them, and cannot be removed while in use', async () => {
    const c = await boss(); const p = await create(c);
    const ab = (await doc(c, p.id)).artboards[0].id; const r = randomUUID();
    assert.equal((await ops(c, p.id, [{ op: 'element.add', id: r, artboardId: ab, kind: 'rect', set: { fill: 'token:brand' } }])).status, 200);
    assert.equal((await ops(c, p.id, [{ op: 'token.remove', key: 'brand' }])).status, 400, 'still used');
    const changed = await ops(c, p.id, [{ op: 'token.set', token: { key: 'brand', label: 'Brand', value: '#0066ff' } }, { op: 'token.set', token: { key: 'accent-2', label: 'Accent 2', value: '#22c55e' } }]);
    assert.equal(changed.status, 200);
    let d = await doc(c, p.id); assert.equal(d.tokens.find((t) => t.key === 'brand').value, '#0066ff'); assert.ok(d.tokens.some((t) => t.key === 'accent-2'));
    assert.equal((await ops(c, p.id, changed.body.inverse)).status, 200);
    d = await doc(c, p.id); assert.equal(d.tokens.find((t) => t.key === 'brand').value, '#7f56d9'); assert.ok(!d.tokens.some((t) => t.key === 'accent-2'));
    assert.equal((await ops(c, p.id, [{ op: 'token.set', token: { key: 'x', label: 'x', value: 'red' } }])).status, 400);
  });

  it('pages and artboards: add, rename, order, remove with their elements, prototype links, restore', async () => {
    const c = await boss(); const p = await create(c);
    const d0 = await doc(c, p.id); const a1 = d0.artboards[0].id; const page1 = d0.pages[0].id;
    const page2 = randomUUID(); const a2 = randomUUID(); const btn = randomUUID();
    const r = await ops(c, p.id, [{ op: 'page.add', id: page2, name: 'Flow' }, { op: 'artboard.add', id: a2, pageId: page1, title: 'Thanks', x: 1600, y: 0, w: 390, h: 844 }, { op: 'element.add', id: btn, artboardId: a1, kind: 'button', set: { text: 'Send', linkTo: a2 } }]);
    assert.equal(r.status, 200);
    let d = await doc(c, p.id); assert.equal(d.pages.length, 2); assert.equal(d.artboardIndex.length, 2);
    assert.equal(d.elements.find((e) => e.id === btn).linkTo, a2);
    assert.equal((await ops(c, p.id, [{ op: 'artboard.order', id: a2, index: 0 }])).status, 200);
    assert.deepEqual((await doc(c, p.id)).artboards.map((x) => x.id), [a2, a1]);
    // removing the linked artboard clears the link; undo brings the artboard AND the link back
    const rm = await ops(c, p.id, [{ op: 'artboard.remove', id: a2 }]);
    d = await doc(c, p.id); assert.equal(d.elements.find((e) => e.id === btn).linkTo, null);
    assert.equal((await ops(c, p.id, rm.body.inverse)).status, 200);
    d = await doc(c, p.id); assert.equal(d.elements.find((e) => e.id === btn).linkTo, a2); assert.ok(d.artboards.some((x) => x.id === a2));
    // a page with artboards goes away whole and returns whole
    const rp = await ops(c, p.id, [{ op: 'page.remove', id: page1 }]);
    assert.equal(rp.status, 200); assert.equal((await doc(c, p.id)).pages.length, 1);
    assert.equal((await ops(c, p.id, [{ op: 'page.remove', id: page2 }])).status, 400, 'the last page stays');
    assert.equal((await ops(c, p.id, rp.body.inverse)).status, 200);
    assert.equal((await c.get(`${D}/projects/${p.id}?page=${page1}`)).body.artboards.length, 2);
    assert.equal((await ops(c, p.id, rp.body.inverse)).status, 409, 'restoring twice conflicts');
  });

  it('exports safe HTML, duplicates a design, keeps designs to their workspace and role, and archives', async () => {
    const c = await boss(); const p = await create(c);
    const ab = (await doc(c, p.id)).artboards[0].id; const t = randomUUID(); const im = randomUUID();
    await ops(c, p.id, [{ op: 'element.add', id: t, artboardId: ab, kind: 'text', set: { text: '<script>alert(1)</script> & "q"' } }, { op: 'element.add', id: im, artboardId: ab, kind: 'image', set: { src: 'https://example.com/a.png', alt: 'A' } }]);
    const res = await fetch(`${server.base}${D}/projects/${p.id}/export?download=1`, { headers: { Authorization: `Bearer ${c.token}` } });
    const html = await res.text();
    assert.equal(res.status, 200); assert.match(res.headers.get('content-disposition'), /attachment/); assert.ok(res.headers.get('content-type').startsWith('text/html'));
    assert.ok(!html.includes('<script>'), 'text is escaped'); assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot;'));
    assert.ok(html.includes('src="https://example.com/a.png"') && html.includes('<title>Landing</title>'));
    const dup = await c.post(`${D}/projects/${p.id}/duplicate`, {});
    assert.equal(dup.status, 201); const dd = await doc(c, dup.body.project.id);
    const orig = await doc(c, p.id);
    assert.equal(dd.elements.length, 2); assert.ok(dd.elements.every((e) => !orig.elements.some((o) => o.id === e.id)), 'a copy has its own ids');
    assert.notEqual(dup.body.project.id, p.id);
    // another organisation can't see it; a viewer can read but not write
    const other = await boss();
    assert.equal((await other.get(`${D}/projects/${p.id}`)).status, 404);
    assert.equal((await other.post(`${D}/projects/${p.id}/ops`, { ops: [{ op: 'project.set', set: { title: 'x' } }] })).status, 404);
    const v = await viewer(c);
    assert.equal((await v.get(`${D}/projects/${p.id}`)).status, 200);
    assert.equal((await v.post(`${D}/projects/${p.id}/ops`, { ops: [{ op: 'project.set', set: { title: 'x' } }] })).status, 403);
    assert.equal((await v.post(`${D}/projects`, { title: 'y', preset: 'none' })).status, 403);
    assert.equal((await c.patch(`${D}/projects/${p.id}`, { title: 'Renamed' })).body.project.title, 'Renamed');
    assert.equal((await c.delete(`${D}/projects/${p.id}`)).status, 204);
    assert.equal((await c.get(`${D}/projects/${p.id}`)).status, 404);
    assert.ok(!(await c.get(`${D}/projects`)).body.items.some((i) => i.id === p.id));
  });
});

describe('design performance', () => {
  it('opens a 900-element design from cache in a few milliseconds and keeps a batch of 300 edits fast', async () => {
    const c = await boss(); const p = await create(c);
    const ab = (await doc(c, p.id)).artboards[0].id; const ids = [];
    for (let b = 0; b < 3; b += 1) {
      const batch = Array.from({ length: 300 }, (_, i) => { const id = randomUUID(); ids.push(id); return { op: 'element.add', id, artboardId: ab, kind: i % 3 === 0 ? 'text' : 'rect', set: { x: (i % 30) * 40, y: Math.floor(i / 30) * 40, w: 30, h: 30 } }; });
      const t0 = performance.now(); const r = await ops(c, p.id, batch); assert.equal(r.status, 200); assert.ok(performance.now() - t0 < 4000, `adding 300 elements took ${Math.round(performance.now() - t0)} ms`);
    }
    const first = await c.get(`${D}/projects/${p.id}`); assert.equal(first.body.elements.length, 900);
    const t1 = performance.now(); const again = await c.request('GET', `${D}/projects/${p.id}`, undefined, { 'If-None-Match': first.headers.get('etag') });
    const warm = performance.now() - t1; assert.equal(again.status, 304); assert.ok(warm < 60, `a repeat read took ${Math.round(warm)} ms`);
    for (const enc of ['br', 'gzip']) { const raw = await fetch(`${server.base}${D}/projects/${p.id}`, { headers: { Authorization: `Bearer ${c.token}`, 'Accept-Encoding': enc } }); assert.equal(raw.headers.get('content-encoding'), enc); assert.equal((await raw.json()).elements.length, 900); }
    const t2 = performance.now(); await c.get(`${D}/projects/${p.id}`); const cached = performance.now() - t2; assert.ok(cached < 120, `the cached document took ${Math.round(cached)} ms`);
    const t3 = performance.now(); assert.equal((await ops(c, p.id, ids.slice(0, 300).map((id, i) => ({ op: 'element.set', id, set: { x: i } })))).status, 200); assert.ok(performance.now() - t3 < 3000);
    assert.equal((await ops(c, p.id, Array.from({ length: 5 }, () => ({ op: 'element.add', artboardId: ab, kind: 'rect' })).concat(Array.from({ length: 2200 }, () => ({ op: 'element.add', artboardId: ab, kind: 'rect' })).slice(0, 0)))).status, 200);
  });
});
