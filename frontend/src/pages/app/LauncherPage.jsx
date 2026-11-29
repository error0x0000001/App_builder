import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { appsApi } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { FeaturedIcon } from '../../components/ui/FeaturedIcon.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useLocalStorageState } from '../../hooks/useLocalStorageState.js';
import { isVisibleTo, NAV, NAV_ITEMS } from '../../layouts/navigation.js';
import { useSearch } from '../../layouts/SearchContext.jsx';
import { hueOf } from '../../lib/hue.js';
import { AppSheet } from '../apps/studio/AppSheet.jsx';
import { useAppMeta, useApps } from '../apps/useApps.js';

const COLORS = ['brand', 'blue', 'purple', 'pink', 'orange', 'teal', 'indigo'];
const FI = { brand: 'brand', gray: 'gray', blue: 'blue', green: 'success', amber: 'warning', red: 'error', purple: 'purple', pink: 'pink', teal: 'teal', indigo: 'indigo', orange: 'orange', success: 'success' };
const BLURB = { Documents: 'Files and folders, shared with the right people.', Chat: 'Conversations and calls with your team.', Deployments: 'Servers, projects and one-click templates.', Members: 'Who is in this organisation.', Workspaces: 'The spaces people work in.', Integrations: 'Connect email, storage, maps and chat tools.', Settings: 'People, workspaces, scripts, integrations and your account.', Setup: 'Configure people, access, objects and more.' };

function Tile({ to, icon, color, label, description, onHover }) {
  return (
    <Link to={to} onMouseEnter={onHover} onFocus={onHover} className="group flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface p-3 outline-none transition-colors hover:border-accent hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring">
      <FeaturedIcon icon={icon} color={FI[color] ?? 'brand'} size="lg" shape="square" />
      <span className="min-w-0"><span className="block truncate text-base font-semibold text-ink">{label}</span><span className="line-clamp-1 block text-sm text-muted">{description}</span></span>
    </Link>
  );
}

/** A white rounded card with the reference header: small icon + title on the left, a round "open" button on the right. */
function Panel({ icon, title, to, children, className }) {
  return (
    <section className={`min-w-0 rounded-3xl border border-line bg-surface p-4 ${className ?? ''}`}>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink"><Icon name={icon} className="size-4 text-muted" />{title}</h2>
        {to && <Link to={to} aria-label={`Open ${title}`} className="grid size-8 place-items-center rounded-full border border-line text-muted outline-none hover:bg-surface-2 hover:text-ink focus-visible:ring-4 focus-visible:ring-ring"><Icon name="external" className="size-4" /></Link>}
      </header>
      {children}
    </section>
  );
}

/** A pill with a patterned colour block, like the portfolio bars in the reference. */
function Capsule({ label, value, color }) {
  const c = `var(--${color === 'brand' ? 'accent' : `fi-${color}`})`;
  return (
    <div className="min-w-40">
      <p className="flex items-baseline gap-1.5 text-xs text-muted">{label}<span className="font-medium" style={{ color: c }}>/{value}</span></p>
      <div className="mt-1 h-12 rounded-full border border-line bg-surface/70 p-1">
        <div className="h-full w-3/5 rounded-full" style={{ background: `repeating-linear-gradient(135deg, color-mix(in srgb, ${c} 75%, transparent) 0 5px, color-mix(in srgb, ${c} 45%, transparent) 5px 10px)` }} />
      </div>
    </div>
  );
}

/** The half-circle "total" in the reference: a soft blue dome with an arc line, two dots and a number in the middle. */
function Dome({ label, value, to, action }) {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <svg viewBox="0 0 400 210" className="w-full" aria-hidden="true">
        <defs>
          <linearGradient id="dome" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--fi-blue)" stopOpacity="0.45" /><stop offset="100%" stopColor="var(--fi-blue)" stopOpacity="0" /></linearGradient>
        </defs>
        <path d="M20 210 A180 180 0 0 1 380 210 Z" fill="url(#dome)" />
        <path d="M6 210 A194 194 0 0 1 394 210" fill="none" stroke="var(--fi-blue)" strokeWidth="1.5" />
        <circle cx="72" cy="86" r="6" fill="var(--fi-blue)" /><circle cx="330" cy="78" r="5" fill="var(--surface)" stroke="var(--fi-blue)" strokeWidth="1.5" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center pb-2 text-center">
        <p className="text-xs text-muted">{label}</p>
        <p className="text-4xl font-medium tracking-tight text-ink">{value}</p>
        {to && <Link to={to} className="mt-2 inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink outline-none hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring">{action}<Icon name="external" className="size-3" /></Link>}
      </div>
    </div>
  );
}

/** The landing page (dashboard): a wash with a big heading, capsules and a dome on top; a rounded tray of cards below. */
export default function LauncherPage() {
  const { user, activeTenant, tenants, workspaces, activeWorkspace, switchWorkspace } = useAuth();
  const search = useSearch();
  const [recent] = useLocalStorageState('nav:recent', []);
  const apps = useApps(); const meta = useAppMeta(); const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const admin = ['owner', 'admin'].includes(activeTenant?.role);
  const system = [
    ...NAV.main.filter((i) => i.to !== '/app').map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
    ...NAV.groups.map((g) => ({ to: g.items[0].to, icon: g.icon, label: g.label, item: g.items[0] })),
    ...NAV.bottom.map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
  ].filter((t) => isVisibleTo(t.item, activeTenant));
  const prefetch = (key) => () => qc.prefetchQuery({ queryKey: ['app', key], queryFn: () => appsApi.app(key), staleTime: 60_000 });
  if (!activeTenant) return <Card className="space-y-3 p-6"><p className="text-sm text-muted">Create an organisation, or ask an administrator to invite you to one.</p><Button as={Link} to="/app/tenants/new">Create an organisation</Button>{tenants.length === 0 && null}</Card>;
  const myApps = apps.data?.apps ?? [];
  const role = activeTenant.role.charAt(0).toUpperCase() + activeTenant.role.slice(1);
  const recentItems = recent.map((to) => NAV_ITEMS.find((i) => i.to === to)).filter((i) => i && i.to !== '/app' && isVisibleTo(i, activeTenant)).slice(0, 6);
  const tint = (label) => COLORS[COLORS.indexOf(hueOf(label)) >= 0 ? COLORS.indexOf(hueOf(label)) : 0];
  return (
    <div className="-mx-4 -mt-5 -mb-4">
      <section className="relative overflow-hidden px-6 pb-16 pt-8 sm:px-10" style={{ background: 'radial-gradient(70% 90% at 80% 0%, color-mix(in srgb, var(--fi-blue) 14%, transparent), transparent 70%), linear-gradient(180deg, color-mix(in srgb, var(--fi-blue) 7%, var(--bg)), var(--bg))' }}>
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm text-muted"><span className="grid size-9 place-items-center rounded-full bg-surface text-ink shadow-sm"><Icon name="home" className="size-4" /></span>Dashboard<span>/</span><span className="text-ink">{activeTenant.name}</span></p>
            <h1 className="mt-8 text-5xl font-normal leading-tight tracking-tight text-ink sm:text-6xl">Welcome back,<br />{user.firstName}</h1>
            <div className="mt-8 flex flex-wrap gap-4">
              <Capsule label="Apps" value={apps.isPending ? '…' : myApps.length} color="pink" />
              <Capsule label="Workspaces" value={workspaces.length} color="orange" />
              <Capsule label="Tools" value={system.length} color="blue" />
              <Capsule label="Role" value={role} color="teal" />
            </div>
          </div>
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap justify-end gap-x-6 gap-y-2">
              {workspaces.slice(0, 4).map((w) => (
                <button key={w.id} type="button" onClick={() => w.id !== activeWorkspace?.id && switchWorkspace(w.id)} className="text-left outline-none focus-visible:ring-4 focus-visible:ring-ring">
                  <p className="text-xs text-muted">Workspace</p>
                  <p className="flex items-center gap-2 text-sm font-medium text-ink">{w.name}{w.id === activeWorkspace?.id && <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs text-success">active</span>}</p>
                </button>
              ))}
            </div>
            <Dome label="Apps you can open" value={apps.isPending ? '…' : myApps.length} to={myApps[0] ? `/app/a/${myApps[0].key}` : undefined} action="View" />
          </div>
        </div>
      </section>

      <div className="relative -mt-8 rounded-t-[2.5rem] border-t border-line bg-surface-2/70 px-4 pb-4 pt-4 backdrop-blur">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel icon="grid" title="Your apps">
            {apps.isPending ? <div className="py-6"><Spinner /></div> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {myApps.map((a) => <Tile key={a.id} to={`/app/a/${a.key}`} icon={a.icon} color={a.color} label={a.label} description={a.description || 'Custom app'} onHover={prefetch(a.key)} />)}
                {admin && meta.data && (
                  <button type="button" onClick={() => setCreating(true)} className="flex min-h-[4.5rem] items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong p-3 text-sm font-semibold text-muted outline-none transition-colors hover:border-accent hover:text-link focus-visible:ring-4 focus-visible:ring-ring">
                    <span className="grid size-8 place-items-center rounded-full border border-line-strong"><Icon name="plus" className="size-4" /></span>New app
                  </button>
                )}
              </div>
            )}
            {myApps.length === 0 && !apps.isPending && !admin && <p className="text-sm text-muted">No custom apps have been shared with you yet.</p>}
          </Panel>
          <Panel icon="clock" title="Jump back in">
            {recentItems.length === 0 ? <p className="text-sm text-muted">Pages you open will show up here.</p> : (
              <ul className="space-y-1">
                {recentItems.map((i) => (
                  <li key={i.to}><Link to={i.to} className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm font-medium text-ink outline-none hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring"><FeaturedIcon icon={i.icon} color={FI[tint(i.label)] ?? 'brand'} size="sm" shape="square" />{i.label}</Link></li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel icon="layers" title="Workspace apps">
            <div className="grid gap-3 sm:grid-cols-2">
              {system.map((t) => <Tile key={t.to} to={t.to} icon={t.icon} color={tint(t.label)} label={t.label} description={BLURB[t.label] ?? ''} />)}
            </div>
          </Panel>
          <Panel icon="zap" title="Quick actions">
            <div className="flex flex-col gap-2">
              <Button type="button" variant="neutral" className="justify-start" onClick={search.show}><Icon name="search" className="size-4" />Search everything <kbd className="ml-auto rounded border border-line px-1.5 text-xs text-muted">⌘K</kbd></Button>
              {NAV_ITEMS.some((i) => i.to === '/app/chat') && <Button as={Link} to="/app/chat" variant="neutral" className="justify-start"><Icon name="chat" className="size-4" />Open chat</Button>}
              {admin && meta.data && <Button type="button" variant="neutral" className="justify-start" onClick={() => setCreating(true)}><Icon name="plus" className="size-4" />New app</Button>}
            </div>
          </Panel>
        </div>
      </div>
      {creating && meta.data && <AppSheet meta={meta.data} onClose={() => setCreating(false)} />}
    </div>
  );
}
