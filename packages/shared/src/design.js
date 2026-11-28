import { z } from 'zod';

/**
 * The Design app's single source of truth: what an element is, which properties it has (the editor's properties panel is generated
 * from this), how each one is validated (the API uses the same schemas) and how an element becomes CSS (the editor, the preview
 * and the HTML export all call `elementStyle` — nothing about how a design looks is written anywhere else).
 */

export const DESIGN_LIMITS = { elementsPerProject: 3000, artboardsPerProject: 80, pagesPerProject: 30, opsPerBatch: 300, coord: 100000, size: 20000, textLength: 4000 };

export const FONT_FAMILIES = {
  sans: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: 'Georgia, "Times New Roman", ui-serif, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  display: '"Trebuchet MS", Inter, ui-sans-serif, system-ui, sans-serif',
};
export const SHADOWS = {
  none: 'none',
  sm: '0 1px 2px rgba(16,24,40,.08)',
  md: '0 4px 8px -2px rgba(16,24,40,.12), 0 2px 4px -2px rgba(16,24,40,.06)',
  lg: '0 12px 16px -4px rgba(16,24,40,.14), 0 4px 6px -2px rgba(16,24,40,.06)',
};
export const LAYOUTS = ['absolute', 'row', 'column'];
export const ALIGNS = ['start', 'center', 'end', 'stretch'];
export const JUSTIFIES = ['start', 'center', 'end', 'between'];
export const TEXT_ALIGNS = ['left', 'center', 'right'];
export const PRESET_SIZES = [
  { id: 'desktop', label: 'Desktop', w: 1440, h: 900 }, { id: 'laptop', label: 'Laptop', w: 1280, h: 800 }, { id: 'tablet', label: 'Tablet', w: 820, h: 1180 },
  { id: 'phone', label: 'Phone', w: 390, h: 844 }, { id: 'square', label: 'Social square', w: 1080, h: 1080 }, { id: 'poster', label: 'Poster', w: 1080, h: 1520 },
];

/** Colours the first design starts with. A colour value on an element is either `#rrggbb[aa]` or `token:<key>`; changing a token restyles everything that uses it. */
export const DEFAULT_TOKENS = [
  { key: 'ink', label: 'Ink', value: '#101828' }, { key: 'muted', label: 'Muted', value: '#667085' }, { key: 'line', label: 'Line', value: '#eaecf0' },
  { key: 'surface', label: 'Surface', value: '#ffffff' }, { key: 'canvas', label: 'Canvas', value: '#f9fafb' },
  { key: 'brand', label: 'Brand', value: '#7f56d9' }, { key: 'brand-soft', label: 'Brand soft', value: '#f4ebff' },
  { key: 'success', label: 'Success', value: '#12b76a' }, { key: 'warning', label: 'Warning', value: '#f79009' },
  { key: 'danger', label: 'Danger', value: '#f04438' }, { key: 'info', label: 'Info', value: '#1570ef' },
];

const COLOR = /^(#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?|token:[a-z0-9-]{1,30})$/;
export const isDesignColor = (v) => typeof v === 'string' && COLOR.test(v);
export const resolveColor = (v, tokens) => (v == null ? undefined : v.startsWith('token:') ? tokens?.get?.(v.slice(6)) ?? tokens?.[v.slice(6)] ?? '#000000' : v);

/** Properties, once: label, control, bounds. `groups` below says which ones each element kind shows. */
export const PROPS = {
  x: { label: 'X', control: 'number', min: -DESIGN_LIMITS.coord, max: DESIGN_LIMITS.coord, group: 'geometry' },
  y: { label: 'Y', control: 'number', min: -DESIGN_LIMITS.coord, max: DESIGN_LIMITS.coord, group: 'geometry' },
  w: { label: 'Width', control: 'number', min: 0, max: DESIGN_LIMITS.size, group: 'geometry' },
  h: { label: 'Height', control: 'number', min: 0, max: DESIGN_LIMITS.size, group: 'geometry' },
  rotation: { label: 'Rotation', control: 'number', min: -360, max: 360, unit: '°', group: 'geometry' },
  opacity: { label: 'Opacity', control: 'range', min: 0, max: 1, step: 0.05, group: 'appearance' },
  fill: { label: 'Fill', control: 'color', nullable: true, group: 'appearance' },
  stroke: { label: 'Stroke', control: 'color', nullable: true, group: 'appearance' },
  strokeWidth: { label: 'Stroke width', control: 'number', min: 0, max: 100, group: 'appearance' },
  radius: { label: 'Corner radius', control: 'number', min: 0, max: 10000, group: 'appearance' },
  shadow: { label: 'Shadow', control: 'enum', options: Object.keys(SHADOWS), group: 'appearance' },
  clip: { label: 'Clip content', control: 'bool', group: 'appearance' },
  text: { label: 'Text', control: 'text', max: DESIGN_LIMITS.textLength, group: 'typography' },
  fontSize: { label: 'Size', control: 'number', min: 1, max: 800, group: 'typography' },
  fontWeight: { label: 'Weight', control: 'enum', options: ['300', '400', '500', '600', '700', '800'], group: 'typography' },
  fontFamily: { label: 'Font', control: 'enum', options: Object.keys(FONT_FAMILIES), group: 'typography' },
  lineHeight: { label: 'Line height', control: 'number', min: 0.5, max: 4, step: 0.05, group: 'typography' },
  letterSpacing: { label: 'Letter spacing', control: 'number', min: -20, max: 100, step: 0.1, group: 'typography' },
  textAlign: { label: 'Align', control: 'enum', options: TEXT_ALIGNS, group: 'typography' },
  color: { label: 'Text colour', control: 'color', group: 'typography' },
  layout: { label: 'Layout', control: 'enum', options: LAYOUTS, group: 'layout' },
  gap: { label: 'Gap', control: 'number', min: 0, max: 2000, group: 'layout' },
  padding: { label: 'Padding', control: 'number', min: 0, max: 2000, group: 'layout' },
  alignItems: { label: 'Align items', control: 'enum', options: ALIGNS, group: 'layout' },
  justify: { label: 'Distribute', control: 'enum', options: JUSTIFIES, group: 'layout' },
  src: { label: 'Image address', control: 'text', max: 500, group: 'image' },
  alt: { label: 'Description', control: 'text', max: 200, group: 'image' },
  linkTo: { label: 'Opens artboard', control: 'artboard', nullable: true, group: 'prototype' },
};
export const GROUPS = [{ id: 'geometry', label: 'Position and size' }, { id: 'typography', label: 'Text' }, { id: 'layout', label: 'Auto layout' }, { id: 'appearance', label: 'Appearance' }, { id: 'image', label: 'Image' }, { id: 'prototype', label: 'Prototype' }];

const G = ['x', 'y', 'w', 'h', 'rotation'];
const T = ['text', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'textAlign', 'color'];
export const ELEMENT_KINDS = {
  frame: { label: 'Frame', icon: 'layers', container: true, key: 'F', props: [...G, 'layout', 'gap', 'padding', 'alignItems', 'justify', 'fill', 'stroke', 'strokeWidth', 'radius', 'shadow', 'opacity', 'clip', 'linkTo'], defaults: { w: 320, h: 200, fill: 'token:surface', stroke: 'token:line', strokeWidth: 1, radius: 12, name: 'Frame' } },
  rect: { label: 'Rectangle', icon: 'square', key: 'R', props: [...G, 'fill', 'stroke', 'strokeWidth', 'radius', 'shadow', 'opacity', 'linkTo'], defaults: { w: 160, h: 100, fill: 'token:brand', radius: 8, name: 'Rectangle' } },
  ellipse: { label: 'Ellipse', icon: 'circle', key: 'O', props: [...G, 'fill', 'stroke', 'strokeWidth', 'shadow', 'opacity', 'linkTo'], defaults: { w: 120, h: 120, fill: 'token:brand-soft', stroke: 'token:brand', strokeWidth: 2, name: 'Ellipse' } },
  text: { label: 'Text', icon: 'type', key: 'T', props: [...G, ...T, 'opacity', 'linkTo'], defaults: { w: 200, h: 28, text: 'Text', fontSize: 16, color: 'token:ink', name: 'Text' } },
  line: { label: 'Line', icon: 'minus', key: 'L', props: ['x', 'y', 'w', 'rotation', 'stroke', 'strokeWidth', 'opacity'], defaults: { w: 160, h: 0, stroke: 'token:ink', strokeWidth: 2, name: 'Line' } },
  image: { label: 'Image', icon: 'image', key: 'I', props: [...G, 'src', 'alt', 'radius', 'shadow', 'opacity', 'linkTo'], defaults: { w: 240, h: 160, radius: 8, name: 'Image' } },
  button: { label: 'Button', icon: 'check-square', key: 'B', props: [...G, 'text', 'fontSize', 'fontWeight', 'fontFamily', 'color', 'fill', 'stroke', 'strokeWidth', 'radius', 'shadow', 'opacity', 'linkTo'], defaults: { w: 132, h: 40, text: 'Button', fontSize: 14, fontWeight: 600, color: '#ffffff', fill: 'token:brand', radius: 8, name: 'Button' } },
};
export const ELEMENT_KIND_IDS = Object.keys(ELEMENT_KINDS);

/** The row an element has when nothing else is said — one place for every default (the database columns repeat these as defaults). */
export const ELEMENT_BASE = { x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, hidden: false, locked: false, fill: null, stroke: null, strokeWidth: 0, radius: 0, shadow: 'none', clip: false, text: '', fontSize: 16, fontWeight: 400, fontFamily: 'sans', lineHeight: 1.3, letterSpacing: 0, textAlign: 'left', color: 'token:ink', layout: 'absolute', gap: 0, padding: 0, alignItems: 'start', justify: 'start', src: null, alt: '', linkTo: null, name: '' };
export const elementDefaults = (kind, over = {}) => ({ ...ELEMENT_BASE, ...(ELEMENT_KINDS[kind]?.defaults ?? {}), ...over });
const ROW_KEYS = new Set(['id', 'artboardId', 'parentId', 'kind', 'sortOrder']);
/** A document sends each element without the values that equal the column defaults (ELEMENT_BASE); `expandElement` puts them back. About a third of the bytes. */
export const sparseElement = (row) => Object.fromEntries(Object.entries(row).filter(([k, v]) => ROW_KEYS.has(k) || v !== ELEMENT_BASE[k]));
export const expandElement = (row) => ({ ...ELEMENT_BASE, ...row });

// ------------------------------------------------------------------------------------------------------------ validation

const num = (min, max) => z.number().finite().min(min).max(max);
const color = z.string().refine(isDesignColor, 'Use #rrggbb or a colour token');
const safeSrc = z.string().max(500).refine((v) => v === '' || /^https:\/\/[^\s]+$/i.test(v) || /^\/(?!\/)[^\s]*$/.test(v), 'Use an https:// address or a path on this site');
const uuid = z.string().uuid();
const nameStr = z.string().trim().max(80);

const fieldSchemas = {
  x: num(-DESIGN_LIMITS.coord, DESIGN_LIMITS.coord), y: num(-DESIGN_LIMITS.coord, DESIGN_LIMITS.coord), w: num(0, DESIGN_LIMITS.size), h: num(0, DESIGN_LIMITS.size),
  rotation: num(-360, 360), opacity: num(0, 1), hidden: z.boolean(), locked: z.boolean(), fill: color.nullable(), stroke: color.nullable(), strokeWidth: num(0, 100), radius: num(0, 10000),
  shadow: z.enum(Object.keys(SHADOWS)), clip: z.boolean(), text: z.string().max(DESIGN_LIMITS.textLength), fontSize: num(1, 800), fontWeight: z.number().int().min(100).max(900),
  fontFamily: z.enum(Object.keys(FONT_FAMILIES)), lineHeight: num(0.5, 4), letterSpacing: num(-20, 100), textAlign: z.enum(TEXT_ALIGNS), color,
  layout: z.enum(LAYOUTS), gap: num(0, 2000), padding: num(0, 2000), alignItems: z.enum(ALIGNS), justify: z.enum(JUSTIFIES), src: safeSrc.nullable(), alt: z.string().max(200), linkTo: uuid.nullable(), name: nameStr,
};
export const ELEMENT_FIELDS = Object.keys(fieldSchemas);
export const elementSetSchema = z.object(fieldSchemas).partial().strict();
export const artboardSetSchema = z.object({ title: nameStr.min(1), x: fieldSchemas.x, y: fieldSchemas.y, w: num(40, DESIGN_LIMITS.size), h: num(40, DESIGN_LIMITS.size), fill: color, radius: num(0, 200), hidden: z.boolean(), locked: z.boolean(), expand: z.enum(['fixed', 'fill']) }).partial().strict();
export const pageSetSchema = z.object({ name: nameStr.min(1) }).strict();
export const tokenSchema = z.object({ key: z.string().regex(/^[a-z0-9-]{1,30}$/), label: nameStr.min(1), value: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use #rrggbb') }).strict();

const rowSchema = z.object({ id: uuid }).passthrough();
/** The operations the editor sends. Every edit — a drag, a typed value, undo — is one batch of these. */
export const designOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('page.add'), id: uuid.optional(), name: nameStr.min(1) }).strict(),
  z.object({ op: z.literal('page.set'), id: uuid, set: pageSetSchema }).strict(),
  z.object({ op: z.literal('page.remove'), id: uuid }).strict(),
  z.object({ op: z.literal('artboard.add'), id: uuid.optional(), pageId: uuid, title: nameStr.min(1).optional(), x: fieldSchemas.x.optional(), y: fieldSchemas.y.optional(), w: num(40, DESIGN_LIMITS.size).optional(), h: num(40, DESIGN_LIMITS.size).optional(), fill: color.optional() }).strict(),
  z.object({ op: z.literal('artboard.set'), id: uuid, set: artboardSetSchema }).strict(),
  z.object({ op: z.literal('artboard.remove'), id: uuid }).strict(),
  z.object({ op: z.literal('artboard.order'), id: uuid, index: z.number().int().min(0).max(1000) }).strict(),
  z.object({ op: z.literal('element.add'), id: uuid.optional(), artboardId: uuid, parentId: uuid.nullable().optional(), kind: z.enum(ELEMENT_KIND_IDS), index: z.number().int().min(0).max(5000).optional(), set: elementSetSchema.optional() }).strict(),
  z.object({ op: z.literal('element.set'), id: uuid, set: elementSetSchema }).strict(),
  z.object({ op: z.literal('element.remove'), id: uuid }).strict(),
  z.object({ op: z.literal('element.move'), id: uuid, artboardId: uuid.optional(), parentId: uuid.nullable().optional(), index: z.number().int().min(0).max(5000).optional(), set: elementSetSchema.optional() }).strict(),
  z.object({ op: z.literal('token.set'), token: tokenSchema }).strict(),
  z.object({ op: z.literal('token.remove'), key: z.string().regex(/^[a-z0-9-]{1,30}$/) }).strict(),
  z.object({ op: z.literal('project.set'), set: z.object({ title: nameStr.min(1), description: z.string().trim().max(500) }).partial().strict() }).strict(),
  z.object({ op: z.literal('restore'), pages: z.array(rowSchema).max(40).optional(), artboards: z.array(rowSchema).max(100).optional(), elements: z.array(rowSchema).max(DESIGN_LIMITS.elementsPerProject).optional(), tokens: z.array(z.object({ key: z.string() }).passthrough()).max(60).optional() }).strict(),
]);
export const designBatchSchema = z.object({ baseRev: z.number().int().min(0).optional(), ops: z.array(designOpSchema).min(1).max(DESIGN_LIMITS.opsPerBatch) }).strict();
export const designProjectBodySchema = z.object({ title: nameStr.min(1), description: z.string().trim().max(500).default(''), preset: z.enum(['none', ...PRESET_SIZES.map((p) => p.id)]).default('desktop') }).strict();
export const designProjectPatchSchema = z.object({ title: nameStr.min(1), description: z.string().trim().max(500) }).partial().strict();

// ------------------------------------------------------------------------------------------------------------ rendering

const px = (n) => `${Math.round(n * 100) / 100}px`;
const FLEX_ALIGN = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' };
const FLEX_JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' };

/**
 * CSS for one element as a style object (React uses it as is, the export turns it into text). `parentLayout` is the layout of the element's parent:
 * inside an auto-layout frame an element is a flex item, otherwise it sits at its x / y.
 */
export function elementStyle(el, tokens, parentLayout = 'absolute') {
  const c = (v) => resolveColor(v, tokens);
  const s = { boxSizing: 'border-box', margin: 0 };
  if (parentLayout === 'absolute') { s.position = 'absolute'; s.left = px(el.x); s.top = px(el.y); } else { s.position = 'relative'; s.flexShrink = 0; }
  s.width = px(el.w); s.height = el.kind === 'line' ? 0 : px(el.h);
  if (el.rotation) s.transform = `rotate(${el.rotation}deg)`;
  if (el.opacity !== 1) s.opacity = el.opacity;
  if (el.shadow && el.shadow !== 'none') s.boxShadow = SHADOWS[el.shadow];
  const border = el.stroke && el.strokeWidth > 0 ? `${px(el.strokeWidth)} solid ${c(el.stroke)}` : undefined;
  switch (el.kind) {
    case 'frame':
      if (el.fill) s.background = c(el.fill);
      if (border) s.border = border;
      s.borderRadius = px(el.radius);
      if (el.clip) s.overflow = 'hidden';
      if (el.layout !== 'absolute') { Object.assign(s, { display: 'flex', flexDirection: el.layout, gap: px(el.gap), padding: px(el.padding), alignItems: FLEX_ALIGN[el.alignItems], justifyContent: FLEX_JUSTIFY[el.justify] }); }
      break;
    case 'rect': if (el.fill) s.background = c(el.fill); if (border) s.border = border; s.borderRadius = px(el.radius); break;
    case 'ellipse': if (el.fill) s.background = c(el.fill); if (border) s.border = border; s.borderRadius = '50%'; break;
    case 'line': s.borderTop = `${px(Math.max(el.strokeWidth, 1))} solid ${c(el.stroke ?? 'token:ink')}`; break;
    case 'image': s.borderRadius = px(el.radius); s.objectFit = 'cover'; if (!el.src) s.background = 'repeating-linear-gradient(135deg, #eaecf0 0 10px, #f2f4f7 10px 20px)'; break;
    case 'text':
      Object.assign(s, { color: c(el.color), fontSize: px(el.fontSize), fontWeight: el.fontWeight, fontFamily: FONT_FAMILIES[el.fontFamily], lineHeight: el.lineHeight, letterSpacing: px(el.letterSpacing), textAlign: el.textAlign, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
      s.height = 'auto'; s.minHeight = px(el.h);
      break;
    case 'button':
      Object.assign(s, { color: c(el.color), fontSize: px(el.fontSize), fontWeight: el.fontWeight, fontFamily: FONT_FAMILIES[el.fontFamily], display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', lineHeight: 1.2, borderRadius: px(el.radius), cursor: 'pointer' });
      if (el.fill) s.background = c(el.fill);
      if (border) s.border = border;
      break;
    default:
  }
  return s;
}
export const artboardStyle = (ab, tokens) => ({ position: 'relative', width: px(ab.w), height: px(ab.h), background: resolveColor(ab.fill, tokens), borderRadius: px(ab.radius ?? 0), overflow: 'hidden' });

// ------------------------------------------------------------------------------------------------------------ HTML export

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const kebab = (k) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
const cssText = (style) => Object.entries(style).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${kebab(k)}:${v}`).join(';');

/** A self-contained HTML page of the artboards (or one of them): the same styles as the editor, text escaped, links between artboards as anchors. */
export function designToHtml({ title, tokens, artboards, elements }, onlyArtboardId) {
  const tk = new Map(tokens.map((t) => [t.key, t.value]));
  const byParent = new Map();
  for (const e of elements) { const k = `${e.artboardId}|${e.parentId ?? ''}`; if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(e); }
  for (const list of byParent.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
  const inner = (e, parentLayout) => {
    if (e.hidden) return '';
    const style = cssText(elementStyle(e, tk, parentLayout));
    const kids = (byParent.get(`${e.artboardId}|${e.id}`) ?? []).map((k) => inner(k, e.layout)).join('');
    let html;
    if (e.kind === 'text') html = `<div style="${esc(style)}">${esc(e.text)}</div>`;
    else if (e.kind === 'button') html = `<div style="${esc(style)}">${esc(e.text)}</div>`;
    else if (e.kind === 'image') html = e.src ? `<img src="${esc(e.src)}" alt="${esc(e.alt)}" style="${esc(style)}">` : `<div role="img" aria-label="${esc(e.alt)}" style="${esc(style)}"></div>`;
    else html = `<div style="${esc(style)}">${kids}</div>`;
    return e.linkTo ? `<a href="#artboard-${esc(e.linkTo)}" style="display:contents;color:inherit;text-decoration:none">${html}</a>` : html;
  };
  const shown = artboards.filter((a) => !a.hidden && (!onlyArtboardId || a.id === onlyArtboardId));
  const body = shown.map((ab) => `<section id="artboard-${esc(ab.id)}" aria-label="${esc(ab.title)}" style="${esc(cssText(artboardStyle(ab, tk)))};margin:0 auto 48px">${(byParent.get(`${ab.id}|`) ?? []).map((e) => inner(e, 'absolute')).join('')}</section>`).join('\n');
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<style>body{margin:0;padding:32px;background:${tk.get('canvas') ?? '#f9fafb'};font-family:${FONT_FAMILIES.sans}}section{max-width:100%}</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}
