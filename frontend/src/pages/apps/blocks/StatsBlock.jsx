import { Icon } from '../../../components/ui/Icon.jsx';
import { PALETTE } from '../../../components/ui/charts/ChartKit.jsx';
import { Sparkline } from '../../../components/ui/charts/Sparkline.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { cn } from '../../../lib/cn.js';
import { useBlockData, useStudio } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

const MEASURE = { count: 'Records', sum: 'Total', avg: 'Average', min: 'Smallest', max: 'Largest' };
const ICONS = ['layers', 'zap', 'check', 'grid', 'poll', 'calendar'];
const COLS = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 xl:grid-cols-4', 5: 'sm:grid-cols-3 xl:grid-cols-5', 6: 'sm:grid-cols-3 xl:grid-cols-6' };

/** A row of number cards, one per group: value, trend and a small chart. The server counts; this only lays them out. */
export default function StatsBlock({ block, onSettings }) {
  const s = block.settings; const data = useBlockData(block.id, {}); const d = data.data; const { focusRelated } = useStudio();
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object for these cards in the settings.</p></BlockFrame>;
  if (s.style === 'compact') {
    return (
      <BlockFrame block={block} onSettings={onSettings} hideHeader card>
        {!d ? <div className="grid place-items-center py-2"><Spinner /></div> : (
          <ul className="flex flex-wrap items-stretch gap-x-6 gap-y-2 py-0.5" aria-label={block.title}>
            <li className="flex items-center text-xs font-semibold uppercase tracking-wide text-muted">{block.object.pluralLabel}</li>
            {d.cards.map((c, i) => (
              <li key={c.label} className="min-w-0 border-l border-line pl-4">
                <button type="button" onClick={() => focusRelated(block.object.id)} title={`Show ${block.object.pluralLabel.toLowerCase()}`} className="flex min-w-0 items-baseline gap-2 rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="text-xl font-semibold tracking-tight" style={{ color: PALETTE[i % PALETTE.length] }}>{c.value.toLocaleString()}</span>
                  <span className="truncate text-sm text-muted">{c.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </BlockFrame>
    );
  }
  return (
    <BlockFrame block={block} onSettings={onSettings} hideHeader={s.style === 'plain'} flush={s.style === 'plain'}>
      {!d ? <div className="grid place-items-center py-8"><Spinner /></div> : (
        s.style === 'plain' ? (
          <div className="grid divide-x divide-line border-b border-line" style={{ gridTemplateColumns: `repeat(${Math.min(d.cards.length, s.columns || 4)}, minmax(0, 1fr))` }}>
            {d.cards.map((c, i) => (
              <div key={c.label} className="flex min-w-0 items-center justify-between gap-2 px-3.5 py-4">
                <div className="min-w-0">
                  <p className="truncate text-[12px] text-ink">{c.label}</p>
                  <p className="flex items-baseline gap-1.5"><span className="text-[26px] font-medium leading-tight tracking-tight text-ink">{c.value.toLocaleString()}</span>
                    {s.showTrend && <span className={cn('text-[11px] font-medium', c.delta >= 0 ? 'text-success' : 'text-danger')}>{c.delta >= 0 ? '↗' : '↘'} {Math.abs(c.delta)}%</span>}</p>
                </div>
                {s.showTrend && <div className="w-24 shrink-0"><Sparkline values={c.spark} color="var(--accent)" height={32} label={`${c.label} trend`} /></div>}
              </div>
            ))}
          </div>
        ) :
        <div className={cn('grid gap-3', COLS[s.columns] ?? COLS[4])}>
          {d.cards.map((c, i) => {
            const hue = PALETTE[i % PALETTE.length];
            return (
              <div key={c.label} className={cn('relative overflow-hidden rounded-xl p-4', s.style === 'plain' ? 'bg-surface-2' : '')} style={s.style === 'plain' ? undefined : { background: `color-mix(in srgb, ${hue} 9%, var(--surface))` }}>
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-medium text-muted">{c.label}</p>
                  {s.style === 'icon' && <span className="grid size-9 shrink-0 place-items-center rounded-full text-white" style={{ background: hue }}><Icon name={ICONS[i % ICONS.length]} className="size-4" /></span>}
                </div>
                <p className="mt-1 text-3xl font-semibold tracking-tight text-ink">{c.value.toLocaleString()}</p>
                <p className="text-xs text-muted">{MEASURE[d.measure.fn]}{d.measure.fn !== 'count' && d.measure.field ? ` of ${d.measure.field}` : ''}</p>
                {s.showTrend && (
                  <div className="mt-2 flex items-end gap-3">
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', c.delta >= 0 ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')}>{c.delta >= 0 ? '↑' : '↓'} {Math.abs(c.delta)}%</span>
                    <div className="min-w-0 flex-1"><Sparkline values={c.spark} color={hue} height={32} label={`${c.label} trend`} /></div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <SampleNote sample={d?.sample} />
    </BlockFrame>
  );
}
