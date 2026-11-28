import { useState } from 'react';
import { ELEMENT_KINDS } from '@app/shared';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { gripClass, useSortable } from '../../components/ui/dnd.jsx';
import { cn } from '../../lib/cn.js';
import { useAb, useArtboardIds, useEl, useKids, useSelection } from './store.js';

const label = (el) => el.name || (el.kind === 'text' || el.kind === 'button' ? el.text.slice(0, 28) : '') || ELEMENT_KINDS[el.kind].label;
const equal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

function Row({ store, id, depth }) {
  const el = useEl(store, id); const kids = useKids(store, `e:${id}`); const selection = useSelection(store);
  const [open, setOpen] = useState(true); const [renaming, setRenaming] = useState(false);
  if (!el) return null;
  const selected = selection.includes(id);
  return (
    <li data-sort-id={id} data-drag-label={label(el)}>
      <div className={cn('group flex h-8 items-center gap-1 rounded-md pr-1 text-sm', selected ? 'bg-accent-soft text-ink' : 'text-ink hover:bg-surface-2', el.hidden && 'opacity-50')} style={{ paddingLeft: 4 + depth * 14 }}
        onClick={(e) => (e.shiftKey ? store.toggle(id) : store.select([id]))} onDoubleClick={() => setRenaming(true)}>
        <span className="grid size-5 shrink-0 place-items-center">{kids.length ? <button type="button" aria-label={open ? 'Collapse' : 'Expand'} className="grid size-5 place-items-center rounded text-muted hover:text-ink" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}><Icon name={open ? 'chevron-down' : 'chevron-right'} className="size-3.5" /></button> : null}</span>
        <Icon name={ELEMENT_KINDS[el.kind].icon} className="size-4 shrink-0 text-muted" />
        {renaming ? <Input autoFocus aria-label="Layer name" defaultValue={el.name || label(el)} className="h-7 min-w-0 flex-1" onClick={(e) => e.stopPropagation()}
          onBlur={(e) => { setRenaming(false); const v = e.target.value.trim(); if (v && v !== el.name) store.set([id], { name: v }); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setRenaming(false); }} />
          : <span className="min-w-0 flex-1 truncate">{label(el)}</span>}
        <button type="button" aria-label={el.locked ? 'Unlock' : 'Lock'} className={cn('grid size-6 place-items-center rounded text-muted hover:text-ink', el.locked ? '' : 'opacity-0 group-hover:opacity-100')} onClick={(e) => { e.stopPropagation(); store.set([id], { locked: !el.locked }); }}><Icon name={el.locked ? 'lock' : 'unlock'} className="size-3.5" /></button>
        <button type="button" aria-label={el.hidden ? 'Show' : 'Hide'} className={cn('grid size-6 place-items-center rounded text-muted hover:text-ink', el.hidden ? '' : 'opacity-0 group-hover:opacity-100')} onClick={(e) => { e.stopPropagation(); store.set([id], { hidden: !el.hidden }); }}><Icon name={el.hidden ? 'eye-off' : 'eye'} className="size-3.5" /></button>
      </div>
      {kids.length > 0 && open && <Group store={store} keyName={`e:${id}`} depth={depth + 1} />}
    </li>
  );
}

/** One list of siblings, front first. Dragging a row up or down changes its stacking order (one `element.move`). */
function Group({ store, keyName, depth }) {
  const ids = useKids(store, keyName);
  const shown = [...ids].reverse();
  const sort = useSortable({ ids: shown, disabled: false, onReorder: (next) => {
    const order = [...next].reverse();
    for (const id of order) { const i = order.indexOf(id); if (equal(ids.filter((x) => x !== id), order.filter((x) => x !== id)) && ids.indexOf(id) !== i) { store.commit([{ op: 'element.move', id, index: i }]); return; } }
  } });
  return <ul ref={sort.containerRef} className="space-y-px">{shown.map((id) => <Row key={id} store={store} id={id} depth={depth} />)}{sort.indicator}</ul>;
}

function ArtboardRow({ store, id }) {
  const ab = useAb(store, id); const selection = useSelection(store); const [open, setOpen] = useState(true);
  if (!ab) return null;
  const selected = selection.includes(id);
  return (
    <li data-sort-id={id} data-drag-label={ab.title}>
      <div className={cn('group flex h-8 items-center gap-1 rounded-md pr-1 text-sm font-medium', selected ? 'bg-accent-soft text-ink' : 'text-ink hover:bg-surface-2', ab.hidden && 'opacity-50')} onClick={() => store.select([id])}>
        <button type="button" aria-label={open ? 'Collapse' : 'Expand'} className="grid size-6 place-items-center rounded text-muted hover:text-ink" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}><Icon name={open ? 'chevron-down' : 'chevron-right'} className="size-3.5" /></button>
        <Icon name="layers" className="size-4 shrink-0 text-link" /><span className="min-w-0 flex-1 truncate">{ab.title}</span>
        <button type="button" aria-label={ab.hidden ? 'Show artboard' : 'Hide artboard'} className={cn('grid size-6 place-items-center rounded text-muted hover:text-ink', ab.hidden ? '' : 'opacity-0 group-hover:opacity-100')} onClick={(e) => { e.stopPropagation(); store.set([id], { hidden: !ab.hidden }); }}><Icon name={ab.hidden ? 'eye-off' : 'eye'} className="size-3.5" /></button>
      </div>
      {open && <Group store={store} keyName={`a:${id}`} depth={1} />}
    </li>
  );
}

/** The layers tree of the current page: artboards, then their elements front to back. */
export function Layers({ store }) {
  const ids = useArtboardIds(store);
  const sort = useSortable({ ids, onReorder: (next) => { const id = next.find((x, i) => x !== ids[i]); if (id) store.commit([{ op: 'artboard.order', id, index: next.indexOf(id) }]); } });
  if (!ids.length) return <p className="px-4 py-6 text-sm text-muted">No artboards yet. Choose the Frame tool and drag on the canvas.</p>;
  return <ul ref={sort.containerRef} className="space-y-px p-2">{ids.map((id) => <ArtboardRow key={id} store={store} id={id} />)}{sort.indicator}</ul>;
}
void gripClass;
