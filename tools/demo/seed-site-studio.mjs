// Builds "Northform", a dark, motion-heavy studio website (Home, Work, Studio) in the Design app and publishes it at /s/northform/.
// Everything uses the editor's own features: tokens, responsive overrides, entrance / hover / loop / parallax motion, a marquee strip, stagger.
// Media is generated with ffmpeg (moving gradient video, grainy gradient pictures) and the fonts come from the system, then uploaded as the design's own files.
// Usage: node tools/demo/seed-site-studio.mjs [email] [password] [slug]   (API on http://localhost:4000; needs ffmpeg)
import { randomUUID as id } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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
async function uploadFile(pid, file, name) {
  const form = new FormData(); form.append('file', new Blob([readFileSync(file)]), name);
  const res = await fetch(`${BASE}/design/projects/${pid}/assets`, { method: 'POST', body: form, headers: { Authorization: `Bearer ${token}`, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  const text = await res.text(); if (res.status >= 400) throw new Error(`upload ${name} → ${res.status} ${text.slice(0, 300)}`); return JSON.parse(text).asset.id;
}
const media = path.join(tmpdir(), 'northform-media'); mkdirSync(media, { recursive: true });
const ff = (args) => { const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' }); if (r.status !== 0) throw new Error('ffmpeg failed — install ffmpeg to build the media'); };
const PALETTES = [['0x6f4cff', '0xff5b3d', '0x0a0a0b'], ['0xc8ff3d', '0x6f4cff', '0x0a0a0b'], ['0xff5b3d', '0x1a1033', '0x0a0a0b'], ['0x6f4cff', '0xc8ff3d', '0x0a0a0b'], ['0xff5b3d', '0xc8ff3d', '0x0a0a0b'], ['0x1a1033', '0x6f4cff', '0xff5b3d']];
if (!existsSync(path.join(media, 'loop.mp4'))) ff(['-f', 'lavfi', '-i', 'gradients=s=480x270:d=8:r=30:speed=0.02:nb_colors=5:c0=0x6f4cff:c1=0x0a0a0b:c2=0xff5b3d:c3=0x0a0a0b:c4=0xc8ff3d:seed=11:type=spiral', '-vf', 'gblur=sigma=26:steps=2,scale=1280:720:flags=bicubic,eq=contrast=1.12:saturation=1.15:brightness=-0.08,noise=alls=7:allf=t,vignette=PI/5,format=yuv420p', '-c:v', 'libx264', '-crf', '30', '-preset', 'veryfast', '-movflags', '+faststart', '-an', path.join(media, 'loop.mp4')]);
PALETTES.forEach(([a, b, c], i) => { const f = path.join(media, `work-${i + 1}.jpg`); if (!existsSync(f)) ff(['-f', 'lavfi', '-i', `gradients=s=400x280:d=1:r=1:nb_colors=3:c0=${a}:c1=${b}:c2=${c}:seed=${i * 5 + 3}:type=${['spiral', 'linear', 'radial', 'circular', 'spiral', 'linear'][i]}:speed=0.00001`, '-frames:v', '1', '-vf', 'gblur=sigma=14:steps=2,scale=1400:980:flags=bicubic,eq=contrast=1.1:saturation=1.1,noise=alls=9:allf=t,vignette=PI/6', '-q:v', '3', f]); });
const old = await call('GET', '/design/projects?q=Northform');
for (const p of old.items ?? old.projects ?? []) if (p.title === 'Northform website') { await call('DELETE', `/design/projects/${p.id}/publish`).catch(() => {}); await call('DELETE', `/design/projects/${p.id}`).catch(() => {}); }

// ---- the project and its files (images and fonts are referenced as asset:<id>) ----
const project0 = (await call('POST', '/design/projects', { title: 'Northform website', preset: 'website' })).project;
const pid = project0.id;
const A = {
  video: await uploadFile(pid, path.join(media, 'loop.mp4'), 'hero-loop.mp4'),
  work: [], display: await uploadFile(pid, '/usr/share/fonts/opentype/inter/InterDisplay-Black.otf', 'Inter Display Black.otf'),
  serif: await uploadFile(pid, '/usr/share/fonts/truetype/crosextra/Caladea-Italic.ttf', 'Caladea Italic.ttf'),
};
for (let i = 1; i <= 6; i++) A.work.push(await uploadFile(pid, path.join(media, `work-${i}.jpg`), `work-${i}.jpg`));
const DISPLAY = `asset:${A.display}`; const SERIF = `asset:${A.serif}`; const img = (i) => `asset:${A.work[i % 6]}`;

// ---- builder ----
let ops = [];
const node = (kind, set, children = []) => ({ kind, set, children });
function emit(n, artboardId, parentId) { const eid = id(); ops.push({ op: 'element.add', id: eid, artboardId, ...(parentId ? { parentId } : {}), kind: n.kind, set: n.set }); for (const c of n.children) emit(c, artboardId, eid); }
const T = (c) => `token:${c}`;
const enter = (effect = 'up', o = {}) => ({ effect, on: 'scroll', duration: 900, delay: 0, easing: 'smooth', distance: 48, ...o });
const box = (set, children) => node('frame', { layout: 'column', widthMode: 'fill', heightMode: 'hug', fill: null, stroke: null, strokeWidth: 0, radius: 0, ...set }, children);
const txt = (text, set = {}) => node('text', { text, widthMode: 'fill', heightMode: 'hug', color: T('paper'), ...set });
const track = (size) => Math.round((-size / 28) * 10) / 10;
const big = (text, size, o = {}) => { const r = o.responsive ?? { tablet: { fontSize: Math.round(size * 0.74) }, mobile: { fontSize: Math.round(size * 0.46) } }; const fixed = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, ...(v.fontSize ? { letterSpacing: track(v.fontSize) } : {}) }]));
  return txt(text, { fontFamily: DISPLAY, fontWeight: 900, fontSize: size, lineHeight: 0.98, letterSpacing: track(size), ...o, responsive: fixed }); };
const h2 = (text, o = {}) => big(text, 64, { tag: 'h2', ...o });
const p = (text, o = {}) => txt(text, { tag: 'p', ...(o.maxWidth ? { widthMode: 'hug' } : {}), fontSize: 19, lineHeight: 1.6, color: T('mute'), responsive: { mobile: { fontSize: 16 } }, ...o });
const small = (text, o = {}) => txt(text, { fontSize: 13, fontWeight: 600, letterSpacing: 1.6, color: T('lime'), widthMode: 'hug', ...o });
const pill = (t, href, o = {}) => node('button', { tag: 'a', text: t, href, widthMode: 'hug', heightMode: 'hug', padding: 22, radius: 999, fontSize: 16, fontWeight: 700, fill: T('lime'), color: T('ink'), hoverFill: T('paper'), motion: { hover: { scale: 1.05, y: -2 } }, ...o });
const ghost = (t, href) => pill(t, href, { fill: null, color: T('paper'), stroke: T('line2'), strokeWidth: 1, hoverFill: T('card'), motion: { hover: { y: -2 } } });
const section = (set, children) => box({ tag: 'section', padding: 120, gap: 56, alignItems: 'center', responsive: { tablet: { padding: 72 }, mobile: { padding: 24, gap: 36 } }, ...set }, children);
const wrap = (set, children) => box({ maxWidth: 1240, gap: 40, ...set }, children);

const nav = (active) => box({ tag: 'header', layout: 'row', alignItems: 'center', justify: 'between', padding: 22, fill: '#0a0a0bee', sticky: true, name: 'Navigation', motion: { enter: enter('down', { on: 'load', duration: 700 }) }, responsive: { mobile: { padding: 16 } } }, [
  txt('NORTHFORM®', { tag: 'a', href: '/', widthMode: 'hug', fontSize: 22, letterSpacing: 1, fontFamily: DISPLAY, fontWeight: 900 }),
  box({ tag: 'nav', layout: 'row', gap: 36, alignItems: 'center', widthMode: 'hug', menu: true, fill: T('ink'), color: T('paper'), name: 'Links' },
    [['Work', '/work'], ['Studio', '/studio']].map(([t, h]) => txt(t, { tag: 'a', href: h, widthMode: 'hug', fontSize: 17, fontWeight: 600, color: t === active ? T('lime') : T('paper'), hoverColor: T('lime') })).concat([pill('Start a project', '/studio', { padding: 16, fontSize: 15 })])),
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
  items.flatMap((t) => [txt(t, { widthMode: 'hug', fontFamily: DISPLAY, fontWeight: 900, fontSize: 56, color: fg, letterSpacing: -1.5, responsive: { mobile: { fontSize: 30 } } }), txt('✦', { widthMode: 'hug', fontSize: 40, color: fg, responsive: { mobile: { fontSize: 24 } } })]));

const project = (n, title, kind, i, h = 460, w = null) => box({ href: '/work', ...(w ? { widthMode: 'fixed', w } : {}), heightMode: 'fixed', h, radius: 28, bgSrc: img(i), fill: T('ink'), padding: 0, justify: 'between', alignItems: 'start', clip: true, name: title,
  motion: { enter: enter('up', { delay: (i % 2) * 120 }), hover: { scale: 1.02, lift: true } }, responsive: { mobile: { h: Math.round(h * 0.7), ...(w ? { w: 300 } : {}) } } }, [
  box({ padding: 28 }, [txt(n, { widthMode: 'hug', fontFamily: DISPLAY, fontWeight: 900, fontSize: 18, color: T('ink'), padding: 10, fill: T('paper'), radius: 999 })]),
  box({ gap: 6, padding: 28, fill: '#0a0a0bd9', fill2: '#0a0a0b00', angle: 0, justify: 'end', heightMode: 'hug' }, [txt(kind, { fontSize: 14, fontWeight: 700, letterSpacing: 1.6, color: T('lime') }), txt(title, { tag: 'h3', fontFamily: DISPLAY, fontWeight: 900, fontSize: 44, letterSpacing: -1.5, lineHeight: 1, responsive: { mobile: { fontSize: 30 } } })]),
]);
const service = (n, title, body) => box({ layout: 'row', alignItems: 'center', gap: 32, padding: 36, stroke: T('line2'), strokeWidth: 0, fill: null, name: title, wrap: true,
  motion: { enter: enter('up'), hover: { y: 0 } }, hoverFill: T('card'), radius: 20, responsive: { mobile: { padding: 20, gap: 12, layout: 'column', alignItems: 'start' } } }, [
  txt(n, { widthMode: 'hug', fontFamily: DISPLAY, fontWeight: 900, fontSize: 20, color: T('lime') }),
  big(title, 44, { widthMode: 'hug', tag: 'h3', responsive: { tablet: { fontSize: 34 }, mobile: { fontSize: 26 } } }),
  box({ gap: 0 }, [p(body, { fontSize: 17 })]),
]);
const stat = (v, l) => box({ gap: 8, alignItems: 'start', padding: 36, radius: 24, fill: T('card'), motion: { enter: enter('zoom'), hover: { y: -6 } } }, [big(v, 84, { color: T('lime'), responsive: { mobile: { fontSize: 52 } } }), txt(l, { fontSize: 17, color: T('mute') })]);
const step = (n, t, d, i) => box({ gap: 14, padding: 32, radius: 24, stroke: T('line2'), strokeWidth: 1, alignItems: 'start', motion: { enter: enter('up', { delay: i * 120 }), hover: { y: -6 } } }, [
  box({ widthMode: 'fixed', w: 44, heightMode: 'fixed', h: 44, radius: 999, fill: T('lime'), alignItems: 'center', justify: 'center' }, [txt(n, { widthMode: 'hug', fontWeight: 800, color: T('ink'), fontSize: 18 })]),
  txt(t, { tag: 'h3', fontFamily: DISPLAY, fontWeight: 900, fontSize: 26 }), p(d, { fontSize: 16 }),
]);

// ---- pages ----
const home = [
  nav(''),
  box({ tag: 'section', fill: T('ink'), heightMode: 'screen', h: 92, clip: true, alignItems: 'center', justify: 'center', name: 'Hero', padding: 0 }, [
    node('video', { name: 'Background video', src: `asset:${A.video}`, cover: true, autoplay: true, radius: 0, alt: 'Slowly moving colour' }),
    box({ gap: 28, alignItems: 'center', maxWidth: 1180, padding: 48, responsive: { mobile: { padding: 24, gap: 20 } } }, [
      small('INDEPENDENT DESIGN STUDIO — OSLO / LISBON', { textAlign: 'center', widthMode: 'fill', motion: { enter: enter('fade', { on: 'load' }) } }),
      box({ gap: 0, alignItems: 'center' }, [
        big('We design', 132, { textAlign: 'center', motion: { enter: enter('up', { on: 'load', by: 'word', wordDelay: 90, duration: 1000, distance: 70 }) }, responsive: { tablet: { fontSize: 92 }, mobile: { fontSize: 46 } } }),
        big('brands people', 132, { textAlign: 'center', color: T('lime'), motion: { enter: enter('up', { on: 'load', by: 'word', wordDelay: 90, delay: 250, duration: 1000, distance: 70 }) }, responsive: { tablet: { fontSize: 92 }, mobile: { fontSize: 46 } } }),
        big("can't scroll past.", 132, { textAlign: 'center', fontFamily: SERIF, fontWeight: 400, motion: { enter: enter('up', { on: 'load', by: 'word', wordDelay: 90, delay: 600, duration: 1000, distance: 70 }) }, responsive: { tablet: { fontSize: 92 }, mobile: { fontSize: 46 } } }),
      ]),
      p('Identity, websites and motion for companies that would rather be remembered than liked.', { maxWidth: 560, textAlign: 'center', motion: { enter: enter('up', { on: 'load', delay: 1000 }) } }),
      box({ layout: 'row', gap: 12, wrap: true, widthMode: 'hug', justify: 'center', motion: { enter: enter('up', { on: 'load', delay: 1150 }) } }, [pill('See our work', '/work'), ghost('Meet the studio', '/studio')]),
    ]),
  ]),
  marquee(['BRAND IDENTITY', 'WEB DESIGN', 'MOTION', 'PACKAGING', 'ART DIRECTION', 'PRODUCT'], T('lime'), T('ink')),
  box({ tag: 'section', heightMode: 'screen', h: 380, fill: T('ink'), name: 'Selected work (pinned)', motion: { pin: true }, padding: 0 }, [
    box({ heightMode: 'screen', h: 100, sticky: true, clip: true, justify: 'center', gap: 40, padding: 0, name: 'Stage', responsive: { mobile: { gap: 24 } } }, [
      box({ layout: 'row', justify: 'between', alignItems: 'end', wrap: true, gap: 24, padding: 48, responsive: { mobile: { padding: 20 } }, name: 'Heading row' }, [h2('Selected work', { widthMode: 'hug', fontSize: 72 }), small('KEEP SCROLLING →', { widthMode: 'hug' })]),
      box({ layout: 'row', widthMode: 'hug', gap: 28, padding: 48, alignItems: 'center', name: 'Track', motion: { hscroll: true }, responsive: { mobile: { padding: 20, gap: 16 } } }, [
        ['01', 'Fjordline', 'BRAND IDENTITY'], ['02', 'Halo Audio', 'WEBSITE · MOTION'], ['03', 'Arkitekt Studio', 'WEBSITE'], ['04', 'Moss & Co.', 'PACKAGING'], ['05', 'Kveld', 'ART DIRECTION'],
      ].map(([n, t, k], i) => project(n, t, k, i, 520, 620)),
      ),
    ]),
  ]),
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
    txt('“They didn’t give us a logo. They gave us a way of walking into a room.”', { tag: 'p', fontFamily: SERIF, fontSize: 64, lineHeight: 1.15, letterSpacing: -1, motion: { enter: enter('up', { by: 'word', wordDelay: 45, duration: 900, distance: 30 }) }, responsive: { tablet: { fontSize: 42 }, mobile: { fontSize: 28 } } }),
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
    [['01', 'Fjordline', 'BRAND IDENTITY'], ['02', 'Halo Audio', 'WEBSITE · MOTION'], ['03', 'Arkitekt Studio', 'WEBSITE'], ['04', 'Moss & Co.', 'PACKAGING'], ['05', 'Kveld', 'ART DIRECTION'], ['06', 'Parallel', 'PRODUCT DESIGN']].map(([n, t, k], i) => project(n, t, k, i, 400)))])]),
  footer(),
];
const studio = [
  nav('Studio'),
  section({ fill: T('ink'), padding: 100, name: 'About' }, [wrap({ gap: 32 }, [small('THE STUDIO'), big('Twelve people, one very long table.', 112, { tag: 'h1', motion: { enter: enter('rise', { on: 'load', duration: 1100 }) }, responsive: { tablet: { fontSize: 76 }, mobile: { fontSize: 40 } } }), p('Northform is an independent studio of designers, motion artists and engineers. We keep the team small so the people you meet in the pitch are the people who do the work.', { maxWidth: 700 })])]),
  section({ fill: T('ink'), name: 'Team', padding: 40, responsive: { mobile: { padding: 20 } } }, [wrap({ layout: 'grid', columns: 4, gap: 20, motion: { stagger: 90 }, responsive: { tablet: { columns: 2 }, mobile: { columns: 1 } } },
    [['Mari Haugen', 'Founder · Creative director', 'violet', 'coral'], ['Tomás Reis', 'Design lead · Lisbon', 'lime', 'violet'], ['Elin Berg', 'Motion director', 'coral', 'ink'], ['Jonas Aas', 'Head of engineering', 'violet', 'lime']].map(([n, r, a, b], i) =>
      box({ gap: 14, motion: { enter: enter('up', { delay: i * 100 }), hover: { y: -8, lift: true } }, padding: 0, radius: 24 }, [box({ heightMode: 'fixed', h: 300, radius: 24, bgSrc: img(i + 2), fill: T(a), responsive: { mobile: { h: 220 } } }, []), txt(n, { tag: 'h3', fontFamily: DISPLAY, fontWeight: 900, fontSize: 24 }), txt(r, { fontSize: 15, color: T('mute') })])))]),
  section({ fill: T('paper'), name: 'Values' }, [wrap({ gap: 48 }, [h2('What we believe', { color: T('ink'), motion: { enter: enter('rise') } }), box({ layout: 'grid', columns: 3, gap: 20, responsive: { tablet: { columns: 1 } } },
    [['Taste is a decision', 'Every pixel is argued for. If we cannot say why, it goes.'], ['Motion is meaning', 'Movement shows hierarchy, cause and care — never decoration.'], ['Small on purpose', 'A senior team, no layers, and a calendar that says no.']].map(([t, d], i) =>
      box({ gap: 12, padding: 32, radius: 24, fill: T('ink'), motion: { enter: enter('up', { delay: i * 120 }), hover: { y: -6, lift: true } } }, [txt(t, { tag: 'h3', fontFamily: DISPLAY, fontWeight: 900, fontSize: 28 }), p(d, { fontSize: 16 })])))])]),
  section({ fill: T('lime'), name: 'Contact', padding: 120 }, [wrap({ gap: 28, alignItems: 'center' }, [small('NEW PROJECTS FOR 2027', { color: T('ink') }), big('hello@northform.studio', 96, { color: T('ink'), textAlign: 'center', tag: 'h2', motion: { enter: enter('rise', { duration: 1100 }) }, responsive: { tablet: { fontSize: 56 }, mobile: { fontSize: 26 } } }), p('Tell us what you are making, when it needs to exist, and what would make it great.', { color: T('ink'), textAlign: 'center', maxWidth: 560 })])]),
  footer(),
];

// ---- create ----
let d = await call('GET', `/design/projects/${pid}`); let rev = d.project.rev;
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
