import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { objectsApi, scriptsApi, workspacesApi } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Pane, PaneGroup } from '../../components/ui/Panes.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Switch } from '../../components/ui/Switch.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { Textarea } from '../../components/ui/Textarea.jsx';
import { cn } from '../../lib/cn.js';
import { PageToolbar } from '../../layouts/PageToolbar.jsx';
import { CodeEditor } from '../deployments/ServiceTabs.jsx';
import { ConditionBuilder, buildRefOptions } from '../setup/objects/ConditionBuilder.jsx';
import { ErrorBox } from '../setup/objects/shared.jsx';

const TRIGGERS = [
  { value: 'manual', label: 'Run by hand only (Test run)', group: 'Manual' },
  { value: 'before_create', label: 'Before a record is created', group: 'Before save' },
  { value: 'before_update', label: 'Before a record is changed', group: 'Before save' },
  { value: 'before_delete', label: 'Before a record is deleted', group: 'Before save' },
  { value: 'after_create', label: 'After a record is created', group: 'After save' },
  { value: 'after_update', label: 'After a record is changed', group: 'After save' },
  { value: 'after_delete', label: 'After a record is deleted', group: 'After save' },
  { value: 'schedule', label: 'On a schedule (cron)', group: 'Time' },
];
const needsObject = (k) => k.startsWith('before_') || k.startsWith('after_');
const takesObject = (k) => needsObject(k) || k === 'manual'; // a manual script may name an object so Test run can use a record
const STARTER = `// Runs on the server, as the person who triggered it.
// db.find / db.get / db.create / db.update / db.delete · http.request · notify · reject("message") · console.log
// \`record\` is the saved record, \`original\` what it was before, \`changes\` the fields that changed.
return { message: 'Hello from a script' };
`;
const blank = () => ({ name: 'New script', description: '', code: STARTER, enabled: false, triggerKind: 'manual', objectId: null, workspaceId: null, changedFields: [], preCondition: null, condition: null, cron: '', timezone: 'UTC', timeoutMs: 5000 });
const statusTone = { success: 'success', ok: 'success', failed: 'error', error: 'error', rejected: 'warning' };

function Runs({ id }) {
  const q = useQuery({ queryKey: ['script-runs', id], queryFn: () => scriptsApi.runs(id), refetchInterval: 8000 });
  if (q.isLoading) return <Spinner />;
  const runs = q.data?.runs ?? [];
  if (!runs.length) return <p className="py-8 text-center text-sm text-muted">No runs yet.</p>;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {runs.map((r) => (
        <li key={r.id} className="p-3 text-sm">
          <div className="flex items-center gap-2"><Badge tone={statusTone[r.status] ?? 'neutral'} dot>{r.status}</Badge><span className="text-muted">{r.trigger}</span><span className="ml-auto text-xs text-placeholder">{new Date(r.startedAt ?? r.started_at).toLocaleString()} · {r.ms ?? r.durationMs ?? 0} ms</span></div>
          {(r.error?.message ?? r.error) && <p className="mt-1 font-mono text-xs text-error">{r.error?.message ?? String(r.error)}</p>}
          {Array.isArray(r.logs) && r.logs.length > 0 && <pre className="mt-1 max-h-32 overflow-auto rounded-lg bg-surface-2 p-2 font-mono text-xs">{r.logs.map((l) => (typeof l === 'string' ? l : `${l.level ?? 'log'}: ${l.text ?? l.message ?? JSON.stringify(l)}`)).join('\n')}</pre>}
        </li>
      ))}
    </ul>
  );
}

function TestPanel({ script, dirty }) {
  const [recordId, setRecordId] = useState(''); const [out, setOut] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const run = async () => {
    setBusy(true); setErr(null); setOut(null);
    try { setOut(await scriptsApi.run(script.id, recordId ? { recordId } : {})); qc.invalidateQueries({ queryKey: ['script-runs', script.id] }); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      {dirty && <Alert tone="warning">Unsaved changes — the test runs the saved version.</Alert>}
      <div className="flex items-end gap-2"><Input className="flex-1" label="Record id (optional)" placeholder="uuid of a record to run against" value={recordId} onChange={(e) => setRecordId(e.target.value.trim())} /><Button onClick={run} loading={busy}><Icon name="play" className="size-4" />Run</Button></div>
      <ErrorBox error={err} />
      {out && (
        <div className={cn('rounded-xl border p-3 text-sm', out.ok ? 'border-success/40' : 'border-error/40')}>
          <div className="flex items-center gap-2"><Badge tone={out.ok ? 'success' : 'error'} dot>{out.ok ? 'Succeeded' : 'Failed'}</Badge><span className="text-xs text-muted">{out.ms} ms</span></div>
          {out.error && <p className="mt-2 font-mono text-xs text-error">{out.error.message ?? String(out.error)}</p>}
          {out.value != null && <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-surface-2 p-2 font-mono text-xs">{JSON.stringify(out.value, null, 2)}</pre>}
          {out.logs?.length > 0 && <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-surface-2 p-2 font-mono text-xs">{out.logs.map((l) => (typeof l === 'string' ? l : `${l.level ?? 'log'}: ${l.text ?? l.message ?? JSON.stringify(l)}`)).join('\n')}</pre>}
        </div>
      )}
    </div>
  );
}

function Editor({ initial, onSaved, onDeleted }) {
  const { activeTenant } = useAuth(); const qc = useQueryClient();
  const [form, setForm] = useState(initial); const [tab, setTab] = useState('code'); const [error, setError] = useState(null); const [check, setCheck] = useState(null);
  useEffect(() => { setForm(initial); setError(null); setCheck(null); }, [initial]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const isNew = !initial.id;
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const meta = useQuery({ queryKey: ['objects-meta'], queryFn: objectsApi.meta, staleTime: 300_000 });
  const objects = useQuery({ queryKey: ['objects', 'for-scripts'], queryFn: () => objectsApi.list({ limit: 200 }), staleTime: 30_000 });
  const object = useQuery({ queryKey: ['object', form.objectId], queryFn: () => objectsApi.get(form.objectId), enabled: Boolean(form.objectId), staleTime: 30_000 });
  const spaces = useQuery({ queryKey: ['workspaces', activeTenant?.id, 'all'], queryFn: () => workspacesApi.all(activeTenant.id), enabled: Boolean(activeTenant?.id) });
  const fields = object.data?.fields?.filter((f) => f.active) ?? [];
  const refOptions = useMemo(() => (meta.data && object.data ? buildRefOptions(meta.data, object.data.fields).filter((o) => o.value.startsWith('this')) : []), [meta.data, object.data]);

  useEffect(() => { // live syntax check, like an editor would
    const t = setTimeout(async () => { try { setCheck(await scriptsApi.check(form.code)); } catch { setCheck(null); } }, 500);
    return () => clearTimeout(t);
  }, [form.code]);

  const save = useMutation({
    mutationFn: () => {
      const body = { name: form.name, description: form.description ?? '', code: form.code, enabled: form.enabled, triggerKind: form.triggerKind, objectId: takesObject(form.triggerKind) ? form.objectId : null, workspaceId: form.triggerKind === 'schedule' ? form.workspaceId : null, changedFields: form.changedFields, preCondition: form.preCondition, condition: form.condition, cron: form.triggerKind === 'schedule' ? form.cron : null, timezone: form.timezone || 'UTC', timeoutMs: form.timeoutMs };
      return isNew ? scriptsApi.create(body) : scriptsApi.update(initial.id, body);
    },
    onSuccess: ({ script }) => { setError(null); qc.invalidateQueries({ queryKey: ['scripts'] }); onSaved(script); },
    onError: setError,
  });
  const remove = useMutation({ mutationFn: () => scriptsApi.remove(initial.id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['scripts'] }); onDeleted(); }, onError: setError });
  const updating = form.triggerKind.endsWith('_update');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Input className="min-w-64 flex-1" label="Name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        <Switch label="Enabled" checked={form.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        <Button loading={save.isPending} disabled={!dirty && !isNew} onClick={() => save.mutate()}>{isNew ? 'Create script' : 'Save'}</Button>
        {!isNew && <Button variant="neutral" loading={remove.isPending} onClick={() => { if (window.confirm(`Delete “${initial.name}”?`)) remove.mutate(); }}><Icon name="trash" className="size-4" />Delete</Button>}
      </div>
      <ErrorBox error={error} />
      <Tabs tabs={[{ id: 'code', label: 'Code' }, { id: 'trigger', label: 'Trigger' }, ...(!isNew ? [{ id: 'test', label: 'Test run' }, { id: 'runs', label: 'Runs' }] : [])]} value={tab} onChange={setTab} />
      {tab === 'code' && (
        <div className="space-y-2">
          <CodeEditor value={form.code} onChange={(v) => set({ code: v })} rows={22} />
          {check && (check.ok ? <p className="text-xs text-success">Syntax OK</p> : <p className="font-mono text-xs text-error">{check.error?.message}{check.error?.line ? ` (line ${check.error.line})` : ''}</p>)}
          <Textarea label="Description" rows={2} value={form.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
        </div>
      )}
      {tab === 'trigger' && (
        <div className="max-w-3xl space-y-4">
          <Select label="When does it run?" options={TRIGGERS.map((t) => ({ value: t.value, label: `${t.group} · ${t.label}` }))} value={form.triggerKind} onChange={(v) => set({ triggerKind: v })} />
          {takesObject(form.triggerKind) && (
            <>
              <Select label="Object" placeholder={needsObject(form.triggerKind) ? 'Choose an object' : 'None (optional)'} options={(objects.data?.items ?? []).map((o) => ({ value: o.id, label: o.label }))} value={form.objectId ?? ''} onChange={(v) => set({ objectId: v || null, changedFields: [], preCondition: null, condition: null })} />
              {updating && fields.length > 0 && (
                <div><p className="mb-1.5 text-sm font-medium text-ink">Only when one of these changes <span className="font-normal text-muted">(none = any change)</span></p>
                  <div className="flex flex-wrap gap-1.5">{fields.map((f) => { const on = form.changedFields.includes(f.key); return <button type="button" key={f.id} onClick={() => set({ changedFields: on ? form.changedFields.filter((k) => k !== f.key) : [...form.changedFields, f.key] })} className={cn('rounded-full border px-2.5 py-1 text-xs font-medium', on ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:border-line-strong')}>{f.label}</button>; })}</div></div>
              )}
              {needsObject(form.triggerKind) && meta.data && object.data && (
                <>
                  {updating && <div><p className="mb-1.5 text-sm font-medium text-ink">Before the change, the record matched</p><ConditionBuilder value={form.preCondition} onChange={(v) => set({ preCondition: v })} meta={meta.data} refOptions={refOptions} /></div>}
                  <div><p className="mb-1.5 text-sm font-medium text-ink">{form.triggerKind.endsWith('_delete') ? 'Only when the record matches' : 'Only when the record now matches'}</p><ConditionBuilder value={form.condition} onChange={(v) => set({ condition: v })} meta={meta.data} refOptions={refOptions} /></div>
                </>
              )}
            </>
          )}
          {form.triggerKind === 'schedule' && (
            <>
              <div className="grid grid-cols-2 gap-3"><Input label="Cron (5 fields)" placeholder="0 9 * * 1-5" value={form.cron ?? ''} onChange={(e) => set({ cron: e.target.value })} /><Input label="Time zone" value={form.timezone ?? 'UTC'} onChange={(e) => set({ timezone: e.target.value })} /></div>
              <Select label="Workspace it works in" placeholder="Choose a workspace" options={(spaces.data?.workspaces ?? spaces.data ?? []).filter((w) => !w.archivedAt).map((w) => ({ value: w.id, label: w.name }))} value={form.workspaceId ?? ''} onChange={(v) => set({ workspaceId: v || null })} />
            </>
          )}
          <Input label="Time limit (ms)" inputMode="numeric" value={form.timeoutMs} onChange={(e) => set({ timeoutMs: Number(e.target.value) || 5000 })} hint="100 – 30000. The script is stopped when it runs longer." />
        </div>
      )}
      {tab === 'test' && !isNew && <div className="max-w-3xl"><TestPanel script={initial} dirty={dirty} /></div>}
      {tab === 'runs' && !isNew && <div className="max-w-3xl"><Runs id={initial.id} /></div>}
    </div>
  );
}

/** Scripts: code with a trigger. What NocoBase does with workflows and Odoo with automated + server actions, in one place. */
export default function ScriptsPage() {
  const [q, setQ] = useState(''); const [sel, setSel] = useState(null); // script, 'new' or null
  const list = useQuery({ queryKey: ['scripts'], queryFn: scriptsApi.list });
  const scripts = (list.data?.scripts ?? []).filter((s) => s.name.toLowerCase().includes(q.toLowerCase()));
  const detail = useQuery({ queryKey: ['script', sel?.id], queryFn: () => scriptsApi.get(sel.id), enabled: Boolean(sel?.id) });
  const initial = sel === 'new' ? blank() : detail.data?.script;
  return (
    <PaneGroup>
      <Pane side="right" className="flex w-80 shrink-0 flex-col">
        <PageToolbar meta={`${list.data?.scripts?.length ?? 0} scripts`}><Button size="sm" shape="round" aria-label="New script" onClick={() => setSel('new')}><Icon name="plus" className="size-4" /></Button></PageToolbar>
        <div className="px-4 pb-2"><SearchInput placeholder="Search scripts" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="min-h-0 flex-1 overflow-auto px-2 pb-3">
          {list.isLoading && <Spinner />}
          {scripts.map((s) => (
            <button type="button" key={s.id} onClick={() => setSel(s)} className={cn('flex w-full flex-col gap-1 rounded-lg px-3 py-2.5 text-left hover:bg-surface-2', sel?.id === s.id && 'bg-surface-2')}>
              <span className="flex items-center gap-2 text-sm font-medium text-ink"><span className="truncate">{s.name}</span>{!s.enabled && <Badge>Off</Badge>}</span>
              <span className="flex items-center gap-2 text-xs text-muted">{TRIGGERS.find((t) => t.value === s.triggerKind)?.label.split(' (')[0]}{s.lastStatus && <Badge tone={statusTone[s.lastStatus] ?? 'neutral'} dot>{s.lastStatus}</Badge>}</span>
            </button>
          ))}
          {!list.isLoading && !scripts.length && <p className="px-3 py-8 text-center text-sm text-muted">No scripts yet. Create one with +.</p>}
        </div>
      </Pane>
      <Pane className="min-w-0 flex-1 overflow-auto p-4">
        {initial ? <Editor key={sel === 'new' ? 'new' : sel.id} initial={initial} onSaved={(s) => setSel(s)} onDeleted={() => setSel(null)} />
          : sel ? <Spinner /> : <div className="flex h-full items-center justify-center text-sm text-muted">Choose a script, or create one.</div>}
      </Pane>
    </PaneGroup>
  );
}
