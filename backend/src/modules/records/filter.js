import { sql } from 'drizzle-orm';
import { ValidationError } from '../../shared/errors.js';
import { boundedCondition } from '../objects/engine/conditions.js';
import { colOf, columnOf, toDb } from './columns.js';

/**
 * A condition tree (the app's one filter format: `{ ref: 'this.stage', operator: 'eq', value }`, `{ op: 'and' | 'or', conditions }`, `{ op: 'not', condition }`)
 * compiled to SQL over a record table — what Odoo's `Domain` → `_where_calc` does. Odoo's rules, read in `odoo/orm/domains.py` and the search model:
 *  · a search is the AND of its facets, and the items inside one facet are OR'd (`Domain.and(groups.map(Domain.or(items)))`);
 *  · `!=` / `not in` also match records where the field is empty (Odoo's `NEGATIVE_CONDITION_OPERATORS` keep NULLs);
 *  · every value is bound as a parameter and cast to the column's type; field names come from the object's definitions, never from the request.
 */
const ident = (name) => sql.raw(`"${name}"`);
const COMPARABLE = new Set(['numeric', 'bigint', 'smallint', 'date', 'timestamptz', 'time', 'text', 'boolean', 'uuid']);
const ARRAYS = new Set(['text[]']);
const esc = (v) => String(v).replace(/[\\%_]/g, '\\$&');

/** Binds one already-converted value with the column's type. */
export function bindValue(field, v) {
  const t = columnOf(field);
  if (v === null || v === undefined) return sql`null`;
  if (t === 'text[]') return sql`${sql.raw(`array[${v.map((x) => `'${String(x).replace(/'/g, "''")}'`).join(',')}]`)}::text[]`;
  if (t === 'jsonb') return sql`${v}::jsonb`;
  return sql`${v}::${sql.raw(t)}`;
}

/** `and` of trees, dropping empty ones (`null` when nothing is left). */
export function andTrees(...trees) {
  const list = trees.filter(Boolean);
  if (!list.length) return null;
  return list.length === 1 ? list[0] : { op: 'and', conditions: list };
}

export function compileFilter(node, stored, who = {}) {
  if (!node) return null;
  const bad = (field, message) => { throw new ValidationError({ [field]: message }); };
  const resolve = (leaf) => {
    if (leaf.valueRef === undefined) return leaf.value;
    if (leaf.valueRef === 'user.id') return who.userId;
    if (leaf.valueRef === 'user.workspaceId') return who.workspaceId;
    if (leaf.valueRef === 'today') return new Date().toISOString().slice(0, 10);
    if (leaf.valueRef === 'now') return new Date().toISOString();
    return bad('filter', `${leaf.valueRef} can’t be used in a list filter`);
  };
  const leaf = (n) => {
    const m = /^this\.([A-Za-z][A-Za-z0-9_]{0,40})$/.exec(n.ref);
    if (!m) return bad('filter', `${n.ref} isn’t a field of this object`);
    const f = stored.find((x) => x.key === m[1]);
    if (!f) return bad('filter', `Unknown field ${m[1]}`);
    const c = ident(colOf(f.id)); const t = columnOf(f); const arr = ARRAYS.has(t); const textual = t === 'text';
    const one = (v) => { try { return bindValue(f, toDb(f, v)); } catch (e) { return bad(f.key, e.message); } };
    const list = (v) => { const items = Array.isArray(v) ? v : [v]; if (!items.length) return bad(f.key, 'Choose at least one value'); return items; };
    const v = resolve(n);
    const op = n.operator;
    switch (op) {
      case 'eq': if (v === null || v === undefined || v === '') return arr ? sql`(${c} is null or cardinality(${c}) = 0)` : sql`${c} is null`; return arr ? sql`${one(v)}::text = any(${c})` : sql`${c} = ${one(v)}`;
      case 'ne': if (v === null || v === undefined || v === '') return arr ? sql`(${c} is not null and cardinality(${c}) > 0)` : sql`${c} is not null`; return arr ? sql`not coalesce(${one(v)}::text = any(${c}), false)` : sql`(${c} is null or ${c} <> ${one(v)})`;
      case 'gt': case 'gte': case 'lt': case 'lte': {
        if (!COMPARABLE.has(t)) return bad(f.key, 'This field can’t be compared');
        return sql`${c} ${sql.raw({ gt: '>', gte: '>=', lt: '<', lte: '<=' }[op])} ${one(v)}`;
      }
      case 'between': { if (!Array.isArray(v) || v.length !== 2 || !COMPARABLE.has(t)) return bad(f.key, 'Give a start and an end'); return sql`${c} between ${one(v[0])} and ${one(v[1])}`; }
      case 'in': { const items = list(v); return arr ? sql`${c} && ${bindValue(f, toDb(f, items))}` : sql`${c} in (${sql.join(items.map(one), sql`, `)})`; }
      case 'nin': { const items = list(v); return arr ? sql`not coalesce(${c} && ${bindValue(f, toDb(f, items))}, false)` : sql`(${c} is null or ${c} not in (${sql.join(items.map(one), sql`, `)}))`; }
      case 'contains': case 'startsWith': case 'endsWith': {
        if (!textual && !arr) return bad(f.key, 'Only text can be searched this way');
        const s = esc(v ?? ''); const pattern = op === 'contains' ? `%${s}%` : op === 'startsWith' ? `${s}%` : `%${s}`;
        return arr ? sql`array_to_string(${c}, ' ') ilike ${pattern} escape '\\'` : sql`${c} ilike ${pattern} escape '\\'`;
      }
      case 'empty': return arr ? sql`(${c} is null or cardinality(${c}) = 0)` : textual ? sql`(${c} is null or ${c} = '')` : sql`${c} is null`;
      case 'notEmpty': return arr ? sql`(${c} is not null and cardinality(${c}) > 0)` : textual ? sql`(${c} is not null and ${c} <> '')` : sql`${c} is not null`;
      default: return bad('filter', `${op} can’t be used in a list filter`);
    }
  };
  const walk = (n) => {
    if (n.op === 'and') return sql`(${sql.join(n.conditions.map(walk), sql` and `)})`;
    if (n.op === 'or') return sql`(${sql.join(n.conditions.map(walk), sql` or `)})`;
    if (n.op === 'not') return sql`(not coalesce(${walk(n.condition)}, false))`;
    return leaf(n);
  };
  return walk(node);
}

/** A filter arriving as a JSON string (query parameter): parsed and checked against the one condition schema. */
export function parseFilter(text) {
  if (text === undefined || text === null || text === '') return null;
  let raw; try { raw = JSON.parse(text); } catch { throw new ValidationError({ filter: 'The filter isn’t valid JSON' }); }
  const r = boundedCondition.safeParse(raw);
  if (!r.success) throw new ValidationError({ filter: r.error.issues[0]?.message ?? 'The filter isn’t valid' });
  return r.data;
}
