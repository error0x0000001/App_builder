import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appsApi, objectsApi } from '../../../api/endpoints.js';
import { Button } from '../../../components/ui/Button.jsx';
import { Select } from '../../../components/ui/Select.jsx';
import { ErrorBox } from '../../setup/objects/shared.jsx';
import { useStudio } from '../useApps.js';
import { Modal } from './Modal.jsx';

/** "Related to this record": limit a block to the records whose lookup field points at the record the page was opened for. */
export function RelatedModal({ block, onClose }) {
  const { run, frame } = useStudio();
  const object = useQuery({ queryKey: ['object', block.object?.id], queryFn: () => objectsApi.get(block.object.id), enabled: Boolean(block.object), staleTime: 30_000 });
  const options = (object.data?.fields ?? []).filter((f) => f.active && ['lookup', 'master_detail'].includes(f.type) && String(f.settings?.target ?? '').toLowerCase() === frame.object.key.toLowerCase()).map((f) => ({ value: f.key, label: f.label }));
  const [value, setValue] = useState(block.relatedField ?? ''); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setError(null); try { await run(() => appsApi.updateBlock(block.id, { relatedField: value || null })); onClose(); } catch (e) { setError(e); } finally { setBusy(false); } };
  return (
    <Modal onClose={onClose} icon="link" title={`Related to this ${frame.object.label.toLowerCase()}`} description={`Show only the ${block.object?.pluralLabel.toLowerCase() ?? 'records'} that belong to the ${frame.object.label.toLowerCase()} this page is opened for.`}
      footer={<div className="flex justify-end gap-2"><Button variant="neutral" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></div>}>
      <div className="space-y-4"><ErrorBox error={error} />
        <Select label="Through the field" placeholder="Not limited — show every record" options={[{ value: '', label: 'Not limited — show every record' }, ...options]} value={value} onChange={setValue} hint={options.length ? undefined : `${block.object?.label ?? 'This object'} has no lookup field that points at ${frame.object.label}.`} />
      </div>
    </Modal>
  );
}
