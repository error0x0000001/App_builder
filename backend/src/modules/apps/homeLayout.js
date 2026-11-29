/**
 * The home page's starting layout: a greeting banner, ONE Apps card (custom apps and built-in tools together, as a single grid) and the pages opened last.
 * Ordinary blocks in rows and columns, so after the first visit the owner edits it in Studio like any page; its colours come from the theme and the navigation colour.
 */
const col = (width, ...blocks) => ({ width, blocks });
export const HOME_LAYOUT = [
  [col(100, { kind: 'home_hero', showTitle: false })],
  [col(100, { kind: 'home_apps', title: 'Apps' })],
  [col(100, { kind: 'home_recent', title: 'Recent pages' })],
];
