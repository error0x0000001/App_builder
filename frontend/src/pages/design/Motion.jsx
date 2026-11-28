import { MOTION_DEFAULT_ENTER, MOTION_EASINGS, MOTION_EFFECTS, MOTION_LOOPS } from '@app/shared';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Switch } from '../../components/ui/Switch.jsx';

const EFFECT_LABEL = { fade: 'Fade', up: 'Slide up', down: 'Slide down', left: 'Slide from right', right: 'Slide from left', zoom: 'Zoom in', blur: 'Focus (blur in)', rise: 'Reveal (wipe up)' };
const LOOP_LABEL = { float: 'Float', pulse: 'Pulse', spin: 'Spin', wiggle: 'Wiggle', marquee: 'Marquee (scrolling strip)' };
const QUICK = [
  ['Fade up', { enter: { ...MOTION_DEFAULT_ENTER } }], ['Zoom in', { enter: { ...MOTION_DEFAULT_ENTER, effect: 'zoom' } }], ['Wipe reveal', { enter: { ...MOTION_DEFAULT_ENTER, effect: 'rise', duration: 1000 } }],
  ['Hover lift', { hover: { y: -6, lift: true } }], ['Hover grow', { hover: { scale: 1.05 } }], ['Float', { loop: { effect: 'float', duration: 5000 } }], ['Parallax', { parallax: 60 }],
];
const opt = (list, label) => list.map((v) => ({ value: v, label: label[v] ?? v }));

/** Motion for the selected element — entrance, hover, a loop, parallax, stagger. It is stored as plain data and published as CSS (no script on the site). */
export function MotionSection({ store, rows }) {
  const ids = rows.map((r) => r.id); const one = rows.length === 1;
  const m = one ? (rows[0].motion ?? {}) : {};
  const isFrame = one && rows[0].kind === 'frame';
  const save = (next) => { const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && !(v && typeof v === 'object' && !Object.keys(v).length))); store.set(ids, { motion: clean }); };
  const num = (label, value, onCommit, props = {}) => <Input key={`${label}${value}`} label={label} inputMode="decimal" defaultValue={value ?? ''} onBlur={(e) => { const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n) && n !== value) onCommit(n); }} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} {...props} />;
  const enter = m.enter; const hover = m.hover ?? {}; const loop = m.loop;
  return (
    <section className="space-y-3 border-b border-line px-4 py-4">
      <div className="flex items-center justify-between"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Motion</h3>{Object.keys(m).length > 0 && <Button size="sm" variant="ghost" onClick={() => save({})}>Clear</Button>}</div>
      <div className="flex flex-wrap gap-1.5">
        {QUICK.map(([label, patch]) => <Button key={label} size="sm" variant="neutral" onClick={() => store.set(ids, { motion: { ...m, ...patch } })}>{label}</Button>)}
        {isFrame && <Button size="sm" variant="neutral" onClick={() => save({ ...m, loop: { effect: 'marquee', duration: 20000 } })}>Marquee</Button>}
      </div>
      <Select label="Entrance" placeholder="None" options={[{ value: '', label: 'None' }, ...opt(MOTION_EFFECTS, EFFECT_LABEL)]} value={enter?.effect ?? ''} onChange={(v) => save({ ...m, enter: v ? { ...MOTION_DEFAULT_ENTER, ...(enter ?? {}), effect: v } : undefined })} />
      {enter && (
        <div className="grid grid-cols-2 gap-3">
          <Select label="Starts" options={[{ value: 'scroll', label: 'When scrolled into view' }, { value: 'load', label: 'When the page loads' }]} value={enter.on} onChange={(v) => save({ ...m, enter: { ...enter, on: v } })} />
          <Select label="Easing" options={Object.keys(MOTION_EASINGS).map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }))} value={enter.easing} onChange={(v) => save({ ...m, enter: { ...enter, easing: v } })} />
          {rows[0]?.kind === 'text' && <Select label="Animate" options={[{ value: 'block', label: 'Whole block' }, { value: 'word', label: 'Word by word' }]} value={enter.by ?? 'block'} onChange={(v) => save({ ...m, enter: { ...enter, by: v === 'word' ? 'word' : undefined, wordDelay: v === 'word' ? enter.wordDelay ?? 60 : undefined } })} />}
          {enter.by === 'word' && num('Word delay (ms)', enter.wordDelay ?? 60, (n) => save({ ...m, enter: { ...enter, wordDelay: Math.min(400, Math.max(10, Math.round(n))) } }))}
          {num('Duration (ms)', enter.duration, (n) => save({ ...m, enter: { ...enter, duration: Math.min(4000, Math.max(100, n)) } }))}
          {num('Delay (ms)', enter.delay, (n) => save({ ...m, enter: { ...enter, delay: Math.min(4000, Math.max(0, n)) } }))}
          {['up', 'down', 'left', 'right'].includes(enter.effect) && num('Distance (px)', enter.distance, (n) => save({ ...m, enter: { ...enter, distance: Math.min(400, Math.max(4, n)) } }))}
        </div>
      )}
      {isFrame && num('Stagger children (ms)', m.stagger ?? 0, (n) => save({ ...m, stagger: n > 0 ? Math.min(600, n) : undefined }))}
      <div className="grid grid-cols-2 gap-3">
        {num('Hover scale', hover.scale ?? 1, (n) => save({ ...m, hover: { ...hover, scale: Math.min(1.4, Math.max(0.7, n)) } }))}
        {num('Hover lift (px)', hover.y ?? 0, (n) => save({ ...m, hover: { ...hover, y: Math.min(60, Math.max(-60, n)) } }))}
        {num('Hover tilt (°)', hover.rotate ?? 0, (n) => save({ ...m, hover: { ...hover, rotate: Math.min(45, Math.max(-45, n)) } }))}
        <div className="flex items-end pb-2"><Switch label="Hover shadow" checked={Boolean(hover.lift)} onChange={(e) => save({ ...m, hover: { ...hover, lift: e.target.checked } })} /></div>
      </div>
      <Select label="Loop" placeholder="None" options={[{ value: '', label: 'None' }, ...opt(MOTION_LOOPS.filter((l) => l !== 'marquee' || isFrame), LOOP_LABEL)]} value={loop?.effect ?? ''} onChange={(v) => save({ ...m, loop: v ? { effect: v, duration: loop?.duration ?? (v === 'marquee' ? 20000 : 4000) } : undefined })} />
      {loop && num('Loop duration (ms)', loop.duration, (n) => save({ ...m, loop: { ...loop, duration: Math.min(120000, Math.max(400, n)) } }))}
      {num('Parallax (px of travel)', m.parallax ?? 0, (n) => save({ ...m, parallax: n ? Math.min(400, Math.max(-400, Math.round(n))) : undefined }))}
      {isFrame && <Switch label="Pin while its content scrolls" description="Give it a tall height (Screen mode, e.g. 300) and put a sticky frame inside." checked={Boolean(m.pin)} onChange={(e) => save({ ...m, pin: e.target.checked || undefined })} />}
      {one && rows[0].kind === 'frame' && <Switch label="Slide sideways inside a pinned section" description="For the strip of panels inside the sticky frame." checked={Boolean(m.hscroll)} onChange={(e) => save({ ...m, hscroll: e.target.checked || undefined })} />}
      <p className="text-xs text-muted">Preview the page to see it move. Visitors who ask their device for less motion see none.</p>
    </section>
  );
}
