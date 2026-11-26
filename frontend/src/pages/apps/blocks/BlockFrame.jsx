import { useRef, useState } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../../components/ui/DropdownMenu.jsx';
import { DataScopeModal } from '../studio/DataScopeModal.jsx';
import { FieldsPopover, ButtonsPopover } from '../studio/BlockPopovers.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Badge } from '../../../components/ui/Badge.jsx';
import { ActionBar } from '../ActionBar.jsx';
import { appsApi } from '../../../api/endpoints.js';
import { gripClass } from '../../../components/ui/dnd.jsx';
import { useStudio } from '../useApps.js';
import { cn } from '../../../lib/cn.js';

/** Every block sits in this frame: title, toolbar buttons, and — in Studio mode — the controls to move, configure and remove it. */
export function BlockFrame({ block, children, onSettings, toolbar, bare = false, card = false, footerActions = false, hideHeader = false }) {
  const { studio, run, startBlockDrag, dragBlockId, meta } = useStudio();
  const kind = block.kind;
  const gear = useRef(null);
  const [panel, setPanel] = useState(null);
  const k = meta?.blockKinds.find((x) => x.id === kind);
  return (
    <section data-block-id={block.id} className={cn('group/block relative flex min-w-0 flex-col rounded-xl', bare ? '' : 'bg-surface', card && 'border border-line px-3 pb-1', dragBlockId === block.id && 'opacity-40', studio && 'mt-3 pt-4 transition-shadow hover:ring-2 hover:ring-accent/40 focus-within:ring-2 focus-within:ring-accent/40')} style={block.heightPx ? { minHeight: block.heightPx } : undefined}>
      {studio && (
        <div className="absolute -top-3 left-3 right-3 z-10 flex items-center gap-1 opacity-0 transition-opacity group-hover/block:opacity-100 group-focus-within/block:opacity-100">
          <span role="button" tabIndex={-1} aria-label={`Drag to move: ${block.title || kind}`} title="Drag to move" className={gripClass} style={{ touchAction: 'none' }} onPointerDown={(e) => startBlockDrag?.(block)(e)}><Icon name="drag" className="size-4" /></span>
          <Badge tone="accent">{kind}</Badge>
          <span className="ml-auto flex items-center gap-0.5 rounded-lg bg-surface p-0.5 shadow-md">
            {k?.fields && <Button size="icon" variant="ghost" aria-label={`${k.fields === 'columns' ? 'Columns' : 'Fields'}: ${block.title || kind}`} title={k.fields === 'columns' ? 'Columns' : 'Fields'} className="size-7" onClick={() => setPanel('fields')}><Icon name="layers" className="size-4" /></Button>}
            <Button size="icon" variant="ghost" aria-label={`Buttons: ${block.title || kind}`} title="Buttons" className="size-7" onClick={() => setPanel('buttons')}><Icon name="zap" className="size-4" /></Button>
            <DropdownMenu>
              <DropdownMenuTrigger>{(props) => <Button ref={gear} size="icon" variant="ghost" aria-label={`Settings: ${block.title || kind}`} className="size-7" {...props}><Icon name="settings" className="size-4" /></Button>}</DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem icon="settings" onSelect={onSettings}>Edit block…</DropdownMenuItem>
                {k?.scoped && <DropdownMenuItem icon="filter" onSelect={() => setPanel('scope')}>Data scope{block.dataScope ? ' • set' : '…'}</DropdownMenuItem>}
                <DropdownMenuSeparator />
                {[['up', 'chevron-up', 'Move up'], ['down', 'chevron-down', 'Move down'], ['left', 'chevron-left', 'Move left'], ['right', 'chevron-right', 'Move right']].map(([d, icon, label]) => (
                  <DropdownMenuItem key={d} icon={icon} onSelect={() => run(() => appsApi.moveBlock(block.id, d)).catch(() => {})}>{label}</DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem icon="trash" className="text-danger" onSelect={() => run(() => appsApi.deleteBlock(block.id))}>Remove block</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>
      )}
      {panel === 'scope' && <DataScopeModal block={block} onClose={() => setPanel(null)} />}
      {panel === 'fields' && <FieldsPopover block={block} meta={meta} anchorRef={gear} onClose={() => setPanel(null)} />}
      {panel === 'buttons' && <ButtonsPopover block={block} meta={meta} anchorRef={gear} onClose={() => setPanel(null)} />}
      {!hideHeader && ((block.showTitle && block.title) || (!footerActions && block.actions.block.length > 0) || toolbar) ? (
        <header className="flex flex-wrap items-center gap-3 px-1 pb-1 pt-2">
          {block.showTitle && block.title && <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{block.title}</h3>}
          {!(block.showTitle && block.title) && <span className="flex-1" />}
          {toolbar}
          {!footerActions && <ActionBar actions={block.actions.block} />}
        </header>
      ) : null}
      <div className="min-h-0 flex-1 px-1 py-3">{children}</div>
      {footerActions && block.actions.block.length > 0 && <footer className="px-1 py-3"><ActionBar actions={block.actions.block} /></footer>}
    </section>
  );
}

export const SampleNote = ({ sample }) => (sample ? <p className="mt-3 text-xs text-muted">Sample data — real records appear here once they exist.</p> : null);
