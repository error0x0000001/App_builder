import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appsApi, objectsApi } from '../../../api/endpoints.js';
import { Button } from '../../../components/ui/Button.jsx';
import { ConditionBuilder, buildRefOptions } from '../../setup/objects/ConditionBuilder.jsx';
import { ErrorBox } from '../../setup/objects/shared.jsx';
import { useStudio } from '../useApps.js';
import { Modal } from './Modal.jsx';

/** "Set the data scope": which records this block shows, as a condition tree the server stores and validates (NocoBase's data scope). */
export function DataScopeModal({ block, onClose }) {
  const { run } = useStudio();
  const meta = useQuery({ queryKey: ['objects-meta'], queryFn: objectsApi.meta, staleTime: 300_000 });
  const object = useQuery({ queryKey: ['object', block.object?.id], queryFn: () => objectsApi.get(block.object.id), enabled: Boolean(block.object), staleTime: 30_000 });
  const [scope, setScope] = useState(block.dataScope ?? null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setError(null); try { await run(() => appsApi.updateBlock(block.id, { dataScope: scope })); onClose(); } catch (e) { setError(e); } finally { setBusy(false); } };
  return (
    <Modal onClose={onClose} icon="filter" title="Data scope" description={block.object ? `Only records of ${block.object.label} that match are shown.` : 'Choose an object first.'} className="max-w-2xl"
      footer={<div className="flex justify-end gap-2"><Button variant="neutral" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save scope</Button></div>}>
      <div className="space-y-4"><ErrorBox error={error} />
        {meta.data && object.data && <ConditionBuilder value={scope} onChange={setScope} meta={meta.data} refOptions={buildRefOptions(meta.data, object.data.fields).filter((o) => o.value.startsWith('this.'))} emptyText="No scope: every record is shown." />}
      </div>
    </Modal>
  );
}
