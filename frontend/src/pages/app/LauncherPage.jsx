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
 * The home page: ONE clean layout (greeting banner, one Apps card, recent pages). It is an ordinary Studio page (a hidden system app, one per organisation),
 * so an owner can still switch Studio on and rearrange it. Its colours come from the app theme and the navigation colour (color.js), not from the page.
 */
export default function HomePage() {
  const { activeTenant, tenants } = useAuth();
  const home = useQuery({ queryKey: ['home', activeTenant?.id], queryFn: appsApi.home, enabled: Boolean(activeTenant), staleTime: 60_000 });
  const admin = ['owner', 'admin'].includes(activeTenant?.role);
  if (!activeTenant) return <Card className="space-y-3 p-6"><p className="text-sm text-muted">Create an organisation, or ask an administrator to invite you to one.</p><Button as={Link} to="/tenants/new">Create an organisation</Button>{tenants.length === 0 && null}</Card>;
  if (home.isPending) return <div className="grid place-items-center py-24 text-muted"><Spinner className="size-6" /></div>;
  if (home.isError) return <Alert tone="error">{home.error.message}</Alert>;
  return <PageView key={home.data.routeId} appKey={home.data.appKey} routeId={home.data.routeId} canStudio={admin} homePage />;
}
