import { z } from 'zod';

/**
 * THE registry of page blocks and their buttons. The API validates with it, the repository reads/writes each kind's real settings table from it,
 * and the Studio UI is generated from it (GET /apps/meta). Nothing about a block kind is written down anywhere else.
 * A setting: { key, column, label, kind: int|enum|bool|string|text|fieldKey, default, min?, max?, options? }.
 */
const s = {
  int: (key, column, label, def, min, max) => ({ key, column, label, kind: 'int', default: def, min, max }),
  enum: (key, column, label, options, def) => ({ key, column, label, kind: 'enum', default: def ?? options[0], options: options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)) }),
  bool: (key, column, label, def = false) => ({ key, column, label, kind: 'bool', default: def }),
  string: (key, column, label, def = '', max = 200) => ({ key, column, label, kind: 'string', default: def, max }),
  text: (key, column, label, def = '', max = 20000) => ({ key, column, label, kind: 'text', default: def, max }),
  field: (key, column, label) => ({ key, column, label, kind: 'fieldKey', default: null }),
};

export const ACTION_KINDS = [
  { id: 'add_new', label: 'Add new', icon: 'plus', style: 'primary', openMode: 'drawer', scope: 'block' },
  { id: 'filter', label: 'Filter', icon: 'filter', style: 'default', openMode: 'none', scope: 'block' },
  { id: 'refresh', label: 'Refresh', icon: 'refresh', style: 'default', openMode: 'none', scope: 'block' },
  { id: 'export', label: 'Export', icon: 'download', style: 'default', openMode: 'none', scope: 'block' },
  { id: 'import', label: 'Import', icon: 'upload', style: 'default', openMode: 'modal', scope: 'block' },
  { id: 'print', label: 'Print', icon: 'file-search', style: 'default', openMode: 'none', scope: 'block' },
  { id: 'bulk_edit', label: 'Bulk edit', icon: 'edit', style: 'default', openMode: 'drawer', scope: 'block' },
  { id: 'submit', label: 'Submit', icon: 'check', style: 'primary', openMode: 'none', scope: 'block' },
  { id: 'reset', label: 'Reset', icon: 'restore', style: 'default', openMode: 'none', scope: 'block' },
  { id: 'view', label: 'View', icon: 'eye', style: 'link', openMode: 'drawer', scope: 'row' },
  { id: 'edit', label: 'Edit', icon: 'edit', style: 'link', openMode: 'drawer', scope: 'both' },
  { id: 'duplicate', label: 'Duplicate', icon: 'copy', style: 'link', openMode: 'drawer', scope: 'row' },
  { id: 'delete', label: 'Delete', icon: 'trash', style: 'danger', openMode: 'modal', scope: 'both' },
  { id: 'link', label: 'Link', icon: 'link', style: 'default', openMode: 'none', scope: 'both' },
  { id: 'custom', label: 'Button', icon: 'zap', style: 'default', openMode: 'none', scope: 'both' },
];
export const ACTION_STYLES = ['primary', 'default', 'danger', 'link'];
export const OPEN_MODES = [{ value: 'none', label: 'Do nothing' }, { value: 'drawer', label: 'Drawer' }, { value: 'modal', label: 'Dialog' }, { value: 'page', label: 'Page' }];

const MEASURES = [{ value: 'count', label: 'Count of records' }, { value: 'sum', label: 'Sum' }, { value: 'avg', label: 'Average' }, { value: 'min', label: 'Smallest' }, { value: 'max', label: 'Largest' }];
export const CHART_TYPES = [{ value: 'bar', label: 'Bar' }, { value: 'hbar', label: 'Horizontal bar' }, { value: 'line', label: 'Line' }, { value: 'area', label: 'Area' }, { value: 'pie', label: 'Pie' }, { value: 'donut', label: 'Donut' }, { value: 'radar', label: 'Radar' }, { value: 'funnel', label: 'Funnel' }, { value: 'treemap', label: 'Treemap' }, { value: 'gauge', label: 'Gauge' }, { value: 'progress', label: 'Progress' }, { value: 'kpi', label: 'Number' }, { value: 'spark', label: 'Number with trend' }];
const A = (block = [], row = []) => ({ block, row });

export const BLOCK_KINDS = {
  table: { label: 'Table', scoped: true, icon: 'table', description: 'Rows of an object in a table, with a toolbar and row buttons.', needsObject: true, fields: 'columns', table: 'block_table_settings',
    settings: [s.int('pageSize', 'page_size', 'Rows per page', 20, 5, 200), s.enum('density', 'density', 'Row height', ['compact', 'normal', 'comfortable'], 'normal'), s.bool('rowNumbers', 'row_numbers', 'Show row numbers'), s.bool('stickyHeader', 'sticky_header', 'Keep the header in view', true), s.bool('striped', 'striped', 'Striped rows', true), s.bool('selectable', 'selectable', 'Let people select rows'), s.bool('quickEdit', 'quick_edit', 'Quick edit cells'), s.bool('showTotal', 'show_total', 'Show the record count', true), s.field('defaultSortField', 'default_sort_field', 'Sort by'), s.enum('defaultSortDir', 'default_sort_dir', 'Sort order', [{ value: 'asc', label: 'Ascending' }, { value: 'desc', label: 'Descending' }], 'asc')],
    actions: A(['add_new', 'filter', 'refresh', 'bulk_edit', 'delete', 'export', 'import', 'print', 'link', 'custom'], ['view', 'edit', 'duplicate', 'delete', 'link', 'custom']), defaults: { block: ['add_new', 'filter', 'refresh'], row: ['view', 'edit', 'delete'] }, defaultFields: 6 },
  form: { label: 'Form', icon: 'edit', description: 'Fields of an object to fill in.', needsObject: true, fields: 'fields', table: 'block_form_settings',
    settings: [s.enum('mode', 'mode', 'Creates or edits', [{ value: 'create', label: 'Creates a record' }, { value: 'edit', label: 'Edits a record' }], 'create'), s.enum('layout', 'layout', 'Labels', [{ value: 'vertical', label: 'Above the field' }, { value: 'horizontal', label: 'Beside the field' }], 'vertical'), s.int('columns', 'columns', 'Columns', 1, 1, 3), s.enum('afterSubmit', 'after_submit', 'After saving', [{ value: 'clear', label: 'Clear the form' }, { value: 'keep', label: 'Keep the values' }], 'clear')],
    actions: A(['submit', 'reset', 'custom']), defaults: { block: ['submit', 'reset'], row: [] }, defaultFields: 8 },
  details: { label: 'Details', icon: 'file-search', description: 'One record, shown as label and value pairs.', needsObject: true, fields: 'fields', table: 'block_details_settings',
    settings: [s.enum('layout', 'layout', 'Labels', [{ value: 'horizontal', label: 'Beside the value' }, { value: 'vertical', label: 'Above the value' }], 'horizontal'), s.int('columns', 'columns', 'Columns', 2, 1, 3), s.bool('hideEmpty', 'hide_empty', 'Hide empty fields'), s.enum('style', 'style', 'Look', [{ value: 'cards', label: 'Cards with icons' }, { value: 'plain', label: 'Plain list' }, { value: 'sections', label: 'Sections (Salesforce style)' }], 'cards')],
    actions: A(['edit', 'print', 'delete', 'custom']), defaults: { block: ['edit'], row: [] }, defaultFields: 8 },
  record_header: { label: 'Record header', icon: 'user', description: 'Cover, tile, title, status and key facts of one record — the top of a details page.', needsObject: true, fields: 'fields', table: 'block_header_settings',
    settings: [s.field('titleField', 'title_field', 'Title'), s.field('subtitleField', 'subtitle_field', 'Subtitle'), s.field('statusField', 'status_field', 'Status badge'), s.enum('look', 'look', 'Look', [{ value: 'cover', label: 'Cover and tiles' }, { value: 'highlights', label: 'Highlights panel (compact)' }, { value: 'sheet', label: 'Sheet title (Odoo style)' }], 'cover'), s.bool('showCover', 'show_cover', 'Show the cover', true)],
    actions: A(['edit', 'print', 'delete', 'custom']), defaults: { block: ['edit', 'print'], row: [] }, defaultFields: 7 },
  timeline: { label: 'Activity', icon: 'activity', description: 'Who did what to the record, newest first.', needsObject: true, fields: null, table: 'block_timeline_settings',
    settings: [s.int('maxItems', 'max_items', 'Most events shown', 8, 3, 30)], actions: A(['refresh', 'custom']), defaults: { block: [], row: [] }, defaultFields: 0 },
  path: { label: 'Path', icon: 'chevron-right', description: 'The stages of a record as a row of chevrons, with the current one highlighted.', needsObject: true, fields: null, table: 'block_path_settings',
    settings: [s.field('stageField', 'stage_field', 'Stage field'), s.enum('look', 'look', 'Look', [{ value: 'chevrons', label: 'Chevrons (Salesforce)' }, { value: 'statusbar', label: 'Status bar, buttons first (Odoo)' }], 'chevrons')], actions: A(['custom']), defaults: { block: [], row: [] }, defaultFields: 0 },
  smart_buttons: { label: 'Smart buttons', icon: 'grid', description: 'Odoo-style tiles: a count and a label for each kind of related record; clicking one opens its list.', needsObject: true, fields: null, table: 'block_smart_settings',
    settings: [s.int('maxButtons', 'max_buttons', 'Most buttons', 6, 1, 12), s.enum('style', 'style', 'Look', [{ value: 'tiles', label: 'Tiles (Odoo smart buttons)' }, { value: 'links', label: 'Links (Salesforce quick links)' }], 'tiles')], actions: A([]), defaults: { block: [], row: [] }, defaultFields: 0 },
  buttons: { label: 'Buttons', icon: 'zap', description: 'A row of buttons only — put it anywhere, for example under the header of a record.', needsObject: false, fields: null, table: null, settings: [],
    actions: A(['edit', 'print', 'delete', 'add_new', 'refresh', 'custom']), defaults: { block: ['edit', 'print'], row: [] }, defaultFields: 0 },
  list: { label: 'Card list', scoped: true, icon: 'grid', description: 'Records as cards.', needsObject: true, fields: 'fields', table: 'block_list_settings',
    settings: [s.field('titleField', 'title_field', 'Card title'), s.int('columns', 'columns', 'Cards per row', 3, 1, 4), s.int('pageSize', 'page_size', 'Cards per page', 12, 4, 100)],
    actions: A(['add_new', 'filter', 'refresh', 'export', 'custom'], ['view', 'edit', 'delete', 'custom']), defaults: { block: ['add_new', 'refresh'], row: ['view'] }, defaultFields: 4 },
  chart: { label: 'Chart', scoped: true, icon: 'poll', description: 'Bar, line, area, pie, donut, radar, funnel, treemap, gauge, progress or one big number.', needsObject: true, fields: null, table: 'block_chart_settings',
    settings: [s.enum('chartType', 'chart_type', 'Chart', CHART_TYPES, 'bar'),
      s.enum('measureFn', 'measure_fn', 'Measure', [{ value: 'count', label: 'Count of records' }, { value: 'sum', label: 'Sum' }, { value: 'avg', label: 'Average' }, { value: 'min', label: 'Smallest' }, { value: 'max', label: 'Largest' }], 'count'), s.field('measureField', 'measure_field', 'Measure field'),
      s.field('dimensionField', 'dimension_field', 'Group by'), s.enum('timeGrain', 'time_grain', 'Group dates by', [{ value: 'none', label: 'Exact value' }, { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }], 'none'),
      s.int('rowLimit', 'row_limit', 'Largest number of groups', 12, 1, 100), s.field('seriesField', 'series_field', 'Split into series by'), s.bool('stacked', 'stacked', 'Stacked'), s.enum('sortBy', 'sort_by', 'Sort groups by', [{ value: 'none', label: 'Natural order' }, { value: 'label', label: 'Name' }, { value: 'value', label: 'Value' }], 'none'), s.enum('sortDir', 'sort_dir', 'Sort direction', [{ value: 'desc', label: 'Descending' }, { value: 'asc', label: 'Ascending' }], 'desc'), s.bool('smooth', 'smooth', 'Smooth lines', true), s.enum('legendPosition', 'legend_position', 'Legend', [{ value: 'bottom', label: 'Below' }, { value: 'right', label: 'Beside' }], 'bottom'), s.int('goal', 'goal', 'Goal (gauge and progress)', 100, 1, 1000000000), s.bool('showLegend', 'show_legend', 'Show the legend', true), s.bool('showLabels', 'show_labels', 'Show values on the chart'), s.string('color', 'color', 'Colour', 'brand', 20)],
    actions: A(['refresh', 'custom']), defaults: { block: ['refresh'], row: [] }, defaultFields: 0 },
  stats: { label: 'Stat cards', scoped: true, icon: 'grid', description: 'A row of number cards — one per group, each with a trend.', needsObject: true, fields: null, table: 'block_stats_settings',
    settings: [s.enum('measureFn', 'measure_fn', 'Measure', MEASURES, 'count'), s.field('measureField', 'measure_field', 'Measure field'), s.field('groupField', 'group_field', 'One card per'), s.int('cardLimit', 'card_limit', 'Most cards', 4, 1, 12), s.int('columns', 'columns', 'Cards per row', 4, 1, 6),
      s.enum('style', 'style', 'Look', [{ value: 'tinted', label: 'Tinted' }, { value: 'plain', label: 'Plain' }, { value: 'icon', label: 'With icon' }, { value: 'compact', label: 'Compact (one slim row)' }], 'tinted'), s.bool('showTrend', 'show_trend', 'Show the trend', true)],
    actions: A(['refresh', 'custom']), defaults: { block: ['refresh'], row: [] }, defaultFields: 0 },
  kanban: { label: 'Kanban', scoped: true, icon: 'layers', description: 'Cards in columns by a choice field.', needsObject: true, fields: 'fields', table: 'block_kanban_settings',
    settings: [s.field('groupField', 'group_field', 'Columns by'), s.field('titleField', 'title_field', 'Card title'), s.enum('style', 'style', 'Column style', [{ value: 'classic', label: 'Classic' }, { value: 'filled', label: 'Filled' }], 'classic'), s.bool('quickCreate', 'quick_create', 'Quick create (+ on each column)', true), s.int('perColumn', 'per_column', 'Cards per column', 10, 1, 100), s.int('columnWidth', 'column_width', 'Column width (px)', 280, 200, 480), s.bool('clickToOpen', 'click_to_open', 'Open a card on click', true)],
    actions: A(['add_new', 'filter', 'refresh', 'custom'], ['view', 'edit', 'custom']), defaults: { block: ['add_new', 'refresh'], row: ['view'] }, defaultFields: 3 },
  calendar: { label: 'Calendar', scoped: true, icon: 'calendar', description: 'Records with dates on a calendar.', needsObject: true, fields: null, table: 'block_calendar_settings',
    settings: [s.field('titleField', 'title_field', 'Event title'), s.field('startField', 'start_field', 'Starts'), s.field('endField', 'end_field', 'Ends'), s.enum('defaultView', 'default_view', 'Opens in', [{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }], 'month'), s.field('colorField', 'color_field', 'Colour by'), s.enum('weekStart', 'week_start', 'Week starts on', [{ value: 'monday', label: 'Monday' }, { value: 'sunday', label: 'Sunday' }], 'monday'), s.bool('showWeekends', 'show_weekends', 'Show weekends', true)],
    actions: A(['add_new', 'refresh', 'custom']), defaults: { block: ['add_new', 'refresh'], row: [] }, defaultFields: 0 },
  markdown: { label: 'Text', icon: 'type', description: 'Headings, paragraphs and lists written in Markdown.', needsObject: false, fields: null, table: 'block_markdown_content',
    settings: [s.text('content', 'content', 'Content', '## Welcome\n\nWrite **anything** here.')], actions: A(['custom']), defaults: { block: [], row: [] }, defaultFields: 0 },
  iframe: { label: 'Embed', icon: 'external', description: 'Another web page inside this one.', needsObject: false, fields: null, table: 'block_iframe_settings',
    settings: [s.enum('mode', 'mode', 'Shows', [{ value: 'url', label: 'A web address' }, { value: 'html', label: 'Your own HTML' }], 'url'), s.string('url', 'url', 'Address', '', 500), s.text('html', 'html', 'HTML', '', 20000), s.bool('allowFullscreen', 'allow_fullscreen', 'Allow full screen')], actions: A(['custom']), defaults: { block: [], row: [] }, defaultFields: 0 },
  // The home dashboard's own blocks. They show the signed-in person's apps, tools and recent pages (not records), so they need no object.
  home_hero: { label: 'Home hero', icon: 'home', home: true, description: 'Big welcome heading with your numbers and a search / new app button.', needsObject: false, fields: null, table: 'block_home_hero_settings',
    settings: [s.enum('eyebrow', 'eyebrow', 'Above the heading', [{ value: 'organisation', label: 'Organisation name' }, { value: 'none', label: 'Nothing' }], 'organisation'), s.string('title', 'title', 'Heading ({firstName} = first name)', 'Welcome back, {firstName}', 120), s.string('subtitle', 'subtitle', 'Line under it', '', 300),
      s.enum('art', 'art', 'Picture', [{ value: 'dome', label: 'Dome with a number' }, { value: 'tiles', label: 'Fan of app tiles' }, { value: 'none', label: 'None' }], 'dome'), s.bool('showStats', 'show_stats', 'Show your numbers', true), s.bool('showNewApp', 'show_new_app', 'New app button (admins)', true)],
    actions: A([]), defaults: { block: [], row: [] }, defaultFields: 0 },
  home_apps: { label: 'Apps', icon: 'grid', home: true, description: 'Tiles that open your apps and the built-in tools.', needsObject: false, fields: null, table: 'block_home_apps_settings',
    settings: [s.enum('source', 'source', 'Shows', [{ value: 'apps', label: 'Your apps' }, { value: 'tools', label: 'Built-in tools' }, { value: 'both', label: 'Both' }], 'apps'), s.enum('style', 'style', 'Look', [{ value: 'grid', label: 'Clean grid (icon above name)' }, { value: 'tiles', label: 'Tiles with a line of text' }, { value: 'compact', label: 'Compact rows' }, { value: 'pills', label: 'Pills' }], 'grid'), s.int('columns', 'columns', 'Per row', 3, 1, 6)],
    actions: A([]), defaults: { block: [], row: [] }, defaultFields: 0 },
  home_recent: { label: 'Jump back in', icon: 'clock', home: true, description: 'The pages you opened last.', needsObject: false, fields: null, table: 'block_home_recent_settings',
    settings: [s.int('maxItems', 'max_items', 'Most pages shown', 6, 1, 12)], actions: A([]), defaults: { block: [], row: [] }, defaultFields: 0 },
  home_stats: { label: 'Your numbers', icon: 'poll', home: true, description: 'Apps, workspaces, tools and your role at a glance.', needsObject: false, fields: null, table: 'block_home_stats_settings',
    settings: [s.enum('style', 'style', 'Look', [{ value: 'cards', label: 'Cards' }, { value: 'metrics', label: 'Big numbers' }, { value: 'capsules', label: 'Capsules' }], 'cards')], actions: A([]), defaults: { block: [], row: [] }, defaultFields: 0 },
  filter: { label: 'Filter form', icon: 'filter', description: 'Fields people use to narrow the other blocks.', needsObject: true, fields: 'fields', table: null, settings: [],
    actions: A(['submit', 'reset', 'custom']), defaults: { block: ['submit', 'reset'], row: [] }, defaultFields: 4 },
};
export const BLOCK_KIND_IDS = Object.keys(BLOCK_KINDS);
export const settingsOf = (kind) => BLOCK_KINDS[kind]?.settings ?? [];

function zodFor(d) {
  let z0;
  switch (d.kind) {
    case 'int': z0 = z.number().int().min(d.min ?? -1e9).max(d.max ?? 1e9); break;
    case 'bool': z0 = z.boolean(); break;
    case 'enum': z0 = z.enum(d.options.map((o) => o.value)); break;
    case 'string': z0 = z.string().trim().max(d.max ?? 200); break;
    case 'text': z0 = z.string().max(d.max ?? 20000); break;
    case 'fieldKey': z0 = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,40}$/).nullable(); break;
    default: z0 = z.any();
  }
  return z0.optional();
}
/** Validates a block's settings against its kind (unknown keys rejected). Returns { settings } or { issues }. */
export function parseBlockSettings(kind, raw) {
  const k = BLOCK_KINDS[kind];
  if (!k) return { issues: [{ path: 'kind', message: 'Unknown block kind' }] };
  const r = z.object(Object.fromEntries(k.settings.map((d) => [d.key, zodFor(d)]))).strict().safeParse(raw ?? {});
  if (!r.success) return { issues: r.error.issues.map((i) => ({ path: ['settings', ...i.path].join('.'), message: i.message })) };
  const out = Object.fromEntries(Object.entries(r.data).filter(([, v]) => v !== undefined));
  if (kind === 'iframe' && out.mode === 'html' && !out.html && out.html !== undefined) return { issues: [{ path: 'settings.html', message: 'Write some HTML' }] };
  if (kind === 'iframe' && out.url && !/^https?:\/\//i.test(out.url)) return { issues: [{ path: 'settings.url', message: 'Use an address starting with http:// or https://' }] };
  return { settings: out };
}
export const defaultSettings = (kind) => Object.fromEntries(settingsOf(kind).map((d) => [d.key, d.default]));

export const blockKindCatalog = () => BLOCK_KIND_IDS.map((id) => { const { label, icon, description, needsObject, fields, settings, actions, defaults, scoped = false, home = false } = BLOCK_KINDS[id]; return { id, label, icon, description, needsObject, fields, scoped, home, settings, actions, defaults }; });
