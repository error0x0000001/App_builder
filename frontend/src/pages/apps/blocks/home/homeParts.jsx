import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { appsApi } from '../../../../api/endpoints.js';
import { useAuth } from '../../../../auth/AuthProvider.jsx';
import { FeaturedIcon } from '../../../../components/ui/FeaturedIcon.jsx';
import { Icon } from '../../../../components/ui/Icon.jsx';
import { isVisibleTo, NAV, NAV_ITEMS } from '../../../../layouts/navigation.js';
import { hueOf } from '../../../../lib/hue.js';
import { useApps } from '../../useApps.js';

/** The home blocks share one card look; its colours are the app theme's tokens. */
export const HOME_CARD = 'min-w-0 border border-line bg-surface p-4 rounded-(--home-radius,1.5rem) shadow-(--home-shadow,none)';

const COLORS = ['brand', 'blue', 'purple', 'pink', 'orange', 'teal', 'indigo'];
export const FI = { brand: 'brand', gray: 'gray', blue: 'blue', green: 'success', amber: 'warning', red: 'error', purple: 'purple', pink: 'pink', teal: 'teal', indigo: 'indigo', orange: 'orange', success: 'success' };
const BLURB = { Documents: 'Files and folders, shared with the right people.', Chat: 'Conversations and calls with your team.', Deployments: 'Servers, projects and one-click templates.', Settings: 'People, workspaces, scripts, integrations and your account.', Setup: 'Configure people, access, objects and more.' };
export const tintOf = (label) => COLORS[COLORS.indexOf(hueOf(label)) >= 0 ? COLORS.indexOf(hueOf(label)) : 0];

/** Everything the home blocks show about the signed-in person: their apps, the built-in tools they can open, workspaces and role. */
export function useHomeData() {
  const { user, activeTenant, workspaces, activeWorkspace, switchWorkspace } = useAuth();
  const apps = useApps(); const qc = useQueryClient();
  const tools = [
    ...NAV.main.filter((i) => i.to !== '/').map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
    ...NAV.groups.map((g) => ({ to: g.items[0].to, icon: g.icon, label: g.label, item: g.items[0] })),
    ...NAV.bottom.map((i) => ({ to: i.to, icon: i.icon, label: i.label, item: i })),
  ].filter((t) => isVisibleTo(t.item, activeTenant)).map((t) => ({ to: t.to, icon: t.icon, color: tintOf(t.label), label: t.label, description: BLURB[t.label] ?? '' }));
  const myApps = (apps.data?.apps ?? []).map((a) => ({ to: `/a/${a.key}`, icon: a.icon, color: a.color, label: a.label, description: a.description || 'Custom app', key: a.key }));
  const prefetch = (key) => () => key && qc.prefetchQuery({ queryKey: ['app', key], queryFn: () => appsApi.app(key), staleTime: 60_000 });
  const role = activeTenant.role.charAt(0).toUpperCase() + activeTenant.role.slice(1);
  return { user, tenant: activeTenant, workspaces, activeWorkspace, switchWorkspace, apps: myApps, appsLoading: apps.isPending, tools, prefetch, role, admin: ['owner', 'admin'].includes(activeTenant.role) };
}

/** A tile that opens an app or tool. */
export function Tile({ to, icon, color, label, description, onHover, style = 'tiles' }) {
  if (style === 'pills') {
    return (
      <Link to={to} onMouseEnter={onHover} onFocus={onHover} className="group flex min-w-0 items-center gap-3 rounded-full border border-line bg-surface-2 py-2 pl-2 pr-4 outline-none transition-colors hover:border-accent hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring">
        <FeaturedIcon icon={icon} color={FI[color] ?? 'brand'} size="md" />
        <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{label}</span></span>
      </Link>
    );
  }
  return (
    <Link to={to} onMouseEnter={onHover} onFocus={onHover} className={`group flex min-w-0 items-center gap-3 border border-line bg-surface-2/60 outline-none transition-colors hover:border-accent hover:bg-accent-soft focus-visible:ring-4 focus-visible:ring-ring rounded-2xl ${style === 'compact' ? 'p-2.5' : 'p-3'}`}>
      <FeaturedIcon icon={icon} color={FI[color] ?? 'brand'} size={style === 'compact' ? 'md' : 'lg'} shape="square" />
      <span className="min-w-0"><span className="block truncate text-base font-semibold text-ink">{label}</span>{description && <span className="line-clamp-1 block text-sm text-muted">{description}</span>}</span>
    </Link>
  );
}

/** A pill with a patterned colour block, like the portfolio bars in the reference. */
export function Capsule({ label, value, color }) {
  const c = `var(--${color === 'brand' ? 'accent' : `fi-${color}`})`;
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
        <defs><linearGradient id="home-dome" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0.45" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
        <path d="M20 210 A180 180 0 0 1 380 210 Z" fill="url(#home-dome)" />
        <path d="M6 210 A194 194 0 0 1 394 210" fill="none" stroke="var(--accent)" strokeWidth="1.5" />
        <circle cx="72" cy="86" r="6" fill="var(--accent)" /><circle cx="330" cy="78" r="5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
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
