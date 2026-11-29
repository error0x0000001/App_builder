import { THEME_MODES } from '@app/shared';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme.js';
import { useCustomize } from './CustomizeContext.jsx';
import { useStudioMode } from '../hooks/useStudioMode.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '../components/sidebar/SidebarParts.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '../components/ui/DropdownMenu.jsx';
import { Icon } from '../components/ui/Icon.jsx';

/** Account menu body (identity, Profile, Security, Log out) — shared by the sidebar footer and the top bar. */
function UserMenuContent({ side, align, className }) {
  const { user, signOut, activeTenant, setThemeMode } = useAuth();
  const { mode } = useTheme();
  const { show: showCustomize } = useCustomize();
  const [studioOn, setStudioOn] = useStudioMode();
  const canStudio = ['owner', 'admin'].includes(activeTenant?.role);
  const navigate = useNavigate();
  const fullName = `${user.firstName} ${user.lastName}`;
  const THEME_ICON = { light: 'sun', dark: 'moon', system: 'monitor' };
  return (
    <DropdownMenuContent side={side} align={align} className={className}>
      <DropdownMenuLabel className="flex items-center gap-2 p-1.5 text-ink!">
        <Avatar name={fullName} src={user?.avatar} size="size-9" shape="square" />
        <span className="grid min-w-0 leading-tight"><span className="truncate text-sm font-medium">{fullName}</span><span className="truncate text-xs opacity-70">{user.email}</span></span>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>Theme</DropdownMenuLabel>
      {THEME_MODES.map((m) => (
        <DropdownMenuItem key={m.value} icon={THEME_ICON[m.value]} onSelect={() => setThemeMode(m.value)}>
          {m.label}{mode === m.value && <Icon name="check" className="ml-auto size-4" />}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      {activeTenant?.role === 'owner' && <DropdownMenuItem icon="sliders" onSelect={showCustomize}>Customize</DropdownMenuItem>}
      {canStudio && (
        <DropdownMenuItem icon="layers" onSelect={() => setStudioOn(!studioOn)}>
          Studio mode
          <span aria-hidden="true" className={`relative ml-auto inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${studioOn ? 'bg-accent' : 'bg-line-strong'}`}><span className={`absolute left-0.5 size-4 rounded-full bg-white transition-transform ${studioOn ? 'translate-x-4' : ''}`} /></span>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem icon="user" onSelect={() => navigate('/profile')}>Profile</DropdownMenuItem>
      <DropdownMenuItem icon="shield" onSelect={() => navigate('/security')}>Security</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem icon="log-out" onSelect={signOut}>Log out</DropdownMenuItem>
    </DropdownMenuContent>
  );
}

/** Top bar: just the avatar, same menu. */
/** `rail`: round 40px avatar with a presence dot, for the icon rail. */
export function NavUserCompact({ side = 'bottom', align = 'end', rail = false }) {
  const { user } = useAuth();
  const fullName = `${user.firstName} ${user.lastName}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        {(props) => (
          <button type="button" aria-label={`Account menu for ${fullName}`} className="grid size-9 place-items-center rounded-lg outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-primary data-[open=true]:bg-sidebar-accent" {...props}>
            {rail ? (
              <span className="relative">
                <Avatar name={fullName} src={user?.avatar} size="size-10" className="bg-sidebar-primary! text-sidebar-primary-ink!" />
                <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-rail bg-success" />
              </span>
            ) : <Avatar name={fullName} src={user?.avatar} size="size-8" shape="square" className="bg-sidebar-primary! text-sidebar-primary-ink!" />}
          </button>
        )}
      </DropdownMenuTrigger>
      <UserMenuContent side={side} align={align} className="w-64" />
    </DropdownMenu>
  );
}

/** Sidebar footer: current user (avatar, name, email) with a "…" menu for account shortcuts and sign out. */
export function NavUser() {
  const { user } = useAuth();
  const fullName = `${user.firstName} ${user.lastName}`;

  // Colors inherit from the container, so the same block works on the sidebar and inside the menu.
  const identity = (avatarSize, avatarClassName) => (
    <>
      <Avatar name={fullName} src={user?.avatar} size={avatarSize} shape="square" className={avatarClassName} />
      <span className="grid min-w-0 flex-1 text-left leading-tight">
        <span className="flex items-center gap-1 text-sm font-medium">
          <span className="truncate">{fullName}</span>
          <Icon name="chevron-down" className="size-3.5 shrink-0 opacity-60" />
        </span>
        <span className="truncate text-xs opacity-70">{user.email}</span>
      </span>
    </>
  );

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger>
            {(props) => (
              <SidebarMenuButton size="lg" aria-label={`Account menu for ${fullName}`} {...props}>
                {identity('size-9', 'bg-sidebar-primary! text-sidebar-primary-ink!')}
                <Icon name="more-horizontal" className="ml-auto size-4 shrink-0 stroke-[3.5] opacity-80" />
              </SidebarMenuButton>
            )}
          </DropdownMenuTrigger>
          <UserMenuContent side="top" align="start" className="w-full" />
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
