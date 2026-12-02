import { useRef, useState } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../../components/ui/DropdownMenu.jsx';
import { DataScopeModal } from '../studio/DataScopeModal.jsx';
import { RelatedModal } from '../studio/RelatedModal.jsx';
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
export function BlockFrame({ block, children, onSettings, toolbar, titleSuffix = null, bare = false, card = false, footerActions = false, actionsInBody = false, hideHeader = false, above = null, flush = false }) {
  const { studio, run, startBlockDrag, dragBlockId, meta, frame } = useStudio();
  const [folded, setFolded] = useState(Boolean(block.collapsible && block.collapsed));
  const kind = block.kind;
  const gear = useRef(null);
  const [panel, setPanel] = useState(null);
  const k = meta?.blockKinds.find((x) => x.id === kind);
  return (
    <section data-block-id={block.id} data-related-list={block.relatedField && block.kind === 'table' ? block.object?.id : undefined} className={cn('group/block relative flex min-w-0 flex-col border-b border-line', card && 'px-4 pb-1', dragBlockId === block.id && 'opacity-40', studio && 'mt-3 pt-4 transition-shadow hover:ring-2 hover:ring-accent/40 focus-within:ring-2 focus-within:ring-accent/40')} style={block.heightPx ? { minHeight: block.heightPx } : undefined}>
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
                {k?.scoped && frame?.object && <DropdownMenuItem icon="link" onSelect={() => setPanel('related')}>Related to this {frame.object.label.toLowerCase()}{block.relatedField ? ' • set' : '…'}</DropdownMenuItem>}
                <DropdownMenuItem icon="chevron-down" onSelect={() => run(() => appsApi.updateBlock(block.id, { collapsible: !block.collapsible })).catch(() => {})}>{block.collapsible ? 'Not collapsible' : 'Make collapsible'}</DropdownMenuItem>
                {block.collapsible && <DropdownMenuItem icon="chevron-up" onSelect={() => run(() => appsApi.updateBlock(block.id, { collapsed: !block.collapsed })).catch(() => {})}>{block.collapsed ? 'Open by default' : 'Collapsed by default'}</DropdownMenuItem>}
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
      {panel === 'related' && <RelatedModal block={block} onClose={() => setPanel(null)} />}
      {panel === 'scope' && <DataScopeModal block={block} onClose={() => setPanel(null)} />}
      {panel === 'fields' && <FieldsPopover block={block} meta={meta} anchorRef={gear} onClose={() => setPanel(null)} />}
      {panel === 'buttons' && <ButtonsPopover block={block} meta={meta} anchorRef={gear} onClose={() => setPanel(null)} />}
      {above}
      {!hideHeader && ((block.showTitle && block.title) || block.collapsible || (!footerActions && !actionsInBody && block.actions.block.length > 0) || toolbar) ? (
        <header className="flex flex-wrap items-center gap-2 px-3.5 pb-[13px] pt-5">
          {block.collapsible && <button type="button" aria-expanded={!folded} aria-label={`${folded ? 'Open' : 'Fold'} ${block.title || kind}`} onClick={() => setFolded((f) => !f)} className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"><Icon name={folded ? 'chevron-right' : 'chevron-down'} className="size-4 shrink-0 text-muted" /><h3 className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{block.title || kind}{titleSuffix && <span className="ml-1.5 font-normal text-muted">{titleSuffix}</span>}</h3></button>}
          {!block.collapsible && block.showTitle && block.title && <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{block.title}{titleSuffix && <span className="ml-1.5 font-normal text-muted">{titleSuffix}</span>}</h3>}
          {!block.collapsible && !(block.showTitle && block.title) && !toolbar && <span className="flex-1" />}
          {toolbar && <div className={(!block.collapsible && !(block.showTitle && block.title)) ? 'min-w-0 flex-1' : 'min-w-0'}>{toolbar}</div>}
          {!footerActions && !actionsInBody && <ActionBar blockId={block.id} actions={block.actions.block} />}
        </header>
      ) : null}
      {!folded && <div className={flush ? 'min-h-0 flex-1' : 'min-h-0 flex-1 px-3.5 py-3.5'}>{actionsInBody && block.actions.block.length > 0 && <div className="mb-3"><ActionBar blockId={block.id} actions={block.actions.block} /></div>}{children}</div>}
      {!folded && footerActions && block.actions.block.length > 0 && <footer className="px-1 py-3"><ActionBar blockId={block.id} actions={block.actions.block} /></footer>}
    </section>
  );
}

export const SampleNote = ({ sample }) => (sample ? <p className="mt-3 text-xs text-muted">Sample data — real records appear here once they exist.</p> : null);
