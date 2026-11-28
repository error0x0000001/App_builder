import { useState } from 'react';
import { designApi } from '../../api/endpoints.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';

/** Save the selected element (with everything inside it, its responsive overrides and motion) as a component you can insert anywhere in this design. */
export function ComponentDialog({ store, onClose }) {
  const sel = store.selection.filter((id) => store.elements.has(id));
  const root = sel.length === 1 ? sel[0] : null;
  const [name, setName] = useState(root ? (store.elements.get(root).name || '') : ''); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError(null);
    try { await designApi.addComponent(store.projectId, { name: name.trim(), tree: store.captureTree(root) }); onClose(true); }
    catch (e) { setError(e.details && typeof e.details === 'object' ? Object.values(e.details)[0] : e.message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={() => onClose(false)} label="Save as component">
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-link"><Icon name="layers" className="size-5" /></span>
          <div><h2 className="text-base font-semibold text-ink">Save as component</h2><p className="text-sm text-muted">{root ? 'Insert it again from the + menu, on any page of this design.' : 'Select one element (a section, a card, a navigation bar…) first.'}</p></div>
        </div>
        {root && <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button variant="neutral" onClick={() => onClose(false)}>Cancel</Button><Button loading={busy} disabled={!root || !name.trim()} onClick={save}>Save component</Button></div>
      </div>
    </Dialog>
  );
}

export function RemoveComponents({ comps, store, onClose }) {
  const [gone, setGone] = useState(new Set());
  const del = async (c) => { await designApi.removeComponent(store.projectId, c.id).catch(() => {}); setGone((g) => new Set(g).add(c.id)); };
  return (
    <Dialog open onClose={onClose} label="Components">
      <div className="space-y-3 p-5">
        <h2 className="text-base font-semibold text-ink">My components</h2>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {comps.filter((c) => !gone.has(c.id)).map((c) => <li key={c.id} className="flex items-center justify-between px-3 py-2 text-sm text-ink">{c.name}<Button size="sm" variant="ghost" onClick={() => del(c)}><Icon name="trash" className="size-4" />Delete</Button></li>)}
        </ul>
        <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
      </div>
    </Dialog>
  );
}
