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
const BLURB = { Documents: 'Files and folders, shared with the right people.', Chat: 'Conversations and calls with your team.', Deployments: 'Servers, projects and one-click templates.', Members: 'Who is in this organisation.', Workspaces: 'The spaces people work in.', Integrations: 'Connect email, storage, maps and chat tools.', Account: 'Your profile and security.', Setup: 'Configure people, access, objects and more.' };

function Tile({ to, icon, color, label, description, onHover }) {
  return (
    <Link to={to} onMouseEnter={onHover} onFocus={onHover} className="group flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-4 outline-none transition-colors hover:border-accent hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring">
      <FeaturedIcon icon={icon} color={FI[color] ?? 'brand'} size="lg" shape="square" />
      <span className="min-w-0"><span className="block truncate text-base font-semibold text-ink">{label}</span><span className="mt-0.5 line-clamp-2 block text-sm text-muted">{description}</span></span>
    </Link>
  );
}

/** The landing page: a welcome banner and, below it, every app the person can open. */
export default function LauncherPage() {
  const { user, activeTenant, tenants, workspaces, activeWorkspace } = useAuth();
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
  const hues = ['blue', 'purple', 'pink', 'orange', 'teal', 'indigo', 'brand'];
  const stats = [
    { label: 'Apps', value: apps.isPending ? '…' : myApps.length, hint: 'you can open', icon: 'grid', color: 'brand' },
    { label: 'Workspaces', value: workspaces.length, hint: activeWorkspace?.name ?? 'none active', icon: 'building', color: 'blue' },
    { label: 'Workspace tools', value: system.length, hint: 'ready to use', icon: 'layers', color: 'teal' },
    { label: 'Your role', value: activeTenant.role.charAt(0).toUpperCase() + activeTenant.role.slice(1), hint: activeTenant.name, icon: 'user', color: 'orange' },
  ];
  const recentItems = recent.map((to) => NAV_ITEMS.find((i) => i.to === to)).filter((i) => i && i.to !== '/app' && isVisibleTo(i, activeTenant)).slice(0, 5);
  return (
    <div className="-mx-4 -mt-5 -mb-4">
      {/* Hero: a soft colour wash, a big heading, and a fan of the person's apps like floating glass tiles. */}
      <section className="relative overflow-hidden px-6 pb-20 pt-10 sm:px-10 sm:pt-12" style={{ background: 'radial-gradient(60% 120% at 85% 0%, color-mix(in srgb, var(--fi-blue) 22%, transparent), transparent 70%), radial-gradient(50% 100% at 10% 100%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 70%), linear-gradient(180deg, color-mix(in srgb, var(--accent) 7%, var(--bg)), var(--bg))' }}>
        <p className="text-sm font-medium text-muted">{activeTenant.name}{activeWorkspace && activeWorkspace.name !== activeTenant.name ? ` · ${activeWorkspace.name}` : ''}</p>
        <h1 className="mt-2 max-w-2xl text-4xl font-semibold tracking-tight text-ink sm:text-5xl">Welcome back, {user.firstName}</h1>
        <p className="mt-3 max-w-lg text-sm text-muted">Pick an app to get started{admin ? ', or build your own in Studio.' : '.'}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button type="button" variant="neutral" onClick={search.show}><Icon name="search" className="size-4" />Search everything <kbd className="ml-1 rounded border border-line px-1.5 text-xs text-muted">⌘K</kbd></Button>
          {admin && meta.data && <Button type="button" onClick={() => setCreating(true)}><Icon name="plus" className="size-4" />New app</Button>}
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute right-10 top-8 hidden items-end gap-0 lg:flex">
          {(myApps.length ? myApps : [{ id: 'a', icon: 'grid', color: 'brand' }, { id: 'b', icon: 'layers', color: 'blue' }, { id: 'c', icon: 'users', color: 'pink' }]).slice(0, 6).map((a, i, list) => {
            const mid = (list.length - 1) / 2; const c = FI[a.color] ? a.color : hues[i % hues.length];
            return (
              <span key={a.id} style={{ '--c': `var(--${c === 'brand' ? 'accent' : `fi-${c}`})`, transform: `translateY(${Math.abs(i - mid) * 10}px) rotate(${(i - mid) * 9}deg)`, marginLeft: i ? '-14px' : 0 }}
                className="grid size-24 place-items-center rounded-3xl border border-line bg-[color-mix(in_srgb,var(--c)_16%,var(--surface))] text-(--c) shadow-lg backdrop-blur">
                <Icon name={a.icon || 'grid'} className="size-10" />
              </span>
            );
          })}
        </div>
      </section>

      {/* Stat cards sit across the hero's lower edge, like the reference dashboards. */}
      <div className="relative -mt-12 grid gap-3 px-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((st) => (
          <div key={st.label} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <FeaturedIcon icon={st.icon} color={st.color} size="lg" shape="square" />
            <div className="min-w-0"><p className="text-xs font-medium text-muted">{st.label}</p><p className="truncate text-2xl font-semibold leading-8 text-ink">{st.value}</p><p className="truncate text-xs text-muted">{st.hint}</p></div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 px-4 pb-4 pt-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-8">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-ink">Your apps</h2>
            {apps.isPending ? <div className="py-6"><Spinner /></div> : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {myApps.map((a) => <Tile key={a.id} to={`/app/a/${a.key}`} icon={a.icon} color={a.color} label={a.label} description={a.description || 'Custom app'} onHover={prefetch(a.key)} />)}
                {admin && meta.data && (
                  <button type="button" onClick={() => setCreating(true)} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong p-4 text-sm font-semibold text-muted outline-none transition-colors hover:border-accent hover:text-link focus-visible:ring-4 focus-visible:ring-ring">
                    <span className="grid size-10 place-items-center rounded-full border border-line-strong"><Icon name="plus" className="size-5" /></span>New app
                  </button>
                )}
              </div>
            )}
            {myApps.length === 0 && !apps.isPending && !admin && <p className="text-sm text-muted">No custom apps have been shared with you yet.</p>}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-ink">Workspace tools</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {system.map((t) => <Tile key={t.to} to={t.to} icon={t.icon} color={COLORS[COLORS.indexOf(hueOf(t.label)) >= 0 ? COLORS.indexOf(hueOf(t.label)) : 0]} label={t.label} description={BLURB[t.label] ?? ''} />)}
            </div>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold text-ink">Jump back in</h2>
            {recentItems.length === 0 ? <p className="mt-2 text-sm text-muted">Pages you open will show up here.</p> : (
              <ul className="mt-2 space-y-1">
                {recentItems.map((i) => (
                  <li key={i.to}><Link to={i.to} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium text-ink outline-none hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring"><FeaturedIcon icon={i.icon} color={COLORS[COLORS.indexOf(hueOf(i.label)) >= 0 ? COLORS.indexOf(hueOf(i.label)) : 0] === 'brand' ? 'brand' : (FI[hueOf(i.label)] ?? 'brand')} size="sm" shape="square" />{i.label}</Link></li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-2xl border border-line p-4" style={{ background: 'linear-gradient(160deg, color-mix(in srgb, var(--accent) 12%, var(--surface)), var(--surface))' }}>
            <h2 className="text-sm font-semibold text-ink">Quick actions</h2>
            <div className="mt-3 flex flex-col gap-2">
              <Button type="button" variant="neutral" className="justify-start" onClick={search.show}><Icon name="search" className="size-4" />Search</Button>
              {NAV_ITEMS.some((i) => i.to === '/app/chat') && <Button as={Link} to="/app/chat" variant="neutral" className="justify-start"><Icon name="chat" className="size-4" />Open chat</Button>}
              {admin && <Button as={Link} to="/app/setup" variant="neutral" className="justify-start"><Icon name="sliders" className="size-4" />Setup</Button>}
            </div>
          </section>
        </aside>
      </div>
      {creating && meta.data && <AppSheet meta={meta.data} onClose={() => setCreating(false)} />}
    </div>
  );
}
