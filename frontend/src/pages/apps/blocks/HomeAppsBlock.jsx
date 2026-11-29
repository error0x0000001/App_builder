import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { BlockFrame } from './BlockFrame.jsx';
import { HOME_CARD, Tile, useHomeData } from './home/homeParts.jsx';

const GRID = { 1: 'grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 xl:grid-cols-3', 4: 'sm:grid-cols-2 xl:grid-cols-4' };

/** Tiles that open the person's apps and/or the built-in tools. */
export default function HomeAppsBlock({ block, onSettings }) {
  const { source, style, columns } = block.settings; const d = useHomeData();
  const items = source === 'apps' ? d.apps : source === 'tools' ? d.tools : [...d.apps, ...d.tools];
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      <section className={HOME_CARD}>
        {block.title && <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><Icon name={source === 'tools' ? 'layers' : 'grid'} className="size-4 text-muted" />{block.title}</h2>}
        {d.appsLoading && source !== 'tools' ? <div className="py-6"><Spinner /></div> : (
          <div className={`grid gap-3 ${GRID[columns] ?? GRID[2]}`}>
            {items.map((t) => <Tile key={t.to} {...t} style={style} onHover={d.prefetch(t.key)} />)}
          </div>
        )}
        {!d.appsLoading && items.length === 0 && <p className="text-sm text-muted">{source === 'apps' ? 'No custom apps have been shared with you yet.' : 'Nothing to show.'}</p>}
      </section>
    </BlockFrame>
  );
}
