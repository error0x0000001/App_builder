// Builds "Northform", a dark, motion-heavy studio website (Home, Work, Studio) in the Design app and publishes it at /s/northform/.
// Everything uses the editor's own features: tokens, responsive overrides, entrance / hover / loop / parallax motion, a marquee strip, stagger.
// Usage: node tools/demo/seed-site-studio.mjs [email] [password] [slug]   (API on http://localhost:4000)
import { randomUUID as id } from 'node:crypto';
const BASE = process.env.API ?? 'http://localhost:4000/api/v1';
const [email = 'demo.owner@example.com', password = 'Sup3rSecret-pass', slug = 'northform'] = process.argv.slice(2);
let token; const jar = new Map();
async function call(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const l of res.headers.getSetCookie()) { const [p] = l.split(';'); const [n, ...v] = p.split('='); jar.set(n, v.join('=')); }
  const text = await res.text(); const json = text ? JSON.parse(text) : null; if (json?.accessToken) token = json.accessToken;
  if (res.status >= 400) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 500)}`);
  return json;
}
await call('POST', '/auth/login', { email, password });
const old = await call('GET', '/design/projects?q=Northform');
for (const p of old.items ?? old.projects ?? []) if (p.title === 'Northform website') { await call('DELETE', `/design/projects/${p.id}/publish`).catch(() => {}); await call('DELETE', `/design/projects/${p.id}`).catch(() => {}); }

// ---- builder ----
let ops = [];
const node = (kind, set, children = []) => ({ kind, set, children });
function emit(n, artboardId, parentId) { const eid = id(); ops.push({ op: 'element.add', id: eid, artboardId, ...(parentId ? { parentId } : {}), kind: n.kind, set: n.set }); for (const c of n.children) emit(c, artboardId, eid); }
const T = (c) => `token:${c}`;
const enter = (effect = 'up', o = {}) => ({ effect, on: 'scroll', duration: 900, delay: 0, easing: 'smooth', distance: 48, ...o });
const box = (set, children) => node('frame', { layout: 'column', widthMode: 'fill', heightMode: 'hug', fill: null, stroke: null, strokeWidth: 0, radius: 0, ...set }, children);
const txt = (text, set = {}) => node('text', { text, widthMode: 'fill', heightMode: 'hug', color: T('paper'), ...set });
const big = (text, size, o = {}) => txt(text, { fontFamily: 'display', fontWeight: 800, fontSize: size, lineHeight: 0.98, letterSpacing: -size / 28, responsive: { tablet: { fontSize: Math.round(size * 0.74) }, mobile: { fontSize: Math.round(size * 0.46) } }, ...o });
const h2 = (text, o = {}) => big(text, 64, { tag: 'h2', ...o });
const p = (text, o = {}) => txt(text, { tag: 'p', ...(o.maxWidth ? { widthMode: 'hug' } : {}), fontSize: 19, lineHeight: 1.6, color: T('mute'), responsive: { mobile: { fontSize: 16 } }, ...o });
const small = (text, o = {}) => txt(text, { fontSize: 13, fontWeight: 600, letterSpacing: 1.6, color: T('lime'), widthMode: 'hug', ...o });
const pill = (t, href, o = {}) => node('button', { tag: 'a', text: t, href, widthMode: 'hug', heightMode: 'hug', padding: 22, radius: 999, fontSize: 16, fontWeight: 700, fill: T('lime'), color: T('ink'), hoverFill: T('paper'), motion: { hover: { scale: 1.05, y: -2 } }, ...o });
const ghost = (t, href) => pill(t, href, { fill: null, color: T('paper'), stroke: T('line2'), strokeWidth: 1, hoverFill: T('card'), motion: { hover: { y: -2 } } });
const section = (set, children) => box({ tag: 'section', padding: 120, gap: 56, alignItems: 'center', responsive: { tablet: { padding: 72 }, mobile: { padding: 24, gap: 36 } }, ...set }, children);
const wrap = (set, children) => box({ maxWidth: 1240, gap: 40, ...set }, children);

const nav = (active) => box({ tag: 'header', layout: 'row', alignItems: 'center', justify: 'between', padding: 24, fill: T('ink'), name: 'Navigation', motion: { enter: enter('down', { on: 'load', duration: 700 }) }, responsive: { mobile: { padding: 16 } } }, [
  txt('NORTHFORM®', { tag: 'a', href: '/', widthMode: 'hug', fontSize: 22, fontWeight: 800, letterSpacing: 1, fontFamily: 'display' }),
  box({ tag: 'nav', layout: 'row', gap: 36, alignItems: 'center', widthMode: 'hug', responsive: { tablet: { gap: 20 }, mobile: { hidden: true } } },
    [['Work', '/work'], ['Studio', '/studio']].map(([t, h]) => txt(t, { tag: 'a', href: h, widthMode: 'hug', fontSize: 16, fontWeight: 600, color: t === active ? T('lime') : T('mute'), hoverColor: T('paper') }))),
  pill('Start a project', '/studio', { padding: 16, fontSize: 15 }),
]);
const footer = () => box({ tag: 'footer', fill: T('ink'), padding: 80, gap: 56, name: 'Footer', responsive: { mobile: { padding: 24 } } }, [
  box({ layout: 'row', wrap: true, justify: 'between', gap: 48, alignItems: 'start', maxWidth: 1240 }, [
    box({ widthMode: 'hug', gap: 12, maxWidth: 380 }, [txt('NORTHFORM®', { fontSize: 28, fontWeight: 800, fontFamily: 'display' }), p('An independent studio for brands, websites and motion. Oslo · Lisbon.', { fontSize: 16 })]),
    box({ layout: 'row', gap: 72, widthMode: 'hug', wrap: true, responsive: { mobile: { gap: 32 } } }, [
      box({ widthMode: 'hug', gap: 12 }, [small('PAGES'), ...[['Home', '/'], ['Work', '/work'], ['Studio', '/studio']].map(([t, h]) => txt(t, { tag: 'a', href: h, widthMode: 'hug', fontSize: 17, hoverColor: T('lime') }))]),
      box({ widthMode: 'hug', gap: 12 }, [small('SAY HELLO'), txt('hello@northform.studio', { widthMode: 'hug', fontSize: 17 }), txt('+47 22 00 00 00', { widthMode: 'hug', fontSize: 17, color: T('mute') })]),
    ]),
  ]),
  box({ maxWidth: 1240, layout: 'row', justify: 'between', wrap: true, gap: 12, stroke: T('line2'), strokeWidth: 0, padding: 0 }, [txt('© 2026 Northform Studio AS', { widthMode: 'hug', fontSize: 14, color: T('mute') }), txt('Made in the Quelli design editor', { widthMode: 'hug', fontSize: 14, color: T('mute') })]),
]);
const marquee = (items, bg, fg) => box({ layout: 'row', fill: bg, padding: 28, gap: 56, alignItems: 'center', name: 'Marquee', motion: { loop: { effect: 'marquee', duration: 38000 } }, responsive: { mobile: { padding: 18 } } },
  items.flatMap((t) => [txt(t, { widthMode: 'hug', fontFamily: 'display', fontWeight: 800, fontSize: 56, color: fg, letterSpacing: -1.5, responsive: { mobile: { fontSize: 30 } } }), txt('✦', { widthMode: 'hug', fontSize: 40, color: fg, responsive: { mobile: { fontSize: 24 } } })]));

const GRADS = [['violet', 'coral'], ['lime', 'violet'], ['coral', 'ink'], ['violet', 'lime'], ['ink', 'violet'], ['coral', 'lime']];
const project = (n, title, kind, [a, b], i, h = 440) => box({ href: '/work', heightMode: 'fixed', h, radius: 28, fill: T(a), fill2: T(b), angle: 140 + i * 25, padding: 32, justify: 'between', alignItems: 'start', clip: true, name: title,
  motion: { enter: enter('up', { delay: (i % 2) * 120 }), hover: { scale: 1.02, lift: true } }, responsive: { mobile: { h: 320, padding: 22 } } }, [
  txt(n, { widthMode: 'hug', fontFamily: 'display', fontWeight: 800, fontSize: 18, color: T('ink'), padding: 10, fill: T('paper'), radius: 999 }),
  box({ gap: 6 }, [txt(kind, { fontSize: 14, fontWeight: 700, letterSpacing: 1.6, color: T(a === 'lime' ? 'ink' : 'paper') }), txt(title, { tag: 'h3', fontFamily: 'display', fontWeight: 800, fontSize: 44, letterSpacing: -1.5, lineHeight: 1, color: T(a === 'lime' ? 'ink' : 'paper'), responsive: { mobile: { fontSize: 30 } } })]),
]);
const service = (n, title, body) => box({ layout: 'row', alignItems: 'center', gap: 32, padding: 36, stroke: T('line2'), strokeWidth: 0, fill: null, name: title, wrap: true,
  motion: { enter: enter('up'), hover: { y: 0 } }, hoverFill: T('card'), radius: 20, responsive: { mobile: { padding: 20, gap: 12, layout: 'column', alignItems: 'start' } } }, [
  txt(n, { widthMode: 'hug', fontFamily: 'display', fontWeight: 800, fontSize: 20, color: T('lime') }),
  big(title, 44, { widthMode: 'hug', tag: 'h3', responsive: { tablet: { fontSize: 34 }, mobile: { fontSize: 26 } } }),
  box({ gap: 0 }, [p(body, { fontSize: 17 })]),
]);
const stat = (v, l) => box({ gap: 8, alignItems: 'start', padding: 36, radius: 24, fill: T('card'), motion: { enter: enter('zoom'), hover: { y: -6 } } }, [big(v, 84, { color: T('lime'), responsive: { mobile: { fontSize: 52 } } }), txt(l, { fontSize: 17, color: T('mute') })]);
const step = (n, t, d, i) => box({ gap: 14, padding: 32, radius: 24, stroke: T('line2'), strokeWidth: 1, alignItems: 'start', motion: { enter: enter('up', { delay: i * 120 }), hover: { y: -6 } } }, [
  box({ widthMode: 'fixed', w: 44, heightMode: 'fixed', h: 44, radius: 999, fill: T('lime'), alignItems: 'center', justify: 'center' }, [txt(n, { widthMode: 'hug', fontWeight: 800, color: T('ink'), fontSize: 18 })]),
  txt(t, { tag: 'h3', fontFamily: 'display', fontWeight: 800, fontSize: 26 }), p(d, { fontSize: 16 }),
]);

// ---- pages ----
const home = [
  nav(''),
  section({ fill: T('ink'), fill2: '#1b1240', angle: 165, name: 'Hero', padding: 110, gap: 40, responsive: { tablet: { padding: 64 }, mobile: { padding: 24, gap: 28 } } }, [wrap({ layout: 'row', alignItems: 'center', justify: 'between', gap: 40, wrap: true, responsive: { tablet: { layout: 'column', alignItems: 'start', gap: 64 } } }, [
    box({ gap: 28, alignItems: 'start', maxWidth: 900, motion: { stagger: 140 } }, [
      small('INDEPENDENT DESIGN STUDIO — OSLO / LISBON', { motion: { enter: enter('fade', { on: 'load' }) } }),
      box({ gap: 0, motion: { stagger: 140 } }, [
        big('We design', 112, { motion: { enter: enter('rise', { on: 'load', duration: 1100 }) }, responsive: { tablet: { fontSize: 80 }, mobile: { fontSize: 46 } } }),
        big('brands people', 112, { color: T('lime'), motion: { enter: enter('rise', { on: 'load', duration: 1100 }) }, responsive: { tablet: { fontSize: 80 }, mobile: { fontSize: 46 } } }),
        big("can't scroll past.", 112, { motion: { enter: enter('rise', { on: 'load', duration: 1100 }) }, responsive: { tablet: { fontSize: 80 }, mobile: { fontSize: 46 } } }),
      ]),
      p('Identity, websites and motion for companies that would rather be remembered than liked. Small team, senior hands, no decks about decks.', { maxWidth: 560, motion: { enter: enter('up', { on: 'load', delay: 600 }) } }),
      box({ layout: 'row', gap: 12, wrap: true, widthMode: 'hug', motion: { enter: enter('up', { on: 'load', delay: 750 }) } }, [pill('See our work', '/work'), ghost('Meet the studio', '/studio')]),
    ]),
    box({ widthMode: 'fixed', w: 380, heightMode: 'fixed', h: 380, radius: 999, fill: T('violet'), fill2: T('lime'), angle: 135, name: 'Orb', motion: { loop: { effect: 'float', duration: 7000 }, parallax: 36, hover: { scale: 1.06 } }, responsive: { tablet: { w: 260, h: 260 }, mobile: { w: 200, h: 200 } } }, []),
  ])]),
  marquee(['BRAND IDENTITY', 'WEB DESIGN', 'MOTION', 'PACKAGING', 'ART DIRECTION', 'PRODUCT'], T('lime'), T('ink')),
  section({ fill: T('ink'), name: 'Selected work' }, [wrap({ gap: 56 }, [
    box({ layout: 'row', justify: 'between', alignItems: 'end', wrap: true, gap: 24 }, [h2('Selected work', { widthMode: 'hug', motion: { enter: enter('rise') } }), ghost('All projects →', '/work')]),
    box({ layout: 'grid', columns: 2, gap: 24, motion: { stagger: 100 }, responsive: { mobile: { columns: 1, gap: 16 } } }, [
      project('01', 'Fjordline', 'BRAND IDENTITY', GRADS[0], 0), project('02', 'Halo Audio', 'WEBSITE · MOTION', GRADS[1], 1),
      project('03', 'Arkitekt Studio', 'WEBSITE', GRADS[2], 2), project('04', 'Moss & Co.', 'PACKAGING', GRADS[3], 3),
    ]),
  ])]),
  section({ fill: T('ink'), name: 'Services', padding: 40, responsive: { mobile: { padding: 12 } } }, [wrap({ gap: 8 }, [
    service('01', 'Brand identity', 'Strategy, naming, logo systems and the guidelines people actually follow.'),
    service('02', 'Web design', 'Sites that load fast, move well and are easy for your team to keep fresh.'),
    service('03', 'Motion', 'Title sequences, product films and interface motion that carries the brand.'),
    service('04', 'Packaging', 'Shelf presence, unboxing and everything printed that makes it to a hand.'),
  ])]),
  section({ fill: T('ink'), name: 'Numbers', padding: 80 }, [wrap({ layout: 'grid', columns: 3, gap: 20, responsive: { tablet: { columns: 1 } } }, [stat('140+', 'projects shipped since 2014'), stat('27', 'awards, sites of the day and a few trophies'), stat('9 / 10', 'clients come back for a second project')])]),
  section({ fill: T('paper'), name: 'Process' }, [wrap({ gap: 48 }, [
    box({ gap: 16, maxWidth: 760 }, [small('HOW WE WORK', { color: T('violet') }), h2('Four steps. No surprises.', { color: T('ink'), motion: { enter: enter('rise') } })]),
    box({ layout: 'grid', columns: 4, gap: 20, responsive: { tablet: { columns: 2 }, mobile: { columns: 1 } } }, [
      step('1', 'Listen', 'A week of questions, workshops and uncomfortable honesty.', 0), step('2', 'Shape', 'Direction, narrative and a first look you can react to.', 1),
      step('3', 'Build', 'Design, motion and code in lockstep, shown weekly.', 2), step('4', 'Launch', 'Ship it, measure it, hand it over properly.', 3),
    ].map((n) => ({ ...n, children: n.children.map((c, i) => (i > 0 ? { ...c, set: { ...c.set, color: i === 1 ? T('ink') : T('mute') } } : c)), set: { ...n.set, stroke: T('line3') } }))),
  ])]),
  section({ fill: T('violet'), fill2: '#3b1fb8', angle: 150, name: 'Quote' }, [wrap({ maxWidth: 980, gap: 28, alignItems: 'start' }, [
    txt('“They didn’t give us a logo. They gave us a way of walking into a room.”', { tag: 'p', fontFamily: 'serif', fontSize: 58, lineHeight: 1.15, letterSpacing: -1, motion: { enter: enter('blur', { duration: 1200 }) }, responsive: { tablet: { fontSize: 42 }, mobile: { fontSize: 28 } } }),
    txt('Ingrid Solheim — CEO, Fjordline', { fontSize: 17, fontWeight: 600, color: T('paper') }),
  ])]),
  section({ fill: T('lime'), name: 'Call to action', padding: 140, gap: 40, responsive: { tablet: { padding: 80 }, mobile: { padding: 28 } } }, [wrap({ gap: 36, alignItems: 'center' }, [
    big("Let's make something unforgettable.", 128, { color: T('ink'), textAlign: 'center', motion: { enter: enter('rise', { duration: 1200 }) }, responsive: { tablet: { fontSize: 84 }, mobile: { fontSize: 42 } } }),
    pill('Start a project →', '/studio', { fill: T('ink'), color: T('lime'), hoverFill: T('violet'), padding: 28, fontSize: 20, motion: { loop: { effect: 'pulse', duration: 2600 }, hover: { scale: 1.08 } } }),
  ])]),
  footer(),
];
const work = [
  nav('Work'),
  section({ fill: T('ink'), padding: 100, gap: 32, name: 'Intro' }, [wrap({ gap: 24 }, [small('WORK 2019 — 2026', { motion: { enter: enter('fade', { on: 'load' }) } }), big('Things we made,\nand are proud of.', 120, { tag: 'h1', motion: { enter: enter('rise', { on: 'load', duration: 1100 }) }, responsive: { tablet: { fontSize: 84 }, mobile: { fontSize: 44 } } }), p('Identity, web and motion work for founders, cultural institutions and a few very patient banks.', { maxWidth: 620 })])]),
  marquee(['FJORDLINE', 'HALO AUDIO', 'ARKITEKT', 'MOSS & CO.', 'KVELD', 'PARALLEL'], T('violet'), T('paper')),
  section({ fill: T('ink'), name: 'Projects', padding: 80 }, [wrap({ gap: 24 }, [box({ layout: 'grid', columns: 3, gap: 24, motion: { stagger: 90 }, responsive: { tablet: { columns: 2 }, mobile: { columns: 1, gap: 16 } } },
    [['01', 'Fjordline', 'BRAND IDENTITY'], ['02', 'Halo Audio', 'WEBSITE · MOTION'], ['03', 'Arkitekt Studio', 'WEBSITE'], ['04', 'Moss & Co.', 'PACKAGING'], ['05', 'Kveld', 'ART DIRECTION'], ['06', 'Parallel', 'PRODUCT DESIGN']].map(([n, t, k], i) => project(n, t, k, GRADS[i], i, 400)))])]),
  footer(),
];
const studio = [
  nav('Studio'),
  section({ fill: T('ink'), padding: 100, name: 'About' }, [wrap({ gap: 32 }, [small('THE STUDIO'), big('Twelve people, one very long table.', 112, { tag: 'h1', motion: { enter: enter('rise', { on: 'load', duration: 1100 }) }, responsive: { tablet: { fontSize: 76 }, mobile: { fontSize: 40 } } }), p('Northform is an independent studio of designers, motion artists and engineers. We keep the team small so the people you meet in the pitch are the people who do the work.', { maxWidth: 700 })])]),
  section({ fill: T('ink'), name: 'Team', padding: 40, responsive: { mobile: { padding: 20 } } }, [wrap({ layout: 'grid', columns: 4, gap: 20, motion: { stagger: 90 }, responsive: { tablet: { columns: 2 }, mobile: { columns: 1 } } },
    [['Mari Haugen', 'Founder · Creative director', 'violet', 'coral'], ['Tomás Reis', 'Design lead · Lisbon', 'lime', 'violet'], ['Elin Berg', 'Motion director', 'coral', 'ink'], ['Jonas Aas', 'Head of engineering', 'violet', 'lime']].map(([n, r, a, b], i) =>
      box({ gap: 14, motion: { enter: enter('up', { delay: i * 100 }), hover: { y: -8, lift: true } }, padding: 0, radius: 24 }, [box({ heightMode: 'fixed', h: 300, radius: 24, fill: T(a), fill2: T(b), angle: 150 + i * 30, responsive: { mobile: { h: 220 } } }, []), txt(n, { tag: 'h3', fontFamily: 'display', fontWeight: 800, fontSize: 24 }), txt(r, { fontSize: 15, color: T('mute') })])))]),
  section({ fill: T('paper'), name: 'Values' }, [wrap({ gap: 48 }, [h2('What we believe', { color: T('ink'), motion: { enter: enter('rise') } }), box({ layout: 'grid', columns: 3, gap: 20, responsive: { tablet: { columns: 1 } } },
    [['Taste is a decision', 'Every pixel is argued for. If we cannot say why, it goes.'], ['Motion is meaning', 'Movement shows hierarchy, cause and care — never decoration.'], ['Small on purpose', 'A senior team, no layers, and a calendar that says no.']].map(([t, d], i) =>
      box({ gap: 12, padding: 32, radius: 24, fill: T('ink'), motion: { enter: enter('up', { delay: i * 120 }), hover: { y: -6, lift: true } } }, [txt(t, { tag: 'h3', fontFamily: 'display', fontWeight: 800, fontSize: 28 }), p(d, { fontSize: 16 })])))])]),
  section({ fill: T('lime'), name: 'Contact', padding: 120 }, [wrap({ gap: 28, alignItems: 'center' }, [small('NEW PROJECTS FOR 2027', { color: T('ink') }), big('hello@northform.studio', 96, { color: T('ink'), textAlign: 'center', tag: 'h2', motion: { enter: enter('rise', { duration: 1100 }) }, responsive: { tablet: { fontSize: 56 }, mobile: { fontSize: 26 } } }), p('Tell us what you are making, when it needs to exist, and what would make it great.', { color: T('ink'), textAlign: 'center', maxWidth: 560 })])]),
  footer(),
];

// ---- create ----
const project0 = (await call('POST', '/design/projects', { title: 'Northform website', preset: 'website' })).project;
const pid = project0.id; let d = await call('GET', `/design/projects/${pid}`); let rev = d.project.rev;
const send = async (batch) => { const r = await call('POST', `/design/projects/${pid}/ops`, { baseRev: rev, ops: batch }); rev = r.rev; };
const colors = { ink: '#0a0a0b', paper: '#f2efe8', lime: '#c8ff3d', violet: '#6f4cff', coral: '#ff5b3d', mute: '#8c8c96', line2: '#2a2a30', line3: '#d9d5ca', card: '#15151a' };
await send(Object.entries(colors).map(([key, value]) => ({ op: 'token.set', token: { key, label: key[0].toUpperCase() + key.slice(1), value } })));
const homeAb = d.artboards[0];
await send([{ op: 'page.set', id: d.pages[0].id, set: { seoTitle: 'Northform — a design studio for brands people remember', seoDescription: 'Independent design studio in Oslo and Lisbon: brand identity, web design and motion.' } }, { op: 'artboard.set', id: homeAb.id, set: { title: 'Home', fill: T('ink') } }]);
ops = []; home.forEach((n) => emit(n, homeAb.id)); await send(ops);
for (const [name, s, title, desc, tree] of [['Work', 'work', 'Work — Northform', 'Selected brand, web and motion projects.', work], ['Studio', 'studio', 'Studio — Northform', 'The team, what we believe and how to start a project.', studio]]) {
  const pg = id(); const ab = id(); ops = []; tree.forEach((n) => emit(n, ab));
  await send([{ op: 'page.add', id: pg, name, slug: s, seoTitle: title, seoDescription: desc }, { op: 'artboard.add', id: ab, pageId: pg, title: name, layout: 'column', heightMode: 'hug', w: 1440, h: 900, fill: T('ink') }, ...ops]);
}
const out = await call('POST', `/design/projects/${pid}/publish`, { slug });
console.log('published', out.url, out.paths);
