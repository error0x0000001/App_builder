import { Badge } from '../../../components/ui/Badge.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { hueOf } from '../../../lib/hue.js';
import { ActionBar } from '../ActionBar.jsx';
import { Cell } from '../cells.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

const initialsOf = (t) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const TONE = { gray: { tone: 'neutral' }, brand: { tone: 'accent' }, green: { tone: 'success' }, amber: { tone: 'warning' }, red: { tone: 'danger' } };
const FACT = ['var(--accent)', 'var(--fi-blue)', 'var(--fi-teal)', 'var(--fi-orange)'];

/** Top of a details page (Untitled UI "profile header"): gradient cover, tile overlapping it, title, status, actions, then the key facts as tinted tiles. */
export default function HeaderBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {}); const d = data.data;
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object in the settings.</p></BlockFrame>;
  const hue = hueOf(d?.title ?? block.id);
  if (d?.look === 'sheet') {
    return (
      <BlockFrame block={block} onSettings={onSettings} hideHeader bare>
        <div className="space-y-4 py-1">
          <div className="flex flex-wrap items-center gap-3"><h2 className="min-w-0 break-words text-3xl font-semibold tracking-tight text-ink">{d.title}</h2>{d.status && <Badge {...(TONE[d.status.color] ?? { tone: 'neutral' })}>{d.status.label}</Badge>}</div>
          {d.subtitle && <p className="-mt-2 text-sm text-muted">{d.subtitle}</p>}
          {d.facts.length > 0 && (
            <dl className="flex flex-wrap gap-x-10 gap-y-3">
              {d.facts.map((f) => (<div key={f.key} className="min-w-0"><dt className="truncate text-xs font-medium text-muted">{f.label}</dt><dd className="mt-0.5 min-w-0 truncate text-lg font-medium text-ink"><Cell type={f.type} value={f.value} /></dd></div>))}
            </dl>
          )}
        </div>
      </BlockFrame>
    );
  }
  if (d?.look === 'highlights') {
    return (
      <BlockFrame block={block} onSettings={onSettings} hideHeader card>
        <div className="flex flex-wrap items-start gap-3 py-1">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg text-sm font-semibold text-white" style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 52%), hsl(${(hue + 40) % 360} 75% 45%))` }}>{initialsOf(d.title)}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-muted">{d.objectLabel}{d.status && <> · <span className="text-ink">{d.status.label}</span></>}</p>
            <h2 className="truncate text-xl font-semibold tracking-tight text-ink">{d.title}</h2>
          </div>
          <ActionBar blockId={block.id} actions={block.actions.block} recordId={d.recordId} />
        </div>
        {d.facts.length > 0 && (
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-3 sm:grid-cols-3 xl:grid-cols-5">
            {d.facts.map((f) => (
              <div key={f.key} className="min-w-0"><dt className="truncate text-xs text-muted">{f.label}</dt><dd className="mt-0.5 min-w-0 truncate text-sm font-medium text-ink"><Cell type={f.type} value={f.value} /></dd></div>
            ))}
          </dl>
        )}
      </BlockFrame>
    );
  }
  return (
    <BlockFrame block={block} onSettings={onSettings} hideHeader>
      {!d ? <div className="grid place-items-center py-10"><Spinner /></div> : (
        <div>
          {d.showCover && <div aria-hidden="true" className="h-28 w-full rounded-2xl" style={{ background: `linear-gradient(to top right, hsl(${hue} 85% 78%), hsl(${(hue + 55) % 360} 100% 94%))` }} />}
          <div className={`flex flex-wrap items-start gap-4 px-2 ${d.showCover ? '-mt-9' : ''}`}>
            <span className="grid size-20 shrink-0 place-items-center rounded-2xl text-2xl font-semibold text-white ring-4 ring-surface" style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 52%), hsl(${(hue + 40) % 360} 75% 45%))` }}>{initialsOf(d.title) || '#'}</span>
            <div className={`min-w-0 flex-1 ${d.showCover ? 'pt-11' : 'pt-1'}`}>
              <div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-2xl font-semibold tracking-tight text-ink">{d.title}</h2>{d.status && <Badge {...(TONE[d.status.color] ?? { tone: 'neutral' })}>{d.status.label}</Badge>}</div>
              <p className="truncate text-sm text-muted">{[d.objectLabel, d.subtitle, d.recordId].filter(Boolean).join(' · ')}</p>
            </div>
            <div className={d.showCover ? 'pt-11' : ''}><ActionBar blockId={block.id} actions={block.actions.block} recordId={d.recordId} /></div>
          </div>
          {d.facts.length > 0 && (
            <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {d.facts.map((f, i) => (
                <div key={f.key} className="min-w-0 rounded-xl p-3" style={{ background: `color-mix(in srgb, ${FACT[i % FACT.length]} 8%, var(--surface))` }}>
                  <dt className="truncate text-xs font-medium text-muted">{f.label}</dt>
                  <dd className="mt-1 min-w-0 truncate text-lg font-semibold text-ink"><Cell type={f.type} value={f.value} /></dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
      <SampleNote sample={d?.sample} />
    </BlockFrame>
  );
}
