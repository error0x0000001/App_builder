/**
 * Sample data for blocks while record tables don't exist. Deterministic (seeded by the block id), shaped exactly like the real thing,
 * and sorted / searched / paged here on the server — so the screens behave the way they will with real records. Always flagged `sample: true`.
 */
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const rng = (seed) => { let x = seed || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return (x >>> 0) / 4294967296; }; };
const NAMES = ['Priya Sharma', 'Marcus Chen', 'Elena Rossi', 'Tomás Alvarez', 'Aisha Khan', 'Noah Fischer', 'Mei Tanaka', 'Oliver Grant'];
const COMPANIES = ['Northwind Traders', 'Acme Corp', 'Globex', 'Initech', 'Umbrella Labs', 'Stark Supply', 'Wayne Freight', 'Hooli'];
const pad = (n, w = 2) => String(n).padStart(w, '0');
const day = (offset, at = new Date()) => { const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + offset)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

/** One sample cell for a field. Choices carry their label and colour; everything else is a plain value. */
export function sampleValue(field, i, r) {
  const s = field.settings ?? {};
  const choice = (list) => { const o = list[Math.floor(r() * list.length)] ?? { value: '', label: '' }; return { value: o.value, label: o.label ?? o.value, color: o.color }; };
  switch (field.type) {
    case 'text': case 'barcode': return /name|title|company|account|customer/i.test(field.key + field.label) ? COMPANIES[(i + Math.floor(r() * 3)) % COMPANIES.length] : `${field.label} ${i + 1}`;
    case 'long_text': case 'rich_text': case 'html': return `Sample ${field.label.toLowerCase()} for row ${i + 1}.`;
    case 'email': return `${NAMES[i % NAMES.length].split(' ')[0].toLowerCase()}${i + 1}@example.com`;
    case 'phone': return `+1 555 01${pad(10 + i)}`;
    case 'url': return `https://example.com/${i + 1}`;
    case 'number': return Math.floor(r() * 500) + 1;
    case 'decimal': case 'slider': return (r() * 1000).toFixed(2);
    case 'currency': return `${s.currencyCode ?? 'USD'} ${(r() * 5000).toFixed(2)}`;
    case 'percent': return `${(r() * 100).toFixed(1)}%`;
    case 'rating': return 1 + Math.floor(r() * 5);
    case 'checkbox': return r() > 0.4;
    case 'date': return day(Math.floor(r() * 60) - 30);
    case 'date_time': return `${day(Math.floor(r() * 60) - 30)}T${pad(8 + Math.floor(r() * 9))}:${pad(Math.floor(r() * 4) * 15)}:00`;
    case 'time': return `${pad(8 + Math.floor(r() * 9))}:${pad(Math.floor(r() * 4) * 15)}`;
    case 'duration': return `${1 + Math.floor(r() * 8)} ${s.unit ?? 'hours'}`;
    case 'picklist': return choice((s.values ?? []).filter((v) => v.active !== false));
    case 'status_path': return choice(s.stages ?? []);
    case 'multi_picklist': return (s.values ?? []).slice(0, 2).map((v) => v.label).join(', ');
    case 'tags': return (s.allowed?.length ? s.allowed : ['new', 'priority']).slice(0, 2).join(', ');
    case 'user': return { name: NAMES[(i + Math.floor(r() * 3)) % NAMES.length] };
    case 'lookup': case 'master_detail': case 'many_to_many': case 'polymorphic': return COMPANIES[(i + Math.floor(r() * 4)) % COMPANIES.length];
    case 'colour': return ['#7f56d9', '#1570ef', '#12b76a', '#f79009', '#f04438'][i % 5];
    case 'ip_address': return `10.0.${i % 255}.${10 + i}`;
    case 'location': return `${(37 + r()).toFixed(3)}, ${(-122 + r()).toFixed(3)}`;
    case 'address': return `${10 + i} Sample Street, Springfield`;
    case 'file': case 'photo': case 'signature': return `document-${i + 1}.pdf`;
    case 'auto_number': return (s.format ?? 'N-{0000}').replace(/\{(0+)\}/g, (_, z) => pad((s.start ?? 1) + i, z.length)).replace(/\{YYYY\}/g, String(new Date().getUTCFullYear()));
    case 'formula': case 'rollup': return (r() * 100).toFixed(2);
    case 'password': return '••••••••';
    default: return `${field.label} ${i + 1}`;
  }
}
const comparable = (v) => (v && typeof v === 'object' ? (v.label ?? v.name ?? '') : v);
const searchable = (v) => String(comparable(v) ?? '').toLowerCase();

/** Sample records are keyed by object and row number, and every field draws from its own stream — so the table row you click and the details popup it opens agree. */
export const saltOf = (recordId) => (recordId ? hash(recordId).toString(36) : null);
const recordIdOf = (block, i) => `${String(block.objectId ?? block.id).slice(0, 8)}-${block.salt ? `${block.salt}x` : ''}${i + 1}`;
const cellOf = (block, f, i, salt = block.salt) => sampleValue(f, i, rng(hash(block.objectId ?? block.id) + i * 7919 + hash(f.key) + (salt ? hash(salt) : 0)));
/** `<object>-<n>` or, for rows related to another record, `<object>-<salt>x<n>`. */
const parseRecord = (recordId) => { const m = String(recordId ?? '').split('-').pop().match(/^(?:([0-9a-z]+)x)?(\d+)$/); return { i: m ? Math.max(0, Number(m[2]) - 1) : 0, salt: m?.[1] ?? null }; };
export function sampleTable({ block, fields, query }) {
  const cols = fields.length ? fields : [];
  const total = block.salt ? 3 + (hash(block.salt) % 9) : 137; // rows related to one record are few
  let rows = Array.from({ length: total }, (_, i) => ({ id: recordIdOf(block, i), cells: Object.fromEntries(cols.map((f) => [f.key, cellOf(block, f, i)])) }));
  if (query.q) rows = rows.filter((row) => Object.values(row.cells).some((v) => searchable(v).includes(query.q.toLowerCase())));
  const sortKey = query.sort ?? block.settings?.defaultSortField; const dir = (query.dir ?? block.settings?.defaultSortDir ?? 'asc') === 'desc' ? -1 : 1;
  if (sortKey && cols.some((f) => f.key === sortKey)) rows.sort((a, b) => { const x = comparable(a.cells[sortKey]); const y = comparable(b.cells[sortKey]); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * dir; });
  const pageSize = query.pageSize ?? block.settings?.pageSize ?? 20; const page = Math.max(1, query.page ?? 1);
  return { columns: cols.map((f) => ({ key: f.key, label: f.label, type: f.type, width: f.widthPx ?? null, fixed: Boolean(f.fixed) })), rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, sample: true };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function labelsFor(s, dim) {
  let labels;
  if (dim?.type === 'picklist') labels = (dim.settings?.values ?? []).map((v) => v.label);
  else if (dim?.type === 'status_path') labels = (dim.settings?.stages ?? []).map((v) => v.label);
  else if ((dim && ['date', 'date_time'].includes(dim.type)) || (s.timeGrain && s.timeGrain !== 'none')) { const n = Math.min(s.rowLimit ?? 12, s.timeGrain === 'day' ? 14 : 12); labels = Array.from({ length: n }, (_, i) => (s.timeGrain === 'year' ? String(2026 - n + 1 + i) : s.timeGrain === 'day' ? day(i - n + 1) : `${MONTHS[i % 12]}${s.timeGrain === 'week' ? ` W${i + 1}` : ''}`)); }
  else labels = ['Group A', 'Group B', 'Group C', 'Group D', 'Group E'];
  return labels;
}

export function sampleChart({ block, objectFields }) {
  const s = block.settings ?? {}; const r = rng(hash(block.id) + (block.salt ? hash(block.salt) : 0));
  const dim = objectFields.find((f) => f.key === s.dimensionField);
  const type = s.chartType ?? 'bar';
  let labels = labelsFor(s, dim).slice(0, s.rowLimit ?? 12);
  const scale = s.measureFn === 'count' || !s.measureFn ? 60 : 5000;
  let series = labels.map((label) => ({ label, value: Math.round(r() * scale + scale * 0.2) }));
  // Funnels are always descending; otherwise sort as asked.
  if (type === 'funnel') series.sort((x, y) => y.value - x.value);
  else if (s.sortBy === 'value') series.sort((x, y) => (s.sortDir === 'asc' ? x.value - y.value : y.value - x.value));
  else if (s.sortBy === 'label') series.sort((x, y) => (s.sortDir === 'asc' ? 1 : -1) * x.label.localeCompare(y.label));
  labels = series.map((x) => x.label);
  // A second dimension splits every bar / point into series (stacked or grouped on the screen).
  const split = objectFields.find((f) => f.key === s.seriesField);
  let groups = null;
  if (split && ['bar', 'hbar', 'line', 'area'].includes(type)) {
    const names = (split.type === 'picklist' ? (split.settings?.values ?? []).map((v) => v.label) : split.type === 'status_path' ? (split.settings?.stages ?? []).map((v) => v.label) : ['Series A', 'Series B', 'Series C']).slice(0, 5);
    groups = names.map((name) => ({ label: name, values: labels.map(() => Math.round(r() * scale * 0.5 + scale * 0.05)) }));
    series = labels.map((label, i) => ({ label, value: groups.reduce((n, g) => n + g.values[i], 0) }));
  }
  const total = series.reduce((n, x) => n + x.value, 0);
  const goal = s.goal ?? 100;
  const dimensions = ['radar', 'funnel', 'treemap'].includes(type) ? series.slice(0, 8) : series;
  return { type, series: dimensions, groups, total, goal, spark: Array.from({ length: 14 }, () => Math.round(r() * scale + scale * 0.3)), kpi: { value: total, delta: Math.round((r() - 0.3) * 20) }, measure: { fn: s.measureFn ?? 'count', field: s.measureField ?? null }, dimension: s.dimensionField ?? null, sample: true };
}

/** One card per group of a choice field (or one total card): value, trend and a sparkline. */
export function sampleStats({ block, objectFields }) {
  const s = block.settings ?? {}; const r = rng(hash(block.id) + (block.salt ? hash(block.salt) : 0));
  const group = objectFields.find((f) => f.key === s.groupField);
  const names = group ? (group.type === 'status_path' ? group.settings?.stages : group.settings?.values ?? []).map((v) => v.label) : [];
  const scale = (!s.measureFn || s.measureFn === 'count' ? 80 : 6000) / (block.salt ? 8 : 1);
  const cards = (names.length ? names : ['Total']).slice(0, s.cardLimit ?? 4).map((label) => ({ label, value: Math.round(r() * scale + scale * 0.2), delta: Math.round((r() - 0.3) * 24), spark: Array.from({ length: 10 }, () => Math.round(r() * 50 + 10)) }));
  return { cards, measure: { fn: s.measureFn ?? 'count', field: s.measureField ?? null }, sample: true };
}

export function sampleKanban({ block, objectFields, fields }) {
  const s = block.settings ?? {}; const group = objectFields.find((f) => f.key === s.groupField) ?? objectFields.find((f) => ['picklist', 'status_path'].includes(f.type));
  const values = group ? (group.type === 'status_path' ? group.settings?.stages : group.settings?.values) ?? [] : [];
  const lanes = values.length ? values : [{ value: 'todo', label: 'To do' }, { value: 'doing', label: 'In progress' }, { value: 'done', label: 'Done' }];
  const titleField = objectFields.find((f) => f.key === s.titleField) ?? objectFields.find((f) => f.type === 'text') ?? objectFields[0];
  const r = rng(hash(block.id));
  return { style: s.style ?? 'classic', quickCreate: s.quickCreate ?? true, clickToOpen: s.clickToOpen ?? true, columnWidth: s.columnWidth ?? 280, columns: lanes.map((lane, li) => ({ value: lane.value, label: lane.label ?? lane.value, color: lane.color ?? null, cards: Array.from({ length: Math.min(s.perColumn ?? 10, 2 + ((li + 1) % 3)) }, (_, i) => ({ id: `${lane.value}-${i}`, title: titleField ? String(comparable(sampleValue(titleField, li * 5 + i, r))) : `Card ${i + 1}`, fields: fields.slice(0, 3).filter((f) => f.key !== titleField?.key).map((f) => ({ label: f.label, type: f.type, value: sampleValue(f, i, r) })) })) })), sample: true };
}

export function sampleCalendar({ block, objectFields, now = new Date() }) {
  const s = block.settings ?? {}; const r = rng(hash(block.id));
  const title = objectFields.find((f) => f.key === s.titleField) ?? objectFields.find((f) => f.type === 'text');
  const month = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}`;
  const daysIn = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const events = Array.from({ length: 9 }, (_, i) => { const d = 1 + Math.floor(r() * daysIn); const len = Math.floor(r() * 3); return { id: `e${i}`, title: title ? String(comparable(sampleValue(title, i, r))) : `Event ${i + 1}`, start: `${month}-${pad(d)}`, end: `${month}-${pad(Math.min(daysIn, d + len))}` }; });
  const palette = ['brand', 'blue', 'green', 'amber', 'pink', 'purple', 'teal'];
  return { month, today: now.toISOString().slice(0, 10), view: s.defaultView ?? 'month', weekStart: s.weekStart ?? 'monday', showWeekends: s.showWeekends ?? true, events: events.map((e, i) => ({ ...e, color: s.colorField ? palette[i % palette.length] : 'brand' })), sample: true };
}

export function sampleRecordFields({ block, fields, recordId }) {
  const { i, salt } = parseRecord(recordId);
  return { recordId: recordId ?? recordIdOf(block, 0), fields: fields.map((f) => ({ key: f.key, label: f.label, type: f.type, value: cellOf(block, f, i, salt) })), sample: true };
}

export function sampleCards({ block, fields, objectFields, query }) {
  const s = block.settings ?? {}; const title = objectFields.find((f) => f.key === s.titleField) ?? fields[0] ?? objectFields[0];
  const table = sampleTable({ block: { ...block, settings: { pageSize: s.pageSize ?? 12 } }, fields: [...new Map([title, ...fields].filter(Boolean).map((f) => [f.key, f])).values()], query });
  return { cards: table.rows.map((row) => ({ id: row.id, title: title ? comparable(row.cells[title.key]) : row.id, fields: fields.filter((f) => f.key !== title?.key).map((f) => ({ key: f.key, label: f.label, type: f.type, value: row.cells[f.key] })) })), total: table.total, page: table.page, pageSize: table.pageSize, sample: true };
}


/** The header of one record: title, subtitle, status and a few key facts, from the same sample record the details show. */
export function sampleHeader({ block, objectFields, fields, recordId, label }) {
  const s = block.settings ?? {}; const { i, salt } = parseRecord(recordId);
  const field = (key) => objectFields.find((f) => f.key === key);
  const val = (f) => (f ? cellOf(block, f, i, salt) : null);
  const title = field(s.titleField); const sub = field(s.subtitleField); const status = field(s.statusField);
  const t = val(title); const st = val(status);
  return {
    recordId: recordId ?? recordIdOf(block, 0), objectLabel: label ?? 'Record',
    title: t ? String(comparable(t)) : `${label ?? 'Record'} ${i + 1}`, subtitle: sub ? String(comparable(val(sub))) : null,
    status: st && typeof st === 'object' ? st : null, showCover: s.showCover ?? true, look: s.look ?? 'cover',
    facts: fields.filter((f) => ![title?.key, sub?.key, status?.key].includes(f.key)).slice(0, s.look === 'highlights' ? 5 : 4).map((f) => ({ key: f.key, label: f.label, type: f.type, value: cellOf(block, f, i, salt) })), sample: true,
  };
}

/** One tile per kind of related record, with how many the sample record has. */
export function sampleSmartButtons({ block, relations, recordId }) {
  const s = block.settings ?? {}; const { i, salt } = parseRecord(recordId);
  return { buttons: relations.slice(0, s.maxButtons ?? 6).map((r) => { const g = rng(hash(`${r.objectId}:${i}:${salt ?? ''}`)); return { ...r, count: 1 + Math.floor(g() * 14) }; }), sample: true };
}

/** The stages of a record's stage field and where the sample record is. */
export function samplePath({ block, objectFields, recordId }) {
  const s = block.settings ?? {}; const { i, salt } = parseRecord(recordId);
  const field = objectFields.find((f) => f.key === s.stageField);
  const stages = (field?.settings?.values ?? []).map((v) => ({ value: v.value, label: v.label ?? v.value }));
  const cell = field ? cellOf(block, field, i, salt) : null; const label = cell && typeof cell === 'object' ? cell.label : null;
  const found = stages.findIndex((x) => x.label === label || x.value === label);
  return { stages, current: found >= 0 ? found : 0, fieldLabel: field?.label ?? null, sample: true };
}

/** A feed of what happened to a record (who, what, when), deterministic per record. */
export function sampleTimeline({ block, recordId }) {
  const s = block.settings ?? {}; const { i, salt } = parseRecord(recordId); const r = rng(hash(block.objectId ?? block.id) + i * 31 + (salt ? hash(salt) : 0));
  const kinds = [
    { kind: 'edit', text: 'Changed the weight', detail: null }, { kind: 'status', text: 'Moved the stage to', detail: ['Sent', 'Delivered', 'Draft'] },
    { kind: 'comment', text: 'Left a comment', detail: ['Customer asked to reschedule.', 'Picked up from the depot.', 'Waiting for the customs paperwork.'] },
    { kind: 'file', text: 'Added a file', detail: ['Delivery note.pdf', 'Photo.jpg', 'Invoice.pdf'] }, { kind: 'edit', text: 'Updated the customer email', detail: null },
  ];
  const events = Array.from({ length: s.maxItems ?? 8 }, (_, n) => {
    const k = kinds[Math.floor(r() * kinds.length)];
    const detail = Array.isArray(k.detail) ? k.detail[Math.floor(r() * k.detail.length)] : k.detail;
    return { id: `ev-${i}-${n}`, who: NAMES[Math.floor(r() * NAMES.length)], kind: k.kind, text: k.text, detail, minutesAgo: 3 + n * 70 + Math.floor(r() * 50) };
  });
  events[events.length - 1] = { ...events[events.length - 1], who: NAMES[0], kind: 'created', text: 'Created the record', detail: null };
  return { events, sample: true };
}
