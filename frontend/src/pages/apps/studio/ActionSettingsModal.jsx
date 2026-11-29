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
  const fields = (object.data?.fields ?? []).filter((f) => f.active && !['auto_number', 'formula', 'rollup'].includes(f.type));
  const assign = Object.entries(a.assign ?? {});
  const setAssign = (rows) => set({ assign: Object.fromEntries(rows) });
  const sets = ['update_record', 'upsert'].includes(a.behavior);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await run(() => appsApi.updateAction(a.id, {
        iconOnly: Boolean(a.iconOnly), popupSize: a.popupSize ?? 'medium', confirmEnabled: Boolean(a.confirmEnabled), confirmTitle: a.confirmTitle ?? '', confirmContent: a.confirmContent ?? '',
        behavior: a.behavior ?? 'default', matchFields: a.behavior === 'upsert' ? (a.matchFields ?? []) : [], ...(sets ? { assign: a.assign ?? {} } : {}),
        afterMessage: a.afterMessage ?? '', afterClose: a.afterClose ?? 'auto', afterThen: a.afterThen ?? 'stay', afterLink: a.afterLink ?? '',
        ...(a.kind === 'link' ? { linkUrl: a.linkUrl ?? '', linkNewWindow: Boolean(a.linkNewWindow) } : {}),
        linkage: rules,
      }));
      onClose();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <Modal onClose={onClose} icon="sliders" title={`Button settings — ${action.label}`} description="What the button does, how it looks and when it may be used." className="max-w-3xl"
      footer={<div className="flex justify-end gap-2"><Button variant="neutral" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save settings</Button></div>}>
      <div className="space-y-4"><ErrorBox error={error} />
        <Section title="What it does" hint="Runs on the server for the record the button is on. Which records it applies to is decided by the visibility rules below.">
          <Select label="When clicked" options={[{ value: 'default', label: 'Its usual job (open, delete, duplicate…)' }, { value: 'update_record', label: 'Set field values' }, { value: 'next_stage', label: 'Move to the next stage' }, { value: 'upsert', label: 'Create or update a record' }]} value={a.behavior ?? 'default'} onChange={(v) => set({ behavior: v })} />
          {sets && (
            <div className="space-y-2">
              {assign.map(([key, value], i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select aria-label="Field" className="w-56" placeholder="Field" options={fields.map((f) => ({ value: f.key, label: f.label }))} value={key} onChange={(v) => setAssign(assign.map((row, j) => (j === i ? [v, value] : row)))} />
                  <Input aria-label="Value" className="flex-1" placeholder="a value, or {{user.id}}, {{today}}, {{this.field}}" value={value} onChange={(e) => setAssign(assign.map((row, j) => (j === i ? [key, e.target.value] : row)))} />
                  <Button size="icon" variant="ghost" aria-label="Remove value" onClick={() => setAssign(assign.filter((_, j) => j !== i))}><Icon name="trash" className="size-4" /></Button>
                </div>
              ))}
              <Button size="sm" variant="neutral" onClick={() => { const free = fields.find((f) => !(a.assign ?? {})[f.key]); if (free) setAssign([...assign, [free.key, '']]); }}><Icon name="plus" className="size-4" />Add a value</Button>
              {a.behavior === 'upsert' && (
                <div><p className="mb-1.5 text-sm font-medium text-ink">Find the existing record by <span className="font-normal text-muted">(updated when one matches, created otherwise)</span></p>
                  <div className="flex flex-wrap gap-1.5">{assign.map(([key]) => key).filter(Boolean).map((key) => { const on = (a.matchFields ?? []).includes(key); return <button type="button" key={key} onClick={() => set({ matchFields: on ? a.matchFields.filter((k) => k !== key) : [...(a.matchFields ?? []), key] })} className={`rounded-full border px-2.5 py-1 text-xs font-medium ${on ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:border-line-strong'}`}>{fields.find((f) => f.key === key)?.label ?? key}</button>; })}</div></div>
              )}
              <p className="text-xs text-muted">Variables: {'{{user.id}}'} the person clicking, {'{{user.role}}'}, {'{{now}}'}, {'{{today}}'}, {'{{this.field}}'} a field of the record the button is on.</p>
            </div>
          )}
        </Section>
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
