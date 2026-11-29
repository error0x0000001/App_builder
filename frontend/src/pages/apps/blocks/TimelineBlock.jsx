import { Avatar } from '../../../components/ui/Avatar.jsx';
import { Badge } from '../../../components/ui/Badge.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

const ICON = { created: 'plus', edit: 'edit', status: 'flag', comment: 'chat', file: 'file-plus' };
const ago = (m) => (m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`);

/** Untitled UI "activity feed (connected)": avatar, name and time, what happened, a chip or a file card, joined by a dotted line. */
export default function TimelineBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {}); const d = data.data;
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings} card><p className="text-sm text-muted">Choose an object in the settings.</p></BlockFrame>;
  return (
    <BlockFrame block={block} onSettings={onSettings} card actionsInBody>
      {!d ? <div className="grid place-items-center py-8"><Spinner /></div> : (
        <ol className="relative space-y-5 pb-1 pt-1">
          <span aria-hidden="true" className="absolute bottom-4 left-5 top-4 border-l border-dashed border-line-strong" />
          {d.events.map((e) => (
            <li key={e.id} className="relative flex gap-3">
              <span className="relative z-10 shrink-0 self-start rounded-full bg-surface p-0.5"><Avatar name={e.who} size="size-9" /><span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-surface ring-1 ring-line"><Icon name={ICON[e.kind] ?? 'edit'} className="size-2.5 text-muted" /></span></span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-sm"><span className="font-semibold text-ink">{e.who}</span> <span className="text-xs text-muted">{ago(e.minutesAgo)}</span></p>
                <p className="text-sm text-muted">{e.text}{e.kind === 'status' && e.detail && <> <Badge tone="accent">{e.detail}</Badge></>}</p>
                {e.kind === 'comment' && e.detail && <p className="mt-1.5 rounded-xl rounded-tl-sm bg-surface-2 px-3 py-2 text-sm text-ink">{e.detail}</p>}
                {e.kind === 'file' && e.detail && <p className="mt-1.5 inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink"><Icon name="file-search" className="size-4 text-muted" />{e.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
      <SampleNote sample={d?.sample} />
    </BlockFrame>
  );
}
