/**
 * The home dashboard's starting layout: ordinary blocks in rows and columns, so after the first visit the owner edits it in Studio like any page.
 * (How it is coloured is not decided here: that is the app theme, Customize › Theme presets.) Each column is { width, blocks: [{ kind, settings?, title?, showTitle? }] }.
 */
const col = (width, ...blocks) => ({ width, blocks });
export const HOME_LAYOUT = [
  [col(100, { kind: 'home_hero', showTitle: false, settings: { art: 'dome', showStats: true } })],
  [col(66, { kind: 'home_apps', title: 'Your apps', settings: { source: 'apps', style: 'compact', columns: 2 } }), col(34, { kind: 'home_recent', title: 'Jump back in', settings: { maxItems: 6 } })],
  [col(100, { kind: 'home_apps', title: 'Workspace apps', settings: { source: 'tools', style: 'compact', columns: 3 } })],
];
