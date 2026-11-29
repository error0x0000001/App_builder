import { FeaturedIcon } from '../../../components/ui/FeaturedIcon.jsx';
import { BlockFrame } from './BlockFrame.jsx';
import { Capsule, HOME_CARD, useHomeData } from './home/homeParts.jsx';

/** Apps, workspaces, tools and role: as cards, big numbers or capsules. */
export default function HomeStatsBlock({ block, onSettings }) {
  const d = useHomeData();
  const items = [
    { label: 'Apps', value: d.appsLoading ? '…' : d.apps.length, hint: 'you can open', icon: 'grid', color: 'brand', cap: 'pink' },
    { label: 'Workspaces', value: d.workspaces.length, hint: d.activeWorkspace?.name ?? 'none active', icon: 'building', color: 'blue', cap: 'orange' },
    { label: 'Tools', value: d.tools.length, hint: 'ready to use', icon: 'layers', color: 'teal', cap: 'blue' },
    { label: 'Your role', value: d.role, hint: d.tenant.name, icon: 'user', color: 'orange', cap: 'teal' },
  ];
  const style = block.settings.style;
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      {style === 'capsules' && <div className="flex flex-wrap gap-4">{items.map((i) => <Capsule key={i.label} label={i.label} value={i.value} color={i.cap} />)}</div>}
      {style === 'metrics' && (
        <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
          {items.map((i) => (
            <div key={i.label} className={HOME_CARD}>
              <p className="text-sm text-muted">{i.label}</p>
              <p className="mt-2 text-4xl font-semibold tracking-tight text-ink">{i.value}</p>
              <p className="mt-1 truncate text-xs text-muted">{i.hint}</p>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full w-2/3 rounded-full bg-accent" /></div>
            </div>
          ))}
        </div>
      )}
      {style === 'cards' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((i) => (
            <div key={i.label} className={`flex items-center gap-3 ${HOME_CARD}`}>
              <FeaturedIcon icon={i.icon} color={i.color} size="lg" shape="square" />
              <div className="min-w-0"><p className="text-xs font-medium text-muted">{i.label}</p><p className="truncate text-2xl font-semibold leading-8 text-ink">{i.value}</p><p className="truncate text-xs text-muted">{i.hint}</p></div>
            </div>
          ))}
        </div>
      )}
    </BlockFrame>
  );
}
