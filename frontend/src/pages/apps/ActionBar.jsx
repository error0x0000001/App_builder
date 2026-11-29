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
export function ActionBar({ actions, size = 'sm', className, recordId = null, blockId = null, state = null }) {
  const handlers = useContext(ActionHandlers); const popup = useContext(PopupContext); const [confirm, setConfirm] = useState(null);
  const { appKey } = useParams(); const navigate = useNavigate(); const qc = useQueryClient();
  const { activeTenant } = useAuth(); const admin = ['owner', 'admin'].includes(activeTenant?.role);
  const [note, setNote] = useState(null); const [open, setOpen] = useState(null); const [busy, setBusy] = useState(null); const [error, setError] = useState(null);
  const visible = actions.filter((a) => !a.hidden && !state?.[a.id]?.hidden);
  if (!visible.length) return null;
  const done = () => qc.invalidateQueries({ queryKey: ['block-data'] });
  const here = (url) => { if (/^\/(?!\/)/.test(url)) navigate(url); else if (/^https?:\/\//i.test(url)) window.location.assign(url); };
  /** NocoBase's "After successful submission": a message (closing by itself or by hand), then stay, go back to the previous popup or redirect. */
  const afterSuccess = (a, extra) => {
    const m = extra || a.afterMessage; if (m) { setNote(String(m)); if (a.afterClose !== 'manual') setTimeout(() => setNote(null), 4000); }
    if (a.afterThen === 'previous') popup.close?.();
    else if (a.afterThen === 'redirect' && a.afterLink) here(a.afterLink.replaceAll('{{id}}', encodeURIComponent(recordId ?? '')));
  };
  const serve = async (a, body) => { setBusy(a.id); setError(null); try { const r = await appsApi.runAction(a.id, body); await done(); afterSuccess(a, r?.result?.message ?? r?.result?.value?.message); } catch (e) { setError(e.message); } finally { setBusy(null); setConfirm(null); } };
  const download = async (a) => { setBusy(a.id); setError(null); try { const blob = await appsApi.exportBlock(blockId, {}); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'export.csv'; link.click(); URL.revokeObjectURL(url); } catch (e) { setError(e.message); } finally { setBusy(null); } };
  const run = async (a) => {
    setError(null);
    if (a.kind === 'link') { const url = (a.linkUrl || '').replaceAll('{{id}}', encodeURIComponent(recordId ?? '')); if (!/^(https?:\/\/|\/(?!\/))/i.test(url)) { setError('This link has no valid address'); return; } if (a.linkNewWindow) window.open(url, '_blank', 'noopener'); else here(url); return; }
    if (handlers[a.kind]) { setBusy(a.id); try { await handlers[a.kind](a); afterSuccess(a); } catch (e) { setError(e.message); } finally { setBusy(null); } return; } // e.g. a form saves on Submit
    if (a.kind === 'refresh') return done();
    if (a.kind === 'print') return window.print();
    if (a.kind === 'export' && blockId) return download(a);
    if (a.kind === 'delete') { if (!UUID.test(recordId ?? '')) { setError('Open or select a record first'); return; } setConfirm(a); return; }
    if (a.kind === 'duplicate' || a.behavior === 'update_record' || a.behavior === 'next_stage' || a.behavior === 'upsert') return serve(a, UUID.test(recordId ?? '') ? { recordId } : {});
    if (a.openMode === 'none') return;
    let routeId = a.popupRouteId;
    if (!routeId && admin) {
      setBusy(a.id);
      try { routeId = (await appsApi.ensurePopup(a.id)).routeId; await qc.invalidateQueries({ queryKey: ['page'] }); await qc.invalidateQueries({ queryKey: ['app'] }); } catch (e) { setError(e.message); return; } finally { setBusy(null); }
    }
    if (a.openMode === 'page' && routeId && appKey) { navigate(`/app/a/${appKey}/${routeId}${recordId ? `?record=${encodeURIComponent(recordId)}` : ''}`); return; }
    setOpen({ ...a, routeId });
  };
  const click = (a) => { if (a.confirmEnabled && a.kind !== 'delete') return setConfirm(a); return run(a); }; // NocoBase's secondary confirmation, on any button
  const body = (o) => (o.routeId
    ? <PopupContext.Provider value={{ close: () => setOpen(null) }}><Suspense fallback={<div className="grid place-items-center py-16"><Spinner className="size-5" /></div>}><PageView embedded appKey={appKey} routeId={o.routeId} recordId={recordId} canStudio={admin} /></Suspense></PopupContext.Provider>
    : <p className="text-sm text-muted">This button has no page yet. An administrator opens it once to set it up.</p>);
  return (
    <>
      <div className={className ?? 'flex flex-wrap items-center gap-2'}>
        {visible.map((a) => (
          <Button key={a.id} size={a.iconOnly && a.icon ? 'icon' : size} variant={VARIANT[a.style] ?? 'neutral'} loading={busy === a.id} disabled={Boolean(state?.[a.id]?.disabled)} aria-label={a.iconOnly ? a.label : undefined} title={a.iconOnly ? a.label : undefined} onClick={(e) => { e.stopPropagation(); click(a); }}>
            {a.icon && <Icon name={a.icon} className="size-4" />}{a.iconOnly && a.icon ? null : a.label}
          </Button>
        ))}
      </div>
      {note && <p role="status" className="text-xs text-success" onClick={() => setNote(null)}>{note}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      {confirm && (() => {
        const isDelete = confirm.kind === 'delete';
        const title = confirm.confirmTitle || (isDelete ? 'Delete this record?' : `${confirm.label}?`);
        const text = confirm.confirmContent || (isDelete ? 'This can’t be undone.' : `Are you sure you want to ${confirm.label.toLowerCase()}?`);
        return (
          <Dialog open onClose={() => setConfirm(null)} label={title} className="max-w-md">
            <div className="space-y-4 p-5"><h2 className="text-base font-semibold text-ink">{title}</h2><p className="text-sm text-muted">{text}</p>
              <div className="flex justify-end gap-2"><Button variant="neutral" onClick={() => setConfirm(null)}>Cancel</Button>
                <Button variant={isDelete || confirm.style === 'danger' ? 'danger' : 'primary'} loading={busy === confirm.id} onClick={() => { if (isDelete) serve(confirm, { recordId }); else { const a = confirm; setConfirm(null); run(a); } }}>{isDelete ? 'Delete' : 'Confirm'}</Button></div></div>
          </Dialog>
        );
      })()}
      {open?.openMode === 'drawer' && <Sheet open onClose={() => setOpen(null)} width={{ small: 'w-[28rem]', medium: 'w-[40rem]', large: 'w-[56rem]' }[open.popupSize] ?? 'w-[40rem]'} icon={open.icon || 'layers'} title={open.popupTitle || open.label} description={recordId ? `Record ${recordId}` : undefined}>{body(open)}</Sheet>}
      {open && open.openMode !== 'drawer' && (
        <Dialog open onClose={() => setOpen(null)} label={open.popupTitle || open.label} className={{ small: 'max-w-xl', medium: 'max-w-4xl', large: 'max-w-6xl' }[open.popupSize] ?? 'max-w-4xl'}>
          <div className="flex items-center justify-between px-5 pt-4"><h2 className="text-base font-semibold text-ink">{open.popupTitle || open.label}</h2><Button size="icon" variant="ghost" aria-label="Close" onClick={() => setOpen(null)}><Icon name="x" className="size-4" /></Button></div>
          <div className="max-h-[70vh] overflow-y-auto p-5">{body(open)}</div>
        </Dialog>
      )}
    </>
  );
}
