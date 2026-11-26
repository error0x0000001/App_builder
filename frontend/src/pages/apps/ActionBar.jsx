import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { appsApi } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Sheet } from '../../components/ui/Sheet.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';

const PageView = lazy(() => import('./PageView.jsx'));
const VARIANT = { primary: 'primary', default: 'neutral', danger: 'danger', link: 'ghost' };

/**
 * The buttons of a block (toolbar) or of a row. A button that opens a drawer, dialog or page opens its own popup page — an ordinary page
 * (tabs, rows, blocks) that receives the clicked record. The popup is created the first time an admin clicks the button.
 */
export function ActionBar({ actions, size = 'sm', className, recordId = null }) {
  const { appKey } = useParams(); const navigate = useNavigate(); const qc = useQueryClient();
  const { activeTenant } = useAuth(); const admin = ['owner', 'admin'].includes(activeTenant?.role);
  const [open, setOpen] = useState(null); const [busy, setBusy] = useState(null); const [error, setError] = useState(null);
  const visible = actions.filter((a) => !a.hidden);
  if (!visible.length) return null;
  const click = async (a) => {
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
    ? <Suspense fallback={<div className="grid place-items-center py-16"><Spinner className="size-5" /></div>}><PageView embedded appKey={appKey} routeId={o.routeId} recordId={recordId} canStudio={admin} /></Suspense>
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
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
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
