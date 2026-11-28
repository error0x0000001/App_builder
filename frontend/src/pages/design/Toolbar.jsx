import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { designApi } from '../../api/endpoints.js';
import { Button } from '../../components/ui/Button.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { PromptDialog } from '../../components/ui/PromptDialog.jsx';
import { MenuChoice, RoundButton, RoundMenu } from '../../components/ui/RoundMenu.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Tooltip as Tip } from '../../components/ui/Tooltip.jsx';
import { cn } from '../../lib/cn.js';
import { BREAKPOINTS } from '@app/shared';
import { AssetsDialog } from './Assets.jsx';
import { ComponentDialog, RemoveComponents } from './Components.jsx';
import { PageSettingsDialog, PublishDialog, slugify } from './Publish.jsx';
import { PRESETS } from './presets.js';
import { useBreakpoint, useHistory, usePages, useProject, useSelection, useStatus, useTool, useViewport } from './store.js';

const Tooltip = ({ content, children }) => <Tip label={content}>{children}</Tip>;
const TOOLS = [['select', 'cursor', 'Move', 'V'], ['frame', 'layers', 'Frame / artboard', 'F'], ['rect', 'square', 'Rectangle', 'R'], ['ellipse', 'circle', 'Ellipse', 'O'], ['text', 'type', 'Text', 'T'], ['line', 'minus', 'Line', 'L'], ['image', 'image', 'Image', 'I'], ['button', 'check-square', 'Button', 'B']];

export function Toolbar({ store, onPreview }) {
  const [publishing, setPublishing] = useState(false); const bp = useBreakpoint(store);
  const [comps, setComps] = useState([]); const [saving, setSaving] = useState(false); const [files, setFiles] = useState(false); const [removing, setRemoving] = useState(false);
  const loadComps = () => designApi.components(store.projectId).then((r) => setComps(r.components)).catch(() => {});
  useEffect(() => { loadComps(); }, [store.projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const project = useProject(store); const tool = useTool(store); const history = useHistory(store); const status = useStatus(store); const vp = useViewport(store); const selection = useSelection(store);
  const artboard = selection.map((id) => store.elements.get(id)?.artboardId ?? (store.artboards.has(id) ? id : null)).find(Boolean) ?? null;
  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-3">
      <Tooltip content="All designs"><Link to="/app/design" aria-label="All designs" className="grid size-8 place-items-center rounded-lg text-muted outline-none hover:bg-surface-2 hover:text-ink focus-visible:ring-4 focus-visible:ring-ring"><Icon name="chevron-left" className="size-5" /></Link></Tooltip>
      <Input key={project.title} aria-label="Design name" defaultValue={project.title} maxLength={80} className="h-8 w-52 border-transparent bg-transparent font-semibold hover:border-line-strong"
        onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== project.title) store.commit([{ op: 'project.set', set: { title: v } }]); else e.target.value = project.title; }} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
      <span className={cn('text-xs', status.state === 'error' ? 'text-danger' : 'text-muted')} role="status">{status.state === 'saving' ? 'Saving…' : status.state === 'error' ? status.error : 'Saved'}</span>
      <div className="mx-auto flex items-center gap-1" role="toolbar" aria-label="Tools">
        {TOOLS.map(([id, icon, label, key]) => <Tooltip key={id} content={`${label} (${key})`}><RoundButton icon={icon} label={label} size="md" active={tool === id} onClick={() => store.setTool(id)} /></Tooltip>)}
        <RoundMenu icon="plus" label="Insert a section, grid, heading, component…" size="md" align="start">
          {PRESETS.map((p) => <MenuChoice key={p.id} onSelect={() => store.insertPreset(p.id)}>{p.label}</MenuChoice>)}
          {comps.length > 0 && <div className="mx-2 mt-1 border-t border-line px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">My components</div>}
          {comps.map((c) => <MenuChoice key={c.id} onSelect={() => store.insertTree(c.tree)}>{c.name}</MenuChoice>)}
          <div className="mx-2 mt-1 border-t border-line" />
          <MenuChoice onSelect={() => setFiles(true)}>Images, videos and fonts…</MenuChoice>
          <MenuChoice onSelect={() => setSaving(true)}>Save selection as component…</MenuChoice>
          {comps.length > 0 && <MenuChoice onSelect={() => setRemoving(true)}>Delete a component…</MenuChoice>}
        </RoundMenu>
        {files && <AssetsDialog store={store} onClose={() => setFiles(false)} />}
        {saving && <ComponentDialog store={store} onClose={(saved) => { setSaving(false); if (saved) loadComps(); }} />}
        {removing && <RemoveComponents comps={comps} store={store} onClose={() => { setRemoving(false); loadComps(); }} />}
        <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
        {[['desktop', 'monitor'], ['tablet', 'tablet'], ['mobile', 'phone']].map(([id, icon]) => <Tooltip key={id} content={`${BREAKPOINTS[id].label}${BREAKPOINTS[id].max ? ` (up to ${BREAKPOINTS[id].max}px)` : ''}`}><RoundButton icon={icon} label={`Edit ${BREAKPOINTS[id].label.toLowerCase()}`} size="md" active={bp === id} onClick={() => store.setBreakpoint(id)} /></Tooltip>)}
      </div>
      <div className="flex items-center gap-1.5">
        <Tooltip content="Undo (⌘Z)"><RoundButton icon="undo" label="Undo" disabled={!history.canUndo} className="disabled:opacity-40" onClick={() => store.undo()} /></Tooltip>
        <Tooltip content="Redo (⇧⌘Z)"><RoundButton icon="redo" label="Redo" disabled={!history.canRedo} className="disabled:opacity-40" onClick={() => store.redo()} /></Tooltip>
        <RoundMenu icon="zoom-in" label={`Zoom ${Math.round(vp.zoom * 100)}%`} size="md" align="end">
          <MenuChoice onSelect={() => store.fit()}>Zoom to fit</MenuChoice>
          {[0.25, 0.5, 1, 2].map((z) => <MenuChoice key={z} selected={Math.abs(vp.zoom - z) < 0.01} onSelect={() => store.zoomTo(z)}>{z * 100}%</MenuChoice>)}
        </RoundMenu>
        <span className="w-10 text-xs tabular-nums text-muted">{Math.round(vp.zoom * 100)}%</span>
        <RoundMenu icon="download" label="Export" size="md" align="end">
          <MenuChoice onSelect={() => window.open(designApi.exportUrl(project.id, { artboard: artboard ?? undefined, download: true }), '_blank')}>{artboard ? 'This artboard as HTML' : 'All artboards as HTML'}</MenuChoice>
          {artboard && <MenuChoice onSelect={() => window.open(designApi.exportUrl(project.id, { download: true }), '_blank')}>All artboards as HTML</MenuChoice>}
        </RoundMenu>
        <Button size="sm" variant="neutral" onClick={() => onPreview(artboard)}><Icon name="play" className="size-4" />Preview</Button>
        <Button size="sm" onClick={() => setPublishing(true)}><Icon name="site-globe" className="size-4" />{project.siteSlug ? 'Published' : 'Publish'}</Button>
      </div>
      {publishing && <PublishDialog store={store} project={project} onClose={() => setPublishing(false)} />}
    </div>
  );
}

/** Pages of the design: a switcher with add, rename and delete. */
export function PageSwitcher({ store }) {
  const pages = usePages(store); const [prompt, setPrompt] = useState(null); const [confirm, setConfirm] = useState(false); const [settings, setSettings] = useState(false);
  const current = pages.find((p) => p.id === store.pageId) ?? pages[0];
  return (
    <div className="flex items-end gap-2 border-b border-line p-3">
      <div className="min-w-0 flex-1"><Select aria-label="Page" options={pages.map((p) => ({ value: p.id, label: p.name }))} value={current?.id ?? ''} onChange={(id) => store.switchPage(id)} /></div>
      <RoundMenu icon="more-horizontal" label="Page options" align="start">
        <MenuChoice onSelect={() => setPrompt('add')}>Add a page</MenuChoice>
        <MenuChoice onSelect={() => setPrompt('site')}>Add a website page</MenuChoice>
        <MenuChoice onSelect={() => setSettings(true)}>Page settings…</MenuChoice>
        <MenuChoice onSelect={() => setPrompt('rename')}>Rename this page</MenuChoice>
        {pages.length > 1 && <MenuChoice onSelect={() => setConfirm(true)}>Delete this page</MenuChoice>}
      </RoundMenu>
      {settings && current && <PageSettingsDialog store={store} page={current} onClose={() => setSettings(false)} />}
      <PromptDialog open={Boolean(prompt)} title={prompt === 'add' ? 'New page' : prompt === 'site' ? 'New website page' : 'Rename page'} initial={prompt === 'rename' ? current?.name : ''} confirmLabel={prompt === 'rename' ? 'Save' : 'Add page'} onClose={() => setPrompt(null)}
        onSubmit={async (name) => { if (prompt === 'site') { const id = crypto.randomUUID(); const slug = slugify(name); const taken = pages.some((p) => p.slug === slug); await store.commit([{ op: 'page.add', id, name, slug: taken ? '' : slug }, { op: 'artboard.add', id: crypto.randomUUID(), pageId: id, title: name, layout: 'column', heightMode: 'hug', w: 1440, h: 900 }]); await store.switchPage(id); } else if (prompt === 'add') { const id = crypto.randomUUID(); await store.commit([{ op: 'page.add', id, name }]); await store.switchPage(id); } else store.commit([{ op: 'page.set', id: current.id, set: { name } }]); }} />
      <ConfirmDialog open={confirm} title="Delete this page?" description={`“${current?.name}” and everything on it will be removed. You can undo this.`} confirmLabel="Delete" danger onClose={() => setConfirm(false)}
        onConfirm={async () => { const next = pages.find((p) => p.id !== current.id); await store.commit([{ op: 'page.remove', id: current.id }]); await store.switchPage(next.id); }} />
    </div>
  );
}
