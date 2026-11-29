/**
 * Ready-made starting layouts for the home page. A layout is only ordinary blocks in rows and columns — after applying one the owner keeps editing it in Studio,
 * and its colours come from the app theme (Customize) and the navigation colour, never from the layout. Add a layout = one entry here.
 * Each column is { width, blocks: [{ kind, settings?, title?, showTitle? }] }.
 */
const col = (width, ...blocks) => ({ width, blocks });
const hero = (settings) => ({ kind: 'home_hero', showTitle: false, settings });
const apps = (title, settings) => ({ kind: 'home_apps', title, settings });
const recent = { kind: 'home_recent', title: 'Jump back in', settings: { maxItems: 6 } };
const stats = (style) => ({ kind: 'home_stats', showTitle: false, settings: { style } });

export const HOME_LAYOUTS = [
  { id: 'launcher', label: 'Launcher', description: 'Just your apps as a clean grid of tiles, like a phone home screen.',
    rows: [[col(100, hero({ art: 'none', showStats: false, showNewApp: true, eyebrow: 'none' }))], [col(100, apps('', { source: 'apps', style: 'grid', columns: 6 }))], [col(100, apps('Workspace', { source: 'tools', style: 'grid', columns: 6 }))]] },
  { id: 'dashboard', label: 'Dashboard', description: 'A big welcome with a dome and your numbers, apps beside recent pages.',
    rows: [[col(100, hero({ art: 'dome', showStats: true }))], [col(66, apps('Your apps', { source: 'apps', style: 'grid', columns: 3 }), apps('Workspace apps', { source: 'tools', style: 'grid', columns: 3 })), col(34, recent)]] },
  { id: 'overview', label: 'Overview', description: 'A banner with floating tiles, a row of number cards, then apps and recent pages.',
    rows: [[col(100, hero({ art: 'tiles', showStats: false, subtitle: 'Your workspace, at a glance.' }))], [col(100, stats('cards'))], [col(50, apps('Your apps', { source: 'apps', style: 'grid', columns: 3 })), col(50, apps('Workspace apps', { source: 'tools', style: 'grid', columns: 3 }))], [col(100, recent)]] },
];
export const HOME_LAYOUT_IDS = HOME_LAYOUTS.map((l) => l.id);
export const DEFAULT_HOME_LAYOUT = 'launcher';
export const homeLayoutCatalog = () => HOME_LAYOUTS.map(({ id, label, description }) => ({ id, label, description }));
