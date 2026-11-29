import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/Button.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { useSearch } from '../../../layouts/SearchContext.jsx';
import { AppSheet } from '../studio/AppSheet.jsx';
import { useAppMeta } from '../useApps.js';
import { BlockFrame } from './BlockFrame.jsx';
import { Capsule, Dome, FI, useHomeData } from './home/homeParts.jsx';

const HUES = ['blue', 'purple', 'pink', 'orange', 'teal', 'indigo', 'brand'];

/** Welcome heading, your numbers, and a picture (dome with a number, or a fan of app tiles). */
export default function HomeHeroBlock({ block, onSettings }) {
  const s = block.settings; const d = useHomeData(); const search = useSearch(); const meta = useAppMeta(); const [creating, setCreating] = useState(false);
  const title = s.title.replaceAll('{firstName}', d.user.firstName).replaceAll('{name}', `${d.user.firstName} ${d.user.lastName}`.trim());
  const first = d.apps[0];
  const tiles = (d.apps.length ? d.apps : d.tools).slice(0, 6);
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      <section className="relative overflow-hidden rounded-(--home-radius,1.5rem) px-6 py-8 sm:px-10" style={{ background: 'var(--home-hero-bg, transparent)' }}>
        <div className={`grid items-center gap-8 ${s.art === 'none' ? '' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]'}`}>
          <div className="min-w-0">
            {s.eyebrow === 'organisation' && <p className="flex items-center gap-2 text-sm text-muted"><span className="grid size-9 place-items-center rounded-full bg-surface text-ink shadow-sm"><Icon name="home" className="size-4" /></span>Dashboard<span>/</span><span className="text-ink">{d.tenant.name}</span></p>}
            <h1 className="mt-6 text-5xl font-normal leading-tight tracking-tight text-ink sm:text-6xl" style={{ fontWeight: 'var(--home-title-weight, 400)' }}>{title}</h1>
            {s.subtitle && <p className="mt-3 max-w-lg text-sm text-muted">{s.subtitle}</p>}
            {(s.showSearch || (s.showNewApp && d.admin)) && (
              <div className="mt-6 flex flex-wrap gap-2">
                {s.showSearch && <Button type="button" variant="neutral" onClick={search.show}><Icon name="search" className="size-4" />Search everything <kbd className="ml-1 rounded border border-line px-1.5 text-xs text-muted">⌘K</kbd></Button>}
                {s.showNewApp && d.admin && meta.data && <Button type="button" onClick={() => setCreating(true)}><Icon name="plus" className="size-4" />New app</Button>}
              </div>
            )}
            {s.showStats && (
              <div className="mt-8 flex flex-wrap gap-4">
                <Capsule label="Apps" value={d.appsLoading ? '…' : d.apps.length} color="pink" />
                <Capsule label="Workspaces" value={d.workspaces.length} color="orange" />
                <Capsule label="Tools" value={d.tools.length} color="blue" />
                <Capsule label="Role" value={d.role} color="teal" />
              </div>
            )}
          </div>
          {s.art === 'dome' && (
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap justify-end gap-x-6 gap-y-2">
                {d.workspaces.slice(0, 4).map((w) => (
                  <button key={w.id} type="button" onClick={() => w.id !== d.activeWorkspace?.id && d.switchWorkspace(w.id)} className="text-left outline-none focus-visible:ring-4 focus-visible:ring-ring">
                    <p className="text-xs text-muted">Workspace</p>
                    <p className="flex items-center gap-2 text-sm font-medium text-ink">{w.name}{w.id === d.activeWorkspace?.id && <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs text-success">active</span>}</p>
                  </button>
                ))}
              </div>
              <Dome label="Apps you can open" value={d.appsLoading ? '…' : d.apps.length} to={first?.to} action="View" />
            </div>
          )}
          {s.art === 'tiles' && (
            <div aria-hidden="true" className="pointer-events-none hidden items-end justify-end lg:flex">
              {tiles.map((a, i) => {
                const mid = (tiles.length - 1) / 2; const c = FI[a.color] ? a.color : HUES[i % HUES.length];
                return <span key={a.to} style={{ '--c': `var(--${c === 'brand' ? 'accent' : `fi-${c}`})`, transform: `translateY(${Math.abs(i - mid) * 10}px) rotate(${(i - mid) * 9}deg)`, marginLeft: i ? '-14px' : 0 }} className="grid size-24 place-items-center rounded-3xl border border-line bg-[color-mix(in_srgb,var(--c)_16%,var(--surface))] text-(--c) shadow-lg"><Icon name={a.icon || 'grid'} className="size-10" /></span>;
              })}
            </div>
          )}
        </div>
      </section>
      {creating && meta.data && <AppSheet meta={meta.data} onClose={() => setCreating(false)} />}
    </BlockFrame>
  );
}
