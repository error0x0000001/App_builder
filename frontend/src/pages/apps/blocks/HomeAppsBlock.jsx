import { useState } from 'react';
import { SearchInput } from '../../../components/ui/SearchInput.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { AppSheet } from '../studio/AppSheet.jsx';
import { useAppMeta } from '../useApps.js';
import { BlockFrame } from './BlockFrame.jsx';
import { HOME_CARD, Tile, useHomeData } from './home/homeParts.jsx';

// Phones get three tiles across, like a phone home screen; wider screens get the configured number.
const PHONE = { 1: 'grid-cols-1', 2: 'grid-cols-2' };
const WIDE = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 5: 'sm:grid-cols-4 lg:grid-cols-5', 6: 'sm:grid-cols-4 lg:grid-cols-6' };
const cols = (n, style) => (style === 'grid' ? `${PHONE[n] ?? 'grid-cols-3'} ${WIDE[n] ?? ''}` : `grid-cols-1 ${n > 1 ? 'sm:grid-cols-2' : ''} ${n > 2 ? 'xl:grid-cols-3' : ''}`);

/** ONE grid of tiles: the person's apps and the built-in tools together, in alphabetical order, with a box to filter them. Admins get a "New app" tile. */
export default function HomeAppsBlock({ block, onSettings }) {
  const { source, style, columns, filterable } = block.settings; const d = useHomeData(); const meta = useAppMeta();
  const [q, setQ] = useState(''); const [creating, setCreating] = useState(false);
  const all = (source === 'apps' ? d.apps : source === 'tools' ? d.tools : [...d.apps, ...d.tools]).sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
  const needle = q.trim().toLowerCase();
  const items = needle ? all.filter((t) => t.label.toLowerCase().includes(needle)) : all;
  const canCreate = d.admin && source !== 'tools' && meta.data && !needle;
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      <section className={HOME_CARD}>
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
          {block.title && <h2 className="text-xl font-medium text-ink">{block.title}</h2>}
          {filterable && <SearchInput label="Search apps" placeholder="Search apps…" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ('')} className="w-full sm:w-64" />}
        </header>
        {d.appsLoading && source !== 'tools' ? <div className="py-6"><Spinner /></div> : (
          <div className={`grid gap-2.5 ${cols(columns, style)}`}>
            {items.map((t, i) => <Tile key={t.to} {...t} i={i} style={style} onHover={d.prefetch(t.key)} />)}
            {canCreate && (
              <button type="button" onClick={() => setCreating(true)} className="flex min-h-28 min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong px-1.5 py-3 text-[13px] font-medium text-muted outline-none transition-colors hover:border-accent hover:text-link focus-visible:ring-4 focus-visible:ring-ring sm:text-sm">
                <span className="grid size-12 place-items-center rounded-2xl border border-line-strong"><Icon name="plus" className="size-5" /></span>New app
              </button>
            )}
          </div>
        )}
        {!d.appsLoading && items.length === 0 && <p className="text-sm text-muted">{needle ? `No app matches “${q}”.` : 'Nothing to show.'}</p>}
      </section>
      {creating && meta.data && <AppSheet meta={meta.data} onClose={() => setCreating(false)} />}
    </BlockFrame>
  );
}
