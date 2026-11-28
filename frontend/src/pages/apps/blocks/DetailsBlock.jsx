import { useState } from 'react';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { cn } from '../../../lib/cn.js';
import { Cell } from '../cells.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

const ICON = { text: 'type', long_text: 'align-left', rich_text: 'align-left', email: 'mail', phone: 'phone', url: 'link', number: 'hash', decimal: 'hash', currency: 'currency', percent: 'percent', date: 'calendar', date_time: 'calendar', time: 'clock', picklist: 'tag', status_path: 'flag', multi_picklist: 'tag', tags: 'tag', user: 'user', checkbox: 'check', location: 'map-pin', address: 'map-pin', lookup: 'link', master_detail: 'link' };
const TINT = ['var(--accent)', 'var(--fi-blue)', 'var(--fi-teal)', 'var(--fi-orange)', 'var(--fi-pink)', 'var(--fi-indigo)'];
const COLS = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 xl:grid-cols-3' };

const SECTION = 6;
/** Salesforce-style: collapsible sections (a shaded bar with a chevron), label above value, a hairline under each field, a pencil when hovered. */
function Sections({ fields, columns, objectLabel }) {
  const groups = []; for (let i = 0; i < fields.length; i += SECTION) groups.push(fields.slice(i, i + SECTION));
  const [shut, setShut] = useState({});
  return (
    <div className="space-y-4">
      {groups.map((g, gi) => (
        <section key={gi}>
          <button type="button" aria-expanded={!shut[gi]} onClick={() => setShut((s) => ({ ...s, [gi]: !s[gi] }))} className="flex w-full items-center gap-2 rounded-md bg-surface-2 px-3 py-2 text-left text-sm font-semibold text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Icon name={shut[gi] ? 'chevron-right' : 'chevron-down'} className="size-4 text-muted" />{gi === 0 ? `${objectLabel ?? 'Record'} information` : 'Additional information'}
          </button>
          {!shut[gi] && (
            <dl className={cn('mt-2 grid gap-x-10', COLS[columns] ?? COLS[2])}>
              {g.map((f) => (
                <div key={f.key} className="group/row flex min-w-0 items-start justify-between gap-2 border-b border-line py-2.5">
                  <div className="min-w-0"><dt className="truncate text-xs text-muted">{f.label}</dt><dd className="mt-0.5 min-w-0 break-words text-sm text-ink"><Cell type={f.type} value={f.value} /></dd></div>
                  <Icon name="edit" className="mt-1 size-4 shrink-0 text-muted opacity-0 transition-opacity group-hover/row:opacity-100" />
                </div>
              ))}
            </dl>
          )}
        </section>
      ))}
    </div>
  );
}

/** One record as field cards (a tinted icon per field type) or, in "plain" look, a simple label / value list. */
export default function DetailsBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {}); const s = block.settings;
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object in the settings.</p></BlockFrame>;
  const fields = (data.data?.fields ?? []).filter((f) => !s.hideEmpty || (f.value !== null && f.value !== '' && f.value !== undefined));
  const cards = s.style === 'cards';
  if (s.style === 'sections') {
    return <BlockFrame block={block} onSettings={onSettings} bare>{data.isPending ? <div className="grid place-items-center py-6"><Spinner /></div> : <Sections fields={fields} columns={s.columns} objectLabel={block.object.label} />}<SampleNote sample={data.data?.sample} /></BlockFrame>;
  }
  return (
    <BlockFrame block={block} onSettings={onSettings} card={cards}>
      {data.isPending ? <div className="grid place-items-center py-6"><Spinner /></div> : (
        <dl className={cn('grid gap-3', COLS[s.columns] ?? COLS[2], !cards && 'gap-x-8')}>
          {fields.map((f, i) => cards ? (
            <div key={f.key} className="flex min-w-0 items-start gap-3 rounded-xl bg-surface-2/70 p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${TINT[i % TINT.length]} 14%, var(--surface))`, color: TINT[i % TINT.length] }}><Icon name={ICON[f.type] ?? 'file-search'} className="size-4" /></span>
              <div className="min-w-0 flex-1"><dt className="truncate text-xs font-medium text-muted">{f.label}</dt><dd className="mt-0.5 min-w-0 break-words text-sm font-medium text-ink"><Cell type={f.type} value={f.value} /></dd></div>
            </div>
          ) : (
            <div key={f.key} className={s.layout === 'vertical' ? 'min-w-0' : 'flex min-w-0 items-baseline gap-3'}><dt className={s.layout === 'vertical' ? 'text-xs font-medium text-muted' : 'w-1/3 shrink-0 text-sm text-muted'}>{f.label}</dt><dd className="mt-0.5 min-w-0 flex-1 break-words text-sm text-ink"><Cell type={f.type} value={f.value} /></dd></div>
          ))}
        </dl>
      )}
      <SampleNote sample={data.data?.sample} />
    </BlockFrame>
  );
}
