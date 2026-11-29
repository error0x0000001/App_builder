/**
 * The search model, after Odoo's (addons/web/static/src/search/search_model.js): a search is a set of FACETS. Items inside one facet are OR'd, facets are
 * AND'd (`Domain.and(groups.map(g => Domain.or(g.activeItems)))`); group-bys are an ordered list shown as one facet joined with ">"; date fields group by
 * year / quarter / month / week / day. The browser only builds the condition tree — the server compiles and runs it.
 */
export const GRAINS = [['year', 'Year'], ['quarter', 'Quarter'], ['month', 'Month'], ['week', 'Week'], ['day', 'Day']];
const ref = (key) => `this.${key}`;
export const leaf = (key, operator, value) => ({ ref: ref(key), operator, ...(value === undefined ? {} : { value }) });

/** One facet → its tree (OR of its items). */
export const facetTree = (facet) => (facet.items.length === 1 ? facet.items[0].node : { op: 'or', conditions: facet.items.map((i) => i.node) });
/** All facets → one tree (AND), or null. */
export function searchTree(facets) {
  if (!facets.length) return null;
  const trees = facets.map(facetTree);
  return trees.length === 1 ? trees[0] : { op: 'and', conditions: trees };
}
export const andNodes = (...nodes) => { const list = nodes.filter(Boolean); return list.length === 0 ? null : list.length === 1 ? list[0] : { op: 'and', conditions: list }; };

const iso = (d) => d.toISOString().slice(0, 10);
const day = (y, m, d = 1) => new Date(Date.UTC(y, m, d));
/** Odoo's date filter options, as [start, end) ranges. */
export const DATE_PRESETS = [
  ['This month', (n) => [day(n.getUTCFullYear(), n.getUTCMonth()), day(n.getUTCFullYear(), n.getUTCMonth() + 1)]],
  ['Last month', (n) => [day(n.getUTCFullYear(), n.getUTCMonth() - 1), day(n.getUTCFullYear(), n.getUTCMonth())]],
  ['This quarter', (n) => { const q = Math.floor(n.getUTCMonth() / 3) * 3; return [day(n.getUTCFullYear(), q), day(n.getUTCFullYear(), q + 3)]; }],
  ['Last quarter', (n) => { const q = Math.floor(n.getUTCMonth() / 3) * 3; return [day(n.getUTCFullYear(), q - 3), day(n.getUTCFullYear(), q)]; }],
  ['This year', (n) => [day(n.getUTCFullYear(), 0), day(n.getUTCFullYear() + 1, 0)]],
  ['Last year', (n) => [day(n.getUTCFullYear() - 1, 0), day(n.getUTCFullYear(), 0)]],
];
export const dateNode = (key, preset) => { const [a, b] = DATE_PRESETS.find((p) => p[0] === preset)[1](new Date()); return { op: 'and', conditions: [leaf(key, 'gte', iso(a)), leaf(key, 'lt', iso(b))] }; };

/** Which operators make sense for a field (the server refuses the rest). */
export function operatorsFor(field) {
  const t = field.type;
  const both = [['empty', 'is blank'], ['notEmpty', 'is not blank']];
  if (['text', 'email', 'phone'].includes(t)) return [['contains', 'contains'], ['startsWith', 'starts with'], ['endsWith', 'ends with'], ['eq', 'is'], ['ne', 'is not'], ...both];
  if (['number', 'decimal', 'currency', 'percent', 'rating', 'slider'].includes(t)) return [['eq', 'equals'], ['ne', 'does not equal'], ['gt', 'is greater than'], ['gte', 'is at least'], ['lt', 'is less than'], ['lte', 'is at most'], ['between', 'is between'], ...both];
  if (['date', 'date_time'].includes(t)) return [['eq', 'is'], ['gte', 'is on or after'], ['lte', 'is on or before'], ['between', 'is between'], ...both];
  if (field.choices) return [['eq', 'is'], ['ne', 'is not'], ['in', 'is one of'], ['nin', 'is none of'], ...both];
  if (t === 'checkbox') return [['eq', 'is']];
  return both;
}
export const operandsOf = (op) => (['empty', 'notEmpty'].includes(op) ? 0 : op === 'between' ? 2 : 1);
const OPLABEL = { contains: 'contains', startsWith: 'starts with', endsWith: 'ends with', eq: '=', ne: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤', between: 'between', in: 'in', nin: 'not in', empty: 'is blank', notEmpty: 'is not blank' };
export const describe = (field, op, value) => `${field.label} ${OPLABEL[op] ?? op}${operandsOf(op) === 0 ? '' : ` ${Array.isArray(value) ? value.join(op === 'between' ? ' – ' : ', ') : value}`}`;
