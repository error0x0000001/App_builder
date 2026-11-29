import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { useBlockData, useStudio } from '../useApps.js';
import { BlockFrame } from './BlockFrame.jsx';

const ICONS = ['layers', 'calendar', 'file-search', 'users', 'zap', 'grid'];
const TINT = ['var(--accent)', 'var(--fi-blue)', 'var(--fi-teal)', 'var(--fi-orange)', 'var(--fi-pink)', 'var(--fi-indigo)'];

/** Odoo "smart buttons": a tile per kind of related record — an icon, how many, and its name. Clicking one opens its list. */
export default function SmartButtonsBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {}); const d = data.data; const { focusRelated } = useStudio();
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object in the settings.</p></BlockFrame>;
  return (
    <BlockFrame block={block} onSettings={onSettings} hideHeader bare>
      {!d ? <div className="grid place-items-center py-3"><Spinner /></div> : d.buttons.length === 0 ? <p className="text-right text-xs text-muted">No related records are linked to this object yet.</p> : (
        block.settings.style === 'links' ? (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {d.buttons.map((b, i) => (
              <li key={b.objectId}>
                <button type="button" onClick={() => focusRelated(b.objectId)} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="grid size-7 shrink-0 place-items-center rounded-md" style={{ background: `color-mix(in srgb, ${TINT[i % TINT.length]} 14%, var(--surface))`, color: TINT[i % TINT.length] }}><Icon name={ICONS[i % ICONS.length]} className="size-4" /></span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-accent">{b.label}</span>
                  <span className="text-sm text-muted">({b.count})</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
        <ul className="flex flex-wrap justify-end gap-2">
          {d.buttons.map((b, i) => (
            <li key={b.objectId}>
              <button type="button" onClick={() => focusRelated(b.objectId)} className="flex min-w-32 items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-left outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring">
                <span className="grid size-8 shrink-0 place-items-center rounded-md" style={{ background: `color-mix(in srgb, ${TINT[i % TINT.length]} 14%, var(--surface))`, color: TINT[i % TINT.length] }}><Icon name={ICONS[i % ICONS.length]} className="size-4" /></span>
                <span className="min-w-0 leading-tight"><span className="block text-base font-semibold text-ink">{b.count}</span><span className="block truncate text-xs text-muted">{b.label}</span></span>
              </button>
            </li>
          ))}
        </ul>
        )
      )}
    </BlockFrame>
  );
}
