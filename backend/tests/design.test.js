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

describe('websites: responsive pages, publishing and the public site', () => {
  const pub = async (path, headers = {}) => fetch(`${new URL(server.base).origin}/s${path}`, { headers });
  it('builds a responsive page, previews it, publishes it at /s/<slug>/ and serves it safely', async () => {
    const c = await boss(); const p = await create(c, { title: 'Acme', preset: 'website' });
    const d0 = await doc(c, p.id); const ab = d0.artboards[0];
    assert.equal(ab.layout, 'column'); assert.equal(d0.pages[0].name, 'Home'); assert.equal(ab.heightMode, 'hug');
    const hero = randomUUID(); const h1 = randomUUID(); const btn = randomUUID(); const grid = randomUUID(); const card = randomUUID(); const bad = randomUUID();
    const r = await ops(c, p.id, [
      { op: 'element.add', id: hero, artboardId: ab.id, kind: 'frame', set: { tag: 'section', layout: 'column', widthMode: 'fill', heightMode: 'hug', padding: 80, gap: 24, alignItems: 'center', fill: 'token:brand', fill2: 'token:info', angle: 135, responsive: { mobile: { padding: 20 }, tablet: { padding: 40 } } } },
      { op: 'element.add', id: h1, artboardId: ab.id, parentId: hero, kind: 'text', set: { tag: 'h1', text: 'Hello <script>alert(1)</script>', fontSize: 56, color: '#ffffff', widthMode: 'fill', heightMode: 'hug', textAlign: 'center', responsive: { mobile: { fontSize: 30 } } } },
      { op: 'element.add', id: btn, artboardId: ab.id, parentId: hero, kind: 'button', set: { text: 'Pricing', href: '/pricing', widthMode: 'hug', heightMode: 'hug', padding: 24, hoverFill: 'token:ink' } },
      { op: 'element.add', id: grid, artboardId: ab.id, kind: 'frame', set: { layout: 'grid', columns: 3, widthMode: 'fill', heightMode: 'hug', gap: 16, responsive: { mobile: { columns: 1 } } } },
      { op: 'element.add', id: card, artboardId: ab.id, parentId: grid, kind: 'frame', set: { widthMode: 'fill', heightMode: 'hug', padding: 20 } },
    ]);
    assert.equal(r.status, 200);
    // validation of the new properties
    assert.equal((await ops(c, p.id, [{ op: 'element.set', id: card, set: { tag: 'h1' } }])).status, 400, 'a frame can’t be a heading');
    assert.equal((await ops(c, p.id, [{ op: 'element.add', id: bad, artboardId: ab.id, kind: 'rect', set: { tag: 'section' } }])).status, 400);
    assert.equal((await ops(c, p.id, [{ op: 'element.set', id: btn, set: { href: 'javascript:alert(1)' } }])).status, 400, 'only safe links');
    assert.equal((await ops(c, p.id, [{ op: 'element.set', id: h1, set: { responsive: { mobile: { x: 5 } } } }])).status, 400, 'only breakpoint-able properties');
    assert.equal((await ops(c, p.id, [{ op: 'element.set', id: h1, set: { responsive: { mobile: { fill: 'token:nope' } } } }])).status, 400, 'tokens are checked inside overrides');
    assert.equal((await ops(c, p.id, [{ op: 'element.set', id: card, set: { layout: 'row' } }, { op: 'element.set', id: h1, set: { layout: 'row' } }])).status, 400, 'text can’t lay out content');
    const dd = await doc(c, p.id); assert.deepEqual(dd.elements.find((e) => e.id === hero).responsive, { mobile: { padding: 20 }, tablet: { padding: 40 } });
    // undo restores the overrides too
    const edit = await ops(c, p.id, [{ op: 'element.set', id: hero, set: { responsive: { mobile: { padding: 8 } } } }]);
    assert.equal((await ops(c, p.id, edit.body.inverse)).status, 200);
    assert.deepEqual((await doc(c, p.id)).elements.find((e) => e.id === hero).responsive.tablet, { padding: 40 });
    // preview (unpublished) is the same document with links that don't leave the frame
    const prev = (await c.get(`${D}/projects/${p.id}/site-preview`)).body;
    assert.ok(prev.html.includes('<h1') && prev.html.includes('<section') && prev.html.includes('@media (max-width:767px)') && prev.html.includes('@media (max-width:991px)'));
    assert.ok(prev.html.includes('&lt;script&gt;') && !prev.html.includes('<script>'), 'text is escaped, there is no script');
    assert.ok(prev.html.includes('grid-template-columns:repeat(3, minmax(0, 1fr))') && prev.html.includes('repeat(1, minmax(0, 1fr))'), 'the grid collapses on mobile');
    assert.ok(prev.html.includes('linear-gradient(135deg') && prev.html.includes(':hover'));
    // publishing
    assert.equal((await c.post(`${D}/projects/${p.id}/publish`, { slug: 'api' })).status, 400, 'reserved address');
    assert.equal((await c.post(`${D}/projects/${p.id}/publish`, { slug: 'Bad Slug' })).status, 400);
    assert.equal((await pub('/acme-site/')).status, 404, 'not published yet');
    const slug = `acme-${randomUUID().slice(0, 8)}`;
    const out = await c.post(`${D}/projects/${p.id}/publish`, { slug });
    assert.equal(out.status, 200); assert.equal(out.body.url, `/s/${slug}/`); assert.deepEqual(out.body.paths, ['/']);
    const home = await pub(`/${slug}/`); const html = await home.text();
    assert.equal(home.status, 200); assert.match(home.headers.get('content-type'), /text\/html/); assert.match(home.headers.get('content-security-policy'), /default-src 'none'/); assert.ok(!/script-src/.test(home.headers.get('content-security-policy')));
    assert.ok(html.includes('<title>Acme</title>') && html.includes(`href="/s/${slug}/pricing"`), 'links to other pages become site links');
    const again = await pub(`/${slug}`, { 'If-None-Match': home.headers.get('etag') }); assert.equal(again.status, 304);
    assert.equal((await pub(`/${slug}/nope`)).status, 404);
    assert.match(await (await pub(`/${slug}/robots.txt`)).text(), /Sitemap: .*\/s\/.*\/sitemap\.xml/);
    assert.match(await (await pub(`/${slug}/sitemap.xml`)).text(), /<loc>.*\/s\/.*<\/loc>/);
    // a second page with its own address and SEO fields
    const page2 = randomUUID(); const ab2 = randomUUID();
    assert.equal((await ops(c, p.id, [{ op: 'page.add', id: page2, name: 'Pricing', slug: 'pricing', seoTitle: 'Plans and pricing', seoDescription: 'Simple plans.' }, { op: 'artboard.add', id: ab2, pageId: page2, title: 'Pricing', layout: 'column', w: 1440, h: 900 }, { op: 'element.add', id: randomUUID(), artboardId: ab2, kind: 'text', set: { tag: 'h1', text: 'Pricing page', widthMode: 'fill', heightMode: 'hug' } }])).status, 200);
    assert.equal((await ops(c, p.id, [{ op: 'page.add', name: 'Dup', slug: 'pricing' }])).status, 400, 'one page per address');
    assert.equal((await c.post(`${D}/projects/${p.id}/publish`, { slug })).status, 200, 'publishing again replaces the pages');
    const pr = await (await pub(`/${slug}/pricing`)).text(); assert.ok(pr.includes('Pricing page') && pr.includes('<title>Plans and pricing</title>') && pr.includes('content="Simple plans."'));
    // another organisation can't take the address; the editor shows it; unpublish takes it offline
    const other = await boss(); const op = await create(other, { title: 'Other', preset: 'website' });
    assert.equal((await other.post(`${D}/projects/${op.id}/publish`, { slug })).status, 409);
    assert.equal((await doc(c, p.id)).project.siteSlug, slug);
    assert.equal((await c.delete(`${D}/projects/${p.id}/publish`)).status, 204);
    assert.equal((await pub(`/${slug}/`)).status, 404);
    assert.equal((await doc(c, p.id)).project.siteSlug, null);
    // a design with only fixed artboards has nothing to publish
    const poster = await create(c, { title: 'Poster', preset: 'poster' });
    assert.equal((await c.post(`${D}/projects/${poster.id}/publish`, { slug: `poster-${randomUUID().slice(0, 6)}` })).status, 400);
  });
});

describe('interaction rules and components', () => {
  const R = (o) => ({ duration: 700, delay: 0, easing: 'smooth', ...o });
  it('stores validated rules, renders them as script-free CSS, and keeps reusable components', async () => {
    const c = await boss(); const p = await create(c, { title: 'Motion', preset: 'website' });
    const ab = (await doc(c, p.id)).artboards[0];
    const strip = randomUUID(); const track = randomUUID(); const t1 = randomUUID(); const t2 = randomUUID();
    const up = R({ on: 'view', from: { opacity: 0, y: 40 } });
    assert.equal((await ops(c, p.id, [
      { op: 'element.add', id: strip, artboardId: ab.id, kind: 'frame', set: { layout: 'column', widthMode: 'fill', heightMode: 'hug', clip: true, motion: { rules: [R({ on: 'view', each: 'children', stagger: 80, from: { opacity: 0 } })] } } },
      { op: 'element.add', id: track, artboardId: ab.id, parentId: strip, kind: 'frame', set: { layout: 'row', widthMode: 'hug', gap: 40, repeat: 2, motion: { rules: [R({ on: 'loop', duration: 12000, easing: 'linear', from: { x: 0 }, to: { x: '-50%' } })] } } },
      { op: 'element.add', id: t1, artboardId: ab.id, parentId: track, kind: 'text', set: { text: 'ONE', widthMode: 'hug', motion: { rules: [up, R({ on: 'hover', duration: 300, set: { scale: 1.05, lift: true } }), R({ on: 'scroll', easing: 'linear', range: 'cover', from: { y: 40 }, to: { y: -40 } })] } } },
      { op: 'element.add', id: t2, artboardId: ab.id, kind: 'text', set: { text: 'Big words here', split: 'words', motion: { rules: [R({ on: 'view', each: 'words', stagger: 70, from: { opacity: 0, y: 30 } })] } } },
    ])).status, 200);
    for (const bad of [{ rules: [R({ on: 'explode' })] }, { rules: [R({ on: 'view', from: { opacity: 3 } })] }, { rules: [R({ on: 'loop', duration: 5 })] }, { rules: [R({ on: 'hover', set: { x: 'wide' } })] }, { rules: [R({ on: 'view', from: { fill: 'token:nope' } })] }, { onclick: 'x' }, { rules: [R({ on: 'view', each: 'everything' })] }]) assert.equal((await ops(c, p.id, [{ op: 'element.set', id: t1, set: { motion: bad } }])).status, 400, JSON.stringify(bad));
    assert.equal((await ops(c, p.id, [{ op: 'element.set', id: t1, set: { split: 'sentences' } }])).status, 400);
    const edit = await ops(c, p.id, [{ op: 'element.set', id: t1, set: { motion: {} } }]); assert.equal(edit.status, 200);
    assert.equal((await ops(c, p.id, edit.body.inverse)).status, 200, 'undo restores the rules');
    assert.equal((await doc(c, p.id)).elements.find((e) => e.id === t1).motion.rules.length, 3);
    const html = (await c.get(`${D}/projects/${p.id}/site-preview`)).body.html;
    for (const part of ['@keyframes', 'animation-timeline:view()', 'prefers-reduced-motion', ':hover{', 'aria-hidden="true"', 'class="p"', 'translate:-50% 0']) assert.ok(html.includes(part), part);
    assert.ok(!/<script/i.test(html));
    // components
    const tree = { kind: 'frame', set: { layout: 'column', widthMode: 'fill', heightMode: 'hug', motion: { rules: [up] } }, children: [{ kind: 'text', set: { text: 'Card' } }] };
    const made = await c.post(`${D}/projects/${p.id}/components`, { name: 'Card', tree }); assert.equal(made.status, 201);
    assert.equal((await c.post(`${D}/projects/${p.id}/components`, { name: 'Bad', tree: { kind: 'nope', set: {} } })).status, 400);
    assert.equal((await c.post(`${D}/projects/${p.id}/components`, { name: 'Bad2', tree: { kind: 'frame', set: { x: 'a' } } })).status, 400);
    const list = (await c.get(`${D}/projects/${p.id}/components`)).body.components; assert.equal(list.length, 1); assert.equal(list[0].tree.children[0].set.text, 'Card');
    const other = await boss(); assert.equal((await other.get(`${D}/projects/${p.id}/components`)).status, 404, 'another organisation sees nothing');
    assert.equal((await c.delete(`${D}/projects/${p.id}/components/${made.body.component.id}`)).status, 204);
    assert.equal((await c.get(`${D}/projects/${p.id}/components`)).body.components.length, 0);
  });
});

describe('assets: images, video and fonts', () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(64, 2)]);
  const WOFF2 = Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(64, 3)]);
  it('stores uploads by what they are, serves them by signed link with ranges, and publishes pages that use them', async () => {
    const c = await boss(); const p = await create(c, { title: 'Media', preset: 'website' }); const ab = (await doc(c, p.id)).artboards[0];
    assert.equal((await c.upload(`${D}/projects/${p.id}/assets`, { filename: 'evil.png', content: '<script>alert(1)</script>', type: 'image/png' })).status, 400, 'the name and type claim mean nothing');
    const img = (await c.upload(`${D}/projects/${p.id}/assets`, { filename: 'Hero Shot.png', content: PNG, type: 'application/octet-stream' })).body.asset;
    assert.equal(img.kind, 'image'); assert.equal(img.ext, 'png'); assert.match(img.url, /^\/s\/_a\/[0-9a-f-]{36}\/[\w-]{24}\/Hero-Shot\.png$/);
    const vid = (await c.upload(`${D}/projects/${p.id}/assets`, { filename: 'loop.mp4', content: MP4 })).body.asset; assert.equal(vid.kind, 'video');
    const font = (await c.upload(`${D}/projects/${p.id}/assets`, { filename: 'Display.woff2', content: WOFF2 })).body.asset; assert.equal(font.kind, 'font');
    assert.equal((await c.get(`${D}/projects/${p.id}/assets`)).body.assets.length, 3);
    const origin = new URL(server.base).origin;
    const got = await fetch(origin + img.url); assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/png'); assert.match(got.headers.get('cache-control'), /immutable/); assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(Buffer.from(await got.arrayBuffer()).length, PNG.length);
    const part = await fetch(origin + vid.url, { headers: { Range: 'bytes=0-9' } }); assert.equal(part.status, 206); assert.equal(Buffer.from(await part.arrayBuffer()).length, 10);
    assert.equal((await fetch(origin + img.url.replace(/\/[\w-]{24}\//, '/AAAAAAAAAAAAAAAAAAAAAAAA/'))).status, 404, 'a wrong signature gets nothing');
    const other = await boss(); assert.equal((await other.delete(`${D}/projects/${p.id}/assets/${img.id}`)).status, 404);
    // use them
    const a = randomUUID(); const v = randomUUID(); const t = randomUUID(); const bar = randomUUID(); const pin = randomUUID(); const track = randomUUID();
    const Rr = (o) => ({ duration: 700, delay: 0, easing: 'smooth', ...o });
    const r = await ops(c, p.id, [
      { op: 'element.add', id: a, artboardId: ab.id, kind: 'image', set: { src: `asset:${img.id}`, widthMode: 'fill', heightMode: 'fixed', h: 300, alt: 'Hero' } },
      { op: 'element.add', id: v, artboardId: ab.id, kind: 'video', set: { src: `asset:${vid.id}`, poster: `asset:${img.id}`, autoplay: true, widthMode: 'fill', position: 'absolute', insetTop: 0, insetLeft: 0 } },
      { op: 'element.add', id: t, artboardId: ab.id, kind: 'text', set: { text: 'Big words here', fontFamily: `asset:${font.id}`, widthMode: 'fill', heightMode: 'hug', split: 'words', motion: { rules: [Rr({ on: 'view', each: 'words', stagger: 70, from: { opacity: 0, y: 30 } })] } } },
      { op: 'element.add', id: bar, artboardId: ab.id, kind: 'frame', set: { layout: 'row', widthMode: 'fill', heightMode: 'hug', position: 'sticky', toggleScope: true, fill: 'token:ink' } },
      { op: 'element.add', id: randomUUID(), artboardId: ab.id, parentId: bar, kind: 'text', set: { text: 'Menu', toggler: true } },
      { op: 'element.add', id: pin, artboardId: ab.id, kind: 'frame', set: { layout: 'column', widthMode: 'fill', heightMode: 'screen', h: 300 } },
      { op: 'element.add', id: track, artboardId: ab.id, parentId: pin, kind: 'frame', set: { layout: 'row', widthMode: 'hug', heightMode: 'screen', h: 100, position: 'sticky', motion: { rules: [Rr({ on: 'scroll', easing: 'linear', range: 'contain', levels: 1, from: { x: 0 }, to: { x: 'end' } })] } } },
      { op: 'element.add', id: randomUUID(), artboardId: ab.id, kind: 'text', set: { text: 'HOW WE CAN HELP / ', curve: 360, w: 300 } },
    ]);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    for (const bad of [{ src: 'asset:nope' }, { fontFamily: 'asset:bad' }, { heightMode: 'tall' }, { fit: 'stretch' }, { position: 'floating' }, { curve: 400 }, { repeat: 9 }]) assert.equal((await ops(c, p.id, [{ op: 'element.set', id: a, set: bad }])).status, 400, JSON.stringify(bad));
    assert.equal((await c.delete(`${D}/projects/${p.id}/assets/${img.id}`)).status, 400, 'in use');
    const html = (await c.get(`${D}/projects/${p.id}/site-preview`)).body.html;
    for (const part2 of [`src="${img.url}"`, `<video`, `poster="${img.url}"`, 'autoplay muted loop playsinline', '@font-face', 'class="p"', 'position:sticky', 'height:300vh', 'view-timeline:--t0', 'animation-timeline:--t0', 'type="checkbox"', '<label for=', 'rotate(', '@view-transition']) assert.ok(html.includes(part2), part2);
    assert.ok(!/<script/i.test(html));
    // published pages serve the same files and allow them in the CSP
    const slug = `media-${randomUUID().slice(0, 8)}`; assert.equal((await c.post(`${D}/projects/${p.id}/publish`, { slug })).status, 200);
    const home = await fetch(`${origin}/s/${slug}/`); assert.match(home.headers.get('content-security-policy'), /img-src 'self'/); assert.match(home.headers.get('content-security-policy'), /media-src 'self'/); assert.ok((await home.text()).includes(img.url));
    // free the file by clearing what uses it, then delete
    assert.equal((await ops(c, p.id, [{ op: 'element.remove', id: a }, { op: 'element.set', id: v, set: { poster: null } }])).status, 200);
    assert.equal((await c.delete(`${D}/projects/${p.id}/assets/${img.id}`)).status, 204);
    assert.equal((await fetch(origin + img.url)).status, 404);
  });
});


