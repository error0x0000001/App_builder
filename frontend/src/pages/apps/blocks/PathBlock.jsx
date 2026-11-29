import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { cn } from '../../../lib/cn.js';
import { ActionBar } from '../ActionBar.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame } from './BlockFrame.jsx';

const ARROW = 'polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%, 14px 50%)';
const FIRST = 'polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)';

/** The stages of a record as chevrons (Salesforce "Path"): done stages tinted with a tick, the current one solid, the rest quiet; the button sits at the end. */
export default function PathBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {}); const d = data.data;
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object in the settings.</p></BlockFrame>;
  if (block.settings.look === 'statusbar') {
    return (
      <BlockFrame block={block} onSettings={onSettings} hideHeader card>
        {!d ? <div className="grid place-items-center py-2"><Spinner /></div> : (
          <div className="flex flex-wrap items-center gap-3 py-0.5">
            <ActionBar blockId={block.id} recordId={d?.recordId} actions={block.actions.block} />
            <ol className="ml-auto flex min-w-0 flex-wrap items-center gap-1" aria-label={d.fieldLabel ?? 'Stages'}>
              {d.stages.map((st, i) => (
                <li key={st.value} aria-current={i === d.current ? 'step' : undefined} className="flex items-center gap-1">
                  {i > 0 && <Icon name="chevron-right" className="size-3.5 text-muted" />}
                  <span className={cn('rounded-full px-3 py-1 text-sm', i === d.current ? 'bg-accent font-semibold text-accent-ink' : i < d.current ? 'font-medium text-link' : 'text-muted')}>{st.label}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </BlockFrame>
    );
  }
  return (
    <BlockFrame block={block} onSettings={onSettings} hideHeader card>
      {!d ? <div className="grid place-items-center py-3"><Spinner /></div> : (
        <div className="flex flex-wrap items-center gap-3 py-1">
          <ol className="flex min-w-0 flex-1 items-stretch" aria-label={d.fieldLabel ?? 'Stages'}>
            {d.stages.length === 0 && <li className="text-sm text-muted">Pick a stage field (a choice field) in the settings.</li>}
            {d.stages.map((st, i) => {
              const done = i < d.current; const now = i === d.current;
              return (
                <li key={st.value} aria-current={now ? 'step' : undefined} className={cn('-ml-2 flex h-9 min-w-0 flex-1 first:ml-0', i === 0 ? '' : '')}>
                  <span className={cn('flex min-w-0 flex-1 items-center justify-center gap-1.5 px-4 text-sm font-semibold', now ? 'bg-accent text-accent-ink' : done ? 'bg-accent-soft text-link' : 'bg-surface-2 text-muted')} style={{ clipPath: i === 0 ? FIRST : ARROW }}>
                    {done && <Icon name="check" className="size-4 shrink-0" />}<span className="truncate">{st.label}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <ActionBar blockId={block.id} recordId={d?.recordId} actions={block.actions.block} />
        </div>
      )}
    </BlockFrame>
  );
}
