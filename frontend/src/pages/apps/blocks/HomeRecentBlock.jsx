import { Link } from 'react-router-dom';
import { FeaturedIcon } from '../../../components/ui/FeaturedIcon.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { useLocalStorageState } from '../../../hooks/useLocalStorageState.js';
import { BlockFrame } from './BlockFrame.jsx';
import { FI, HOME_CARD, recentPages, tintOf, useHomeData } from './home/homeParts.jsx';

/** The pages this person opened last (kept in this browser). */
export default function HomeRecentBlock({ block, onSettings }) {
  const { tenant } = useHomeData(); const [recent] = useLocalStorageState('nav:recent', []);
  const items = recentPages(recent, tenant, block.settings.maxItems);
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      <section className={HOME_CARD}>
        {block.title && <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><Icon name="clock" className="size-4 text-muted" />{block.title}</h2>}
        {items.length === 0 ? <p className="text-sm text-muted">Pages you open will show up here.</p> : (
          <ul className="space-y-1">
            {items.map((i) => <li key={i.to}><Link to={i.to} className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm font-medium text-ink outline-none hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring"><FeaturedIcon icon={i.icon} color={FI[tintOf(i.label)] ?? 'brand'} size="sm" shape="square" />{i.label}</Link></li>)}
          </ul>
        )}
      </section>
    </BlockFrame>
  );
}
