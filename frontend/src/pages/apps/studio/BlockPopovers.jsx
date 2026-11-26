import { useQuery } from '@tanstack/react-query';
import { appsApi, objectsApi } from '../../../api/endpoints.js';
import { Popover } from '../../../components/ui/Popover.jsx';
import { Switch } from '../../../components/ui/Switch.jsx';
import { useStudio } from '../useApps.js';

const Head = ({ children }) => <p className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">{children}</p>;

/** Columns / fields of a block: one switch per field of its object, saved as you click (NocoBase's "Fields" menu). */
export function FieldsPopover({ block, meta, anchorRef, onClose }) {
  const { run } = useStudio();
  const kind = meta.blockKinds.find((k) => k.id === block.kind);
  const object = useQuery({ queryKey: ['object', block.object?.id], queryFn: () => objectsApi.get(block.object.id), enabled: Boolean(block.object), staleTime: 30_000 });
  const fields = object.data?.fields.filter((f) => f.active) ?? [];
  const shown = block.fields.map((f) => f.fieldKey);
  const toggle = (key, on) => run(() => appsApi.setFields(block.id, (on ? [...shown, key] : shown.filter((k) => k !== key)).map((fieldKey) => ({ fieldKey })))).catch(() => {});
  return (
    <Popover open anchorRef={anchorRef} onClose={onClose} maxHeight={380} className="w-72 border-0 shadow-xl">
      <Head>{kind.fields === 'columns' ? 'Columns' : 'Fields'}</Head>
      {!block.object && <p className="px-2 py-3 text-sm text-muted">Choose an object first.</p>}
      {fields.map((f) => <div key={f.key} className="rounded-md px-2 py-1.5 hover:bg-surface-2"><Switch label={f.label} checked={shown.includes(f.key)} onChange={(e) => toggle(f.key, e.target.checked)} /></div>)}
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
