import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appsApi, objectsApi } from '../../../api/endpoints.js';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Popover } from '../../../components/ui/Popover.jsx';
import { Switch } from '../../../components/ui/Switch.jsx';
import { useStudio } from '../useApps.js';

const Head = ({ children }) => <p className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">{children}</p>;

/** Per-field options of a shown field — the same ones NocoBase puts in a field's own menu (title, width, fixed; for forms required, hidden, read-only, default, description). */
function FieldOptions({ kind, item, change }) {
  const form = kind === 'form';
  return (
    <div className="space-y-3 pb-3 pl-2 pr-1 pt-1">
      <Input label="Title" placeholder="Default title" defaultValue={item.label ?? ''} onBlur={(e) => e.target.value !== (item.label ?? '') && change({ label: e.target.value.trim() || null })} />
      {kind === 'table' && <Input label="Width (px)" inputMode="numeric" defaultValue={item.widthPx ?? ''} onBlur={(e) => change({ widthPx: e.target.value === '' ? null : Math.max(40, Math.min(800, Number(e.target.value) || 40)) })} />}
      {kind === 'table' && <Switch label="Fixed (stays visible when scrolling)" checked={Boolean(item.fixed)} onChange={(e) => change({ fixed: e.target.checked })} />}
      {form && <Input label="Description" defaultValue={item.description ?? ''} onBlur={(e) => change({ description: e.target.value.trim() || null })} />}
      {form && <Input label="Default value" defaultValue={item.defaultValue ?? ''} onBlur={(e) => change({ defaultValue: e.target.value || null })} />}
      {form && <Switch label="Required" checked={Boolean(item.required)} onChange={(e) => change({ required: e.target.checked })} />}
      {form && <Switch label="Read-only" checked={Boolean(item.readOnly)} onChange={(e) => change({ readOnly: e.target.checked })} />}
      {form && <Switch label="Hidden" checked={Boolean(item.hidden)} onChange={(e) => change({ hidden: e.target.checked })} />}
    </div>
  );
}

/** Columns / fields of a block: one switch per field of its object, saved as you click; a shown field opens its own options. */
export function FieldsPopover({ block, meta, anchorRef, onClose }) {
  const { run } = useStudio();
  const [open, setOpen] = useState(null);
  const kind = meta.blockKinds.find((k) => k.id === block.kind);
  const object = useQuery({ queryKey: ['object', block.object?.id], queryFn: () => objectsApi.get(block.object.id), enabled: Boolean(block.object), staleTime: 30_000 });
  const fields = object.data?.fields.filter((f) => f.active) ?? [];
  const save = (list) => run(() => appsApi.setFields(block.id, list.map(({ fieldKey, label, widthPx, span, fixed, readOnly, required, hidden, description, defaultValue }) => ({ fieldKey, label, widthPx, span, fixed, readOnly, required, hidden, description, defaultValue })))).catch(() => {});
  const toggle = (key, on) => save(on ? [...block.fields, { fieldKey: key }] : block.fields.filter((f) => f.fieldKey !== key));
  const change = (key, patch) => save(block.fields.map((f) => (f.fieldKey === key ? { ...f, ...patch } : f)));
  return (
    <Popover open anchorRef={anchorRef} onClose={onClose} maxHeight={440} className="w-80 border-0 shadow-xl">
      <Head>{kind.fields === 'columns' ? 'Columns' : 'Fields'}</Head>
      {!block.object && <p className="px-2 py-3 text-sm text-muted">Choose an object first.</p>}
      {fields.map((f) => {
        const item = block.fields.find((x) => x.fieldKey === f.key);
        return (
          <div key={f.key} className="rounded-md px-2 hover:bg-surface-2">
            <div className="flex items-center gap-1 py-1.5">
              <div className="min-w-0 flex-1"><Switch label={f.label} checked={Boolean(item)} onChange={(e) => toggle(f.key, e.target.checked)} /></div>
              {item && <button type="button" aria-label={`Options of ${f.label}`} aria-expanded={open === f.key} onClick={() => setOpen(open === f.key ? null : f.key)} className="grid size-7 shrink-0 place-items-center rounded-md text-muted outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring"><Icon name={open === f.key ? 'chevron-up' : 'settings'} className="size-4" /></button>}
            </div>
            {item && open === f.key && <FieldOptions kind={block.kind} item={item} change={(patch) => change(f.key, patch)} />}
          </div>
        );
      })}
    </Popover>
  );
}

/** Buttons of a block: one switch per button type allowed for its kind, per scope (toolbar / each row). */
export function ButtonsPopover({ block, meta, anchorRef, onClose }) {
  const { run } = useStudio();
  const kind = meta.blockKinds.find((k) => k.id === block.kind);
  const toggle = (scope, id, on) => run(() => (on ? appsApi.addAction(block.id, { scope, kind: id }) : appsApi.deleteAction(block.actions[scope].find((a) => a.kind === id).id))).catch(() => {});
  return (
    <Popover open anchorRef={anchorRef} onClose={onClose} maxHeight={420} className="w-72 border-0 shadow-xl">
      {['block', 'row'].filter((scope) => kind.actions[scope].length).map((scope) => (
        <div key={scope}>
          <Head>{scope === 'block' ? 'Toolbar' : 'On each row'}</Head>
          {kind.actions[scope].map((id) => <div key={id} className="rounded-md px-2 py-1.5 hover:bg-surface-2"><Switch label={meta.actionKinds.find((x) => x.id === id).label} checked={block.actions[scope].some((a) => a.kind === id)} onChange={(e) => toggle(scope, id, e.target.checked)} /></div>)}
        </div>
      ))}
    </Popover>
  );
}
