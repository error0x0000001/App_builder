import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { appsApi } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import PageView from '../apps/PageView.jsx';

/**
 * The home dashboard. It is an ordinary Studio page (a hidden system app, one per organisation): owners switch Studio on in the toolbar and
 * add, move and configure blocks like anywhere else. How it is coloured is the app theme (Customize › Theme presets), not something the page owns.
 */
export default function HomePage() {
  const { activeTenant, tenants } = useAuth();
  const home = useQuery({ queryKey: ['home', activeTenant?.id], queryFn: appsApi.home, enabled: Boolean(activeTenant), staleTime: 60_000 });
  const admin = ['owner', 'admin'].includes(activeTenant?.role);
  if (!activeTenant) return <Card className="space-y-3 p-6"><p className="text-sm text-muted">Create an organisation, or ask an administrator to invite you to one.</p><Button as={Link} to="/tenants/new">Create an organisation</Button>{tenants.length === 0 && null}</Card>;
  if (home.isPending) return <div className="grid place-items-center py-24 text-muted"><Spinner className="size-6" /></div>;
  if (home.isError) return <Alert tone="error">{home.error.message}</Alert>;
  const { appKey, routeId } = home.data;
  return <PageView key={routeId} appKey={appKey} routeId={routeId} canStudio={admin} homePage />;
}
