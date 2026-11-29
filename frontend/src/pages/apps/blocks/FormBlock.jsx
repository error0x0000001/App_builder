import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useContext, useMemo, useRef, useState } from 'react';
import { recordsApi } from '../../../api/endpoints.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { ObjectForm } from '../../../components/fields/ObjectForm.jsx';
import { ActionHandlers, PopupContext } from '../actionContext.js';
import { RecordContext } from '../useApps.js';
import { BlockFrame } from './BlockFrame.jsx';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A form (or a filter form): the object's fields, resolved by the server as you type. */
export default function FormBlock({ block, onSettings }) {
  const { recordId } = useContext(RecordContext); const popup = useContext(PopupContext); const qc = useQueryClient();
  const mode = block.kind === 'form' ? (block.settings.mode ?? 'create') : 'create';
  const objectId = block.object?.id; const real = UUID.test(recordId ?? '');
  const rec = useQuery({ queryKey: ['record', objectId, recordId], queryFn: () => recordsApi.get(objectId, recordId), enabled: Boolean(objectId) && mode === 'edit' && real });
  const current = useRef({}); const [problem, setProblem] = useState(null);
  // Submit saves through the records API (the server checks every rule again); the popup closes and every list behind it refreshes
  const handlers = useMemo(() => ({ submit: async () => {
    setProblem(null);
    try {
      if (mode === 'edit') { const was = rec.data?.record.values ?? {}; const changed = Object.fromEntries(Object.entries(current.current).filter(([k, v]) => JSON.stringify(v ?? null) !== JSON.stringify(was[k] ?? null))); await recordsApi.update(objectId, recordId, changed); }
      else await recordsApi.create(objectId, current.current);
      await Promise.all([qc.invalidateQueries({ queryKey: ['block-data'] }), qc.invalidateQueries({ queryKey: ['record'] })]);
      popup.close?.();
    } catch (e) { setProblem(e.details && typeof e.details === 'object' && !Array.isArray(e.details) ? Object.entries(e.details).map(([k, m]) => `${k === '_record' ? '' : `${k}: `}${m}`) : [e.message]); }
  } }), [mode, rec.data, objectId, recordId, popup, qc]);
  const s = block.settings; const visible = block.fields.filter((f) => !f.hidden); const keys = visible.map((f) => f.fieldKey);
  const overrides = useMemo(() => Object.fromEntries(block.fields.map((f) => [f.fieldKey, { required: f.required || undefined, readOnly: f.readOnly || undefined, hidden: f.hidden || undefined, defaultValue: f.defaultValue ?? undefined }]).filter(([, o]) => Object.values(o).some((v) => v !== undefined))), [block.fields]);
  const labels = useMemo(() => Object.fromEntries(block.fields.filter((f) => f.label || f.description).map((f) => [f.fieldKey, { label: f.label, description: f.description }])), [block.fields]);
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object for this form in its settings.</p></BlockFrame>;
  const waiting = mode === 'edit' && real && !rec.data;
  return (
    <ActionHandlers.Provider value={handlers}>
    <BlockFrame block={block} onSettings={onSettings} footerActions>
      {problem && <Alert tone="error"><ul>{problem.map((m) => <li key={m}>{m}</li>)}</ul></Alert>}
      {mode === 'edit' && !real && <Alert tone="info">Open this form from a real record to edit it.</Alert>}
      {keys.length === 0 ? <p className="text-sm text-muted">Choose the fields to show in the settings.</p>
        : waiting ? null : <ObjectForm key={recordId ?? 'new'} onValues={(v) => { current.current = v; }} initialValues={mode === 'edit' ? rec.data?.record.values : undefined} objectId={block.object.id} mode={mode} fieldKeys={keys} overrides={overrides} labels={labels} columns={block.kind === 'filter' ? Math.min(keys.length, 3) : (s.columns ?? 1)} footer={false} />}
    </BlockFrame>
    </ActionHandlers.Provider>
  );
}
