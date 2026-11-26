import { useState } from 'react';
import { niceScale } from './geometry.js';
import { useWidth } from './useWidth.js';

export const PALETTE = ['var(--accent)', 'var(--fi-blue)', 'var(--fi-teal)', 'var(--fi-orange)', 'var(--fi-pink)', 'var(--fi-indigo)', 'var(--fi-purple)', 'var(--success)'];
const fmt = (n) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : String(n));

/** Bars, vertical or horizontal, single series or several (grouped, or stacked). `groups`: [{ label, values }] aligned with `data`. */
export function Bars({ data, groups, horizontal = false, stacked = false, color = PALETTE[0], height = 240, showLabels = false }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const series = groups?.length ? groups : [{ label: 'Value', values: data.map((d) => d.value) }];
  const totals = data.map((_, i) => series.reduce((n, s) => n + s.values[i], 0));
  const max = Math.max(...(stacked ? totals : series.flatMap((s) => s.values)), 0);
  const { top, ticks } = niceScale(max);
  const colour = (si) => (groups?.length ? PALETTE[si % PALETTE.length] : color);
  const left = horizontal ? 96 : 40; const pad = { top: 12, right: 16, bottom: horizontal ? 24 : 30, left };
  const h = horizontal ? Math.max(height, data.length * 34 + 40) : height;
  const innerW = width - pad.left - pad.right; const innerH = h - pad.top - pad.bottom;
  const slot = (horizontal ? innerH : innerW) / Math.max(data.length, 1);
  const band = Math.min(40, slot * 0.7); const each = stacked || series.length === 1 ? band : band / series.length;
  const scale = (v) => (v / top) * (horizontal ? innerW : innerH);
  return (
    <div ref={ref} className="relative">
      <svg width={width} height={h} role="img" aria-label={`Chart: ${data.map((d, i) => `${d.label} ${totals[i]}`).join(', ')}`} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => horizontal
          ? <g key={t}><line y1={pad.top} y2={pad.top + innerH} x1={pad.left + scale(t)} x2={pad.left + scale(t)} stroke="var(--line)" strokeDasharray={t === 0 ? undefined : '3 4'} /><text x={pad.left + scale(t)} y={h - 6} textAnchor="middle" className="fill-muted text-[11px]">{fmt(t)}</text></g>
          : <g key={t}><line x1={pad.left} x2={width - pad.right} y1={pad.top + innerH - scale(t)} y2={pad.top + innerH - scale(t)} stroke="var(--line)" strokeDasharray={t === 0 ? undefined : '3 4'} /><text x={pad.left - 8} y={pad.top + innerH - scale(t) + 4} textAnchor="end" className="fill-muted text-[11px]">{fmt(t)}</text></g>)}
        {data.map((d, i) => {
          const c = (horizontal ? pad.top : pad.left) + slot * i + slot / 2;
          let acc = 0;
          return (
            <g key={d.label} onPointerEnter={() => setHover(i)}>
              <rect {...(horizontal ? { x: pad.left, y: c - slot / 2, width: innerW, height: slot } : { x: c - slot / 2, y: pad.top, width: slot, height: innerH })} fill={hover === i ? 'var(--surface-2)' : 'transparent'} />
              {horizontal ? <text x={pad.left - 8} y={c + 4} textAnchor="end" className="fill-muted text-[11px]">{d.label.length > 12 ? `${d.label.slice(0, 11)}…` : d.label}</text>
                : <text x={c} y={h - 8} textAnchor="middle" className="fill-muted text-[11px]">{d.label.length > 8 ? `${d.label.slice(0, 7)}…` : d.label}</text>}
              {series.map((s, si) => {
                const v = s.values[i]; const len = Math.max(scale(v), 0);
                const offset = stacked ? acc : 0; if (stacked) acc += len;
                const p = stacked ? 0 : (si - (series.length - 1) / 2) * each;
                return horizontal
                  ? <rect key={s.label} x={pad.left + offset} y={c + p - each / 2} width={len} height={each} rx="3" fill={colour(si)}><title>{`${d.label} · ${s.label}: ${v}`}</title></rect>
                  : <rect key={s.label} x={c + p - each / 2} y={pad.top + innerH - offset - len} width={each} height={len} rx="3" fill={colour(si)}><title>{`${d.label} · ${s.label}: ${v}`}</title></rect>;
              })}
              {showLabels && !groups?.length && (horizontal ? <text x={pad.left + scale(d.value) + 6} y={c + 4} className="fill-ink text-[11px] font-semibold">{d.value}</text> : <text x={c} y={pad.top + innerH - scale(d.value) - 6} textAnchor="middle" className="fill-ink text-[11px] font-semibold">{d.value}</text>)}
            </g>
          );
        })}
      </svg>
      {hover != null && data[hover] && <div className="pointer-events-none absolute right-2 top-1 z-10 rounded-lg bg-surface px-3 py-2 text-xs shadow-lg"><p className="font-semibold text-ink">{data[hover].label}</p>{series.map((s, si) => <p key={s.label} className="flex items-center gap-2 text-muted"><span className="size-2 rounded-full" style={{ background: colour(si) }} />{s.label}<span className="ml-auto font-semibold text-ink">{s.values[hover]}</span></p>)}</div>}
    </div>
  );
}

/** Radar: one axis per group, a filled polygon for the values. */
export function Radar({ data, color = PALETTE[0], size = 260 }) {
  const n = data.length; const c = size / 2; const r = c - 36; const max = Math.max(...data.map((d) => d.value), 1);
  const pt = (i, f) => [c + Math.sin((i / n) * 2 * Math.PI) * r * f, c - Math.cos((i / n) * 2 * Math.PI) * r * f];
  const poly = (f) => data.map((_, i) => pt(i, f).join(',')).join(' ');
  return (
    <div className="grid place-items-center"><svg width={size} height={size} role="img" aria-label={`Radar: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
      {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={poly(f)} fill="none" stroke="var(--line)" strokeDasharray={f < 1 ? '3 4' : undefined} />)}
      {data.map((d, i) => { const [x, y] = pt(i, 1); const [lx, ly] = pt(i, 1.16); return <g key={d.label}><line x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" /><text x={lx} y={ly + 4} textAnchor="middle" className="fill-muted text-[11px]">{d.label.length > 10 ? `${d.label.slice(0, 9)}…` : d.label}</text></g>; })}
      <polygon points={data.map((d, i) => pt(i, d.value / max).join(',')).join(' ')} fill={color} fillOpacity="0.18" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      {data.map((d, i) => { const [x, y] = pt(i, d.value / max); return <circle key={d.label} cx={x} cy={y} r="3.5" fill="var(--surface)" stroke={color} strokeWidth="2"><title>{`${d.label}: ${d.value}`}</title></circle>; })}
    </svg></div>
  );
}

/** Funnel: centred bars that narrow with the value, each with its share of the first stage. */
export function Funnel({ data }) {
  const max = Math.max(data[0]?.value ?? 1, 1);
  return (
    <ul className="space-y-1.5" aria-label="Funnel">
      {data.map((d, i) => (
        <li key={d.label} className="flex items-center gap-3 text-sm">
          <span className="w-24 shrink-0 truncate text-right text-muted">{d.label}</span>
          <div className="flex flex-1 justify-center"><div className="flex h-9 items-center justify-center rounded-md text-xs font-semibold text-white transition-all" style={{ width: `${Math.max((d.value / max) * 100, 14)}%`, background: PALETTE[i % PALETTE.length] }}>{d.value}</div></div>
          <span className="w-12 shrink-0 tabular-nums text-muted">{Math.round((d.value / max) * 100)}%</span>
        </li>
      ))}
    </ul>
  );
}

/** Treemap: slice-and-dice rectangles sized by value. */
export function Treemap({ data, height = 240 }) {
  const [ref, width] = useWidth();
  const sorted = [...data].sort((a, b) => b.value - a.value); const total = sorted.reduce((n, d) => n + d.value, 0) || 1;
  const rects = []; let x = 0; let y = 0; let w = width; let h = height; let horizontal = w >= h; let rest = total;
  sorted.forEach((d, i) => {
    const last = i === sorted.length - 1; const share = last ? 1 : d.value / rest;
    const rw = horizontal ? (last ? w : w * share) : w; const rh = horizontal ? h : (last ? h : h * share);
    rects.push({ ...d, x, y, w: rw, h: rh, i });
    if (horizontal) { x += rw; w -= rw; } else { y += rh; h -= rh; }
    rest -= d.value; horizontal = w >= h;
  });
  return (
    <div ref={ref}><svg width={width} height={height} role="img" aria-label={`Treemap: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
      {rects.map((r) => <g key={r.label}><rect x={r.x + 1} y={r.y + 1} width={Math.max(r.w - 2, 0)} height={Math.max(r.h - 2, 0)} rx="6" fill={PALETTE[r.i % PALETTE.length]} fillOpacity="0.9"><title>{`${r.label}: ${r.value}`}</title></rect>{r.w > 60 && r.h > 34 && <text x={r.x + 10} y={r.y + 22} className="fill-white text-xs font-semibold">{r.label}</text>}{r.w > 60 && r.h > 50 && <text x={r.x + 10} y={r.y + 40} className="fill-white/80 text-[11px]">{r.value}</text>}</g>)}
    </svg></div>
  );
}

/** Gauge: a half ring filled to value / goal. */
export function Gauge({ value, goal, label, color = PALETTE[0] }) {
  const f = Math.max(0, Math.min(value / goal, 1)); const r = 80; const cx = 100; const cy = 96; const len = Math.PI * r;
  const arc = `M ${cx - r},${cy} A ${r},${r} 0 0 1 ${cx + r},${cy}`;
  return (
    <div className="grid place-items-center"><svg viewBox="0 0 200 118" className="w-full max-w-64" role="img" aria-label={`${label}: ${value} of ${goal}`}>
      <path d={arc} fill="none" stroke="var(--line)" strokeWidth="16" strokeLinecap="round" />
      <path d={arc} fill="none" stroke={color} strokeWidth="16" strokeLinecap="round" strokeDasharray={`${len * f} ${len}`} />
      <text x={cx} y={cy - 14} textAnchor="middle" className="fill-ink text-[26px] font-semibold">{value.toLocaleString()}</text>
      <text x={cx} y={cy + 6} textAnchor="middle" className="fill-muted text-[11px]">of {goal.toLocaleString()} · {Math.round(f * 100)}%</text>
    </svg></div>
  );
}

/** Progress: one bar per group against the goal. */
export function Progress({ data, goal, color = PALETTE[0] }) {
  return (
    <ul className="space-y-3">
      {data.map((d, i) => { const f = Math.min(d.value / goal, 1); return (
        <li key={d.label} className="space-y-1"><div className="flex items-baseline justify-between text-sm"><span className="text-ink">{d.label}</span><span className="tabular-nums text-muted">{d.value} / {goal}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${f * 100}%`, background: data.length > 1 ? PALETTE[i % PALETTE.length] : color }} /></div></li>
      ); })}
    </ul>
  );
}
