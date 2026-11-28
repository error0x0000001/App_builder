import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PRESET_SIZES } from '@app/shared';
import { designApi } from '../../api/endpoints.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { MenuChoice, RoundMenu } from '../../components/ui/RoundMenu.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { hueOf } from '../../lib/hue.js';
import { PageToolbar } from '../../layouts/PageToolbar.jsx';

const ago = (iso) => { const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

function NewDialog({ onClose, onCreate }) {
  const [title, setTitle] = useState(''); const [preset, setPreset] = useState('desktop'); const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await onCreate({ title: title.trim(), preset }); } catch (err) { setError(err.message); setBusy(false); } };
  return (
    <Dialog open onClose={onClose} label="New design">
      <form onSubmit={submit} className="space-y-4 p-5">
        <h2 className="text-base font-semibold text-ink">New design</h2>
        <Input label="Name" autoFocus required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Landing page" />
        <Select label="First artboard" options={[{ value: 'none', label: 'Blank canvas' }, ...PRESET_SIZES.map((p) => ({ value: p.id, label: `${p.label} · ${p.w} × ${p.h}` }))]} value={preset} onChange={setPreset} />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button variant="neutral" type="button" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy} disabled={!title.trim()}>Create design</Button></div>
      </form>
    </Dialog>
  );
}

/** /app/design — every design of this workspace, newest first. */
export default function DesignListPage() {
  const navigate = useNavigate(); const qc = useQueryClient();
  const [q, setQ] = useState(''); const dq = useDebouncedValue(q); const [creating, setCreating] = useState(false); const [removing, setRemoving] = useState(null);
  const list = useQuery({ queryKey: ['designs', dq], queryFn: () => designApi.list({ q: dq || undefined }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['designs'] });
  const dup = useMutation({ mutationFn: (id) => designApi.duplicate(id), onSuccess: refresh });
  const items = list.data?.items ?? [];
  return (
    <div className="h-full overflow-y-auto px-4 pb-6 pt-5">
      <PageToolbar meta={list.data ? `${items.length} ${items.length === 1 ? 'design' : 'designs'}` : undefined}>
        <SearchInput className="w-56" label="Search designs" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ('')} />
        <Button size="sm" onClick={() => setCreating(true)}><Icon name="plus" className="size-4" />New design</Button>
      </PageToolbar>
      {list.isPending && <div className="grid place-items-center py-24"><Spinner className="size-6" /></div>}
      {list.isError && <Alert tone="error">{list.error.message}</Alert>}
      {list.data && items.length === 0 && (
        <div className="mx-auto mt-16 grid max-w-sm place-items-center text-center">
          <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-link"><Icon name="palette" className="size-7" /></span>
          <h2 className="mt-4 text-lg font-semibold text-ink">{dq ? 'No designs match' : 'Design something'}</h2>
          <p className="mt-1 text-sm text-muted">{dq ? 'Try another search.' : 'Artboards, shapes, text and prototypes on an infinite canvas — drag, resize and preview live.'}</p>
          {!dq && <Button className="mt-5" onClick={() => setCreating(true)}><Icon name="plus" className="size-4" />New design</Button>}
        </div>
      )}
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {items.map((d) => {
          const hue = hueOf(d.title);
          return (
            <li key={d.id} className="group relative overflow-hidden rounded-xl bg-surface ring-1 ring-line transition-shadow hover:shadow-lg">
              <button type="button" onClick={() => navigate(`/app/design/${d.id}`)} className="block w-full text-left outline-none focus-visible:ring-4 focus-visible:ring-ring">
                <div className="grid h-36 place-items-center" style={{ background: `linear-gradient(135deg, hsl(${hue} 85% 82%), hsl(${(hue + 50) % 360} 100% 95%))` }}>
                  <span className="grid size-14 place-items-center rounded-2xl bg-surface/80 text-ink shadow-md"><Icon name="layers" className="size-7" /></span>
                </div>
                <div className="space-y-0.5 p-3"><p className="truncate text-sm font-semibold text-ink">{d.title}</p><p className="text-xs text-muted">{d.artboardCount} {d.artboardCount === 1 ? 'artboard' : 'artboards'} · {d.elementCount} elements · {ago(d.updatedAt)}</p></div>
              </button>
              <div className="absolute right-2 top-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                <RoundMenu icon="more-horizontal" label={`Options for ${d.title}`} align="end">
                  <MenuChoice onSelect={() => navigate(`/app/design/${d.id}`)}>Open</MenuChoice>
                  <MenuChoice onSelect={() => dup.mutate(d.id)}>Duplicate</MenuChoice>
                  <MenuChoice onSelect={() => setRemoving(d)}>Delete</MenuChoice>
                </RoundMenu>
              </div>
            </li>
          );
        })}
      </ul>
      {creating && <NewDialog onClose={() => setCreating(false)} onCreate={async (body) => { const { project } = await designApi.create(body); navigate(`/app/design/${project.id}`); }} />}
      <ConfirmDialog open={Boolean(removing)} title="Delete this design?" description={`“${removing?.title}” and all its artboards will be removed.`} confirmLabel="Delete" danger onClose={() => setRemoving(null)} onConfirm={async () => { await designApi.remove(removing.id); await refresh(); }} />
    </div>
  );
}
