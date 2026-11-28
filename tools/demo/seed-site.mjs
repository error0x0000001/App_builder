// Builds a real three-page marketing website (Home, Features, Pricing) in the Design app through the public API, then publishes it at /s/<slug>/.
// Usage: node tools/demo/seed-site.mjs [email] [password] [slug]   (API on http://localhost:4000)
import { randomUUID as id } from 'node:crypto';
const BASE = process.env.API ?? 'http://localhost:4000/api/v1';
const [email = 'demo.owner@example.com', password = 'Sup3rSecret-pass', slug = 'lumen'] = process.argv.slice(2);
let token; const jar = new Map();
async function call(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const l of res.headers.getSetCookie()) { const [p] = l.split(';'); const [n, ...v] = p.split('='); jar.set(n, v.join('=')); }
  const text = await res.text(); const json = text ? JSON.parse(text) : null; if (json?.accessToken) token = json.accessToken;
  if (res.status >= 400) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 400)}`);
  return json;
}
await call('POST', '/auth/login', { email, password });
const old = await call('GET', '/design/projects?q=Lumen');
for (const p of old.items ?? old.projects ?? []) if (p.title === 'Lumen website') { await call('DELETE', `/design/projects/${p.id}/publish`).catch(() => {}); await call('DELETE', `/design/projects/${p.id}`).catch(() => {}); }

// ---- a tiny builder: nodes become element.add operations ----
const ops = [];
const node = (kind, set, children = []) => ({ kind, set, children });
function emit(n, artboardId, parentId) {
  const eid = id(); ops.push({ op: 'element.add', id: eid, artboardId, ...(parentId ? { parentId } : {}), kind: n.kind, set: n.set });
  for (const c of n.children) emit(c, artboardId, eid);
}
const box = (set, children) => node('frame', { layout: 'column', widthMode: 'fill', heightMode: 'hug', fill: null, stroke: null, strokeWidth: 0, radius: 0, ...set }, children);
const txt = (text, set = {}) => node('text', { text, widthMode: 'fill', heightMode: 'hug', ...set });
const h1 = (t, o = {}) => txt(t, { tag: 'h1', fontSize: 64, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1.5, textAlign: 'center', responsive: { tablet: { fontSize: 48 }, mobile: { fontSize: 34 } }, ...o });
const h2 = (t, o = {}) => txt(t, { tag: 'h2', fontSize: 40, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.8, responsive: { mobile: { fontSize: 28 } }, ...o });
const h3 = (t, o = {}) => txt(t, { tag: 'h3', fontSize: 20, fontWeight: 600, ...o });
const p = (t, o = {}) => txt(t, { tag: 'p', fontSize: 18, lineHeight: 1.6, color: 'token:muted', ...o });
const btn = (t, href, o = {}) => node('button', { tag: 'a', text: t, href, widthMode: 'hug', heightMode: 'hug', padding: 24, radius: 10, fontSize: 16, fontWeight: 600, hoverFill: 'token:ink', ...o });
const ghost = (t, href) => btn(t, href, { fill: 'token:surface', color: 'token:ink', stroke: 'token:line', strokeWidth: 1, hoverFill: 'token:canvas' });
const section = (set, children) => box({ tag: 'section', padding: 96, gap: 32, alignItems: 'center', responsive: { tablet: { padding: 56 }, mobile: { padding: 24 } }, ...set }, children);
const inner = (set, children) => box({ maxWidth: 1120, gap: 24, alignItems: 'center', ...set }, children);

const nav = (active) => box({ tag: 'header', layout: 'row', alignItems: 'center', justify: 'between', padding: 20, fill: 'token:surface', stroke: 'token:line', strokeWidth: 1, name: 'Navigation', responsive: { mobile: { padding: 14 } } }, [
  txt('Lumen', { tag: 'a', href: '/', widthMode: 'hug', fontSize: 22, fontWeight: 800, color: 'token:brand' }),
  box({ tag: 'nav', layout: 'row', gap: 28, alignItems: 'center', widthMode: 'hug', name: 'Links', responsive: { mobile: { gap: 14 } } },
    [['Home', '/'], ['Features', '/features'], ['Pricing', '/pricing']].map(([t, h]) => txt(t, { tag: 'a', href: h, widthMode: 'hug', fontSize: 15, fontWeight: 500, color: t === active ? 'token:brand' : 'token:muted', hoverColor: 'token:ink' }))),
  btn('Start free', '/pricing', { responsive: { mobile: { hidden: true } }, padding: 16 }),
]);
const footer = () => box({ tag: 'footer', fill: 'token:ink', padding: 56, gap: 32, name: 'Footer', responsive: { mobile: { padding: 24 } } }, [
  box({ layout: 'row', wrap: true, justify: 'between', gap: 32, alignItems: 'start', maxWidth: 1120 }, [
    box({ widthMode: 'hug', gap: 8, maxWidth: 320 }, [txt('Lumen', { fontSize: 22, fontWeight: 800, color: '#ffffff' }), p('Calm project planning for teams that ship.', { color: '#98a2b3', fontSize: 15 })]),
    box({ widthMode: 'hug', gap: 10 }, [txt('Product', { fontSize: 14, fontWeight: 600, color: '#ffffff' }), ...[['Features', '/features'], ['Pricing', '/pricing']].map(([t, h]) => txt(t, { tag: 'a', href: h, fontSize: 15, color: '#98a2b3', hoverColor: '#ffffff', widthMode: 'hug' }))]),
  ]),
  txt('© 2026 Lumen Labs. All rights reserved.', { fontSize: 14, color: '#667085' }),
]);
const feature = (icon, title, body) => box({ padding: 28, gap: 12, fill: 'token:surface', stroke: 'token:line', strokeWidth: 1, radius: 16, shadow: 'sm', alignItems: 'start' }, [
  box({ widthMode: 'hug', padding: 10, radius: 12, fill: 'token:brand-soft', alignItems: 'center' }, [txt(icon, { widthMode: 'hug', fontSize: 22 })]), h3(title), p(body, { fontSize: 16 }),
]);
const stat = (n, l) => box({ gap: 4, alignItems: 'center' }, [txt(n, { fontSize: 44, fontWeight: 800, color: 'token:brand', textAlign: 'center', responsive: { mobile: { fontSize: 32 } } }), txt(l, { fontSize: 15, color: 'token:muted', textAlign: 'center' })]);
const plan = (name, price, blurb, items, hot) => box({ padding: 32, gap: 20, fill: hot ? 'token:ink' : 'token:surface', stroke: hot ? null : 'token:line', strokeWidth: hot ? 0 : 1, radius: 20, shadow: hot ? 'lg' : 'sm', alignItems: 'start' }, [
  txt(name, { tag: 'h3', fontSize: 18, fontWeight: 600, color: hot ? '#d6bbfb' : 'token:brand' }),
  box({ layout: 'row', gap: 6, alignItems: 'end', widthMode: 'hug' }, [txt(price, { widthMode: 'hug', fontSize: 48, fontWeight: 800, color: hot ? '#ffffff' : 'token:ink' }), txt(price === 'Custom' ? '' : '/ user / month', { widthMode: 'hug', fontSize: 14, color: '#98a2b3' })]),
  p(blurb, { fontSize: 15, color: hot ? '#d0d5dd' : 'token:muted' }),
  box({ gap: 10 }, items.map((t) => txt(`✓  ${t}`, { fontSize: 15, color: hot ? '#ffffff' : 'token:ink' }))),
  btn(hot ? 'Start free trial' : 'Choose plan', '/', hot ? { fill: 'token:brand', hoverFill: '#9e77ed' } : {}),
]);

// ---- pages ----
const home = [
  nav('Home'),
  section({ fill: 'token:brand-soft', fill2: '#ffffff', angle: 180, name: 'Hero', padding: 120, responsive: { tablet: { padding: 72 }, mobile: { padding: 28 } } }, [inner({ gap: 28, maxWidth: 860 }, [
    txt('New: timeline view is here', { widthMode: 'hug', fontSize: 14, fontWeight: 600, color: 'token:brand', padding: 8, fill: 'token:surface', radius: 999, stroke: 'token:brand-soft', strokeWidth: 1 }),
    h1('Plan work your team actually enjoys'),
    p('Lumen turns scattered tasks into one calm, shared plan — boards, timelines and docs that stay in sync, without the meetings about meetings.', { fontSize: 20, textAlign: 'center', maxWidth: 680, responsive: { mobile: { fontSize: 17 } } }),
    box({ layout: 'row', gap: 12, justify: 'center', wrap: true, alignItems: 'center' }, [btn('Start free', '/pricing'), ghost('See features', '/features')]),
  ])]),
  section({ padding: 56, name: 'Numbers' }, [inner({ layout: 'grid', columns: 3, gap: 32, responsive: { mobile: { columns: 1 } } }, [stat('12k+', 'teams planning with Lumen'), stat('4.9/5', 'average customer rating'), stat('38%', 'faster delivery in the first quarter')])]),
  section({ fill: 'token:canvas', name: 'Why Lumen' }, [inner({ gap: 48 }, [
    box({ gap: 12, alignItems: 'center', maxWidth: 680 }, [h2('Everything in one place', { textAlign: 'center' }), p('Stop switching between five tools. Lumen brings the whole plan together.', { textAlign: 'center' })]),
    box({ layout: 'grid', columns: 3, gap: 24, responsive: { tablet: { columns: 2 }, mobile: { columns: 1 } } }, [
      feature('📋', 'Boards that flex', 'Kanban, list and table views of the same work — switch without losing your place.'),
      feature('🗓️', 'Timelines', 'Drag dates, see dependencies, and spot the slipping milestone before it slips.'),
      feature('📝', 'Docs beside tasks', 'Write the brief next to the work it describes. Everything linked, nothing lost.'),
      feature('🔔', 'Quiet notifications', 'Only hear about what changed for you. Digest the rest once a day.'),
      feature('🔌', 'Integrations', 'Slack, GitHub, Google Calendar and 40 more, connected in two clicks.'),
      feature('🔒', 'Secure by default', 'Single sign-on, audit log and per-project permissions on every plan.'),
    ]),
  ])]),
  section({ fill: 'token:brand', fill2: '#53389e', angle: 135, name: 'Call to action', padding: 88 }, [inner({ gap: 20, maxWidth: 720 }, [
    h2('Ready for a calmer Monday?', { color: '#ffffff', textAlign: 'center' }),
    p('Start free for 14 days. No card, no setup call.', { color: '#e9d7fe', textAlign: 'center' }),
    btn('Start free', '/pricing', { fill: '#ffffff', color: 'token:brand', hoverFill: '#f4ebff' }),
  ])]),
  footer(),
];
const features = [
  nav('Features'),
  section({ fill: 'token:canvas', name: 'Intro' }, [inner({ gap: 20, maxWidth: 760 }, [h1('Built for the way teams really work', { fontSize: 52 }), p('Four ideas run through everything in Lumen.', { textAlign: 'center', fontSize: 20 })])]),
  ...[['Boards, lists and tables', 'One set of tasks, three ways to see it. Group by anything, filter once, share the view with a link.', '📋'], ['A timeline you can trust', 'Dependencies move dates for you. When something slips, the people affected hear about it automatically.', '🗓️'], ['Docs that live with the work', 'Specs, notes and decisions sit beside the tasks they created, with history and comments.', '📝']].map(([t, b, i], k) =>
    section({ padding: 72, name: t, fill: k % 2 ? 'token:canvas' : 'token:surface' }, [inner({ layout: 'grid', columns: 2, gap: 56, alignItems: 'center', responsive: { mobile: { columns: 1, gap: 24 } } }, [
      box({ gap: 16, alignItems: 'start' }, [txt(i, { widthMode: 'hug', fontSize: 36 }), h2(t, { fontSize: 34 }), p(b), btn('Try it free', '/pricing', { padding: 20 })]),
      box({ heightMode: 'fixed', h: 280, radius: 20, fill: 'token:brand-soft', fill2: '#d9d6fe', angle: 135, shadow: 'md', alignItems: 'center', justify: 'center', responsive: { mobile: { h: 180 } } }, [txt(i, { widthMode: 'hug', fontSize: 84 })]),
    ])])),
  section({ fill: 'token:ink', name: 'Quote' }, [inner({ maxWidth: 760, gap: 16 }, [txt('“We cut our status meetings in half in the first month. Lumen is the first planning tool the whole team opens on purpose.”', { tag: 'p', fontSize: 26, lineHeight: 1.4, color: '#ffffff', textAlign: 'center', fontWeight: 500, responsive: { mobile: { fontSize: 20 } } }), txt('Maya Chen — Head of Product, Fieldnote', { fontSize: 15, color: '#98a2b3', textAlign: 'center' })])]),
  footer(),
];
const pricing = [
  nav('Pricing'),
  section({ fill: 'token:canvas', name: 'Intro' }, [inner({ gap: 16, maxWidth: 720 }, [h1('Simple, honest pricing', { fontSize: 52 }), p('Start free. Upgrade when your team grows. Cancel any time.', { textAlign: 'center', fontSize: 20 })])]),
  section({ padding: 72, name: 'Plans', fill: 'token:canvas' }, [inner({ layout: 'grid', columns: 3, gap: 24, alignItems: 'stretch', responsive: { tablet: { columns: 1 }, mobile: { columns: 1 } } }, [
    plan('Starter', '$0', 'For small teams getting started.', ['Up to 5 people', 'Boards and lists', '1 GB of files'], false),
    plan('Team', '$9', 'For teams that plan together every week.', ['Unlimited people', 'Timelines and docs', 'Integrations', 'Priority support'], true),
    plan('Business', 'Custom', 'For organisations that need control.', ['Single sign-on', 'Audit log', 'Dedicated manager'], false),
  ])]),
  section({ name: 'FAQ' }, [inner({ maxWidth: 760, gap: 28, alignItems: 'start' }, [h2('Questions, answered', { fontSize: 32 }),
    ...[['Can I try Team before paying?', 'Yes — every account starts with 14 days of Team, no card needed.'], ['What happens if we grow?', 'You pay per active person, billed monthly. Add or remove people whenever.'], ['Do you offer discounts?', 'Non-profits and schools get 50% off. Write to us and we will set it up.']].map(([q, a]) => box({ gap: 6, alignItems: 'start' }, [h3(q), p(a, { fontSize: 16 })]))])]),
  footer(),
];

const project = (await call('POST', '/design/projects', { title: 'Lumen website', preset: 'website' })).project ?? null;
const pid = project?.id; if (!pid) throw new Error('no project id');
let d = await call('GET', `/design/projects/${pid}`);
const homePage = d.pages[0]; const homeAb = d.artboards[0];
const setupOps = [
  { op: 'page.set', id: homePage.id, set: { seoTitle: 'Lumen — calm project planning for teams', seoDescription: 'Boards, timelines and docs in one shared plan. Start free for 14 days.' } },
  { op: 'artboard.set', id: homeAb.id, set: { title: 'Home' } },
];
const pageOps = (name, slugName, title, desc, tree) => { const pg = id(); const ab = id(); ops.length = 0; tree.forEach((n) => emit(n, ab)); return { pg, ab, ops: [{ op: 'page.add', id: pg, name, slug: slugName, seoTitle: title, seoDescription: desc }, { op: 'artboard.add', id: ab, pageId: pg, title: name, layout: 'column', heightMode: 'hug', w: 1440, h: 900 }, ...ops.splice(0)] }; };
ops.length = 0; home.forEach((n) => emit(n, homeAb.id));
let rev = d.project.rev;
const send = async (batch) => { const r = await call('POST', `/design/projects/${pid}/ops`, { baseRev: rev, ops: batch }); rev = r.rev; };
await send([...setupOps, ...ops.splice(0)]);
for (const [name, s, t, ds, tree] of [['Features', 'features', 'Features — Lumen', 'Boards, timelines and docs that stay in sync.', features], ['Pricing', 'pricing', 'Pricing — Lumen', 'Start free, upgrade when your team grows.', pricing]]) {
  await send(pageOps(name, s, t, ds, tree).ops);
}
const out = await call('POST', `/design/projects/${pid}/publish`, { slug });
console.log('published', out.url, out.paths);
