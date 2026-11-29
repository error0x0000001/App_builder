import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { appsApi } from '../../../../api/endpoints.js';
import { useAuth } from '../../../../auth/AuthProvider.jsx';
import { Icon } from '../../../../components/ui/Icon.jsx';
import { isVisibleTo, NAV, NAV_ITEMS } from '../../../../layouts/navigation.js';
import { useApps } from '../../useApps.js';

/** The home blocks share one card look; its colours are the app theme's tokens. */
export const HOME_CARD = 'min-w-0 border border-line bg-surface p-4 rounded-(--home-radius,1.5rem) shadow-(--home-shadow,none)';

const FALLBACK = ['--accent', '--fi-blue', '--fi-teal', '--fi-pink'];
/** The i-th home colour: derived from the navigation / theme colour (`--home-c1…c4`, see color.js), the built-in brand colours otherwise. */
export const homeVar = (i) => `var(--home-c${(i % 4) + 1}, var(${FALLBACK[i % 4]}))`;
/** A tinted icon square or circle in the i-th home colour. */
export function TintIcon({ icon, i = 0, size = 'size-12', glyph = 'size-6', round = false }) {
  return <span aria-hidden="true" style={{ '--c': homeVar(i) }} className={`${size} grid shrink-0 place-items-center bg-[color-mix(in_srgb,var(--c)_14%,transparent)] text-(--c) ${round ? 'rounded-full' : 'rounded-2xl'}`}><Icon name={icon} className={glyph} /></span>;
}
const BLURB = { Documents: 'Files and folders, shared with the right people.', Chat: 'Conversations and calls with your team.', Deployments: 'Servers, projects and one-click templates.', Settings: 'People, workspaces, scripts, integrations and your account.', Setup: 'Configure people, access, objects and more.' };

/** Everything the home blocks show about the signed-in person: their apps, the built-in tools they can open, workspaces and role. */
export function useHomeData() {
  const { user, activeTenant } = useAuth();
  const apps = useApps(); const qc = useQueryClient();
  const tools = [
    ...NAV.main.filter((i) => i.to !== '/').map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
    ...NAV.groups.map((g) => ({ to: g.items[0].to, icon: g.icon, label: g.label, item: g.items[0] })),
    ...NAV.bottom.map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
  ].filter((t) => isVisibleTo(t.item, activeTenant)).map((t) => ({ to: t.to, icon: t.icon, label: t.label, description: BLURB[t.label] ?? '' }));
  const myApps = (apps.data?.apps ?? []).map((a) => ({ to: `/a/${a.key}`, icon: a.icon, label: a.label, description: a.description || 'Custom app', key: a.key }));
  const prefetch = (key) => () => key && qc.prefetchQuery({ queryKey: ['app', key], queryFn: () => appsApi.app(key), staleTime: 60_000 });
  return { user, tenant: activeTenant, apps: myApps, appsLoading: apps.isPending, tools, prefetch, admin: ['owner', 'admin'].includes(activeTenant.role) };
}

/** A tile that opens an app or tool. `grid` = the clean launcher tile (tinted icon above the name, centred); the others are rows. */
export function Tile({ to, icon, label, description, onHover, style = 'grid', i = 0 }) {
  if (style === 'grid') {
    return (
      <Link to={to} onMouseEnter={onHover} onFocus={onHover} className="group flex min-h-28 min-w-0 flex-col items-center justify-center gap-2.5 rounded-2xl border border-line bg-surface px-1.5 py-3 text-center sm:px-3 outline-none transition-colors hover:border-accent hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring">
        <TintIcon icon={icon} i={i} />
        <span className="line-clamp-2 w-full break-words text-[13px] font-medium leading-snug text-ink sm:text-sm">{label}</span>
      </Link>
    );
  }
  if (style === 'pills') {
    return (
      <Link to={to} onMouseEnter={onHover} onFocus={onHover} className="group flex min-w-0 items-center gap-3 rounded-full border border-line bg-surface-2 py-2 pl-2 pr-4 outline-none transition-colors hover:border-accent hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring">
        <TintIcon icon={icon} i={i} size="size-9" glyph="size-5" round />
        <span className="min-w-0 truncate text-sm font-semibold text-ink">{label}</span>
      </Link>
    );
  }
  return (
    <Link to={to} onMouseEnter={onHover} onFocus={onHover} className={`group flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface-2/60 outline-none transition-colors hover:border-accent hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring ${style === 'compact' ? 'p-2.5' : 'p-3'}`}>
      <TintIcon icon={icon} i={i} size={style === 'compact' ? 'size-10' : 'size-12'} glyph={style === 'compact' ? 'size-5' : 'size-6'} />
      <span className="min-w-0"><span className="block truncate text-base font-semibold text-ink">{label}</span>{description && <span className="line-clamp-1 block text-sm text-muted">{description}</span>}</span>
    </Link>
  );
}

export const recentPages = (recent, tenant, max) => recent.map((to) => NAV_ITEMS.find((i) => i.to === to)).filter((i) => i && i.to !== '/' && isVisibleTo(i, tenant)).slice(0, max);
