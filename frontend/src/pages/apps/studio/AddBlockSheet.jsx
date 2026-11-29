import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appsApi, objectsApi } from '../../../api/endpoints.js';
import { Button } from '../../../components/ui/Button.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Select } from '../../../components/ui/Select.jsx';
import { Modal } from './Modal.jsx';
import { ErrorBox } from '../../setup/objects/shared.jsx';
import { useStudio } from '../useApps.js';

/** Lightning App Builder-style components for a record page: the page's own object is filled in. Add one = one entry. */
const RECORD_COMPONENTS = [
  { group: 'Record', id: 'highlights', label: 'Highlights panel', icon: 'user', description: 'Tile, name and key fields of this record.', kind: 'record_header', title: 'Highlights', settings: { look: 'highlights' }, showTitle: false },
  { group: 'Record', id: 'path', label: 'Path', icon: 'chevron-right', description: 'Stage chevrons with a mark-complete button.', kind: 'path', title: 'Path', showTitle: false },
  { group: 'Record', id: 'detail', label: 'Record detail', icon: 'file-search', description: 'Collapsible sections of this record’s fields.', kind: 'details', title: 'Details', settings: { style: 'sections' } },
  { group: 'Record', id: 'quick', label: 'Quick actions', icon: 'zap', description: 'A row of action buttons.', kind: 'buttons', title: 'Actions', showTitle: false, noObject: true },
  { group: 'Record', id: 'smart', label: 'Smart buttons', icon: 'grid', description: 'Counts of related records (Odoo style).', kind: 'smart_buttons', title: 'Related', showTitle: false },
  { group: 'Related', id: 'related', label: 'Related list', icon: 'table', description: 'Records of another object that belong to this one.', kind: 'table', needs: 'related', collapsible: true },
  { group: 'Record', id: 'section', label: 'Field section', icon: 'layers', description: 'A collapsible group of fields — add several to build an accordion.', kind: 'details', title: 'Section', settings: { columns: 2, style: 'sections' }, collapsible: true },
  { group: 'Related', id: 'related-all', label: 'Related lists', icon: 'table', description: 'One collapsible list for every object that points at this one.', needs: 'all' },
  { group: 'Related', id: 'quicklinks', label: 'Related list quick links', icon: 'link', description: 'Links with a count that jump to each related list.', kind: 'smart_buttons', title: 'Related lists', settings: { style: 'links' } },
  { group: 'Related', id: 'quickstats', label: 'Quick stats', icon: 'poll', description: 'Counts of related records by stage in one slim row.', kind: 'stats', needs: 'related', showTitle: false, settings: { style: 'compact', cardLimit: 6, showTrend: false } },
  { group: 'Related', id: 'activity', label: 'Activity', icon: 'activity', description: 'Collapsible timeline with Log a call, New task and Email.', kind: 'timeline', title: 'Activity', collapsible: true, buttons: [['Log a call', 'phone'], ['New task', 'check-square'], ['Email', 'mail']] },
  { group: 'Related', id: 'chatter', label: 'Chatter', icon: 'chat', description: 'Collapsible feed with Send message, Log note and Activity.', kind: 'timeline', title: 'Chatter', collapsible: true, buttons: [['Send message', 'mail', 'primary'], ['Log note', 'edit'], ['Activity', 'clock']] },
  { group: 'Content', id: 'chart', label: 'Report chart', icon: 'poll', description: 'A chart over any object.', kind: 'chart', needs: 'object' },
  { group: 'Content', id: 'text', label: 'Rich text', icon: 'type', description: 'Headings, paragraphs and lists.', kind: 'markdown', noObject: true },
  { group: 'Content', id: 'embed', label: 'Embed', icon: 'external', description: 'Another web page inside this one.', kind: 'iframe', noObject: true },
];

/** Choose a block, then (when it shows records) the object it shows. The server fills in sensible fields and buttons. */
export function AddBlockDialog({ open, onClose, tabId, columnId, meta, homePage = false }) {
  const { run, frame } = useStudio();
  const [preset, setPreset] = useState(null);
  const [kind, setKind] = useState(null); const [objectId, setObjectId] = useState(''); const [title, setTitle] = useState(''); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const objects = useQuery({ queryKey: ['objects', 'for-blocks'], queryFn: () => objectsApi.list({ limit: 200 }), staleTime: 30_000, enabled: open });
  const k = meta.blockKinds.find((x) => x.id === kind);
  const pickPreset = (c) => { setPreset(c); setKind(c.kind ?? 'table'); setTitle(''); setObjectId(''); if (!c.needs || c.needs === 'all') addPreset(c, null); };
  const addPreset = async (c, target) => {
    setBusy(true); setError(null);
    try {
      if (c.needs === 'all') { await run(() => appsApi.addRelatedLists(tabId, { columnId })); onClose(); return; }
      let relatedField; let settings = c.settings; let o2 = null;
      let objId = c.noObject ? undefined : frame.object.id;
      if (c.needs === 'object') objId = target;
      if (c.needs === 'related') {
        const o = await objectsApi.get(target); o2 = o.object ?? o;
        const f = (o.fields ?? []).find((x) => x.active && ['lookup', 'master_detail'].includes(x.type) && String(x.settings?.target ?? '').toLowerCase() === frame.object.key.toLowerCase());
        if (!f) throw new Error(`${o.object?.label ?? o.label ?? 'That object'} has no lookup field that points at ${frame.object.label}. Add one under Setup › Object Manager.`);
        objId = target; relatedField = f.key;
        if (c.kind === 'stats') { const g = (o.fields ?? []).find((x) => x.active && ['picklist', 'status_path'].includes(x.type)); if (g) settings = { ...settings, groupField: g.key }; }
      }
      await run(async () => {
        const made = await appsApi.addBlock(tabId, { kind: c.kind, objectId: objId, title: title || c.title || (c.needs === 'related' ? `${o2?.label ?? ''}` : undefined), showTitle: c.showTitle, settings, collapsible: c.collapsible, relatedField, columnId });
        for (const [label, icon, style] of c.buttons ?? []) await appsApi.addAction(made.id, { scope: 'block', kind: 'custom', label, icon, style: style ?? 'default', openMode: 'none' });
        return made;
      });
      onClose();
    } catch (e) { setError(e); setBusy(false); }
  };
  const create = async () => {
    if (preset?.needs) return addPreset(preset, objectId);
    setBusy(true); setError(null);
    try { await run(() => appsApi.addBlock(tabId, { kind, objectId: k.needsObject ? objectId : undefined, title: title || undefined, columnId })); onClose(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} icon={k?.icon ?? 'layers'} title={k ? `Add a ${k.label.toLowerCase()}` : 'Add a block'} description={k ? k.description : 'Choose what to put on the page.'}
      footer={k ? <div className="flex items-center justify-between"><Button variant="ghost" onClick={() => { setKind(null); setPreset(null); }}><Icon name="chevron-left" />Change block</Button><Button loading={busy} disabled={(preset ? Boolean(preset.needs) && preset.needs !== 'all' : k.needsObject) && !objectId} onClick={create}>Add block</Button></div> : null}>
      {!k ? (
        <div className="space-y-5">
          {frame && ['Record', 'Related', 'Content'].map((g) => (
            <div key={g}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{g} components</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {RECORD_COMPONENTS.filter((c) => c.group === g).map((c) => (
                  <button key={c.id} type="button" onClick={() => pickPreset(c)} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 text-left outline-none transition-colors hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring">
                    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"><Icon name={c.icon} className="size-4" /></span>
                    <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{c.label}</span><span className="block text-xs text-muted">{c.description}</span></span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {frame && <p className="text-xs font-semibold uppercase tracking-wide text-muted">All blocks</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {meta.blockKinds.filter((b) => homePage || !b.home).map((b) => (
            <button key={b.id} type="button" onClick={() => setKind(b.id)} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 text-left outline-none transition-colors hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface"><Icon name={b.icon} className="size-4" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{b.label}</span><span className="block text-xs text-muted">{b.description}</span></span>
            </button>
          ))}
        </div>
        </div>
      ) : (
        <div className="space-y-5">
          {(preset ? Boolean(preset.needs) && preset.needs !== 'all' : k.needsObject) && <Select label={preset?.needs === 'related' ? 'Related object' : 'Object'} required placeholder="Choose an object" hint={objects.data?.items?.length === 0 ? 'Create an object under Setup › Object Manager first.' : 'The records this block shows.'} options={(objects.data?.items ?? []).map((o) => ({ value: o.id, label: o.label }))} value={objectId} onChange={setObjectId} />}
          <Input label="Title" hint="Optional." value={title} onChange={(e) => setTitle(e.target.value)} />
          <ErrorBox error={error} />
        </div>
      )}
    </Modal>
  );
}
