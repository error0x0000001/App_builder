import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { BlockFrame } from './BlockFrame.jsx';
import { HOME_CARD, Tile, useHomeData } from './home/homeParts.jsx';

// Phones always get up to three tiles across (like a phone home screen); wider screens get the configured number.
const PHONE = { 1: 'grid-cols-1', 2: 'grid-cols-2' };
const WIDE = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 5: 'sm:grid-cols-4 lg:grid-cols-5', 6: 'sm:grid-cols-4 lg:grid-cols-6' };
const cols = (n, style) => (style === 'grid' ? `${PHONE[n] ?? 'grid-cols-3'} ${WIDE[n] ?? ''}` : `grid-cols-1 ${n > 1 ? 'sm:grid-cols-2' : ''} ${n > 2 ? 'xl:grid-cols-3' : ''}`);

/** Tiles that open the person's apps and/or the built-in tools. */
export default function HomeAppsBlock({ block, onSettings }) {
  const { source, style, columns } = block.settings; const d = useHomeData();
  const items = source === 'apps' ? d.apps : source === 'tools' ? d.tools : [...d.apps, ...d.tools];
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      <section className={HOME_CARD}>
        {block.title && <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><Icon name={source === 'tools' ? 'layers' : 'grid'} className="size-4 text-muted" />{block.title}</h2>}
        {d.appsLoading && source !== 'tools' ? <div className="py-6"><Spinner /></div> : (
          <div className={`grid gap-3 ${cols(columns, style)}`}>
            {items.map((t, i) => <Tile key={t.to} {...t} i={i} style={style} onHover={d.prefetch(t.key)} />)}
          </div>
        )}
        {!d.appsLoading && items.length === 0 && <p className="text-sm text-muted">{source === 'apps' ? 'No custom apps have been shared with you yet.' : 'Nothing to show.'}</p>}
      </section>
    </BlockFrame>
  );
}
