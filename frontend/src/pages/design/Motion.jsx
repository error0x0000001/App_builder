import { EASINGS, MOTION_PRESETS, TRIGGERS } from '@app/shared';
import { Button } from '../../components/ui/Button.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Switch } from '../../components/ui/Switch.jsx';

const ANIMATED = new Set(['load', 'view', 'scroll', 'loop']);
const NEW_RULE = { on: 'view', duration: 800, delay: 0, easing: 'smooth', from: { opacity: 0, y: 40 } };
const STYLE_KEYS = [['opacity', 'Opacity (0–1)'], ['x', 'Move sideways (px, %, or end)'], ['y', 'Move up / down (px or %)'], ['scale', 'Scale'], ['rotate', 'Rotate (°)'], ['blur', 'Blur (px)'], ['reveal', 'Hide from the bottom (%)'], ['lift', 'Shadow'], ['hidden', 'Hidden']];
const BOOL = new Set(['lift', 'hidden']);

/** The style a rule applies: only the properties you add are changed. One editor for "from", "to" and "while active". */
function StyleEditor({ title, value = {}, onChange, hint }) {
  const set = (k, v) => { const next = { ...value }; if (v === undefined) delete next[k]; else next[k] = v; onChange(Object.keys(next).length ? next : undefined); };
  const parse = (k, raw) => { if (k === 'x' || k === 'y') { const t = raw.trim(); if (/^-?\d+(\.\d+)?%$/.test(t) || t === 'end') return t; const n = Number(t); return Number.isFinite(n) ? n : undefined; } const n = Number(raw); return Number.isFinite(n) ? n : undefined; };
  const free = STYLE_KEYS.filter(([k]) => value[k] === undefined);
  return (
    <div className="space-y-2 rounded-lg border border-line p-2.5">
      <p className="text-xs font-semibold text-ink">{title}{hint && <span className="ml-1 font-normal text-muted">{hint}</span>}</p>
      {STYLE_KEYS.filter(([k]) => value[k] !== undefined).map(([k, label]) => (
        <div key={k} className="flex items-end gap-2">
          {BOOL.has(k)
            ? <div className="min-w-0 flex-1"><Switch label={label} checked={Boolean(value[k])} onChange={(e) => set(k, e.target.checked)} /></div>
            : <Input key={`${k}${value[k]}`} label={label} className="min-w-0 flex-1" inputMode="decimal" defaultValue={String(value[k])} onBlur={(e) => { const v = parse(k, e.target.value); if (v !== undefined && v !== value[k]) set(k, v); }} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />}
          <Button size="icon" variant="ghost" className="mb-0.5 size-8" aria-label={`Remove ${label}`} onClick={() => set(k, undefined)}><Icon name="x" className="size-4" /></Button>
        </div>
      ))}
      {free.length > 0 && <Select label="" aria-label="Add a property" placeholder="+ Change a property…" options={free.map(([k, l]) => ({ value: k, label: l }))} value="" onChange={(k) => set(k, BOOL.has(k) ? true : k === 'opacity' ? 0 : k === 'scale' ? 0.9 : k === 'x' || k === 'y' ? 40 : k === 'reveal' ? 100 : k === 'blur' ? 10 : 0)} />}
    </div>
  );
}

function RuleCard({ rule, index, rows, onChange, onRemove }) {
  const animated = ANIMATED.has(rule.on); const isText = rows.every((r) => r.kind === 'text'); const isFrame = rows.every((r) => r.kind === 'frame');
  const patch = (p) => onChange({ ...rule, ...p });
  const num = (label, value, key, min, max) => <Input key={`${key}${value}`} label={label} inputMode="decimal" defaultValue={value ?? ''} onBlur={(e) => { const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n) && n !== value) patch({ [key]: Math.min(max, Math.max(min, Math.round(n))) }); }} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />;
  const targets = [{ value: 'self', label: 'This element' }, ...(isFrame ? [{ value: 'children', label: 'Each child, one after another' }] : []), ...(isText ? [{ value: 'words', label: 'Each word' }, { value: 'chars', label: 'Each letter' }] : [])];
  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
      <div className="flex items-end gap-2">
        <Select label={`Rule ${index + 1} — when…`} className="min-w-0 flex-1" options={TRIGGERS.map((t) => ({ value: t.id, label: t.label }))} value={rule.on}
          onChange={(on) => { const next = { ...rule, on }; if (ANIMATED.has(on) && !ANIMATED.has(rule.on)) { next.from = next.set; delete next.set; } else if (!ANIMATED.has(on) && ANIMATED.has(rule.on)) { next.set = next.to ?? next.from; delete next.from; delete next.to; } onChange(next); }} />
        <Button size="icon" variant="ghost" className="mb-0.5 size-8" aria-label={`Remove rule ${index + 1}`} onClick={onRemove}><Icon name="trash" className="size-4" /></Button>
      </div>
      {animated ? (
        <>
          <StyleEditor title="Starts from" hint="(then ends at the normal look)" value={rule.from} onChange={(from) => patch({ from })} />
          {(rule.on === 'loop' || rule.on === 'scroll') && <StyleEditor title="Ends at" value={rule.to} onChange={(to) => patch({ to })} />}
        </>
      ) : <StyleEditor title="While active, change" value={rule.set} onChange={(set) => patch({ set })} />}
      <div className="grid grid-cols-2 gap-3">
        {rule.on !== 'scroll' && num('Duration (ms)', rule.duration, 'duration', 50, 120000)}
        {animated && rule.on !== 'scroll' && num('Delay (ms)', rule.delay, 'delay', 0, 10000)}
        <Select label="Easing" options={Object.keys(EASINGS).map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }))} value={rule.easing} onChange={(easing) => patch({ easing })} />
        {animated && targets.length > 1 && <Select label="Applies to" options={targets} value={rule.each ?? 'self'} onChange={(each) => patch({ each: each === 'self' ? undefined : each })} />}
        {animated && (rule.each === 'children' || rule.each === 'words' || rule.each === 'chars') && num('Stagger (ms)', rule.stagger ?? 70, 'stagger', 0, 1000)}
        {rule.on === 'scroll' && <Select label="While" options={[{ value: 'entry', label: 'Entering the screen' }, { value: 'cover', label: 'Crossing the screen' }, { value: 'contain', label: 'Filling the screen' }, { value: 'exit', label: 'Leaving the screen' }]} value={rule.range ?? 'cover'} onChange={(range) => patch({ range })} />}
        {rule.on === 'scroll' && num('Follow the parent N levels up', rule.levels ?? 0, 'levels', 0, 4)}
      </div>
      {rule.on === 'loop' && <Switch label="Play back and forth" checked={Boolean(rule.alternate)} onChange={(e) => patch({ alternate: e.target.checked || undefined })} />}
      {rule.on === 'toggle' && <p className="text-xs text-muted">Needs a frame above with “Holds a toggle” on, and something inside it with “Clicking me flips the toggle”.</p>}
      {rule.on === 'parentHover' && <p className="text-xs text-muted">Tip: set this element's opacity to 0 and the rule to opacity 1 to reveal it when the parent is hovered.</p>}
    </div>
  );
}

/** Interactions for the selected element: rules of the form "when this happens, change that". Presets are ready-made rules; everything stays editable. */
export function MotionSection({ store, rows }) {
  const ids = rows.map((r) => r.id); const one = rows.length === 1;
  const rules = one ? (rows[0].motion?.rules ?? []) : [];
  const save = (next) => store.set(ids, { motion: next.length ? { rules: next } : {} });
  const addPreset = (id) => {
    const p = MOTION_PRESETS.find((x) => x.id === id); if (!p) return;
    const ops = [];
    for (const row of rows) {
      const cur = row.motion?.rules ?? []; const set = { motion: { rules: [...cur, ...structuredClone(p.rules)] } };
      if (p.split) set.split = p.split; if (p.props?.repeat) set.repeat = p.props.repeat;
      ops.push({ op: 'element.set', id: row.id, set });
    }
    const responsive = {}; if (p.props?.opacity !== undefined) responsive.opacity = p.props.opacity; if (p.props?.hidden !== undefined) responsive.hidden = p.props.hidden;
    store.commit([...ops, ...(Object.keys(responsive).length ? store.propsOps(ids, responsive) : [])]);
  };
  const groups = [...new Set(MOTION_PRESETS.map((p) => p.group))];
  return (
    <section className="space-y-3 border-b border-line px-4 py-4">
      <div className="flex items-center justify-between"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Interactions</h3>{rules.length > 0 && <Button size="sm" variant="ghost" onClick={() => save([])}>Clear all</Button>}</div>
      <Select label="" aria-label="Add a ready-made effect" placeholder="Add a ready-made effect…" value=""
        options={groups.flatMap((g) => MOTION_PRESETS.filter((p) => p.group === g).map((p) => ({ value: p.id, label: `${g} · ${p.label}` })))} onChange={addPreset} />
      {one && rules.map((rule, i) => <RuleCard key={i} rule={rule} index={i} rows={rows} onChange={(r) => save(rules.map((x, k) => (k === i ? r : x)))} onRemove={() => save(rules.filter((_, k) => k !== i))} />)}
      {one && <Button size="sm" variant="neutral" onClick={() => save([...rules, structuredClone(NEW_RULE)])}><Icon name="plus" className="size-4" />Add a rule</Button>}
      {!one && <p className="text-xs text-muted">Select one element to edit its rules. Ready-made effects are added to every selected element.</p>}
      <p className="text-xs text-muted">Preview the page to see it move. Published as plain CSS; visitors who ask their device for less motion see none of it.</p>
    </section>
  );
}
