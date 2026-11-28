import { useState } from 'react';
import { BREAKPOINTS, PRESET_SIZES, RESPONSIVE_KEYS, atBreakpoint, resolveColor } from '@app/shared';
import { Button } from '../../components/ui/Button.jsx';
import { ColorPicker } from '../../components/ui/ColorPicker.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Switch } from '../../components/ui/Switch.jsx';
import { Textarea } from '../../components/ui/Textarea.jsx';
import { AssetsDialog } from './Assets.jsx';
import { MotionSection } from './Motion.jsx';
import { useAssets, useArtboardIndex, useBreakpoint, useProject, useSelection, useTokenList, useVersion } from './store.js';

const Section = ({ title, children, action }) => (
  <section className="space-y-3 border-b border-line px-4 py-4 last:border-b-0">
    <div className="flex items-center justify-between"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>{action}</div>
    {children}
  </section>
);
const same = (rows, key) => (rows.every((r) => r[key] === rows[0][key]) ? rows[0][key] : undefined);
const clamp = (n, min, max) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));

/** A number: shown as typed, committed on Enter or when leaving the field; bounds come from the server's catalogue. */
function NumberField({ label, value, spec, onCommit, scale = 1, suffix }) {
  const shown = value === undefined ? '' : String(Math.round(value * scale * 100) / 100);
  const commit = (raw) => { if (raw === shown) return; if (raw === '') { if (spec.nullable) onCommit(null); return; } const n = Number(raw); if (!Number.isFinite(n)) return; onCommit(clamp(n / scale, spec.min, spec.max)); };
  return <Input key={shown} label={label} inputMode="decimal" defaultValue={shown} placeholder={value === undefined ? 'Mixed' : undefined} suffix={suffix ?? (spec.unit ? <span className="text-xs text-muted">{spec.unit}</span> : null)}
    onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = shown; e.target.blur(); } }} />;
}

/** A picture or video: pick an uploaded file (stored as asset:<id>), or type an https address. */
function MediaField({ label, value, spec, store, onCommit, kinds }) {
  const [open, setOpen] = useState(false); useAssets(store);
  const asset = typeof value === 'string' && value.startsWith('asset:') ? store.assets.get(value.slice(6)) : null;
  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium text-ink">{label}</span>
      {asset ? (
        <div className="flex items-center gap-2 rounded-lg border border-line p-1.5">
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-surface-2">{asset.kind === 'image' ? <img src={asset.url} alt="" className="size-full object-cover" /> : <Icon name="play" className="size-4 text-muted" />}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-ink">{asset.name}</span>
          <Button size="sm" variant="neutral" onClick={() => setOpen(true)}>Change</Button><Button size="sm" variant="ghost" onClick={() => onCommit(spec.nullable ? null : '')}>Remove</Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Input key={String(value)} aria-label={label} className="min-w-0 flex-1" defaultValue={value ?? ''} placeholder="https://…" maxLength={spec.max} onBlur={(e) => e.target.value !== (value ?? '') && onCommit(e.target.value || (spec.nullable ? null : ''))} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
          <Button variant="neutral" onClick={() => setOpen(true)}>Browse</Button>
        </div>
      )}
      {open && <AssetsDialog store={store} pick={kinds} onPick={(a) => { setOpen(false); onCommit(`asset:${a.id}`); }} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** The typeface: the built-in stacks and every font uploaded to this design. */
function FontField({ label, value, spec, store, onCommit }) {
  const [open, setOpen] = useState(false); useAssets(store);
  const fonts = store.assetList.filter((a) => a.kind === 'font');
  const options = [...spec.options.map((o) => ({ value: o, label: o[0].toUpperCase() + o.slice(1) })), ...fonts.map((f) => ({ value: `asset:${f.id}`, label: f.name.replace(/\.[^.]+$/, '') })), { value: '__upload', label: 'Upload a font…' }];
  return (
    <>
      <Select label={label} options={options} value={value === undefined ? '' : String(value)} placeholder="Mixed" onChange={(v) => (v === '__upload' ? setOpen(true) : onCommit(v))} />
      {open && <AssetsDialog store={store} pick="font" onPick={(a) => { setOpen(false); onCommit(`asset:${a.id}`); }} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A colour: a token (restyles everywhere it is used), no colour, or a custom hex. */
function ColorField({ label, value, nullable, tokens, onCommit }) {
  const map = new Map(tokens.map((t) => [t.key, t.value]));
  const mode = value === undefined ? '__mixed' : value === null ? '__none' : value.startsWith('token:') ? value : '__custom';
  const options = [...(value === undefined ? [{ value: '__mixed', label: 'Mixed' }] : []), { value: '__custom', label: 'Custom colour' }, ...(nullable ? [{ value: '__none', label: 'None' }] : []), ...tokens.map((t) => ({ value: `token:${t.key}`, label: t.label }))];
  const pick = (v) => { if (v === '__none') onCommit(null); else if (v === '__custom') onCommit(value && value !== undefined ? (resolveColor(value, map)?.slice(0, 7) ?? '#7f56d9') : '#7f56d9'); else if (v !== '__mixed') onCommit(v); };
  return (
    <div className="space-y-2">
      <Select label={label} options={options} value={mode} onChange={pick} />
      {mode === '__custom' && <ColorPicker label={`${label} colour`} value={value} onCommit={onCommit} />}
    </div>
  );
}

function Field({ name, spec, rows, store, meta, tokens, index }) {
  const value = same(rows, name);
  const ids = rows.map((r) => r.id);
  const set = (v) => store.setProps(ids, { [name]: v });
  switch (spec.control) {
    case 'number': return <NumberField label={spec.label} value={value} spec={spec} onCommit={set} />;
    case 'range': return <NumberField label={`${spec.label} %`} value={value} spec={{ min: 0, max: 1 }} scale={100} onCommit={set} />;
    case 'color': return <ColorField label={spec.label} value={value} nullable={spec.nullable} tokens={tokens} onCommit={set} />;
    case 'bool': return <Switch label={spec.label} checked={value === true} onChange={(e) => set(e.target.checked)} />;
    case 'enum': return <Select label={spec.label} options={spec.options.map((o) => ({ value: o, label: o[0].toUpperCase() + o.slice(1) }))} value={value === undefined ? '' : String(value)} placeholder={value === undefined ? 'Mixed' : undefined} onChange={(v) => set(name === 'fontWeight' ? Number(v) : v)} />;
    case 'artboard': return <Select label={spec.label} options={[{ value: '', label: 'Nothing' }, ...index.filter((a) => !rows.some((r) => r.artboardId === a.id)).map((a) => ({ value: a.id, label: a.title }))]} value={value ?? ''} onChange={(v) => set(v || null)} />;
    case 'font': return <FontField label={spec.label} value={value} spec={spec} store={store} onCommit={set} />;
    case 'text': if (spec.media) return <MediaField label={spec.label} value={value} spec={spec} store={store} onCommit={set} kinds={spec.media} />; return name === 'text'
      ? <Textarea key={String(value)} label={spec.label} rows={3} defaultValue={value ?? ''} placeholder={value === undefined ? 'Mixed' : undefined} maxLength={spec.max} onBlur={(e) => e.target.value !== (value ?? '') && set(e.target.value)} />
      : <Input key={String(value)} label={spec.label} defaultValue={value ?? ''} placeholder={name === 'src' ? 'https://…' : undefined} maxLength={spec.max} onBlur={(e) => e.target.value !== (value ?? '') && set(e.target.value || (spec.nullable || name === 'src' ? null : ''))} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />;
    default: return null;
  }
}

const HALF = new Set(['x', 'y', 'w', 'h', 'rotation', 'widthMode', 'heightMode', 'maxWidth', 'columns', 'wrap', 'angle', 'tag', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'gap', 'padding', 'strokeWidth', 'radius', 'textAlign', 'alignItems', 'justify', 'layout', 'fontFamily', 'shadow']);

function ElementProps({ store, meta, rows: base }) {
  const tokens = useTokenList(store); const index = useArtboardIndex(store); const bp = useBreakpoint(store);
  const rows = base.map((r) => ({ ...atBreakpoint(r, bp), id: r.id, responsive: r.responsive })); // what the viewer sees at this breakpoint
  const kinds = [...new Set(rows.map((r) => r.kind))];
  const allowed = kinds.map((k) => new Set(meta.kinds.find((x) => x.id === k).props)).reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
  const first = meta.kinds.find((x) => x.id === kinds[0]);
  const frames = rows.every((r) => r.kind === 'frame');
  const hasLayout = frames && rows.every((r) => r.layout && r.layout !== 'absolute');
  const isGrid = frames && rows.every((r) => r.layout === 'grid');
  const overridden = bp !== 'desktop' ? [...new Set(base.flatMap((r) => Object.keys(r.responsive?.[bp] ?? {})))] : [];
  const hide = (p, g) => (['insetTop', 'insetRight', 'insetBottom', 'insetLeft'].includes(p) && !rows.every((r) => r.position !== 'flow')) || (['curve'].includes(p) && false) || (g === 'layout' && !frames) || (['gap', 'alignItems', 'justify', 'wrap'].includes(p) && !hasLayout) || (p === 'padding' && !hasLayout && !rows.every((r) => r.kind === 'button')) || (p === 'columns' && !isGrid) || (['x', 'y', 'rotation'].includes(p) && rows.every((r) => store.elements.get(r.id)?.parentId ? store.elements.get(store.elements.get(r.id).parentId).layout !== 'absolute' : store.artboards.get(store.elements.get(r.id)?.artboardId)?.layout === 'column'));
  return (
    <>
      <Section title={kinds.length === 1 ? first.label : `${rows.length} elements`} action={<span className="text-xs text-muted">{rows.length === 1 ? rows[0].name || '' : ''}</span>}>
        <Input key={rows.map((r) => r.name).join('|')} label="Name" defaultValue={rows.length === 1 ? rows[0].name : ''} placeholder={rows.length > 1 ? 'Several' : first.label} maxLength={80} onBlur={(e) => e.target.value.trim() !== (rows.length === 1 ? rows[0].name : '') && store.set(rows.map((r) => r.id), { name: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
        {bp !== 'desktop' && (
          <div className="rounded-lg bg-accent-soft p-3 text-xs text-ink">
            <p className="font-semibold">Editing {BREAKPOINTS[bp].label.toLowerCase()}</p>
            <p className="mt-0.5 text-muted">Layout, size, spacing and text size you change here apply from {BREAKPOINTS[bp].max}px down. {overridden.length ? `Changed here: ${overridden.join(', ')}.` : 'Nothing changed yet.'}</p>
            {overridden.length > 0 && <Button className="mt-2" size="sm" variant="neutral" onClick={() => store.clearOverrides(rows.map((r) => r.id))}>Reset to {bp === 'mobile' ? 'tablet' : 'desktop'}</Button>}
          </div>
        )}
      </Section>
      {meta.groups.map((g) => {
        const names = Object.keys(meta.props).filter((p) => meta.props[p].group === g.id && allowed.has(p) && !hide(p, g.id));
        if (!names.length) return null;
        return (
          <Section key={g.id} title={g.label}>
            {g.id === 'geometry' && bp === 'desktop' && rows.every((r) => !r.locked) && <div className="flex flex-wrap gap-1.5">{['left', 'center', 'right', 'top', 'middle', 'bottom'].map((a) => <Button key={a} size="sm" variant="neutral" onClick={() => store.align(a)}>{a[0].toUpperCase() + a.slice(1)}</Button>)}</div>}
            <div className="grid grid-cols-2 gap-x-3 gap-y-3">
              {names.map((n) => <div key={n} className={`${HALF.has(n) ? '' : 'col-span-2'} ${bp !== 'desktop' && RESPONSIVE_KEYS.includes(n) ? '' : ''}`}><Field name={n} spec={meta.props[n]} rows={rows} store={store} meta={meta} tokens={tokens} index={index} /></div>)}
            </div>
          </Section>
        );
      })}
      <MotionSection store={store} rows={base} />
    </>
  );
}

function ArtboardProps({ store, meta, rows }) {
  const tokens = useTokenList(store); const ids = rows.map((r) => r.id);
  const set = (part) => store.set(ids, part);
  const preset = PRESET_SIZES.find((p) => p.w === same(rows, 'w') && p.h === same(rows, 'h'));
  return (
    <>
      <Section title="Artboard" action={<Button size="sm" variant="ghost" onClick={() => store.remove(ids)}><Icon name="trash" className="size-4" />Delete</Button>}>
        <Input key={rows.map((r) => r.title).join('|')} label="Name" defaultValue={rows.length === 1 ? rows[0].title : ''} placeholder="Several" maxLength={80} onBlur={(e) => e.target.value.trim() && rows.length === 1 && e.target.value.trim() !== rows[0].title && set({ title: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
        <Select label="Type" options={[{ value: 'absolute', label: 'Fixed canvas' }, { value: 'column', label: 'Website page (flows)' }]} value={same(rows, 'layout') ?? 'absolute'} onChange={(v) => set({ layout: v, heightMode: v === 'column' ? 'hug' : 'fixed' })} />
        <Select label="Size" placeholder="Custom" options={PRESET_SIZES.map((p) => ({ value: p.id, label: `${p.label} · ${p.w}×${p.h}` }))} value={preset?.id ?? ''} onChange={(v) => { const p = PRESET_SIZES.find((x) => x.id === v); if (p) set({ w: p.w, h: p.h }); }} />
        <div className="grid grid-cols-2 gap-3">
          {['x', 'y'].map((n) => <NumberField key={n} label={n.toUpperCase()} value={same(rows, n)} spec={{ ...meta.props[n] }} onCommit={(v) => set({ [n]: v })} />)}
          {['w', 'h'].map((n) => <NumberField key={n} label={n === 'w' ? 'Width' : 'Height'} value={same(rows, n)} spec={{ min: 40, max: meta.limits.size }} onCommit={(v) => set({ [n]: v })} />)}
        </div>
      </Section>
      <Section title="Appearance">
        <ColorField label="Background" value={same(rows, 'fill')} tokens={tokens} onCommit={(v) => set({ fill: v })} />
        <NumberField label="Corner radius" value={same(rows, 'radius')} spec={{ min: 0, max: 200 }} onCommit={(v) => set({ radius: v })} />
      </Section>
    </>
  );
}

let nextToken = 1;
function ProjectProps({ store }) {
  const project = useProject(store); const tokens = useTokenList(store);
  const rename = (title) => title.trim() && title.trim() !== project.title && store.commit([{ op: 'project.set', set: { title: title.trim() } }]);
  const addToken = () => { let key; do { key = `colour-${nextToken++}`; } while (store.tokens.has(key)); store.commit([{ op: 'token.set', token: { key, label: `Colour ${nextToken - 1}`, value: '#98a2b3' } }]); };
  return (
    <>
      <Section title="Design">
        <Input key={project.title} label="Name" defaultValue={project.title} maxLength={80} onBlur={(e) => rename(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
        <p className="text-xs text-muted">Select an artboard or an element to edit it. Press Space and drag to pan, Ctrl or ⌘ and scroll to zoom.</p>
      </Section>
      <Section title="Colours" action={<Button size="sm" variant="ghost" onClick={addToken}><Icon name="plus" className="size-4" />Add</Button>}>
        <p className="text-xs text-muted">Elements that use a colour follow it when you change it here.</p>
        <ul className="space-y-3">
          {tokens.map((t) => (
            <li key={t.key} className="flex items-end gap-2">
              <div className="min-w-0 flex-1 space-y-1"><p className="text-xs font-medium text-muted">{t.label}</p><ColorPicker label={t.label} value={t.value} onCommit={(hex) => hex !== t.value && store.commit([{ op: 'token.set', token: { key: t.key, label: t.label, value: hex.slice(0, 7) } }])} /></div>
              <Button size="icon" variant="ghost" aria-label={`Remove ${t.label}`} onClick={() => store.commit([{ op: 'token.remove', key: t.key }])}><Icon name="trash" className="size-4" /></Button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

/** The right-hand panel. What it shows comes from the server's catalogue: each element kind lists its properties and each property its control and bounds. */
export function Properties({ store, meta }) {
  useVersion(store);
  const selection = useSelection(store);
  const rows = selection.map((id) => store.elements.get(id) ?? store.artboards.get(id)).filter(Boolean);
  const abs = rows.filter((r) => store.artboards.has(r.id)); const els = rows.filter((r) => store.elements.has(r.id));
  let body;
  if (!rows.length) body = <ProjectProps store={store} />;
  else if (abs.length && els.length) body = <Section title="Selection"><p className="text-sm text-muted">Select artboards or elements, not both, to edit them together.</p></Section>;
  else if (abs.length) body = <ArtboardProps store={store} meta={meta} rows={abs} />;
  else body = <ElementProps store={store} meta={meta} rows={els} />;
  return <div className="h-full overflow-y-auto" aria-label="Properties">{body}</div>;
}
