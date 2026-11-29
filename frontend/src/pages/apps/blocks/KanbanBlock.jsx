import { Badge } from '../../../components/ui/Badge.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { cn } from '../../../lib/cn.js';
import { ActionBar } from '../ActionBar.jsx';
import { Cell } from '../cells.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

const FILL = ['var(--accent)', 'var(--fi-blue)', 'var(--fi-teal)', 'var(--fi-orange)', 'var(--fi-pink)', 'var(--fi-indigo)'];
const HUE = { red: { tone: 'danger' }, green: { tone: 'success' }, amber: { tone: 'warning' }, brand: { tone: 'accent' } };

export default function KanbanBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {});
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object for this board in its settings.</p></BlockFrame>;
  return (
    <BlockFrame block={block} onSettings={onSettings}>
      {data.isPending ? <div className="grid place-items-center py-8"><Spinner /></div> : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {data.data.columns.map((col, ci) => (
            <div key={col.value} style={{ width: data.data.columnWidth, ...(data.data.style === 'filled' ? { background: `color-mix(in srgb, ${FILL[ci % FILL.length]} 10%, var(--surface-2))` } : {}) }} className="shrink-0 space-y-2 rounded-xl bg-surface-2 p-2.5">
              <div className="flex items-center justify-between px-1"><span className="flex items-center gap-2"><Badge {...(HUE[col.color] ?? { tone: 'neutral' })}>{col.label}</Badge><span className="text-xs text-muted">{col.cards.length}</span></span>{data.data.quickCreate && <Button size="icon" variant="ghost" aria-label={`Add to ${col.label}`} className="size-7"><Icon name="plus" className="size-4" /></Button>}</div>
              {col.cards.map((card) => (
                <div key={card.id} className={cn('space-y-1.5 rounded-lg bg-surface p-3 shadow-xs', data.data.clickToOpen && 'cursor-pointer transition-shadow hover:shadow-md')}>
                  <p className="truncate text-sm font-semibold text-ink">{card.title}</p>
                  {card.fields.map((f, i) => <p key={i} className="flex justify-between gap-2 text-xs"><span className="text-muted">{f.label}</span><span className="min-w-0 text-ink"><Cell type={f.type} value={f.value} /></span></p>)}
                  <ActionBar blockId={block.id} recordId={card.id} actions={block.actions.row} className="flex flex-wrap gap-1" />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <SampleNote sample={data.data?.sample} />
    </BlockFrame>
  );
}
