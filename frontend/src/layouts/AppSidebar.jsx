import { useEffect, useState } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { Sidebar, SidebarTrigger } from '../components/sidebar/Sidebar.jsx';
import { useSidebar } from '../components/sidebar/SidebarContext.jsx';
import { SidebarContent, SidebarFooter, SidebarHeader } from '../components/sidebar/SidebarParts.jsx';
import { TenantSwitcher } from '../components/tenant/TenantSwitcher.jsx';
import { NavBottom, NavMain } from './NavMain.jsx';
import { AppPanel } from './AppPanel.jsx';
import { NavRows, SearchField } from './NavRows.jsx';
import { NavUser } from './NavUser.jsx';
import { SECTION_PANELS } from './sectionPanels.js';
import { NAV } from './navigation.js';
import { Tabs } from '../components/ui/Tabs.jsx';

export function AppSidebar() {
  const { setMobileOpen } = useSidebar();
  const { pathname } = useLocation();
  const [view, setView] = useState('chats');
  const section = [...NAV.groups, ...NAV.bottom.filter((i) => i.panel).map((i) => ({ label: i.label, panel: i.panel, items: [i] }))].find((g) => g.panel && pathname.startsWith(g.items[0].to));
  const SectionPanel = section && SECTION_PANELS[section.panel];
  const appKey = matchPath('/a/:appKey/*', pathname)?.params.appKey; // inside a custom app the sidebar shows that app's own menu
  const homeItems = NAV.main;
  useEffect(() => setMobileOpen(false), [pathname, setMobileOpen]); // close the drawer after navigating

  return (
    <Sidebar label="Application">
      <SidebarHeader>
        <div className="flex items-center gap-1 pb-1">
          <div className="min-w-0 flex-1"><TenantSwitcher /></div>
          <SidebarTrigger tone="sidebar" className="-mr-1" />
        </div>
        <SearchField />
      </SidebarHeader>
      <SidebarContent>
        {appKey ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <nav aria-label="Home"><ul className="flex flex-col gap-0.5"><NavRows items={homeItems} /></ul></nav>
            <AppPanel flush />
          </div>
        ) : SectionPanel ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            <Tabs tone="sidebar" label="Sidebar view" value={view} onChange={setView} tabs={[{ id: 'chats', label: section.label }, { id: 'menu', label: 'Menu' }]} />
            {view === 'chats' ? <SectionPanel /> : <NavMain />}
          </div>
        ) : <NavMain />}
      </SidebarContent>
      <SidebarFooter>
        <NavBottom />
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}
