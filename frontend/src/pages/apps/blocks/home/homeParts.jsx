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
  const { user, activeTenant, workspaces, activeWorkspace, switchWorkspace } = useAuth();
  const apps = useApps(); const qc = useQueryClient();
  const tools = [
    ...NAV.main.filter((i) => i.to !== '/').map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
    ...NAV.groups.map((g) => ({ to: g.items[0].to, icon: g.icon, label: g.label, item: g.items[0] })),
    ...NAV.bottom.map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
  ].filter((t) => isVisibleTo(t.item, activeTenant)).map((t) => ({ to: t.to, icon: t.icon, label: t.label, description: BLURB[t.label] ?? '' }));
  const myApps = (apps.data?.apps ?? []).map((a) => ({ to: `/a/${a.key}`, icon: a.icon, label: a.label, description: a.description || 'Custom app', key: a.key }));
  const prefetch = (key) => () => key && qc.prefetchQuery({ queryKey: ['app', key], queryFn: () => appsApi.app(key), staleTime: 60_000 });
  const role = activeTenant.role.charAt(0).toUpperCase() + activeTenant.role.slice(1);
  return { user, tenant: activeTenant, workspaces, activeWorkspace, switchWorkspace, apps: myApps, appsLoading: apps.isPending, tools, prefetch, role, admin: ['owner', 'admin'].includes(activeTenant.role) };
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

/** A pill with a patterned colour block, like the portfolio bars in the reference. */
export function Capsule({ label, value, i = 0 }) {
  const c = homeVar(i);
  return (
    <div className="min-w-36">
      <p className="flex items-baseline gap-1.5 text-xs text-muted">{label}<span className="font-medium" style={{ color: c }}>/{value}</span></p>
      <div className="mt-1 h-11 rounded-full border border-line bg-surface/70 p-1">
        <div className="h-full w-3/5 rounded-full" style={{ background: `repeating-linear-gradient(135deg, color-mix(in srgb, ${c} 75%, transparent) 0 5px, color-mix(in srgb, ${c} 45%, transparent) 5px 10px)` }} />
      </div>
    </div>
  );
}

/** The half-circle "total" in the reference: a soft dome with an arc line, two dots and a number in the middle. */
export function Dome({ label, value, to, action }) {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <svg viewBox="0 0 400 210" className="w-full" aria-hidden="true">
        <defs><linearGradient id="home-dome" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--home-c1, var(--accent))" stopOpacity="0.45" /><stop offset="100%" stopColor="var(--home-c1, var(--accent))" stopOpacity="0" /></linearGradient></defs>
        <path d="M20 210 A180 180 0 0 1 380 210 Z" fill="url(#home-dome)" />
        <path d="M6 210 A194 194 0 0 1 394 210" fill="none" stroke="var(--home-c1, var(--accent))" strokeWidth="1.5" />
        <circle cx="72" cy="86" r="6" fill="var(--home-c1, var(--accent))" /><circle cx="330" cy="78" r="5" fill="var(--surface)" stroke="var(--home-c1, var(--accent))" strokeWidth="1.5" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center pb-2 text-center">
        <p className="text-xs text-muted">{label}</p>
        <p className="text-4xl font-medium tracking-tight text-ink">{value}</p>
        {to && <Link to={to} className="mt-2 inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink outline-none hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring">{action}<Icon name="external" className="size-3" /></Link>}
      </div>
    </div>
  );
}

export const recentPages = (recent, tenant, max) => recent.map((to) => NAV_ITEMS.find((i) => i.to === to)).filter((i) => i && i.to !== '/' && isVisibleTo(i, tenant)).slice(0, max);
