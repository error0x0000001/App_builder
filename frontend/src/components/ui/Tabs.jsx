import { cn } from '../../lib/cn.js';
import { Icon } from './Icon.jsx';
import { useSortable } from './dnd.jsx';

const TONES = {
  brand: { on: 'border-accent text-link', off: 'border-transparent text-muted hover:text-ink' },
  sidebar: { on: 'border-sidebar-ink text-sidebar-ink', off: 'border-transparent text-sidebar-muted hover:text-sidebar-ink' }, // on the navigation surface, whatever colour the owner picked
};

/** Underlined tab strip (Untitled UI "underline" tabs; `tone="sidebar"` = the navigation colours). Controlled: `value` + `onChange(id)`; content is rendered by the caller. A tab may have an `icon` (name from the icon set) or an `iconNode` (any element, e.g. a full-colour glyph); `iconOnly` shows just the icon (label becomes its tooltip). */
export function Tabs({ tabs, value, onChange, label, className, tone = 'brand', onReorder }) {
  const sortable = useSortable({ ids: tabs.map((t) => t.id), onReorder: onReorder ?? (() => {}), axis: 'x', disabled: !onReorder });
  return (
    <div ref={sortable.containerRef} role="tablist" aria-label={label} className={cn('flex gap-1 border-b', tone === 'sidebar' ? 'border-sidebar-line' : 'border-line', className)}>
      {tabs.map((tab) => (
        <button
          key={tab.id} type="button" role="tab" data-sort-id={tab.id} {...(onReorder ? sortable.handleProps(tab.id) : {})} aria-label={tab.iconOnly ? tab.label : undefined} title={tab.iconOnly ? tab.label : undefined} aria-selected={tab.id === value} onClick={() => onChange(tab.id)}
          className={cn('-mb-px inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', tab.id === value ? TONES[tone].on : TONES[tone].off)}
        >
          {tab.iconNode ?? (tab.icon && <Icon name={tab.icon} className="size-4" />)}{!tab.iconOnly && tab.label}
        </button>
      ))}
      {sortable.indicator}
    </div>
  );
}
