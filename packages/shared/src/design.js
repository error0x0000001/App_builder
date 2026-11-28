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
export const LAYOUTS = ['absolute', 'row', 'column', 'grid'];
export const SIZE_MODES = ['fixed', 'fill', 'hug'];
/** Height also has 'screen': `h` is then a percentage of the window height (100 = one screen, 300 = three — the room a pinned section scrolls through). */
export const HEIGHT_MODES = [...SIZE_MODES, 'screen'];
export const ASSET_REF = /^asset:[0-9a-f-]{36}$/;
export const assetFamily = (ref) => `af-${ref.slice(-12)}`;
export const TAGS = ['auto', 'div', 'section', 'header', 'nav', 'main', 'footer', 'article', 'aside', 'ul', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'button'];
/** Which HTML tags each kind may become ("auto" = the usual one). */
export const KIND_TAGS = {
  frame: ['auto', 'div', 'section', 'header', 'nav', 'main', 'footer', 'article', 'aside', 'ul', 'li', 'a'],
  text: ['auto', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'li', 'a'],
  button: ['auto', 'a', 'button'], image: ['auto'], video: ['auto'], rect: ['auto', 'div'], ellipse: ['auto', 'div'], line: ['auto', 'div'],
};
/** The widths a page is designed at; a smaller one inherits everything from the one above it until it says otherwise (desktop first, like CSS). */
export const BREAKPOINTS = { desktop: { label: 'Desktop', width: 1440, max: null }, tablet: { label: 'Tablet', width: 820, max: 991 }, mobile: { label: 'Mobile', width: 390, max: 767 } };
export const BREAKPOINT_IDS = Object.keys(BREAKPOINTS);
/** The properties that can differ per breakpoint (a different layout, size, spacing, type size, visibility). */
export const RESPONSIVE_KEYS = ['layout', 'gap', 'padding', 'alignItems', 'justify', 'wrap', 'columns', 'widthMode', 'heightMode', 'w', 'h', 'maxWidth', 'fontSize', 'lineHeight', 'letterSpacing', 'textAlign', 'radius', 'hidden', 'opacity', 'fill', 'color'];
export const ALIGNS = ['start', 'center', 'end', 'stretch'];
export const JUSTIFIES = ['start', 'center', 'end', 'between'];
export const TEXT_ALIGNS = ['left', 'center', 'right'];
export const PRESET_SIZES = [
  { id: 'desktop', label: 'Desktop', w: 1440, h: 900 }, { id: 'laptop', label: 'Laptop', w: 1280, h: 800 }, { id: 'tablet', label: 'Tablet', w: 820, h: 1180 },
  { id: 'phone', label: 'Phone', w: 390, h: 844 }, { id: 'square', label: 'Social square', w: 1080, h: 1080 }, { id: 'poster', label: 'Poster', w: 1080, h: 1520 },
  { id: 'website', label: 'Website page', w: 1440, h: 900, layout: 'column' },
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
  fontFamily: { label: 'Font', control: 'font', options: Object.keys(FONT_FAMILIES), group: 'typography' },
  lineHeight: { label: 'Line height', control: 'number', min: 0.5, max: 4, step: 0.05, group: 'typography' },
  letterSpacing: { label: 'Letter spacing', control: 'number', min: -20, max: 100, step: 0.1, group: 'typography' },
  textAlign: { label: 'Align', control: 'enum', options: TEXT_ALIGNS, group: 'typography' },
  color: { label: 'Text colour', control: 'color', group: 'typography' },
  layout: { label: 'Layout', control: 'enum', options: LAYOUTS, group: 'layout' },
  gap: { label: 'Gap', control: 'number', min: 0, max: 2000, group: 'layout' },
  padding: { label: 'Padding', control: 'number', min: 0, max: 2000, group: 'layout' },
  alignItems: { label: 'Align items', control: 'enum', options: ALIGNS, group: 'layout' },
  justify: { label: 'Distribute', control: 'enum', options: JUSTIFIES, group: 'layout' },
  tag: { label: 'HTML tag', control: 'enum', options: TAGS, group: 'semantics' },
  href: { label: 'Link to', control: 'text', nullable: true, max: 500, group: 'semantics' },
  widthMode: { label: 'Width mode', control: 'enum', options: SIZE_MODES, group: 'geometry' },
  heightMode: { label: 'Height mode', control: 'enum', options: HEIGHT_MODES, group: 'geometry' },
  maxWidth: { label: 'Max width', control: 'number', nullable: true, min: 0, max: DESIGN_LIMITS.size, group: 'geometry' },
  wrap: { label: 'Wrap', control: 'bool', group: 'layout' },
  columns: { label: 'Columns', control: 'number', min: 1, max: 12, group: 'layout' },
  fill2: { label: 'Gradient to', control: 'color', nullable: true, group: 'appearance' },
  angle: { label: 'Gradient angle', control: 'number', min: 0, max: 360, unit: '°', group: 'appearance' },
  bgSrc: { label: 'Background image', control: 'text', media: 'image', nullable: true, max: 500, group: 'appearance' },
  sticky: { label: 'Stick to the top while scrolling', control: 'bool', group: 'layout' },
  menu: { label: 'Collapse into a menu on mobile', control: 'bool', group: 'layout' },
  hoverFill: { label: 'Fill on hover', control: 'color', nullable: true, group: 'appearance' },
  hoverColor: { label: 'Text on hover', control: 'color', nullable: true, group: 'typography' },
  src: { label: 'Source', control: 'text', media: 'any', max: 500, group: 'image' },
  poster: { label: 'Poster image', control: 'text', media: 'image', nullable: true, max: 500, group: 'image' },
  autoplay: { label: 'Autoplay, muted loop (background video)', control: 'bool', group: 'image' },
  fit: { label: 'Fit', control: 'enum', options: ['cover', 'contain'], group: 'image' },
  cover: { label: 'Fill the parent as its background', control: 'bool', group: 'image' },
  alt: { label: 'Description', control: 'text', max: 200, group: 'image' },
  linkTo: { label: 'Opens artboard', control: 'artboard', nullable: true, group: 'prototype' },
};
export const GROUPS = [{ id: 'semantics', label: 'Element and link' }, { id: 'geometry', label: 'Position and size' }, { id: 'typography', label: 'Text' }, { id: 'layout', label: 'Auto layout' }, { id: 'appearance', label: 'Appearance' }, { id: 'image', label: 'Image' }, { id: 'prototype', label: 'Prototype' }];

const G = ['x', 'y', 'w', 'h', 'rotation', 'widthMode', 'heightMode', 'maxWidth'];
const T = ['text', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'textAlign', 'color', 'hoverColor'];
export const ELEMENT_KINDS = {
  frame: { label: 'Frame', icon: 'layers', container: true, key: 'F', props: [...G, 'tag', 'href', 'color', 'sticky', 'menu', 'layout', 'columns', 'wrap', 'gap', 'padding', 'alignItems', 'justify', 'fill', 'fill2', 'angle', 'bgSrc', 'hoverFill', 'stroke', 'strokeWidth', 'radius', 'shadow', 'opacity', 'clip', 'linkTo'], defaults: { w: 320, h: 200, fill: 'token:surface', stroke: 'token:line', strokeWidth: 1, radius: 12, name: 'Frame' } },
  rect: { label: 'Rectangle', icon: 'square', key: 'R', props: [...G, 'fill', 'fill2', 'angle', 'stroke', 'strokeWidth', 'radius', 'shadow', 'opacity', 'href', 'linkTo'], defaults: { w: 160, h: 100, fill: 'token:brand', radius: 8, name: 'Rectangle' } },
  ellipse: { label: 'Ellipse', icon: 'circle', key: 'O', props: [...G, 'fill', 'fill2', 'angle', 'stroke', 'strokeWidth', 'shadow', 'opacity', 'href', 'linkTo'], defaults: { w: 120, h: 120, fill: 'token:brand-soft', stroke: 'token:brand', strokeWidth: 2, name: 'Ellipse' } },
  text: { label: 'Text', icon: 'type', key: 'T', props: [...G, 'tag', 'href', ...T, 'opacity', 'linkTo'], defaults: { w: 200, h: 28, text: 'Text', fontSize: 16, color: 'token:ink', name: 'Text' } },
  line: { label: 'Line', icon: 'minus', key: 'L', props: ['x', 'y', 'w', 'widthMode', 'rotation', 'stroke', 'strokeWidth', 'opacity'], defaults: { w: 160, h: 0, stroke: 'token:ink', strokeWidth: 2, name: 'Line' } },
  image: { label: 'Image', icon: 'image', key: 'I', props: [...G, 'href', 'src', 'alt', 'fit', 'cover', 'radius', 'shadow', 'opacity', 'linkTo'], defaults: { w: 240, h: 160, radius: 8, name: 'Image' } },
  button: { label: 'Button', icon: 'check-square', key: 'B', props: [...G, 'tag', 'href', 'text', 'fontSize', 'fontWeight', 'fontFamily', 'color', 'hoverColor', 'padding', 'fill', 'hoverFill', 'stroke', 'strokeWidth', 'radius', 'shadow', 'opacity', 'linkTo'], defaults: { w: 132, h: 40, text: 'Button', fontSize: 14, fontWeight: 600, color: '#ffffff', fill: 'token:brand', radius: 8, name: 'Button' } },
};
ELEMENT_KINDS.video = { label: 'Video', icon: 'play', key: 'M', props: [...G, 'src', 'poster', 'autoplay', 'fit', 'cover', 'radius', 'shadow', 'opacity'], defaults: { w: 480, h: 270, radius: 8, name: 'Video' } };
export const ELEMENT_KIND_IDS = Object.keys(ELEMENT_KINDS);

/** The row an element has when nothing else is said — one place for every default (the database columns repeat these as defaults). */
export const ELEMENT_BASE = { x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, hidden: false, locked: false, fill: null, stroke: null, strokeWidth: 0, radius: 0, shadow: 'none', clip: false, text: '', fontSize: 16, fontWeight: 400, fontFamily: 'sans', lineHeight: 1.3, letterSpacing: 0, textAlign: 'left', color: 'token:ink', layout: 'absolute', gap: 0, padding: 0, alignItems: 'start', justify: 'start', src: null, alt: '', linkTo: null, name: '', tag: 'auto', href: null, widthMode: 'fixed', heightMode: 'fixed', maxWidth: null, wrap: false, columns: 3, fill2: null, angle: 180, bgSrc: null, hoverFill: null, hoverColor: null, responsive: {}, motion: {}, sticky: false, menu: false, poster: null, autoplay: true, fit: 'cover', cover: false };
export const elementDefaults = (kind, over = {}) => ({ ...ELEMENT_BASE, ...(ELEMENT_KINDS[kind]?.defaults ?? {}), ...over });
const ROW_KEYS = new Set(['id', 'artboardId', 'parentId', 'kind', 'sortOrder']);
/** A document sends each element without the values that equal the column defaults (ELEMENT_BASE); `expandElement` puts them back. About a third of the bytes. */
export const sparseElement = (row) => Object.fromEntries(Object.entries(row).filter(([k, v]) => ROW_KEYS.has(k) || ((k === 'responsive' || k === 'motion') ? Object.keys(v ?? {}).length > 0 : v !== ELEMENT_BASE[k])));
export const expandElement = (row) => ({ ...ELEMENT_BASE, ...row });

// ------------------------------------------------------------------------------------------------------------ validation

const num = (min, max) => z.number().finite().min(min).max(max);
const color = z.string().refine(isDesignColor, 'Use #rrggbb or a colour token');
const safeSrc = z.string().max(500).refine((v) => v === '' || ASSET_REF.test(v) || /^https:\/\/[^\s]+$/i.test(v) || /^\/(?!\/)[^\s]*$/.test(v), 'Use an https:// address or a path on this site');
const uuid = z.string().uuid();
const nameStr = z.string().trim().max(80);
const safeHref = z.string().max(500).refine((v) => /^(https?:\/\/[^\s]+|mailto:[^\s]+|tel:[^\s]+|#[A-Za-z0-9_-]*|\/[A-Za-z0-9_\-/]*)$/.test(v), 'Use a page like /pricing, an https:// address, mailto:, tel: or #section');

const fieldSchemas = {
  x: num(-DESIGN_LIMITS.coord, DESIGN_LIMITS.coord), y: num(-DESIGN_LIMITS.coord, DESIGN_LIMITS.coord), w: num(0, DESIGN_LIMITS.size), h: num(0, DESIGN_LIMITS.size),
  rotation: num(-360, 360), opacity: num(0, 1), hidden: z.boolean(), locked: z.boolean(), fill: color.nullable(), stroke: color.nullable(), strokeWidth: num(0, 100), radius: num(0, 10000),
  shadow: z.enum(Object.keys(SHADOWS)), clip: z.boolean(), text: z.string().max(DESIGN_LIMITS.textLength), fontSize: num(1, 800), fontWeight: z.number().int().min(100).max(900),
  fontFamily: z.union([z.enum(Object.keys(FONT_FAMILIES)), z.string().regex(ASSET_REF)]), lineHeight: num(0.5, 4), letterSpacing: num(-20, 100), textAlign: z.enum(TEXT_ALIGNS), color,
  layout: z.enum(LAYOUTS), gap: num(0, 2000), padding: num(0, 2000), alignItems: z.enum(ALIGNS), justify: z.enum(JUSTIFIES), src: safeSrc.nullable(), alt: z.string().max(200), linkTo: uuid.nullable(), name: nameStr,
  tag: z.enum(TAGS), href: safeHref.nullable(), widthMode: z.enum(SIZE_MODES), heightMode: z.enum(HEIGHT_MODES), maxWidth: num(0, DESIGN_LIMITS.size).nullable(), wrap: z.boolean(), columns: z.number().int().min(1).max(12),
  fill2: color.nullable(), angle: num(0, 360), bgSrc: safeSrc.nullable(), sticky: z.boolean(), menu: z.boolean(), poster: safeSrc.nullable(), autoplay: z.boolean(), fit: z.enum(['cover', 'contain']), cover: z.boolean(), hoverFill: color.nullable(), hoverColor: color.nullable(),
};
/** Motion: what an element does when the page loads or scrolls into view, when hovered, forever, and as the page scrolls. Rendered as plain CSS — a published page has no script. */
export const MOTION_EFFECTS = ['fade', 'up', 'down', 'left', 'right', 'zoom', 'blur', 'rise'];
export const MOTION_EASINGS = { smooth: 'cubic-bezier(.22,1,.36,1)', snappy: 'cubic-bezier(.65,0,.35,1)', spring: 'cubic-bezier(.34,1.56,.64,1)', linear: 'linear' };
export const MOTION_LOOPS = ['float', 'pulse', 'spin', 'wiggle', 'marquee'];
const motionSchema = z.object({
  enter: z.object({ effect: z.enum(MOTION_EFFECTS), by: z.enum(['block', 'word']).optional(), wordDelay: z.number().int().min(10).max(400).optional(), on: z.enum(['load', 'scroll']), duration: z.number().int().min(100).max(4000), delay: z.number().int().min(0).max(4000), easing: z.enum(Object.keys(MOTION_EASINGS)), distance: z.number().int().min(4).max(400) }).strict().optional(),
  stagger: z.number().int().min(0).max(600).optional(),
  hover: z.object({ scale: z.number().min(0.7).max(1.4), y: z.number().min(-60).max(60), rotate: z.number().min(-45).max(45), lift: z.boolean() }).partial().strict().optional(),
  loop: z.object({ effect: z.enum(MOTION_LOOPS), duration: z.number().int().min(400).max(120000) }).strict().optional(),
  parallax: z.number().int().min(-400).max(400).optional(),
  pin: z.boolean().optional(), hscroll: z.boolean().optional(),
}).strict();
export const MOTION_DEFAULT_ENTER = { effect: 'up', on: 'scroll', duration: 800, delay: 0, easing: 'smooth', distance: 40 };
const responsiveSchema = z.object({ tablet: z.object(Object.fromEntries(RESPONSIVE_KEYS.map((k) => [k, fieldSchemas[k]]))).partial().strict().optional(), mobile: z.object(Object.fromEntries(RESPONSIVE_KEYS.map((k) => [k, fieldSchemas[k]]))).partial().strict().optional() }).strict();
fieldSchemas.responsive = responsiveSchema;
fieldSchemas.motion = motionSchema;
export const ELEMENT_FIELDS = Object.keys(fieldSchemas);
export const elementSetSchema = z.object(fieldSchemas).partial().strict();
export const artboardSetSchema = z.object({ title: nameStr.min(1), x: fieldSchemas.x, y: fieldSchemas.y, w: num(40, DESIGN_LIMITS.size), h: num(40, DESIGN_LIMITS.size), fill: color, radius: num(0, 200), hidden: z.boolean(), locked: z.boolean(), expand: z.enum(['fixed', 'fill']), layout: z.enum(['absolute', 'column']), heightMode: z.enum(['fixed', 'hug']) }).partial().strict();
const slugStr = z.string().regex(/^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$|^$/, 'Use lower-case letters, numbers and dashes (empty = the home page)');
export const pageSetSchema = z.object({ name: nameStr.min(1), slug: slugStr, seoTitle: z.string().trim().max(120), seoDescription: z.string().trim().max(300) }).partial().strict();
export const tokenSchema = z.object({ key: z.string().regex(/^[a-z0-9-]{1,30}$/), label: nameStr.min(1), value: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use #rrggbb') }).strict();

const rowSchema = z.object({ id: uuid }).passthrough();
/** The operations the editor sends. Every edit — a drag, a typed value, undo — is one batch of these. */
export const designOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('page.add'), id: uuid.optional(), name: nameStr.min(1), slug: slugStr.optional(), seoTitle: z.string().trim().max(120).optional(), seoDescription: z.string().trim().max(300).optional() }).strict(),
  z.object({ op: z.literal('page.set'), id: uuid, set: pageSetSchema }).strict(),
  z.object({ op: z.literal('page.remove'), id: uuid }).strict(),
  z.object({ op: z.literal('artboard.add'), id: uuid.optional(), pageId: uuid, title: nameStr.min(1).optional(), x: fieldSchemas.x.optional(), y: fieldSchemas.y.optional(), w: num(40, DESIGN_LIMITS.size).optional(), h: num(40, DESIGN_LIMITS.size).optional(), fill: color.optional(), layout: z.enum(['absolute', 'column']).optional(), heightMode: z.enum(['fixed', 'hug']).optional() }).strict(),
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
/** A saved component: a tree of { kind, set, children } with no ids — inserting one adds fresh elements, so it is just more operations. */
const componentNode = z.lazy(() => z.object({ kind: z.enum(ELEMENT_KIND_IDS), set: elementSetSchema, children: z.array(componentNode).max(60).optional() }).strict());
export const componentBodySchema = z.object({ name: z.string().trim().min(1).max(80), tree: componentNode }).strict();
export const COMPONENT_LIMIT = { nodes: 250, depth: 12 };
export const countNodes = (n, depth = 1) => { if (depth > COMPONENT_LIMIT.depth) return Infinity; return 1 + (n.children ?? []).reduce((a, c) => a + countNodes(c, depth + 1), 0); };
export const siteBodySchema = z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, 'Use 3–40 lower-case letters, numbers and dashes') }).strict();
export const designProjectPatchSchema = z.object({ title: nameStr.min(1), description: z.string().trim().max(500) }).partial().strict();

// ------------------------------------------------------------------------------------------------------------ rendering

const px = (n) => `${Math.round(n * 100) / 100}px`;
const FLEX_ALIGN = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' };
const FLEX_JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' };

/** The element as it is at one breakpoint: the desktop values, then the tablet ones on top, then (for mobile) the mobile ones. */
export function atBreakpoint(el, bp = 'desktop') {
  const r = el.responsive; if (!r || bp === 'desktop') return el;
  return { ...el, ...(r.tablet ?? {}), ...(bp === 'mobile' ? (r.mobile ?? {}) : {}) };
}
export const mediaUrl = (src, assets) => (src && ASSET_REF.test(src) ? (assets?.get?.(src.slice(6))?.url ?? '') : src);
const paint = (el, c, assets) => {
  const base = el.fill ? c(el.fill) : undefined;
  const layers = [];
  if (el.bgSrc && mediaUrl(el.bgSrc, assets)) layers.push(`url("${String(mediaUrl(el.bgSrc, assets)).replace(/["\\()\s]/g, encodeURIComponent)}") center / cover no-repeat`);
  if (el.fill && el.fill2) layers.push(`linear-gradient(${el.angle ?? 180}deg, ${c(el.fill)}, ${c(el.fill2)})`);
  if (!layers.length) return base ? { background: base } : {};
  return { background: [...layers, ...(base && !el.fill2 ? [base] : [])].join(', ') };
};

/**
 * CSS for one element as a style object (React uses it as is, the export turns it into text). `parentLayout` is the layout of the element's parent
 * (absolute, row, column or grid): inside an auto-layout frame an element is a flex or grid item, otherwise it sits at its x / y. Width and height are
 * fixed (px), fill (take the room) or hug (fit the content); `bp` picks the breakpoint whose overrides apply.
 */
const fontStack = (f) => (ASSET_REF.test(f) ? `"${assetFamily(f)}", ${FONT_FAMILIES.sans}` : FONT_FAMILIES[f] ?? FONT_FAMILIES.sans);
export function elementStyle(el0, tokens, parentLayout = 'absolute', bp = 'desktop', assets = null) {
  const marqueeItem = parentLayout === 'marquee'; if (marqueeItem) parentLayout = 'row'; // the children of a scrolling strip never shrink or wrap
  const el = atBreakpoint(el0, bp);
  const c = (v) => resolveColor(v, tokens);
  const flow = parentLayout !== 'absolute';
  const s = { boxSizing: 'border-box', margin: 0 };
  if (!flow) { s.position = 'absolute'; s.left = px(el.x); s.top = px(el.y); } else s.position = 'relative';
  const wm = el.widthMode ?? 'fixed'; const hm = el.heightMode ?? 'fixed';
  if (wm === 'fixed') { s.width = px(el.w); if (flow) s.flexShrink = 0; }
  else if (wm === 'hug') s.width = 'fit-content';
  else if (parentLayout === 'row') { s.flex = '1 1 0'; s.minWidth = 0; } else if (parentLayout === 'grid') s.width = 'auto'; else s.width = '100%';
  if (el.kind === 'line') s.height = 0;
  else if (hm === 'fixed') { if (el.kind === 'text') s.minHeight = px(el.h); else s.height = px(el.h); }
  else if (hm === 'hug') s.height = 'auto';
  else if (hm === 'screen') s.height = `${el.h}vh`;
  else if (parentLayout === 'column') { s.flex = '1 1 0'; s.minHeight = 0; } else if (parentLayout === 'row' || parentLayout === 'grid') s.alignSelf = 'stretch'; else s.height = '100%';
  if (el.maxWidth != null) { s.maxWidth = px(el.maxWidth); if (flow && wm === 'fill' && parentLayout === 'column') s.marginInline = 'auto'; }
  if (el.rotation) s.transform = `rotate(${el.rotation}deg)`;
  if (el.opacity !== 1) s.opacity = el.opacity;
  if (el.cover && flow && (el.kind === 'image' || el.kind === 'video')) Object.assign(s, { position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 0, flex: 'none' });
  if (el.sticky && flow) { s.position = 'sticky'; s.top = 0; s.zIndex = 50; }
  if (el.shadow && el.shadow !== 'none') s.boxShadow = SHADOWS[el.shadow];
  const border = el.stroke && el.strokeWidth > 0 ? `${px(el.strokeWidth)} solid ${c(el.stroke)}` : undefined;
  switch (el.kind) {
    case 'frame':
      Object.assign(s, paint(el, c, assets)); if (border) s.border = border;
      s.borderRadius = px(el.radius);
      if (el.clip) s.overflow = 'hidden';
      if (el.layout === 'grid') Object.assign(s, { display: 'grid', gridTemplateColumns: `repeat(${el.columns}, minmax(0, 1fr))`, gap: px(el.gap), padding: px(el.padding), alignItems: FLEX_ALIGN[el.alignItems] });
      else if (el.layout !== 'absolute') Object.assign(s, { display: 'flex', flexDirection: el.layout, gap: px(el.gap), padding: px(el.padding), alignItems: FLEX_ALIGN[el.alignItems], justifyContent: FLEX_JUSTIFY[el.justify], ...(el.wrap ? { flexWrap: 'wrap' } : {}) });
      break;
    case 'rect': Object.assign(s, paint(el, c, assets)); if (border) s.border = border; s.borderRadius = px(el.radius); break;
    case 'ellipse': Object.assign(s, paint(el, c, assets)); if (border) s.border = border; s.borderRadius = '50%'; break;
    case 'line': s.borderTop = `${px(Math.max(el.strokeWidth, 1))} solid ${c(el.stroke ?? 'token:ink')}`; break;
    case 'video': s.borderRadius = px(el.radius); s.objectFit = el.fit ?? 'cover'; s.background = '#000'; s.display = 'block'; if (hm === 'hug') s.height = 'auto'; break;
    case 'image': s.borderRadius = px(el.radius); s.objectFit = el.fit ?? 'cover'; if (hm !== 'fixed' && hm !== 'fill' && el.src) { s.height = 'auto'; } if (!el.src) s.background = 'repeating-linear-gradient(135deg, #eaecf0 0 10px, #f2f4f7 10px 20px)'; break;
    case 'text':
      Object.assign(s, { color: c(el.color), fontSize: px(el.fontSize), fontWeight: el.fontWeight, fontFamily: fontStack(el.fontFamily), lineHeight: el.lineHeight, letterSpacing: px(el.letterSpacing), textAlign: el.textAlign, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
      if (hm !== 'fill') { s.height = 'auto'; if (hm === 'hug') delete s.minHeight; }
      break;
    case 'button':
      Object.assign(s, { color: c(el.color), fontSize: px(el.fontSize), fontWeight: el.fontWeight, fontFamily: fontStack(el.fontFamily), display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', lineHeight: 1.2, borderRadius: px(el.radius), cursor: 'pointer', ...(el.padding ? { padding: `${px(el.padding * 0.55)} ${px(el.padding)}` } : {}) });
      if (el.fill) s.background = c(el.fill);
      if (border) s.border = border;
      break;
    default:
  }
  if (marqueeItem) { s.flexShrink = 0; s.whiteSpace = 'nowrap'; }
  if (el.kind === 'frame' && el.motion?.loop?.effect === 'marquee') s.overflow = 'hidden';
  return s;
}
export function artboardStyle(ab, tokens, bp = 'desktop') {
  const page = ab.layout === 'column';
  const s = { position: 'relative', width: px(page ? BREAKPOINTS[bp].width : ab.w), background: resolveColor(ab.fill, tokens), borderRadius: px(ab.radius ?? 0), overflow: 'hidden' };
  if (page) Object.assign(s, { display: 'flex', flexDirection: 'column', minHeight: px(ab.h), height: ab.heightMode === 'hug' ? 'auto' : px(ab.h) });
  else s.height = px(ab.h);
  return s;
}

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


// ------------------------------------------------------------------------------------------------------------ website export

const BP_MEDIA = { tablet: '(max-width:991px)', mobile: '(max-width:767px)' };
const DEFAULT_TAG = { frame: 'div', text: 'p', button: 'a', image: 'img', video: 'video', rect: 'div', ellipse: 'div', line: 'div' };
const rule = (sel, style) => { const t = cssText(style); return t ? `${sel}{${t}}` : ''; };
const KEYFRAMES = {
  fade: '@keyframes mv-fade{from{opacity:0}to{opacity:1}}',
  up: '@keyframes mv-up{from{opacity:0;translate:0 var(--mv-d,40px)}to{opacity:1;translate:0 0}}',
  down: '@keyframes mv-down{from{opacity:0;translate:0 calc(var(--mv-d,40px)*-1)}to{opacity:1;translate:0 0}}',
  left: '@keyframes mv-left{from{opacity:0;translate:var(--mv-d,40px) 0}to{opacity:1;translate:0 0}}',
  right: '@keyframes mv-right{from{opacity:0;translate:calc(var(--mv-d,40px)*-1) 0}to{opacity:1;translate:0 0}}',
  zoom: '@keyframes mv-zoom{from{opacity:0;scale:.82}to{opacity:1;scale:1}}',
  blur: '@keyframes mv-blur{from{opacity:0;filter:blur(14px)}to{opacity:1;filter:blur(0)}}',
  rise: '@keyframes mv-rise{from{clip-path:inset(0 0 100% 0);translate:0 20px}to{clip-path:inset(0 0 0 0);translate:0 0}}',
  float: '@keyframes mv-float{0%,100%{translate:0 0}50%{translate:0 -14px}}',
  pulse: '@keyframes mv-pulse{0%,100%{scale:1}50%{scale:1.06}}',
  spin: '@keyframes mv-spin{to{rotate:360deg}}',
  wiggle: '@keyframes mv-wiggle{0%,100%{rotate:-3deg}50%{rotate:3deg}}',
  marquee: '@keyframes mv-marquee{to{translate:-50% 0}}',
  hscroll: '@keyframes mv-hscroll{to{translate:calc(100vw - 100%) 0}}',
  parallax: '@keyframes mv-par{from{translate:0 var(--mv-pf)}to{translate:0 var(--mv-pt)}}',
};
/** CSS for one element's motion: the rules, and the keyframes it needs (named, so a page writes each once). `extraDelay` is the stagger from its parent. */
export function motionCss(cls, m, extraDelay = 0, { words = false, pin = null } = {}) {
  const rules = []; const used = new Set(); const anims = []; const timed = [];
  if (m.enter) {
    const e = m.enter; used.add(e.effect); const ease = MOTION_EASINGS[e.easing]; const base = e.delay + extraDelay;
    if (words) {
      const delay = `calc(${base}ms + var(--i) * ${e.wordDelay ?? 60}ms)`; const a = `mv-${e.effect} ${e.duration}ms ${ease} ${delay} backwards`;
      rules.push(`.${cls} .w{display:inline-block;--mv-d:${e.distance}px${e.on === 'load' ? `;animation:${a}` : ''}}`);
      if (e.on === 'scroll') rules.push(`@supports (animation-timeline:view()){.${cls} .w{animation:${a};animation-timeline:view();animation-range:entry calc(var(--i) * 3%) entry calc(45% + var(--i) * 3%)}}`);
    } else {
      if (e.on === 'load') anims.push(`mv-${e.effect} ${e.duration}ms ${ease} ${base}ms backwards`);
      else timed.push(`mv-${e.effect} ${e.duration}ms ${ease} ${base}ms backwards`);
      if (['up', 'down', 'left', 'right'].includes(e.effect)) rules.push(`.${cls}{--mv-d:${e.distance}px}`);
    }
  }
  if (m.loop && m.loop.effect !== 'marquee') { used.add(m.loop.effect); anims.push(`mv-${m.loop.effect} ${m.loop.duration}ms ${m.loop.effect === 'spin' ? 'linear' : 'ease-in-out'} infinite`); }
  if (anims.length) rules.push(`.${cls}{animation:${anims.join(',')}}`);
  if (m.parallax) { used.add('parallax'); timed.push('mv-par linear both'); rules.push(`.${cls}{--mv-pf:${m.parallax}px;--mv-pt:${-m.parallax}px}`); }
  if (timed.length) {
    const ranges = timed.map((t) => (t.startsWith('mv-par') ? 'cover' : 'entry 0% entry 55%'));
    rules.push(`@supports (animation-timeline:view()){.${cls}{animation:${[...anims, ...timed].join(',')};animation-timeline:${[...anims.map(() => 'auto'), ...timed.map(() => 'view()')].join(',')};animation-range:${[...anims.map(() => 'normal'), ...ranges].join(',')}}}`);
  }
  if (m.pin) rules.push(`.${cls}{view-timeline:--p${cls} block}`);
  if (m.hscroll && pin) { used.add('hscroll'); rules.push(`@supports (animation-timeline:view()){.${cls}{animation:mv-hscroll linear both;animation-timeline:${pin};animation-range:contain 0% contain 100%}}`); }
  if (m.hover && Object.keys(m.hover).length) {
    const h = m.hover; const d = {};
    if (h.scale != null && h.scale !== 1) d.scale = String(h.scale);
    if (h.y) d.translate = `0 ${h.y}px`;
    if (h.rotate) d.rotate = `${h.rotate}deg`;
    if (h.lift) d['box-shadow'] = '0 18px 40px -12px rgba(0,0,0,.35)';
    rules.push(`.${cls}{transition:background-color .25s,color .25s,box-shadow .35s,scale .35s cubic-bezier(.22,1,.36,1),translate .35s cubic-bezier(.22,1,.36,1),rotate .35s cubic-bezier(.22,1,.36,1)}`);
    rules.push(rule(`.${cls}:hover`, d));
  }
  return { rules: rules.join(''), keyframes: [...used].map((u) => KEYFRAMES[u]).join('') };
}
const diffStyle = (from, to) => { const out = {}; for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) if (from[k] !== to[k]) out[k] = to[k] ?? 'initial'; return out; };

/** Where a link goes in the published site: `/pricing` → this site's page, everything else is left as written. */
export function resolveHref(href, { base, slugs, preview }) {
  if (!href) return null;
  if (!href.startsWith('/')) return href;
  const slug = href.replace(/^\/+|\/+$/g, '');
  if (preview) return `#page-${slug || 'home'}`;
  if (slug && !slugs.has(slug)) return `${base}/${slug}`;
  return slug ? `${base}/${slug}` : `${base}/`;
}

/**
 * One website page as a complete HTML document: semantic tags, one small class per element, and a stylesheet with the desktop rules and the tablet and
 * mobile differences as media queries. Text is escaped, links and images were validated when they were saved, and there is no script at all.
 */
export function siteToHtml({ site, page, artboard, elements, tokens, pages, base, preview = false, assets = [] }) {
  const tk = new Map(tokens.map((t) => [t.key, t.value]));
  const am = new Map(assets.map((a) => [a.id, a])); const fontsUsed = new Set();
  const slugs = new Set(pages.map((p) => p.slug).filter(Boolean));
  const byParent = new Map();
  for (const e of elements) { const k = e.parentId ?? ''; if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(e); }
  for (const list of byParent.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
  const css = { base: [], tablet: [], mobile: [] }; let n = 0; const frames = new Set();
  const tagOf = (e) => { const t = e.tag && e.tag !== 'auto' ? e.tag : (e.kind === 'button' ? (e.href ? 'a' : 'button') : DEFAULT_TAG[e.kind]); return (KIND_TAGS[e.kind] ?? ['auto']).includes(t) || t === DEFAULT_TAG[e.kind] ? t : DEFAULT_TAG[e.kind]; };
  let wi = 0;
  const node = (e, parentLayout, extra = 0, pin = null) => {
    const d = atBreakpoint(e, 'desktop'); const tab = atBreakpoint(e, 'tablet'); const mob = atBreakpoint(e, 'mobile');
    const hidden = (x) => (x.hidden ? { display: 'none' } : {});
    const cls = `c${(n += 1).toString(36)}`;
    const sd = { ...elementStyle(e, tk, parentLayout, 'desktop', am), ...hidden(d) }; const st = { ...elementStyle(e, tk, parentLayout, 'tablet', am), ...hidden(tab) }; const sm = { ...elementStyle(e, tk, parentLayout, 'mobile', am), ...hidden(mob) };
    css.base.push(rule(`.${cls}`, sd));
    const hover = { ...(e.hoverFill ? { background: resolveColor(e.hoverFill, tk) } : {}), ...(e.hoverColor ? { color: resolveColor(e.hoverColor, tk) } : {}) };
    if (Object.keys(hover).length) { css.base.push(rule(`.${cls}`, { transition: 'background-color .15s, color .15s, box-shadow .15s' })); css.base.push(rule(`a.${cls}:hover,button.${cls}:hover,.${cls}:hover`, hover)); }
    const dt = diffStyle(sd, st); const dm = diffStyle(st, sm);
    if (Object.keys(dt).length) css.tablet.push(rule(`.${cls}`, dt)); if (Object.keys(dm).length) css.mobile.push(rule(`.${cls}`, dm));
    const mo = e.motion ?? {}; const words = e.kind === 'text' && mo.enter?.by === 'word'; const myPin = mo.pin ? `--p${cls}` : pin;
    if (Object.keys(mo).length) { const mc = motionCss(cls, mo, extra, { words, pin }); css.base.push(mc.rules); if (mc.keyframes) frames.add(mc.keyframes); }
    if (ASSET_REF.test(e.fontFamily ?? '')) fontsUsed.add(e.fontFamily);
    const tag = tagOf(e); const href = resolveHref(e.href, { base, slugs, preview });
    const aria = e.name && e.kind === 'ellipse' ? ` aria-hidden="true"` : '';
    const step = e.motion?.stagger ?? 0; const marquee = e.kind === 'frame' && e.motion?.loop?.effect === 'marquee';
    const render = () => (byParent.get(e.id) ?? []).map((k, i) => node(k, marquee ? 'marquee' : e.layout, step * i, myPin)).join('');
    let kids = render();
    if (marquee) {
      const gap = px(atBreakpoint(e, 'desktop').gap ?? 0); frames.add(KEYFRAMES.marquee);
      css.base.push(`.${cls}{overflow:hidden;display:block}.${cls}-t{display:flex;width:max-content;animation:mv-marquee ${e.motion.loop.duration}ms linear infinite}.${cls}:hover .${cls}-t{animation-play-state:paused}.${cls}-g{display:flex;flex:none;gap:${gap};align-items:center;padding-right:${gap}}`);
      kids = `<div class="${cls}-t"><div class="${cls}-g">${kids}</div><div class="${cls}-g" aria-hidden="true">${render()}</div></div>`;
    }
    const link = tag === 'a' ? ` href="${esc(href ?? '#')}"` : '';
    let html;
    const url = mediaUrl(e.src, am);
    if (e.kind === 'image') html = url ? `<img class="${cls}" src="${esc(url)}" alt="${esc(e.alt)}" loading="lazy" decoding="async">` : `<div class="${cls}" role="img" aria-label="${esc(e.alt)}"></div>`;
    else if (e.kind === 'video') { const poster = mediaUrl(e.poster, am); html = url ? `<video class="${cls}" src="${esc(url)}"${poster ? ` poster="${esc(poster)}"` : ''} ${e.autoplay ? 'autoplay muted loop playsinline' : 'controls'} preload="${e.autoplay ? 'auto' : 'metadata'}" aria-label="${esc(e.alt)}"></video>` : `<div class="${cls}" role="img" aria-label="${esc(e.alt)}"></div>`; }
    else if (words) {
      const inner = String(e.text).split('\n').map((line) => line.split(/\s+/).filter(Boolean).map((w) => { const i = wi; wi += 1; return `<span class="w" style="--i:${i}">${esc(w)}</span>`; }).join(' ')).join('<br>'); wi = 0;
      html = `<${tag} class="${cls}"${link} aria-label="${esc(e.text)}"><span aria-hidden="true">${inner}</span></${tag}>`;
    }
    else if (e.kind === 'text' || e.kind === 'button') html = `<${tag} class="${cls}"${link}${tag === 'button' ? ' type="button"' : ''}>${esc(e.text)}</${tag}>`;
    else html = `<${tag} class="${cls}"${link}${aria}>${kids}</${tag}>`;
    if (e.menu && e.kind === 'frame') {
      const mid = `m${cls}`; const bg = e.fill ? resolveColor(e.fill, tk) : '#111111';
      css.mobile.push(`.${cls}{display:none!important;position:absolute!important;left:0;right:0;top:100%;flex-direction:column!important;align-items:flex-start!important;gap:20px!important;padding:24px!important;width:auto!important;background:${bg}!important;z-index:60}#${mid}:checked~.${cls}{display:flex!important}.${cls}-m{display:flex}`);
      css.base.push(`.${cls}-m{display:none;margin-left:auto;cursor:pointer;width:28px;height:20px;flex-direction:column;justify-content:space-between;--mc:${resolveColor(e.color, tk) ?? '#000'}}.${cls}-m i{display:block;height:2px;border-radius:2px;background:var(--mc);transition:transform .3s,opacity .3s}#${mid}:checked+.${cls}-m i:nth-child(1){transform:translateY(9px) rotate(45deg)}#${mid}:checked+.${cls}-m i:nth-child(2){opacity:0}#${mid}:checked+.${cls}-m i:nth-child(3){transform:translateY(-9px) rotate(-45deg)}#${mid}:focus-visible+.${cls}-m{outline:2px solid var(--mc);outline-offset:6px}.mt{position:absolute;opacity:0;pointer-events:none}`);
      html = `<input type="checkbox" id="${mid}" class="mt" aria-label="Toggle menu"><label for="${mid}" class="${cls}-m"><i></i><i></i><i></i></label>${html}`;
    }
    return href && tag !== 'a' && e.kind !== 'text' && e.kind !== 'button' ? `<a href="${esc(href)}" style="display:contents">${html}</a>` : html;
  };
  const body = (byParent.get('') ?? []).map((e) => node(e, 'column')).join('');
  const bg = resolveColor(artboard.fill, tk);
  const title = page.seoTitle || (page.slug ? `${page.name} — ${site.title}` : site.title);
  const desc = page.seoDescription || site.description || '';
  const FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };
  const faces = [...fontsUsed].map((f) => { const a = am.get(f.slice(6)); return a ? `@font-face{font-family:"${assetFamily(f)}";src:url("${a.url}") format("${FORMATS[a.ext] ?? 'woff2'}");font-weight:100 900;font-display:swap}` : ''; }).join('');
  const transitions = '@view-transition{navigation:auto}::view-transition-old(root){animation:vt-out .3s ease both}::view-transition-new(root){animation:vt-in .55s cubic-bezier(.22,1,.36,1) both}@keyframes vt-out{to{opacity:0}}@keyframes vt-in{from{opacity:0;transform:translateY(24px)}}';
  const sheet = `${faces}${transitions}*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:${bg};font-family:${FONT_FAMILIES.sans};-webkit-font-smoothing:antialiased}a{color:inherit;text-decoration:none}img{display:block;max-width:100%}.pg{display:flex;flex-direction:column;min-height:100vh;overflow-x:clip}${[...frames].join('')}${css.base.join('')}@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}@view-transition{navigation:none}}${css.tablet.length ? `@media ${BP_MEDIA.tablet}{${css.tablet.join('')}}` : ''}${css.mobile.length ? `@media ${BP_MEDIA.mobile}{${css.mobile.join('')}}` : ''}`;
  const canonical = '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${desc ? `<meta name="description" content="${esc(desc)}">` : ''}<meta property="og:title" content="${esc(title)}">${desc ? `<meta property="og:description" content="${esc(desc)}">` : ''}<meta property="og:type" content="website"><meta name="theme-color" content="${esc(bg)}">${canonical}<style>${sheet}</style></head><body><div class="pg">${body}</div></body></html>`;
}
