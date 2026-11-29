import { lazy } from 'react';

/** block kind → component. Each kind is its own chunk, loaded only when a page uses it. */
export const BLOCKS = {
  table: lazy(() => import('./TableBlock.jsx')),
  list: lazy(() => import('./ListBlock.jsx')),
  details: lazy(() => import('./DetailsBlock.jsx')),
  form: lazy(() => import('./FormBlock.jsx')),
  filter: lazy(() => import('./FormBlock.jsx')),
  chart: lazy(() => import('./ChartBlock.jsx')),
  stats: lazy(() => import('./StatsBlock.jsx')),
  record_header: lazy(() => import('./HeaderBlock.jsx')),
  timeline: lazy(() => import('./TimelineBlock.jsx')),
  path: lazy(() => import('./PathBlock.jsx')),
  smart_buttons: lazy(() => import('./SmartButtonsBlock.jsx')),
  buttons: lazy(() => import('./ButtonsBlock.jsx')),
  kanban: lazy(() => import('./KanbanBlock.jsx')),
  calendar: lazy(() => import('./CalendarBlock.jsx')),
  markdown: lazy(() => import('./MarkdownBlock.jsx')),
  iframe: lazy(() => import('./IframeBlock.jsx')),
  home_hero: lazy(() => import('./HomeHeroBlock.jsx')),
  home_apps: lazy(() => import('./HomeAppsBlock.jsx')),
  home_recent: lazy(() => import('./HomeRecentBlock.jsx')),
  home_stats: lazy(() => import('./HomeStatsBlock.jsx')),
};
