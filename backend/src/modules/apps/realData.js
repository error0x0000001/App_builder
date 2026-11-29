import { columnOf, isStored, isUuid, SEARCHED } from '../records/columns.js';
import { andTrees, parseFilter } from '../records/filter.js';

/**
 * What a block shows once its object has a record table: the same shapes the sample data had, read from the real rows through
 * RecordService (tenant, workspace and access scoped; searched, sorted and paged in SQL). Kinds with no real source yet
 * (timeline needs a history table, calendar) return null so the caller keeps the sample and flags it.
 */
/** What the search bar offers for a table: which fields can be searched, filtered, grouped and sorted, with their choices (Odoo's search view, generated from the object). */
const GROUPABLE = new Set(['picklist', 'status_path', 'checkbox', 'lookup', 'master_detail', 'user', 'date', 'date_time']);
const searchMeta = (objectFields) => ({
  fields: objectFields.filter((f) => isStored(f) && !['text[]', 'jsonb'].includes(columnOf(f))).map((f) => ({
    key: f.key, label: f.label, type: f.type, searchable: SEARCHED.has(f.type), groupable: GROUPABLE.has(f.type), dated: ['date', 'date_time'].includes(f.type),
    choices: f.type === 'picklist' ? (f.settings?.values ?? []).filter((v) => v.active !== false).map((v) => ({ value: v.value, label: v.label ?? v.value, color: v.color })) : f.type === 'status_path' ? (f.settings?.stages ?? []).map((v) => ({ value: v.value, label: v.label ?? v.value, color: v.color })) : undefined,
  })),
});
const choicesOf = (f) => (f?.type === 'status_path' ? f.settings?.stages : f?.settings?.values) ?? [];

export async function realBlockData({ records, ctx, block, chosen, objectFields, query, label, relations, linkageOf = null }) {
  const objectId = block.object?.id; const s = block.settings ?? {};
  // the block's own data scope (Odoo's action domain) AND what the person searched / filtered (the facets)
  const filter = andTrees(block.dataScope ?? null, parseFilter(query.filter));
  if (!objectId || !(await records.hasTable(objectId))) return null;

  // The record the page is about. A sample id (or none) means "the newest record", so a page opened in Studio always shows something real.
  const pageRecord = async () => (isUuid(query.recordId) ? query.recordId : records.latestId(ctx, objectId));
  // For a block "related to this record": the record its lookup points at.
  const relatedTo = async () => {
    if (!block.relatedField) return null;
    if (isUuid(query.recordId)) return { fieldKey: block.relatedField, recordId: query.recordId };
    const target = await records.latestOfTarget(ctx, objectId, block.relatedField);
    return target ? { fieldKey: block.relatedField, recordId: target } : { fieldKey: block.relatedField, recordId: '' };
  };

  // Row buttons with linkage rules: the server says, per row, which are hidden or disabled (the browser never evaluates a rule).
  const ruled = (block.actions?.row ?? []).filter((a) => a.linkage?.length && !a.hidden);
  const withState = (rows, items) => (ruled.length && linkageOf ? rows.map((r, i) => { const st = {}; for (const a of ruled) { const x = linkageOf(a, items[i]?.values); if (x.hidden || x.disabled) st[a.id] = x; } return Object.keys(st).length ? { ...r, actionState: st } : r; }) : rows);

  switch (block.kind) {
    case 'table': {
      if (query.groupBy) { // Odoo's web_read_group: groups with counts and sums; a group's rows are a normal call with its condition added to `filter`
        const [groupBy, grain] = query.groupBy.split(':');
        const aggregates = chosen.filter((f) => ['number', 'decimal', 'currency', 'percent'].includes(f.type)).map((f) => ({ fn: 'sum', field: f.key }));
        const r = await records.readGroup(ctx, objectId, { groupBy, grain: grain ?? 'none', aggregates, filter, related: await relatedTo(), limit: 80 });
        return { grouped: true, columns: chosen.map((f) => ({ key: f.key, label: f.label, type: f.type, width: f.widthPx ?? null, fixed: Boolean(f.fixed) })), groups: r.groups, hasMore: r.hasMore, groupField: r.field, grain: r.grain, search: searchMeta(objectFields), sample: false };
      }
      const out = await records.list(ctx, objectId, { q: query.q ?? '', sort: query.sort ?? s.defaultSortField, dir: query.dir ?? s.defaultSortDir ?? 'desc', pageSize: query.pageSize ?? s.pageSize ?? 20, cursor: query.cursor ?? null, count: block.relatedField && !query.cursor ? 'capped' : 'none', related: await relatedTo(), filter });
      return { columns: chosen.map((f) => ({ key: f.key, label: f.label, type: f.type, width: f.widthPx ?? null, fixed: Boolean(f.fixed) })), rows: withState(await records.cells(ctx, out.items, chosen), out.items), total: out.total, totalAtLeast: out.totalAtLeast, hasNext: out.hasNext, nextCursor: out.nextCursor, pageSize: out.pageSize, search: searchMeta(objectFields), sample: false };
    }
    case 'list': {
      const title = objectFields.find((f) => f.key === s.titleField) ?? chosen[0] ?? objectFields[0];
      const shown = [...new Map([title, ...chosen].filter(Boolean).map((f) => [f.key, f])).values()];
      const out = await records.list(ctx, objectId, { q: query.q ?? '', sort: query.sort, dir: query.dir ?? 'desc', pageSize: query.pageSize ?? s.pageSize ?? 12, cursor: query.cursor ?? null, count: 'none', related: await relatedTo(), filter });
      const rows = await records.cells(ctx, out.items, shown);
      const show = (v) => (v && typeof v === 'object' ? (v.label ?? v.name ?? '') : v);
      return { cards: rows.map((r) => ({ id: r.id, title: title ? show(r.cells[title.key]) : r.id, fields: chosen.filter((f) => f.key !== title?.key).map((f) => ({ key: f.key, label: f.label, type: f.type, value: r.cells[f.key] })) })), hasNext: out.hasNext, nextCursor: out.nextCursor, pageSize: out.pageSize, sample: false };
    }
    case 'details': {
      const id = await pageRecord(); if (!id) return { recordId: null, fields: [], empty: true, sample: false };
      const item = await records.get(ctx, objectId, id); const [row] = await records.cells(ctx, [item], chosen);
      return { recordId: id, fields: chosen.map((f) => ({ key: f.key, label: f.label, type: f.type, value: row.cells[f.key] })), sample: false };
    }
    case 'record_header': {
      const id = await pageRecord(); if (!id) return { recordId: null, objectLabel: label ?? 'Record', title: `No ${label?.toLowerCase() ?? 'record'} yet`, subtitle: null, status: null, showCover: s.showCover ?? true, look: s.look ?? 'cover', facts: [], sample: false };
      const item = await records.get(ctx, objectId, id);
      const field = (key) => objectFields.find((f) => f.key === key);
      const [row] = await records.cells(ctx, [item], objectFields);
      const title = field(s.titleField); const sub = field(s.subtitleField); const status = field(s.statusField);
      const show = (v) => (v && typeof v === 'object' ? (v.label ?? v.name ?? '') : v);
      const st = status ? row.cells[status.key] : null;
      return {
        recordId: id, objectLabel: label ?? 'Record', title: title && row.cells[title.key] ? String(show(row.cells[title.key])) : `${label ?? 'Record'}`, subtitle: sub && row.cells[sub.key] ? String(show(row.cells[sub.key])) : null,
        status: st && typeof st === 'object' ? st : null, showCover: s.showCover ?? true, look: s.look ?? 'cover',
        facts: chosen.filter((f) => ![title?.key, sub?.key, status?.key].includes(f.key)).slice(0, s.look === 'highlights' ? 5 : 4).map((f) => ({ key: f.key, label: f.label, type: f.type, value: row.cells[f.key] })), sample: false,
      };
    }
    case 'path': {
      const field = objectFields.find((f) => f.key === s.stageField); const stages = choicesOf(field).map((v) => ({ value: v.value, label: v.label ?? v.value }));
      const id = await pageRecord(); const item = id ? await records.get(ctx, objectId, id) : null;
      const at = item && field ? stages.findIndex((x) => x.value === item.values[field.key]) : -1;
      return { stages, current: at >= 0 ? at : 0, fieldLabel: field?.label ?? null, recordId: id ?? null, sample: false };
    }
    case 'smart_buttons': {
      const id = await pageRecord();
      const list = [];
      for (const r of relations.slice(0, s.maxButtons ?? 6)) list.push({ ...r, count: id ? await records.countRelated(ctx, r.objectId, r.via, id) : 0 });
      return { buttons: list, sample: false };
    }
    case 'stats': {
      const group = objectFields.find((f) => f.key === s.groupField); const rel = await relatedTo();
      const r = await records.groups(ctx, objectId, { groupKey: group?.key ?? null, fn: s.measureFn ?? 'count', measureKey: s.measureField ?? null, related: rel, filter });
      const byValue = new Map(r.groups.map((g) => [g.key, g.value]));
      const cards = (group ? choicesOf(group).map((v) => ({ label: v.label ?? v.value, value: byValue.get(v.value) ?? 0 })) : [{ label: 'Total', value: r.total }]).slice(0, s.cardLimit ?? 4);
      return { cards: cards.map((c) => ({ ...c, delta: 0, spark: [0, 0] })), measure: { fn: s.measureFn ?? 'count', field: s.measureField ?? null }, sample: false };
    }
    case 'chart': {
      const dim = objectFields.find((f) => f.key === s.dimensionField); const rel = await relatedTo();
      const r = await records.groups(ctx, objectId, { groupKey: dim?.key ?? null, grain: s.timeGrain ?? 'none', fn: s.measureFn ?? 'count', measureKey: s.measureField ?? null, related: rel, filter, limit: s.rowLimit ?? 12 });
      const labelOf = (k) => choicesOf(dim).find((v) => v.value === k)?.label ?? (k === '' ? 'All' : k);
      let series = r.groups.map((g) => ({ label: labelOf(g.key), value: g.value }));
      const type = s.chartType ?? 'bar';
      if (type === 'funnel') series.sort((x, y) => y.value - x.value);
      else if (s.sortBy === 'value') series.sort((x, y) => (s.sortDir === 'asc' ? x.value - y.value : y.value - x.value));
      else if (s.sortBy === 'label') series.sort((x, y) => (s.sortDir === 'asc' ? 1 : -1) * x.label.localeCompare(y.label));
      const total = series.reduce((n, x) => n + x.value, 0);
      return { type, series: ['radar', 'funnel', 'treemap'].includes(type) ? series.slice(0, 8) : series, groups: null, total, goal: s.goal ?? 100, spark: series.map((x) => x.value), kpi: { value: total, delta: 0 }, measure: { fn: s.measureFn ?? 'count', field: s.measureField ?? null }, dimension: s.dimensionField ?? null, sample: false };
    }
    case 'kanban': {
      const group = objectFields.find((f) => f.key === s.groupField) ?? objectFields.find((f) => ['picklist', 'status_path'].includes(f.type)); if (!group) return null;
      const titleField = objectFields.find((f) => f.key === s.titleField) ?? objectFields.find((f) => f.type === 'text') ?? objectFields[0];
      const lanes = choicesOf(group); const perColumn = s.perColumn ?? 10;
      const columns = [];
      for (const lane of lanes) {
        const out = await records.list(ctx, objectId, { pageSize: perColumn, dir: 'desc', filter, where: { fieldKey: group.key, equals: lane.value } });
        const rows = await records.cells(ctx, out.items, [...new Set([titleField, ...chosen].filter(Boolean))]);
        const show = (v) => (v && typeof v === 'object' ? (v.label ?? v.name ?? '') : v);
        columns.push({ value: lane.value, label: lane.label ?? lane.value, color: lane.color ?? null, total: out.total, cards: rows.map((r) => ({ id: r.id, title: titleField ? String(show(r.cells[titleField.key]) ?? '') : r.id, fields: chosen.slice(0, 3).filter((f) => f.key !== titleField?.key).map((f) => ({ label: f.label, type: f.type, value: r.cells[f.key] })) })) });
      }
      return { style: s.style ?? 'classic', quickCreate: s.quickCreate ?? true, clickToOpen: s.clickToOpen ?? true, columnWidth: s.columnWidth ?? 280, columns, sample: false };
    }
    default: return null;
  }
}
