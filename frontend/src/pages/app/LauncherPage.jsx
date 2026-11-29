import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { appsApi } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { MenuChoice, RoundMenu } from '../../components/ui/RoundMenu.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import PageView from '../apps/PageView.jsx';
import { useAppMeta } from '../apps/useApps.js';

/**
 * The home page. It is an ordinary Studio page (a hidden system app, one per organisation): owners switch Studio on in the toolbar and add, move and configure blocks
 * like anywhere else, or start again from one of the ready-made layouts. Its colours come from the app theme and the navigation colour (see color.js), not from the page.
 */
export default function HomePage() {
  const { activeTenant, tenants } = useAuth();
  const qc = useQueryClient(); const meta = useAppMeta();
  const home = useQuery({ queryKey: ['home', activeTenant?.id], queryFn: appsApi.home, enabled: Boolean(activeTenant), staleTime: 60_000 });
  const [pick, setPick] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  const admin = ['owner', 'admin'].includes(activeTenant?.role);
  if (!activeTenant) return <Card className="space-y-3 p-6"><p className="text-sm text-muted">Create an organisation, or ask an administrator to invite you to one.</p><Button as={Link} to="/tenants/new">Create an organisation</Button>{tenants.length === 0 && null}</Card>;
  if (home.isPending) return <div className="grid place-items-center py-24 text-muted"><Spinner className="size-6" /></div>;
  if (home.isError) return <Alert tone="error">{home.error.message}</Alert>;
  const { appKey, routeId } = home.data;
  const layouts = meta.data?.homeLayouts ?? [];
  const apply = async () => {
    setBusy(true); setError(null);
    try { qc.setQueryData(['home', activeTenant.id], await appsApi.setHomeLayout(pick.id)); await qc.invalidateQueries({ queryKey: ['page'] }); setPick(null); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const picker = admin && layouts.length > 0 && (
    <RoundMenu icon="grid" label="Home layout">
      {layouts.map((l) => <MenuChoice key={l.id} onSelect={() => setPick(l)}>{l.label}</MenuChoice>)}
    </RoundMenu>
  );
  return (
    <>
      <PageView key={routeId} appKey={appKey} routeId={routeId} canStudio={admin} homePage toolbarExtra={picker} />
      <Dialog open={Boolean(pick)} onClose={() => !busy && setPick(null)} label="Change the home layout" className="max-w-md">
        {pick && (
          <div className="space-y-4 p-5">
            <div><h2 className="text-base font-semibold text-ink">Use the “{pick.label}” layout?</h2><p className="mt-1 text-sm text-muted">{pick.description}</p></div>
            <p className="text-sm text-muted">This replaces the blocks on the home page with this layout’s starting blocks — your own changes to the page are lost. Colours stay as they are (Customize).</p>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="flex justify-end gap-2"><Button variant="neutral" size="sm" onClick={() => setPick(null)} disabled={busy}>Cancel</Button><Button size="sm" onClick={apply} loading={busy}>Use this layout</Button></div>
          </div>
        )}
      </Dialog>
    </>
  );
}
