import { Suspense, useRef, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { useSearchParams } from 'react-router-dom';
import { appsApi } from '../../api/endpoints.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { MenuChoice, RoundMenu } from '../../components/ui/RoundMenu.jsx';
import { PromptDialog } from '../../components/ui/PromptDialog.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { DropIndicator, beginDrag, gripClass, useSortable } from '../../components/ui/dnd.jsx';
import { Switch } from '../../components/ui/Switch.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { useLocalStorageState } from '../../hooks/useLocalStorageState.js';
import { PageToolbar } from '../../layouts/PageToolbar.jsx';
import { BLOCKS } from './blocks/registry.js';
import { AddBlockDialog } from './studio/AddBlockSheet.jsx';
import { AppSheet } from './studio/AppSheet.jsx';
import { BlockSheet } from './studio/BlockSheet.jsx';
import { MenuSheet } from './studio/MenuSheet.jsx';
import { ErrorBox } from '../setup/objects/shared.jsx';
import { RecordContext, StudioContext, useAppMeta, useApp, usePage, useStudioAction } from './useApps.js';

const WIDTHS = [25, 33, 50, 67, 75, 100];
const snap = (n) => Math.round(n / 5) * 5;

/** Where would a dragged block land if dropped at this point? Rows gaps → a new row; a column's edges → a new column beside it; a column's body → an index among its blocks. */
function resolveDrop(x, y, blockId, ownRowId) {
  const hit = document.elementsFromPoint(x, y);
  const gap = hit.find((el) => el.dataset?.rowGap !== undefined);
  if (gap) { const r = gap.getBoundingClientRect(); return { target: { rowIndex: Number(gap.dataset.rowGap) }, rect: { left: r.left, width: r.width, top: r.top + r.height / 2 - 2, height: 4 }, kind: 'line' }; }
  const col = hit.find((el) => el.dataset?.colId);
  if (!col) return null;
  const r = col.getBoundingClientRect(); const columnId = col.dataset.colId;
  const canSplit = Number(col.dataset.rowCols) < 4 || col.dataset.rowId === ownRowId;
  const edge = Math.min(40, r.width * 0.18);
  if (canSplit && x < r.left + edge) return { target: { columnId, side: 'left' }, rect: { left: r.left - 2, top: r.top, width: 4, height: r.height }, kind: 'line' };
  if (canSplit && x > r.right - edge) return { target: { columnId, side: 'right' }, rect: { left: r.right - 2, top: r.top, width: 4, height: r.height }, kind: 'line' };
  const others = [...col.querySelectorAll(':scope > [data-block-id]')].filter((el) => el.dataset.blockId !== blockId);
  if (!others.length) return { target: { columnId, index: 0 }, rect: { left: r.left, top: r.top, width: r.width, height: r.height }, kind: 'box' };
  let index = 0; for (const el of others) { const b = el.getBoundingClientRect(); if (y > b.top + b.height / 2) index += 1; }
  const ref = others[index]?.getBoundingClientRect(); const prev = others[index - 1]?.getBoundingClientRect();
  const top = ref ? ref.top - 10 : prev.bottom + 6;
  return { target: { columnId, index }, rect: { left: r.left, width: r.width, top, height: 4 }, kind: 'line' };
}

function BlockView({ block, onSettings }) {
  const Block = BLOCKS[block.kind];
  return <Suspense fallback={<div className="h-28 animate-pulse rounded-xl bg-surface-2" />}><Block block={block} onSettings={onSettings} /></Suspense>;
}

/** A page: tabs, then rows of columns of blocks. Everything it draws came from one cached server response. In Studio mode it also shows the controls to change it. */
export default function PageView({ appKey, routeId, canStudio, recordId = null, embedded = false, homePage = false, toolbarExtra = null }) {
  const [params, setParams] = useSearchParams();
  const [localTab, setLocalTab] = useState(undefined); // a popup keeps its own tab; it must not touch the address of the page underneath
  const tab = (embedded ? localTab : params.get('tab')) ?? undefined;
  const setTab = (id) => (embedded ? setLocalTab(id) : setParams((p) => { const n = new URLSearchParams(p); n.set('tab', id); return n; }));
  const page = usePage(routeId, tab);
  const app = useApp(appKey);
  const meta = useAppMeta();
  const mutation = useStudioAction();
  const run2 = (fn) => mutation.mutateAsync(fn).catch((e) => { setError(e); throw e; });
  const [studioOn, setStudioOn] = useLocalStorageState('studio-mode', false);
  const studio = canStudio && studioOn;
  const [error, setError] = useState(null);
  const [dragBlockId, setDragBlockId] = useState(null); const [drop, setDrop] = useState(null); const [live, setLive] = useState(null); const dropRef = useRef(null);
  const [adding, setAdding] = useState(null); const [editing, setEditing] = useState(null); const [menu, setMenu] = useState(false); const [appSheet, setAppSheet] = useState(false); const [tabPrompt, setTabPrompt] = useState(null);
  const rowIds = page.data?.layout.rows.map((r) => r.id) ?? [];
  const rowSort = useSortable({ ids: rowIds, onReorder: (ids) => run2(() => appsApi.orderRows(page.data.tabId, ids)), disabled: !studio });
  const topSort = useSortable({ ids: page.data?.frame?.top.rows.map((r) => r.id) ?? [], onReorder: (ids) => run2(() => appsApi.orderRows(page.data.frame.topTabId, ids)), disabled: !studio });
  const sideSort = useSortable({ ids: page.data?.frame?.side.rows.map((r) => r.id) ?? [], onReorder: (ids) => run2(() => appsApi.orderRows(page.data.frame.sideTabId, ids)), disabled: !studio });
  // the right column can be hidden and shown again (remembered per page and viewer)
  const sideKey = `quelli.sideHidden.${routeId}`;
  const [sideHidden, setSideHiddenState] = useState(() => { try { return localStorage.getItem(sideKey) === '1'; } catch { return false; } });
  const setSideHidden = (v) => { setSideHiddenState(v); try { localStorage.setItem(sideKey, v ? '1' : '0'); } catch { /* private mode */ } };
  if (page.isPending || meta.isPending) return <div className="grid place-items-center py-24 text-muted"><Spinner className="size-6" /></div>;
  if (page.isError) return <Alert tone="error">{page.error.message}</Alert>;
  const { route, tabs, tabId, layout, frame } = page.data; const m = meta.data;
  const run = run2;
  const activeTab = tabs.find((t) => t.id === tabId);
  /** A quick-stats count was clicked: open the Related tab and scroll to that object's list. */
  const focusRelated = (objectId) => {
    const rel = tabs.find((t) => /^related$/i.test(t.title)); if (rel && rel.id !== tabId) setTab(rel.id);
    let tries = 0; const tick = () => { const el = document.querySelector(`[data-related-list="${objectId}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else if (tries++ < 40) setTimeout(tick, 60); }; tick();
  };
  const visibleTabs = tabs.filter((t) => studio || !t.hidden);
  const startBlockDrag = (block) => (e) => {
    const element = document.querySelector(`[data-block-id="${block.id}"]`); if (!element) return;
    const ownRowId = layout.rows.find((r) => r.columns.some((c) => c.blocks.some((b) => b.id === block.id)))?.id;
    beginDrag({
      event: e, element,
      onStart: () => setDragBlockId(block.id),
      onMove: ({ x, y }) => { const d = resolveDrop(x, y, block.id, ownRowId); dropRef.current = d; setDrop(d); },
      onEnd: () => { const d = dropRef.current; dropRef.current = null; setDragBlockId(null); setDrop(null); if (d) run(() => appsApi.placeBlock(block.id, d.target)).catch(() => {}); },
      onCancel: () => { dropRef.current = null; setDragBlockId(null); setDrop(null); },
    });
  };
  /** Dragging the divider between two columns: live preview, one request on release. */
  const startResize = (row, i) => (e) => {
    const rowEl = document.querySelector(`[data-row-wrap="${row.id}"]`); if (!rowEl) return;
    const total = rowEl.getBoundingClientRect().width; const startX = e.clientX;
    const a0 = row.columns[i].widthPct; const b0 = row.columns[i + 1].widthPct; const pair = a0 + b0;
    let widths = null;
    beginDrag({
      event: e, element: e.currentTarget, ghost: false, cursor: 'col-resize', threshold: 2,
      onMove: ({ x }) => { const a = Math.max(10, Math.min(pair - 10, snap(a0 + ((x - startX) / total) * 100))); widths = { [row.columns[i].id]: a, [row.columns[i + 1].id]: pair - a }; setLive({ rowId: row.id, widths, x, y: e.clientY }); },
      onEnd: () => { setLive(null); if (widths && widths[row.columns[i].id] !== a0) run(() => appsApi.setRowWidths(row.id, row.columns.map((c) => ({ id: c.id, widthPct: widths[c.id] ?? c.widthPct })))).catch(() => {}); },
      onCancel: () => setLive(null),
    });
  };
  const blockCount = layout.rows.reduce((n, r) => n + r.columns.reduce((k, c) => k + c.blocks.length, 0), 0);

  const renderZone = (zoneTabId, zoneLayout, zoneSort, compact = false) => (
    <div ref={zoneSort.containerRef} className={studio ? 'flex flex-col' : 'flex flex-col gap-4'}>
      {zoneLayout.rows.length === 0 && !compact && (
        <div className="grid place-items-center rounded-xl bg-surface-2 px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-accent-soft text-link"><Icon name="layers" className="size-6" /></span>
          <p className="mt-3 text-base font-semibold text-ink">This page is empty</p>
          <p className="mt-1 max-w-sm text-sm text-muted">{canStudio ? 'Turn on Studio and add tables, charts, forms and more.' : 'Nothing has been added to this page yet.'}</p>
          {canStudio && !studio && <Button className="mt-4" onClick={() => setStudioOn(true)}>Open Studio</Button>}
        </div>
      )}
      {zoneLayout.rows.map((row, ri) => {
        const widths = live?.rowId === row.id ? live.widths : null;
        return (
          <div key={row.id} className="contents">
            {studio && <div data-row-gap={ri} className="h-4 shrink-0" />}
            <div data-sort-id={row.id} data-row-wrap={row.id} className={cn('space-y-2', zoneSort.draggingId === row.id && 'opacity-40')}>
              {studio && (
                <div className="flex items-center gap-2 text-xs text-muted">
                  <span {...zoneSort.handleProps(row.id)} role="button" tabIndex={-1} aria-label="Drag to move this row" title="Drag to move this row" className={gripClass}><Icon name="drag" className="size-4" /></span>
                  <span>Row {ri + 1}</span>
                  {row.columns.length < 4 && !frame && <Button size="sm" variant="ghost" onClick={() => run(() => appsApi.addColumn(zoneTabId, row.id)).catch(() => {})}><Icon name="plus" />Add column</Button>}
                </div>
              )}
              <div className="grid grid-cols-1 items-start gap-4 md:[grid-template-columns:var(--cols)]" style={{ '--cols': row.columns.map((c) => `minmax(0, ${widths?.[c.id] ?? c.widthPct}fr)`).join(' ') }}>
                {row.columns.map((col, ci) => (
                  <div key={col.id} data-col-id={col.id} data-row-id={row.id} data-row-cols={row.columns.length} className={cn('relative', studio ? 'space-y-4 rounded-xl bg-surface-2/50 p-2 pt-5' : 'space-y-4')}>
                    {studio && !frame && (
                      <div className="-mt-4 flex items-center gap-1 text-xs text-muted">
                        <span>Column {widths?.[col.id] ?? col.widthPct}%</span>
                        <RoundMenu icon="sliders" label="Column width" align="start">{WIDTHS.map((w) => <MenuChoice key={w} selected={col.widthPct === w} onSelect={() => run(() => appsApi.setColumnWidth(col.id, w))}>{w}%</MenuChoice>)}</RoundMenu>
                        <Button size="icon" variant="ghost" aria-label="Remove column" className="size-7" onClick={() => run(() => appsApi.deleteColumn(col.id))}><Icon name="x" className="size-4" /></Button>
                      </div>
                    )}
                    {col.blocks.map((block) => <BlockView key={block.id} block={block} onSettings={() => setEditing(block)} />)}
                    {studio && <Button size="sm" variant="neutral" className="w-full" onClick={() => setAdding({ tabId: zoneTabId, columnId: col.id })}><Icon name="plus" />Add block</Button>}
                    {studio && !frame && ci < row.columns.length - 1 && (
                      <span role="separator" aria-orientation="vertical" aria-label="Drag to resize columns" tabIndex={0} title="Drag to resize"
                        onPointerDown={startResize(row, ci)} onKeyDown={(e) => { const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (!d) return; e.preventDefault(); const a = Math.max(10, Math.min(col.widthPct + row.columns[ci + 1].widthPct - 10, col.widthPct + d)); run(() => appsApi.setRowWidths(row.id, row.columns.map((c, k) => ({ id: c.id, widthPct: k === ci ? a : k === ci + 1 ? col.widthPct + c.widthPct - a : c.widthPct })))).catch(() => {}); }}
                        className="group/resize absolute -right-[11px] top-0 z-20 hidden h-full w-[6px] cursor-col-resize touch-none items-center justify-center rounded-full outline-none md:flex"><span className="h-10 w-1 rounded-full bg-line-strong transition-colors group-hover/resize:bg-accent group-focus-visible/resize:bg-accent" /></span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })}
      {studio && zoneLayout.rows.length > 0 && <div data-row-gap={zoneLayout.rows.length} className="h-4 shrink-0" />}
      {studio && <Button variant="ghost" className="w-full" onClick={() => setAdding({ tabId: zoneTabId })}><Icon name="plus" />Add block in a new row</Button>}
    </div>
  );

  const sideShown = Boolean(frame?.showSide) && !sideHidden;
  return (
    <RecordContext.Provider value={{ recordId }}>
    <StudioContext.Provider value={{ studio, run, tabId, meta: m, startBlockDrag, dragBlockId, frame: frame?.object ? { object: frame.object } : null, focusRelated }}>
      <div className={frame ? '-mx-4 -mt-5 -mb-4 space-y-3 bg-surface-2/70 px-4 pb-4 pt-5' : 'contents'}>
      {canStudio && !embedded && (
        <PageToolbar meta={studio ? `Studio mode — ${blockCount} ${blockCount === 1 ? 'block' : 'blocks'} on this tab` : undefined}>
          {toolbarExtra}
          {studio && !homePage && <>
            <Button size="sm" variant="neutral" onClick={() => setMenu(true)}><Icon name="list" />Menu</Button>
            <Button size="sm" variant="neutral" onClick={() => setAppSheet(true)}><Icon name="settings" />App</Button>
          </>}
          {studio && frame && <Switch label="Right column" checked={frame.showSide} onChange={(e) => run(() => appsApi.updateRoute(routeId, { showSide: e.target.checked })).catch(() => {})} />}
          <Switch label="Studio" checked={studioOn} onChange={(e) => setStudioOn(e.target.checked)} />
        </PageToolbar>
      )}
      {error && <ErrorBox error={error} />}
      {frame && renderZone(frame.topTabId, frame.top, topSort, true)}
      <div className={sideShown ? (frame.look === 'odoo' ? 'grid items-start gap-3 2xl:grid-cols-[minmax(0,1fr)_24rem]' : 'grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]') : 'contents'}>
        <div className={frame ? 'min-w-0 space-y-3 rounded-xl border border-line bg-surface p-4' : 'contents'}>
        {(visibleTabs.length > 1 || studio) && (
          <div className="flex items-center gap-2">
            <Tabs className="flex-1" label="Page tabs" onReorder={studio ? (ids) => run(() => appsApi.orderTabs(ids)).catch(() => {}) : undefined} value={tabId} onChange={setTab} tabs={visibleTabs.map((t) => ({ id: t.id, label: t.hidden ? `${t.title} (hidden)` : t.title }))} />
            {frame?.showSide && <Button size="icon" variant="ghost" aria-label={sideHidden ? 'Show the right panel' : 'Hide the right panel'} title={sideHidden ? 'Show the right panel' : 'Hide the right panel'} aria-pressed={!sideHidden} onClick={() => setSideHidden(!sideHidden)}><Icon name="panel-left" className={sideHidden ? 'size-4 text-muted' : 'size-4 -scale-x-100 text-accent'} /></Button>}
            {studio && (
              <>
                <Button size="icon" variant="ghost" aria-label="Add a tab" onClick={() => setTabPrompt({ mode: 'add' })}><Icon name="plus" className="size-4" /></Button>
                <RoundMenu icon="more-horizontal" label="Tab options">
                  <MenuChoice onSelect={() => setTabPrompt({ mode: 'rename', tab: activeTab })}>Rename this tab</MenuChoice>
                  <MenuChoice onSelect={() => run(() => appsApi.updateTab(tabId, { hidden: !activeTab.hidden }))}>{activeTab?.hidden ? 'Show this tab' : 'Hide this tab'}</MenuChoice>
                  <MenuChoice onSelect={() => run(() => appsApi.deleteTab(tabId)).catch(() => {})}>Delete this tab</MenuChoice>
                </RoundMenu>
              </>
            )}
          </div>
        )}
          <div className="min-w-0">{renderZone(tabId, layout, rowSort)}</div>
        </div>
        {sideShown && <aside className="min-w-0">{renderZone(frame.sideTabId, frame.side, sideSort, true)}</aside>}
      </div>
      {rowSort.indicator}
      {drop && <DropIndicator rect={drop.rect} kind={drop.kind} />}
      {live && <div className="pointer-events-none fixed z-[300] rounded-lg bg-ink px-2 py-1 text-xs font-semibold text-surface" style={{ left: live.x + 14, top: live.y + 14 }}>{Object.values(live.widths).join('% / ')}%</div>}

      {adding && <AddBlockDialog open onClose={() => setAdding(null)} tabId={adding.tabId ?? tabId} columnId={adding.columnId} meta={m} homePage={homePage} />}
      {editing && <BlockSheet key={editing.id} block={layout.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === editing.id) ?? editing} meta={m} onClose={() => setEditing(null)} />}
      {menu && <MenuSheet appKey={appKey} routes={app.data?.routes ?? []} meta={m} onClose={() => setMenu(false)} />}
      {appSheet && app.data && <AppSheet app={app.data.app} meta={m} onClose={() => setAppSheet(false)} />}
      {tabPrompt && <PromptDialog open title={tabPrompt.mode === 'add' ? 'New tab' : 'Rename tab'} initial={tabPrompt.tab?.title ?? ''} confirmLabel={tabPrompt.mode === 'add' ? 'Add tab' : 'Save'} onClose={() => setTabPrompt(null)}
        onSubmit={(title) => run(() => (tabPrompt.mode === 'add' ? appsApi.createTab(routeId, { title }) : appsApi.updateTab(tabPrompt.tab.id, { title })))} />}
      </div>
    </StudioContext.Provider>
    </RecordContext.Provider>
  );
}
