import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appsApi, objectsApi } from '../../../api/endpoints.js';
import { Button } from '../../../components/ui/Button.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Select } from '../../../components/ui/Select.jsx';
import { ErrorBox } from '../../setup/objects/shared.jsx';
import { useStudio } from '../useApps.js';
import { Modal } from './Modal.jsx';

/** Creates a details page from the template: header and counts on top, tabs for the related records, activity on the right. Everything it makes is edited like any page. */
export function RecordPageModal({ appKey, onClose }) {
  const { run } = useStudio();
  const objects = useQuery({ queryKey: ['objects', 'for-blocks'], queryFn: () => objectsApi.list({ limit: 200 }), staleTime: 30_000 });
  const [look, setLook] = useState('salesforce'); const [objectId, setObjectId] = useState(''); const [title, setTitle] = useState(''); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const chosen = objects.data?.items?.find((o) => o.id === objectId);
  const create = async () => { setBusy(true); setError(null); try { await run(() => appsApi.createRecordPage(appKey, { objectId, look, title: title.trim() || `${chosen.label} page` })); onClose(); } catch (e) { setError(e); } finally { setBusy(false); } };
  return (
    <Modal onClose={onClose} icon="file-search" title="New details page" description="A page about one record: header and counts on top, tabs for related records, activity on the right."
      footer={<div className="flex justify-end gap-2"><Button variant="neutral" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!objectId} onClick={create}>Create page</Button></div>}>
      <div className="space-y-4"><ErrorBox error={error} />
        <Select label="About" required placeholder="Choose an object" options={(objects.data?.items ?? []).map((o) => ({ value: o.id, label: o.label }))} value={objectId} onChange={setObjectId} hint="Objects with a lookup to this one get their own tab automatically." />
        <Select label="Look" options={[{ value: 'salesforce', label: 'Salesforce — highlights panel, stage path, tabs, activity on the right' }, { value: 'odoo', label: 'Odoo — status bar, sheet with smart buttons, chatter to the side' }]} value={look} onChange={setLook} />
        <Input label="Page name" placeholder={chosen ? `${chosen.label} page` : ''} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
    </Modal>
  );
}
