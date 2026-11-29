import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useContext, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { appsApi } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Sheet } from '../../components/ui/Sheet.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { ActionHandlers, PopupContext } from './actionContext.js';

const PageView = lazy(() => import('./PageView.jsx'));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VARIANT = { primary: 'primary', default: 'neutral', danger: 'danger', link: 'ghost' };

/**
 * The buttons of a block (toolbar) or of a row. A button that opens a drawer, dialog or page opens its own popup page — an ordinary page
 * (tabs, rows, blocks) that receives the clicked record. The popup is created the first time an admin clicks the button.
 */
export function ActionBar({ actions, size = 'sm', className, recordId = null, blockId = null }) {
  const handlers = useContext(ActionHandlers); const [confirm, setConfirm] = useState(null);
  const { appKey } = useParams(); const navigate = useNavigate(); const qc = useQueryClient();
  const { activeTenant } = useAuth(); const admin = ['owner', 'admin'].includes(activeTenant?.role);
  const [note, setNote] = useState(null); const [open, setOpen] = useState(null); const [busy, setBusy] = useState(null); const [error, setError] = useState(null);
  const visible = actions.filter((a) => !a.hidden);
  if (!visible.length) return null;
  const done = () => qc.invalidateQueries({ queryKey: ['block-data'] });
  const serve = async (a, body) => { setBusy(a.id); setError(null); try { const r = await appsApi.runAction(a.id, body); await done(); const m = r?.result?.message ?? r?.result?.value?.message; if (m) setNote(String(m)); } catch (e) { setError(e.message); } finally { setBusy(null); setConfirm(null); } };
  const download = async (a) => { setBusy(a.id); setError(null); try { const blob = await appsApi.exportBlock(blockId, {}); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'export.csv'; link.click(); URL.revokeObjectURL(url); } catch (e) { setError(e.message); } finally { setBusy(null); } };
  const click = async (a) => {
    setError(null);
    if (handlers[a.kind]) { setBusy(a.id); try { await handlers[a.kind](a); } catch (e) { setError(e.message); } finally { setBusy(null); } return; } // e.g. a form saves on Submit
    if (a.kind === 'refresh') return done();
    if (a.kind === 'print') return window.print();
    if (a.kind === 'export' && blockId) return download(a);
    if (a.kind === 'delete') { if (!UUID.test(recordId ?? '')) { setError('Open or select a record first'); return; } setConfirm(a); return; }
    if (a.kind === 'duplicate' || a.behavior === 'update_record' || a.behavior === 'next_stage' || a.behavior === 'script') return serve(a, UUID.test(recordId ?? '') ? { recordId } : {});
    if (a.openMode === 'none') return;
    let routeId = a.popupRouteId;
    if (!routeId && admin) {
      setBusy(a.id);
      try { routeId = (await appsApi.ensurePopup(a.id)).routeId; await qc.invalidateQueries({ queryKey: ['page'] }); await qc.invalidateQueries({ queryKey: ['app'] }); } catch (e) { setError(e.message); return; } finally { setBusy(null); }
    }
    if (a.openMode === 'page' && routeId && appKey) { navigate(`/app/a/${appKey}/${routeId}${recordId ? `?record=${encodeURIComponent(recordId)}` : ''}`); return; }
    setOpen({ ...a, routeId });
  };
  const body = (o) => (o.routeId
    ? <PopupContext.Provider value={{ close: () => setOpen(null) }}><Suspense fallback={<div className="grid place-items-center py-16"><Spinner className="size-5" /></div>}><PageView embedded appKey={appKey} routeId={o.routeId} recordId={recordId} canStudio={admin} /></Suspense></PopupContext.Provider>
    : <p className="text-sm text-muted">This button has no page yet. An administrator opens it once to set it up.</p>);
  return (
    <>
      <div className={className ?? 'flex flex-wrap items-center gap-2'}>
        {visible.map((a) => (
          <Button key={a.id} size={size} variant={VARIANT[a.style] ?? 'neutral'} loading={busy === a.id} onClick={(e) => { e.stopPropagation(); click(a); }}>
            {a.icon && <Icon name={a.icon} className="size-4" />}{a.label}
          </Button>
        ))}
      </div>
      {note && <p role="status" className="text-xs text-success" onClick={() => setNote(null)}>{note}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      {confirm && (
        <Dialog open onClose={() => setConfirm(null)} label="Delete this record?" className="max-w-md">
          <div className="space-y-4 p-5"><h2 className="text-base font-semibold text-ink">Delete this record?</h2><p className="text-sm text-muted">This can’t be undone.</p>
            <div className="flex justify-end gap-2"><Button variant="neutral" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" loading={busy === confirm.id} onClick={() => serve(confirm, { recordId })}>Delete</Button></div></div>
        </Dialog>
      )}
      {open?.openMode === 'drawer' && <Sheet open onClose={() => setOpen(null)} width="w-[40rem]" icon={open.icon || 'layers'} title={open.popupTitle || open.label} description={recordId ? `Record ${recordId}` : undefined}>{body(open)}</Sheet>}
      {open && open.openMode !== 'drawer' && (
        <Dialog open onClose={() => setOpen(null)} label={open.popupTitle || open.label} className="max-w-4xl">
          <div className="flex items-center justify-between px-5 pt-4"><h2 className="text-base font-semibold text-ink">{open.popupTitle || open.label}</h2><Button size="icon" variant="ghost" aria-label="Close" onClick={() => setOpen(null)}><Icon name="x" className="size-4" /></Button></div>
          <div className="max-h-[70vh] overflow-y-auto p-5">{body(open)}</div>
        </Dialog>
      )}
    </>
  );
}
