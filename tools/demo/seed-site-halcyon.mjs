// Builds "Halcyon", an editorial studio site (condensed serif type, staggered hero, spinning ring text, stacked full-screen cards, hover-reveal rows, giant cropped wordmark)
// in the Design app and publishes it at /s/halcyon/. Every effect is made from the editor's general parts — interaction rules, position, toggle, split / curve, repeat — nothing special-cased.
// Needs ffmpeg (pictures) and python3 + fonttools (the condensed serif is made by squeezing a system serif).   Usage: node tools/demo/seed-site-halcyon.mjs [email] [password] [slug]
import path from 'node:path';
import { existsSync } from 'node:fs';
import { MOTION_PRESETS } from '../../packages/shared/src/index.js';
import { artwork, call, emit, login, mediaDir, node, py, uploadFile } from './site-kit.mjs';

const [email = 'demo.owner@example.com', password = 'Sup3rSecret-pass', slug = 'halcyon'] = process.argv.slice(2);
await login(email, password);
const old = await call('GET', '/design/projects?q=Halcyon');
for (const p of old.items ?? []) if (p.title === 'Halcyon website') { await call('DELETE', `/design/projects/${p.id}/publish`).catch(() => {}); await call('DELETE', `/design/projects/${p.id}`).catch(() => {}); }

// ---- media: pictures and fonts, uploaded into the design ----
const media = mediaDir('halcyon-media');
const ART = [['0x1d6fa5', '0x8fd8ff', '0x04121f', 'radial'], ['0xff7a3d', '0xffc9a1', '0x2a0f08', 'spiral'], ['0x2b1b5a', '0xb56cff', '0x0a0614', 'circular'], ['0xc8ff3d', '0x0a2a0a', '0x020802', 'linear'], ['0xe9e4da', '0x8c7a6b', '0x1b1410', 'spiral']];
ART.forEach(([a, b, c, type], i) => artwork(path.join(media, `art-${i}.jpg`), [a, b, c], { seed: i * 7 + 2, type }));
const sys = '/usr/share/fonts';
const condensed = (src, name, sx) => { const out = path.join(media, `${name}.ttf`); if (!existsSync(out)) py([path.join(import.meta.dirname, 'make-condensed-font.py'), src, out, String(sx), name]); return out; };
const project0 = (await call('POST', '/design/projects', { title: 'Halcyon website', preset: 'website' })).project; const pid = project0.id;
const F = {
  serif: `asset:${await uploadFile(pid, condensed(`${sys}/truetype/freefont/FreeSerif.ttf`, 'Halcyon Condensed', 0.5), 'Halcyon Condensed.ttf')}`,
  serifItalic: `asset:${await uploadFile(pid, condensed(`${sys}/truetype/freefont/FreeSerifItalic.ttf`, 'Halcyon Condensed Italic', 0.5), 'Halcyon Condensed Italic.ttf')}`,
  sans: `asset:${await uploadFile(pid, `${sys}/opentype/inter/InterDisplay-Medium.otf`, 'Inter Display Medium.otf')}`,
  black: `asset:${await uploadFile(pid, `${sys}/opentype/inter/InterDisplay-Black.otf`, 'Inter Display Black.otf')}`,
};
const IMG = []; for (let i = 0; i < ART.length; i++) IMG.push(`asset:${await uploadFile(pid, path.join(media, `art-${i}.jpg`), `art-${i}.jpg`)}`);
const img = (i) => IMG[i % IMG.length];

// ---- builders (nothing here is an "effect": rules, position, toggle, split, curve and repeat are general properties) ----
const T = (c) => `token:${c}`;
const fx = (id, over = {}) => MOTION_PRESETS.find((p) => p.id === id).rules.map((r) => ({ ...structuredClone(r), ...over }));
const rule = (o) => ({ duration: 900, delay: 0, easing: 'smooth', ...o });
const frame = (set, children = []) => node('frame', { layout: 'column', widthMode: 'fill', heightMode: 'hug', fill: null, stroke: null, strokeWidth: 0, radius: 0, ...set }, children);
const text = (t, set = {}) => node('text', { text: t, widthMode: 'fill', heightMode: 'hug', color: T('paper'), fontFamily: F.sans, ...set });
const caps = (t, o = {}) => text(t, { fontSize: 11, lineHeight: 1.45, letterSpacing: 0.4, textCase: 'upper', widthMode: 'hug', ...o });
const hair = (o = {}) => frame({ heightMode: 'fixed', h: 1, fill: T('line'), ...o });
const abs = { position: 'absolute', insetTop: 0, insetLeft: 0, insetRight: 0, insetBottom: 0, widthMode: 'fill', heightMode: 'fill' };
const display = (t, size, o = {}) => text(t, { fontFamily: F.serif, fontSize: size, lineHeight: 0.84, letterSpacing: -size / 40, widthMode: 'hug', responsive: { tablet: { fontSize: Math.round(size * 0.66) }, mobile: { fontSize: Math.round(size * 0.4) } }, ...o });

// header: the menu is a toggle (a checkbox scope), a "Menu" / "Close" pair of toggler words, and a links frame that becomes a fixed full-screen panel on mobile
const nav = frame({ tag: 'header', layout: 'row', alignItems: 'start', justify: 'between', padding: 28, toggleScope: true, name: 'Header', responsive: { mobile: { padding: 18 } } }, [
  frame({ layout: 'row', widthMode: 'hug', gap: 12, alignItems: 'center', name: 'Brand' }, [text('✺', { widthMode: 'hug', fontSize: 38, color: T('accent'), motion: { rules: fx('spin', { duration: 24000 }) } }), caps('Halcyon\nDigital Studio', { tag: 'a', href: '/' })]),
  text('Menu', { widthMode: 'hug', toggler: true, fontSize: 15, textCase: 'upper', hidden: true, name: 'Menu word', responsive: { mobile: { hidden: false } }, motion: { rules: fx('toggle-hide') } }),
  text('Close', { widthMode: 'hug', toggler: true, fontSize: 15, textCase: 'upper', hidden: true, zIndex: 70, name: 'Close word', motion: { rules: fx('toggle-show') } }),
  frame({ tag: 'nav', widthMode: 'hug', gap: 3, name: 'Links', fill: T('ink'), motion: { rules: fx('toggle-show') }, responsive: { mobile: { position: 'fixed', insetTop: 0, insetLeft: 0, insetRight: 0, insetBottom: 0, widthMode: 'fill', heightMode: 'fill', hidden: true, alignItems: 'center', justify: 'center', gap: 6, zIndex: 60 } } },
    [['About', '/'], ['Work', '/'], ['Recognition', '/'], ['Contact', '/'], ['Archive', '/archive']].map(([t, h], i) => text(t, { tag: 'a', href: h, widthMode: 'hug', fontSize: 11, textCase: 'upper', hoverColor: T('accent'), responsive: { mobile: { fontSize: 64, fontFamily: F.serif, textCase: 'none', lineHeight: 1 } } }))),
]);
const strip = (label) => frame({ clip: true, padding: 7, name: 'Top strip' }, [frame({ layout: 'row', widthMode: 'hug', gap: 28, alignItems: 'center', repeat: 2, name: 'Track', motion: { rules: fx('marquee', { duration: 45000 }) } }, Array.from({ length: 8 }, () => caps(label, { color: T('paper'), fontSize: 10, letterSpacing: 0.2 })))]);
const line = (t, shift, i, o = {}) => display(t, 236, { shiftX: shift, color: T('grey'), motion: { rules: [rule({ on: 'load', delay: i * 140, duration: 1200, from: { reveal: 100, y: 40 } })] }, ...o });
const hero = frame({ tag: 'section', padding: 0, name: 'Hero', gap: 0 }, [
  frame({ padding: 28, gap: 0, name: 'Statement', responsive: { mobile: { padding: 18 } } }, [
    line('Halcyon', 40, 0), line('Digital', 2, 1), line('Creative', 24, 2),
    frame({ layout: 'row', gap: 28, alignItems: 'center', wrap: true, widthMode: 'hug', responsive: { mobile: { gap: 16 } } }, [
      text('WE ARE HALCYON STUDIO · ALL TOGETHER SINCE ’18 · ', { widthMode: 'fixed', w: 120, curve: 360, fontSize: 7.5, letterSpacing: 0, textCase: 'upper', name: 'Ring badge', motion: { rules: fx('spin', { duration: 40000 }) } }),
      line('Studio', 0, 3),
    ]),
    frame({ layout: 'row', gap: 40, wrap: true, alignItems: 'start', justify: 'start', shiftX: 36, widthMode: 'hug', responsive: { mobile: { shiftX: 0 } } }, [
      frame({ widthMode: 'hug', gap: 14, maxWidth: 300, motion: { rules: [rule({ on: 'load', delay: 900, from: { opacity: 0, y: 20 } })] } }, [caps('Halcyon is a full-service creative studio crafting unparalleled digital experiences.', { widthMode: 'fill', color: T('paper') }), text('We provide our partners with exceptional digital solutions that bring strategic value and make their businesses thrive.', { fontSize: 12, lineHeight: 1.5, color: T('mute') })]),
      text('PLAY\nOUR  SHOWREEL', { widthMode: 'hug', fontFamily: F.serifItalic, fontSize: 15, lineHeight: 1.1, motion: { rules: fx('hover-grow') } }),
    ]),
  ]),
]);
const about = frame({ tag: 'section', alignItems: 'center', padding: 80, gap: 24, name: 'Just about', responsive: { mobile: { padding: 40 } } }, [
  text('✺', { widthMode: 'hug', fontSize: 96, color: T('accent'), motion: { rules: fx('spin', { duration: 18000 }) } }),
  display('Just About', 150, { vertical: true, color: T('accent'), lineHeight: 1, motion: { rules: fx('fade-up') } }),
  frame({ widthMode: 'fixed', w: 1, heightMode: 'fixed', h: 90, fill: T('mute') }),
]);
const services = ['Art direction', 'Branding', 'Web design', 'Mobile design', 'Content production', 'Motion design', 'Front-end development', 'Back-end development'];
const help = frame({ tag: 'section', alignItems: 'center', padding: 40, name: 'How we can help', responsive: { mobile: { padding: 16 } } }, [
  frame({ widthMode: 'fixed', w: 800, heightMode: 'fixed', h: 800, alignItems: 'center', justify: 'center', gap: 4, name: 'Circle', responsive: { mobile: { w: 340, h: 480 } }, motion: { rules: fx('stagger') } }, [
    text('HOW WE CAN HELP / HOW WE CAN HELP / HOW WE CAN HELP / ', { widthMode: 'fixed', w: 800, curve: 360, fontSize: 13, letterSpacing: 0, color: T('mute'), position: 'absolute', insetTop: 0, insetLeft: 0, name: 'Ring text', motion: { rules: fx('spin', { duration: 160000 }) }, responsive: { mobile: { w: 340, fontSize: 9 } } }),
    ...services.map((t, i) => display(t, 54, { textCase: 'upper', lineHeight: 1.02, letterSpacing: -0.5, textAlign: 'center', widthMode: 'fill', fontFamily: i % 3 === 1 ? F.serifItalic : F.serif, color: i % 4 === 2 ? T('accent') : T('paper'), responsive: { tablet: { fontSize: 44 }, mobile: { fontSize: 24 } } })),
  ]),
]);
const WORK = [['Nordvision', 'Boreal VR Headset', 'VR headset product design'], ['Stride Athletics', 'Stride Apex', 'Digital product design'], ['Kveld', 'Night Studies', 'Art direction · Photography'], ['Moss & Co.', 'Common Ground', 'Brand identity · Packaging']];
const card = ([client, title, sub], i) => frame({ heightMode: 'screen', h: 100, position: 'sticky', insetTop: 0, bgSrc: img(i), fill: T('ink'), padding: 28, justify: 'between', clip: true, name: client, responsive: { mobile: { padding: 18 } } }, [
  frame({ layout: 'row', justify: 'between', alignItems: 'center', padding: 0 }, ['+', '+', '+'].map((c) => text(c, { widthMode: 'hug', fontSize: 30, fontWeight: 300 }))),
  frame({ gap: 14 }, [
    text(client, { fontSize: 26, widthMode: 'fill', responsive: { mobile: { fontSize: 18 } } }), hair({ fill: T('paper') }),
    text(title, { tag: 'h2', fontSize: 84, lineHeight: 1, letterSpacing: -2.5, split: 'words', motion: { rules: fx('words') }, responsive: { tablet: { fontSize: 60 }, mobile: { fontSize: 36, letterSpacing: -1 } } }),
    text(sub, { fontSize: 34, lineHeight: 1.1, responsive: { mobile: { fontSize: 20 } } }),
  ]),
]);
const work = frame({ tag: 'section', padding: 0, gap: 0, name: 'Work' }, WORK.map(card));
const ROWS = ['Design', 'Branding', 'Motion', 'Web', 'Photo'];
const row = (t, i) => frame({ layout: 'row', alignItems: 'center', justify: 'between', padding: 44, clip: true, name: t, href: '/archive', responsive: { mobile: { padding: 24 } } }, [
  node('image', { name: 'Hover picture', ...abs, src: img(i + 1), radius: 0, opacity: 0, motion: { rules: fx('reveal-hover') } }),
  text(`0${i + 1}`, { widthMode: 'hug', fontSize: 18, color: T('mute'), motion: { rules: [rule({ on: 'parentHover', duration: 400, set: { color: T('ink') } })] } }),
  text(t, { widthMode: 'hug', tag: 'h3', fontSize: 92, lineHeight: 1, letterSpacing: -3, motion: { rules: [rule({ on: 'parentHover', duration: 400, set: { color: T('ink'), x: 16 } })] }, responsive: { mobile: { fontSize: 44 } } }),
  text('→', { widthMode: 'hug', fontSize: 40, motion: { rules: [rule({ on: 'parentHover', duration: 400, set: { color: T('ink'), x: -12 } })] } }),
]);
const list = frame({ tag: 'section', padding: 28, gap: 0, name: 'Services', responsive: { mobile: { padding: 12 } } }, [
  text('Services', { tag: 'h2', fontSize: 72, letterSpacing: -2, padding: 16, motion: { rules: fx('wipe') } }), hair(), ...ROWS.flatMap((t, i) => [row(t, i), hair()]),
]);
const wordmark = frame({ clip: true, heightMode: 'fixed', h: 190, padding: 0, name: 'Wordmark', responsive: { tablet: { h: 120 }, mobile: { h: 56 } } }, [
  text('HALCYON®', { fontFamily: F.black, fontSize: 268, lineHeight: 0.8, letterSpacing: -12, color: T('ember'), widthMode: 'hug', motion: { rules: [rule({ on: 'view', duration: 1400, from: { y: 120 } })] }, responsive: { tablet: { fontSize: 170, letterSpacing: -8 }, mobile: { fontSize: 74, letterSpacing: -3 } } }),
]);
const footer = frame({ tag: 'footer', layout: 'row', wrap: true, justify: 'between', gap: 20, padding: 28, name: 'Footer', responsive: { mobile: { padding: 18 } } }, [
  caps('© 2026 Halcyon Studio AS', { color: T('mute') }), caps('hello@halcyon.studio', { color: T('paper') }), caps('Built in the Quelli design editor', { color: T('mute') }),
]);
const home = [strip('Halcyon Archive'), nav, hero, about, help, work, list, wordmark, footer];
const archive = [strip('Halcyon Archive'), nav, frame({ tag: 'section', padding: 28, gap: 0, name: 'Archive' }, [text('Archive', { tag: 'h1', fontSize: 140, fontFamily: F.serif, lineHeight: 0.9, padding: 16, motion: { rules: fx('wipe') }, responsive: { mobile: { fontSize: 64 } } }), hair(), ...['Fjordline', 'Halo Audio', 'Arkitekt', 'Moss & Co.', 'Kveld', 'Parallel', 'Stride', 'Nordvision'].flatMap((t, i) => [row(t, i), hair()])]), wordmark, footer];

// ---- create ----
let d = await call('GET', `/design/projects/${pid}`); let rev = d.project.rev;
const send = async (batch) => { const r = await call('POST', `/design/projects/${pid}/ops`, { baseRev: rev, ops: batch }); rev = r.rev; };
const colors = { ink: '#050505', paper: '#d8d5ce', grey: '#bcb8af', mute: '#7d7a74', line: '#2a2824', accent: '#e6f5c2', ember: '#ff4d1a', sky: '#6fd3ff' };
await send(Object.entries(colors).map(([key, value]) => ({ op: 'token.set', token: { key, label: key[0].toUpperCase() + key.slice(1), value } })));
await send([{ op: 'page.set', id: d.pages[0].id, set: { seoTitle: 'Halcyon — a digital creative studio', seoDescription: 'Halcyon is a full-service creative studio crafting unparalleled digital experiences.' } }, { op: 'artboard.set', id: d.artboards[0].id, set: { title: 'Home', fill: T('ink') } }]);
const homeOps = []; home.forEach((n) => emit(homeOps, n, d.artboards[0].id)); await send(homeOps);
const pg = (await import('node:crypto')).randomUUID(); const ab = (await import('node:crypto')).randomUUID(); const archOps = []; archive.forEach((n) => emit(archOps, n, ab));
await send([{ op: 'page.add', id: pg, name: 'Archive', slug: 'archive', seoTitle: 'Archive — Halcyon', seoDescription: 'Selected projects.' }, { op: 'artboard.add', id: ab, pageId: pg, title: 'Archive', layout: 'column', heightMode: 'hug', w: 1440, h: 900, fill: T('ink') }, ...archOps]);
const out = await call('POST', `/design/projects/${pid}/publish`, { slug });
console.log('published', out.url, out.paths);
