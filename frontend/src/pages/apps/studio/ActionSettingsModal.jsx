import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { appsApi, objectsApi } from '../../../api/endpoints.js';
import { Button } from '../../../components/ui/Button.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Select } from '../../../components/ui/Select.jsx';
import { Switch } from '../../../components/ui/Switch.jsx';
import { Textarea } from '../../../components/ui/Textarea.jsx';
import { ConditionBuilder, buildRefOptions } from '../../setup/objects/ConditionBuilder.jsx';
import { ErrorBox } from '../../setup/objects/shared.jsx';
import { useStudio } from '../useApps.js';
import { Modal } from './Modal.jsx';

const Section = ({ title, hint, children }) => (
  <section className="space-y-3 rounded-xl border border-line p-4"><div><h3 className="text-sm font-semibold text-ink">{title}</h3>{hint && <p className="text-xs text-muted">{hint}</p>}</div>{children}</section>
);

/**
 * Everything NocoBase offers on one button (Action.Designer): icon only, popup size, secondary confirmation, after successful submission,
 * link address and linkage rules (hidden / disabled by a condition on the record).
 */
export function ActionSettingsModal({ block, action, onClose }) {
  const { run } = useStudio();
  const [a, setA] = useState(action); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const set = (p) => setA((x) => ({ ...x, ...p }));
  const meta = useQuery({ queryKey: ['objects-meta'], queryFn: objectsApi.meta, staleTime: 300_000 });
  const object = useQuery({ queryKey: ['object', block.object?.id], queryFn: () => objectsApi.get(block.object.id), enabled: Boolean(block.object), staleTime: 30_000 });
  const refOptions = useMemo(() => (meta.data && object.data ? buildRefOptions(meta.data, object.data.fields).filter((o) => o.value.startsWith('this') || o.value.startsWith('user')) : []), [meta.data, object.data]);
  const rules = a.linkage ?? [];
  const setRule = (i, patch) => set({ linkage: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const opens = a.openMode !== 'none';

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await run(() => appsApi.updateAction(a.id, {
        iconOnly: Boolean(a.iconOnly), popupSize: a.popupSize ?? 'medium', confirmEnabled: Boolean(a.confirmEnabled), confirmTitle: a.confirmTitle ?? '', confirmContent: a.confirmContent ?? '',
        afterMessage: a.afterMessage ?? '', afterClose: a.afterClose ?? 'auto', afterThen: a.afterThen ?? 'stay', afterLink: a.afterLink ?? '',
        ...(a.kind === 'link' ? { linkUrl: a.linkUrl ?? '', linkNewWindow: Boolean(a.linkNewWindow) } : {}),
        linkage: rules,
      }));
      onClose();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <Modal onClose={onClose} icon="sliders" title={`Button settings — ${action.label}`} description="How the button looks and when it may be used. What it does is a script (Behaviour → Runs a script)." className="max-w-3xl"
      footer={<div className="flex justify-end gap-2"><Button variant="neutral" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save settings</Button></div>}>
      <div className="space-y-4"><ErrorBox error={error} />
        <Section title="Look">
          <Switch label="Icon only" checked={Boolean(a.iconOnly)} onChange={(e) => set({ iconOnly: e.target.checked })} />
          {opens && <Select label="Popup size" options={[{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium (default)' }, { value: 'large', label: 'Large' }]} value={a.popupSize ?? 'medium'} onChange={(v) => set({ popupSize: v })} />}
        </Section>
        {a.kind === 'link' && (
          <Section title="Link" hint="Use {{id}} for the record the button is on.">
            <Input label="Address" placeholder="https://example.com/orders/{{id}}  or  /app/…" value={a.linkUrl ?? ''} onChange={(e) => set({ linkUrl: e.target.value })} />
            <Switch label="Open in a new window" checked={Boolean(a.linkNewWindow)} onChange={(e) => set({ linkNewWindow: e.target.checked })} />
          </Section>
        )}
        <Section title="Secondary confirmation" hint="Ask before the button does anything.">
          <Switch label="Ask for confirmation" checked={Boolean(a.confirmEnabled)} onChange={(e) => set({ confirmEnabled: e.target.checked })} />
          {a.confirmEnabled && <><Input label="Title" placeholder={`${a.label}?`} value={a.confirmTitle ?? ''} onChange={(e) => set({ confirmTitle: e.target.value })} /><Textarea label="Content" rows={2} value={a.confirmContent ?? ''} onChange={(e) => set({ confirmContent: e.target.value })} /></>}
        </Section>
        <Section title="After it worked" hint="A message, then stay here, go back to the previous popup, or open a page.">
          <Input label="Message" value={a.afterMessage ?? ''} onChange={(e) => set({ afterMessage: e.target.value })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Message closes" options={[{ value: 'auto', label: 'By itself' }, { value: 'manual', label: 'When clicked' }]} value={a.afterClose ?? 'auto'} onChange={(v) => set({ afterClose: v })} />
            <Select label="Then" options={[{ value: 'stay', label: 'Stay here' }, { value: 'previous', label: 'Return to the previous popup or page' }, { value: 'redirect', label: 'Redirect to…' }]} value={a.afterThen ?? 'stay'} onChange={(v) => set({ afterThen: v })} />
          </div>
          {a.afterThen === 'redirect' && <Input label="Address" placeholder="/app/a/sales/…  or  https://…" value={a.afterLink ?? ''} onChange={(e) => set({ afterLink: e.target.value })} />}
        </Section>
        <Section title="Linkage rules" hint="Hide or disable the button for records that match. The server enforces it too.">
          {rules.map((r, i) => (
            <div key={i} className="space-y-2 rounded-lg bg-surface-2 p-3">
              <div className="flex items-center gap-2"><Select aria-label="Effect" className="w-48" options={[{ value: 'hidden', label: 'Hide the button' }, { value: 'disabled', label: 'Disable the button' }]} value={r.effect} onChange={(v) => setRule(i, { effect: v })} /><span className="text-sm text-muted">when</span>
                <Button size="icon" variant="ghost" className="ml-auto" aria-label="Remove rule" onClick={() => set({ linkage: rules.filter((_, j) => j !== i) })}><Icon name="trash" className="size-4" /></Button></div>
              {meta.data && object.data && <ConditionBuilder value={r.condition} onChange={(v) => setRule(i, { condition: v })} meta={meta.data} refOptions={refOptions} emptyText="Always." />}
            </div>
          ))}
          <Button size="sm" variant="neutral" onClick={() => set({ linkage: [...rules, { condition: null, effect: 'disabled' }] })}><Icon name="plus" className="size-4" />Add a rule</Button>
        </Section>
      </div>
    </Modal>
  );
}
