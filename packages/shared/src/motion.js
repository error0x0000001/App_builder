import { z } from 'zod';

/**
 * Interaction rules — the one general mechanism behind every effect. A rule is "when <trigger>, change <style>":
 *   load / view / scroll / loop  animate FROM a style (optionally TO another; the element's own look is the default end)
 *   hover / parentHover / toggle apply a style WHILE the state is active, with a transition
 * A rule can aim at the element itself, at each of its children (with a stagger), or at each word / letter of its text.
 * Everything is published as plain CSS. Presets (below) are just ready-made rules — nothing in them is special.
 */
export const EASINGS = { smooth: 'cubic-bezier(.22,1,.36,1)', snappy: 'cubic-bezier(.65,0,.35,1)', spring: 'cubic-bezier(.34,1.56,.64,1)', soft: 'ease-in-out', linear: 'linear' };
export const TRIGGERS = [
  { id: 'load', label: 'The page loads', animated: true }, { id: 'view', label: 'It scrolls into view', animated: true }, { id: 'scroll', label: 'The page scrolls (scrubbed)', animated: true },
  { id: 'loop', label: 'Always (repeats)', animated: true }, { id: 'hover', label: 'It is hovered' }, { id: 'parentHover', label: 'Its parent is hovered' }, { id: 'toggle', label: 'The toggle is on' },
];
export const TRIGGER_IDS = TRIGGERS.map((t) => t.id);
export const EACH = ['self', 'children', 'words', 'chars'];
export const STYLE_KEYS = ['opacity', 'x', 'y', 'scale', 'rotate', 'blur', 'reveal', 'fill', 'color', 'lift', 'hidden'];

const dist = z.union([z.number().min(-4000).max(4000), z.string().regex(/^(-?\d{1,4}(\.\d+)?%|end)$/, 'Use pixels, a percentage, or "end"')]);
export function makeMotionSchema(color) {
  const style = z.object({ opacity: z.number().min(0).max(1), x: dist, y: dist, scale: z.number().min(0).max(4), rotate: z.number().min(-1080).max(1080), blur: z.number().min(0).max(80), reveal: z.number().min(0).max(100), fill: color, color, lift: z.boolean(), hidden: z.boolean() }).partial().strict();
  const rule = z.object({
    on: z.enum(TRIGGER_IDS), from: style.optional(), to: style.optional(), set: style.optional(),
    duration: z.number().int().min(50).max(600000), delay: z.number().int().min(0).max(10000), easing: z.enum(Object.keys(EASINGS)),
    each: z.enum(EACH).optional(), stagger: z.number().int().min(0).max(1000).optional(), alternate: z.boolean().optional(),
    range: z.enum(['entry', 'exit', 'cover', 'contain']).optional(), levels: z.number().int().min(0).max(4).optional(),
  }).strict();
  return z.object({ rules: z.array(rule).max(12) }).partial().strict();
}

const len = (v) => (v === 'end' ? 'calc(100vw - 100%)' : typeof v === 'number' ? `${v}px` : v);
const PROP_OF = { opacity: 'opacity', translate: 'translate', scale: 'scale', rotate: 'rotate', filter: 'filter', 'clip-path': 'clip-path', background: 'background', color: 'color', 'box-shadow': 'box-shadow' };
/** A rule's style as CSS declarations. `display` is what "not hidden" means for this element; animations skip `hidden`. */
export function styleCss(s = {}, { resolve, display = 'block', animated = false } = {}) {
  const o = {};
  if (s.opacity !== undefined) o.opacity = String(s.opacity);
  if (s.x !== undefined || s.y !== undefined) o.translate = `${len(s.x ?? 0)} ${len(s.y ?? 0)}`;
  if (s.scale !== undefined) o.scale = String(s.scale);
  if (s.rotate !== undefined) o.rotate = `${s.rotate}deg`;
  if (s.blur !== undefined) o.filter = `blur(${s.blur}px)`;
  if (s.reveal !== undefined) o['clip-path'] = `inset(0 0 ${s.reveal}% 0)`;
  if (s.fill) o.background = resolve(s.fill);
  if (s.color) o.color = resolve(s.color);
  if (s.lift) o['box-shadow'] = '0 18px 40px -12px rgba(0,0,0,.35)';
  if (s.hidden !== undefined && !animated) o.display = s.hidden ? 'none' : display;
  return o;
}
const decl = (o) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(';');

/**
 * CSS for one element's rules. `inherited` are rules its parent aimed at its children (with their stagger delay); `scope` is the id of the nearest toggle
 * scope; `timelineOf(levels)` names the ancestor timeline a scroll rule follows. Returns { rules, keyframes }.
 */
export function motionCss({ cls, rules = [], inherited = [], resolve, display = 'block', parentCls = null, scope = null, timelineOf = () => null }) {
  const keyframes = []; const out = []; const groups = new Map(); const trans = new Map(); let pieces = false;
  const group = (sel) => { if (!groups.has(sel)) groups.set(sel, { plain: [], timed: [] }); return groups.get(sel); };
  const items = [...rules.map((rule) => ({ rule, extra: 0 })), ...inherited.map((i) => ({ rule: i.rule, extra: i.delay }))];
  items.forEach(({ rule, extra }, i) => {
    const piece = rule.each === 'words' || rule.each === 'chars'; if (piece) pieces = true;
    const sel = piece ? `.${cls} .p` : `.${cls}`; const ease = EASINGS[rule.easing] ?? EASINGS.smooth; const base = (rule.delay ?? 0) + extra;
    if (rule.on === 'load' || rule.on === 'view' || rule.on === 'scroll' || rule.on === 'loop') {
      const name = `k${cls}${i}`;
      const from = styleCss(rule.from, { resolve, display, animated: true }); const to = styleCss(rule.to, { resolve, display, animated: true });
      keyframes.push(`@keyframes ${name}{${Object.keys(from).length ? `from{${decl(from)}}` : ''}${Object.keys(to).length ? `to{${decl(to)}}` : ''}}`);
      const delay = piece ? `calc(${base}ms + var(--i) * ${rule.stagger ?? 60}ms)` : `${base}ms`;
      const fill = rule.on === 'loop' ? 'none' : rule.on === 'scroll' ? 'both' : 'backwards';
      const anim = `${name} ${rule.duration}ms ${ease} ${delay} ${rule.on === 'loop' ? 'infinite' : 1} ${rule.alternate ? 'alternate' : 'normal'} ${fill}`;
      if (rule.on === 'load' || rule.on === 'loop') group(sel).plain.push(anim);
      else if (rule.on === 'view') group(sel).timed.push({ anim, timeline: 'view()', range: piece ? 'entry calc(var(--i) * 3%) entry calc(45% + var(--i) * 3%)' : 'entry 0% entry 55%' });
      else { const r = rule.range ?? 'cover'; group(sel).timed.push({ anim, timeline: (rule.levels > 0 && timelineOf(rule.levels)) || 'view()', range: `${r} 0% ${r} 100%` }); }
    } else {
      const decls = styleCss(rule.set, { resolve, display }); if (!Object.keys(decls).length) return;
      const ms = rule.duration ?? 350;
      for (const k of Object.keys(decls)) if (PROP_OF[k]) trans.set(k, `${k} ${ms}ms ${ease}`);
      const tail = piece ? ' .p' : '';
      if (rule.on === 'hover') out.push(`.${cls}:hover${tail}{${decl(decls)}}`);
      else if (rule.on === 'parentHover' && parentCls) out.push(`.${parentCls}:hover>.${cls}${tail},.${parentCls}:focus-within>.${cls}${tail}{${decl(decls)}}@media (hover:none){.${cls}${tail}{${decl(decls)}}}`);
      else if (rule.on === 'toggle' && scope) out.push(`#${scope}:checked~.${cls}${tail},#${scope}:checked~* .${cls}${tail}{${decl(decls)}}`);
    }
  });
  for (const [sel, g] of groups) {
    if (g.plain.length) out.push(`${sel}{animation:${g.plain.join(',')}}`);
    if (g.timed.length) out.push(`@supports (animation-timeline:view()){${sel}{animation:${[...g.plain, ...g.timed.map((t) => t.anim)].join(',')};animation-timeline:${[...g.plain.map(() => 'auto'), ...g.timed.map((t) => t.timeline)].join(',')};animation-range:${[...g.plain.map(() => 'normal'), ...g.timed.map((t) => t.range)].join(',')}}}`);
  }
  const head = [];
  if (trans.size) head.push(`.${cls}{transition:${[...trans.values()].join(',')}}`);
  if (pieces) head.push(`.${cls} .p{display:inline-block}`);
  return { rules: head.concat(out).join(''), keyframes: keyframes.join('') };
}

const R = (o) => ({ duration: 800, delay: 0, easing: 'smooth', ...o });
/** Ready-made rules. `props` are element properties to set with them (e.g. start invisible); `split` turns on text splitting. Nothing here is special-cased anywhere. */
export const MOTION_PRESETS = [
  { id: 'fade-up', group: 'Appear', label: 'Fade up', rules: [R({ on: 'view', from: { opacity: 0, y: 40 } })] },
  { id: 'fade', group: 'Appear', label: 'Fade in', rules: [R({ on: 'view', from: { opacity: 0 } })] },
  { id: 'slide-left', group: 'Appear', label: 'Slide from left', rules: [R({ on: 'view', from: { opacity: 0, x: -60 } })] },
  { id: 'slide-right', group: 'Appear', label: 'Slide from right', rules: [R({ on: 'view', from: { opacity: 0, x: 60 } })] },
  { id: 'zoom-in', group: 'Appear', label: 'Zoom in', rules: [R({ on: 'view', from: { opacity: 0, scale: 0.85 } })] },
  { id: 'focus', group: 'Appear', label: 'Focus (blur in)', rules: [R({ on: 'view', duration: 1000, from: { opacity: 0, blur: 14 } })] },
  { id: 'wipe', group: 'Appear', label: 'Wipe reveal', rules: [R({ on: 'view', duration: 1000, from: { reveal: 100, y: 20 } })] },
  { id: 'on-load', group: 'Appear', label: 'Fade up on load', rules: [R({ on: 'load', from: { opacity: 0, y: 40 } })] },
  { id: 'words', group: 'Text', label: 'Words rise one by one', split: 'words', rules: [R({ on: 'view', each: 'words', stagger: 70, from: { opacity: 0, y: 30 } })] },
  { id: 'chars', group: 'Text', label: 'Letters rise one by one', split: 'chars', rules: [R({ on: 'view', each: 'chars', stagger: 25, duration: 600, from: { opacity: 0, y: 30 } })] },
  { id: 'stagger', group: 'Text', label: 'Children appear in turn', rules: [R({ on: 'view', each: 'children', stagger: 100, from: { opacity: 0, y: 40 } })] },
  { id: 'hover-lift', group: 'Hover', label: 'Lift with shadow', rules: [R({ on: 'hover', duration: 350, set: { y: -6, lift: true } })] },
  { id: 'hover-grow', group: 'Hover', label: 'Grow', rules: [R({ on: 'hover', duration: 350, set: { scale: 1.05 } })] },
  { id: 'hover-tilt', group: 'Hover', label: 'Tilt', rules: [R({ on: 'hover', duration: 350, set: { rotate: -3, scale: 1.03 } })] },
  { id: 'reveal-hover', group: 'Hover', label: 'Show when the parent is hovered', props: { opacity: 0 }, rules: [R({ on: 'parentHover', duration: 450, set: { opacity: 1 } })] },
  { id: 'float', group: 'Always', label: 'Float', rules: [R({ on: 'loop', duration: 5000, easing: 'soft', alternate: true, from: { y: 0 }, to: { y: -14 } })] },
  { id: 'pulse', group: 'Always', label: 'Pulse', rules: [R({ on: 'loop', duration: 2400, easing: 'soft', alternate: true, from: { scale: 1 }, to: { scale: 1.07 } })] },
  { id: 'spin', group: 'Always', label: 'Spin', rules: [R({ on: 'loop', duration: 20000, easing: 'linear', from: { rotate: 0 }, to: { rotate: 360 } })] },
  { id: 'marquee', group: 'Always', label: 'Scroll sideways forever (marquee)', props: { repeat: 2 }, rules: [R({ on: 'loop', duration: 30000, easing: 'linear', from: { x: 0 }, to: { x: '-50%' } })] },
  { id: 'parallax', group: 'Scroll', label: 'Parallax', rules: [R({ on: 'scroll', easing: 'linear', range: 'cover', from: { y: 60 }, to: { y: -60 } })] },
  { id: 'slide-pinned', group: 'Scroll', label: 'Slide sideways while the section above is pinned', rules: [R({ on: 'scroll', easing: 'linear', range: 'contain', levels: 2, from: { x: 0 }, to: { x: 'end' } })] },
  { id: 'toggle-show', group: 'Toggle', label: 'Show when the toggle is on', props: { hidden: true }, rules: [R({ on: 'toggle', duration: 300, set: { hidden: false } })] },
  { id: 'toggle-hide', group: 'Toggle', label: 'Hide when the toggle is on', rules: [R({ on: 'toggle', duration: 300, set: { hidden: true } })] },
];
export const rulesFromPreset = (id) => MOTION_PRESETS.find((p) => p.id === id);
