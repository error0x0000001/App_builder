import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { useCustomize } from './CustomizeContext.jsx';
import { pageFor } from './navigation.js';
import { useSearch } from './SearchContext.jsx';

const Ctx = createContext(null);

/** Shared state of the slim page header: where a page's actions go (`slot`) and an optional title / count a page sets itself. */
export function PageHeaderProvider({ children }) {
  const [slot, setSlot] = useState(null);
  const [custom, setCustom] = useState({});
  return <Ctx.Provider value={{ slot, setSlot, custom, setCustom }}>{children}</Ctx.Provider>;
}
export const usePageHeaderSlot = () => useContext(Ctx)?.slot ?? null;

/** A page names itself in the header (an app page shows its own title, a list may show its count). */
export function usePageHeader({ title, count } = {}) {
  const ctx = useContext(Ctx);
  const setCustom = ctx?.setCustom;
  useEffect(() => {
    if (!setCustom) return undefined;
    const mine = Object.fromEntries(Object.entries({ title, count }).filter(([, v]) => v !== undefined));
    setCustom((c) => ({ ...c, ...mine }));
    return () => setCustom((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !(k in mine))));
  }, [setCustom, title, count]);
}

const ICON_BTN = 'grid size-7 shrink-0 place-items-center rounded-[7px] text-muted outline-none transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-ring';

/** Desktop page header: the page title (and count) on the left, the page's own actions on the right (they portal into `slot`), then search and — for the owner — Customize. Phones use MobileBar. */
export function PageHeader() {
  const { pathname } = useLocation();
  const { activeTenant } = useAuth();
  const { show: showSearch } = useSearch();
  const { show: showCustomize } = useCustomize();
  const ctx = useContext(Ctx);
  const title = ctx.custom.title ?? pageFor(pathname).label;
  return (
    <header className="hidden h-[49px] shrink-0 items-center gap-1.5 border-b border-line bg-surface px-3.5 md:flex">
      <h1 className="truncate text-[18px] font-medium tracking-[-0.01em] text-ink">
        {title}{ctx.custom.count != null && <span className="ml-1.5 text-[15px] font-normal text-placeholder">{ctx.custom.count}</span>}
      </h1>
      <div ref={ctx.setSlot} className="ml-auto flex min-w-0 items-center gap-2" />
      <button type="button" aria-label="Search" title="Search (⌘K)" onClick={showSearch} className={ICON_BTN}><Icon name="search" className="size-4" /></button>
      {activeTenant?.role === 'owner' && <button type="button" aria-label="Customize" title="Customize" onClick={showCustomize} className={ICON_BTN}><Icon name="sliders" className="size-4" /></button>}
    </header>
  );
}
