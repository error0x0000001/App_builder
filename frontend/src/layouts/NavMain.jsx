import { useAuth } from '../auth/AuthProvider.jsx';
import { NavRows, useNavSections } from './NavRows.jsx';
import { isVisibleTo, NAV } from './navigation.js';

const HEADING = 'px-2.5 text-[10.5px] font-normal uppercase tracking-[0.07em] text-sidebar-muted';

/** Classic sidebar body: Home, one "Apps" group (the sections that are a single page), then each section that has several pages under its own small heading. */
export function NavMain() {
  const sections = useNavSections();
  const [overview, ...rest] = sections;
  const singles = rest.filter((s) => s.items.length === 1);
  const groups = rest.filter((s) => s.items.length > 1);
  const list = (items) => <ul className="flex flex-col gap-0.5"><NavRows items={items} /></ul>;
  return (
    <>
      {overview && <section>{list(overview.items)}</section>}
      {singles.length > 0 && <section className="flex flex-col gap-1"><h3 className={HEADING}>Apps</h3>{list(singles.flatMap((s) => s.items))}</section>}
      {groups.map((section) => <section key={section.id} className="flex flex-col gap-1"><h3 className={HEADING}>{section.label}</h3>{list(section.items)}</section>)}
    </>
  );
}

/** NAV.bottom (Setup) pinned above the user menu. */
export function NavBottom() {
  const { activeTenant } = useAuth();
  const items = NAV.bottom.filter((item) => isVisibleTo(item, activeTenant));
  if (!items.length) return null;
  return <nav aria-label="Secondary"><ul className="flex flex-col gap-0.5"><NavRows items={items} /></ul></nav>;
}
