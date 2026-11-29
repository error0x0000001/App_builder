/**
 * How a field is stored in its object's record table. One real table per object (`rec_<object id>`), one typed column per stored field
 * (`f_<field id>`) — names come from ids, never from labels, so renaming anything never touches the table.
 * Types that need their own tables (files, line items, checklists, tags rows, many-to-many, polymorphic, encrypted) are not stored yet:
 * `columnOf` returns null and the field is reported as `stored: false`.
 */
const TEXT = 'text'; const NUM = 'numeric';
const COLUMN_TYPES = {
  text: TEXT, long_text: TEXT, rich_text: TEXT, html: TEXT, email: TEXT, phone: TEXT, url: TEXT, barcode: TEXT, colour: TEXT, ip_address: TEXT, duration: TEXT,
  number: 'bigint', decimal: NUM, currency: NUM, percent: NUM, slider: NUM, rating: 'smallint',
  checkbox: 'boolean', date: 'date', date_time: 'timestamptz', time: 'time',
  picklist: TEXT, status_path: TEXT, multi_picklist: 'text[]', tags: 'text[]',
  lookup: 'uuid', master_detail: 'uuid', user: 'uuid',
  address: 'jsonb', location: 'jsonb',
  auto_number: TEXT, // the formatted number the record was given
};
export const columnOf = (field) => COLUMN_TYPES[field.type] ?? null;
export const isStored = (field) => columnOf(field) !== null;

const hex = (id) => String(id).replace(/-/g, '');
export const tableOf = (objectId) => `rec_${hex(objectId)}`;
export const colOf = (fieldId) => `f_${hex(fieldId)}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID.test(v);
const blank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

/** The value to bind for a column; throws `{ message }` for something the column can't hold. */
export function toDb(field, value) {
  if (blank(value)) return null;
  const type = columnOf(field);
  const bad = (m) => { throw Object.assign(new Error(m), { field: field.key }); };
  switch (type) {
    case 'bigint': { const s = String(value).trim(); if (!/^-?\d{1,18}$/.test(s)) bad('Enter a whole number'); return s; }
    case 'numeric': { const s = String(value).trim().replace(/%$/, ''); if (!/^-?\d+(\.\d+)?$/.test(s)) bad('Enter a number'); return s; }
    case 'smallint': { const n = Number(value); if (!Number.isInteger(n) || n < 0 || n > 10) bad('Enter a rating'); return n; }
    case 'boolean': return value === true || value === 'true' || value === 1;
    case 'date': { const s = String(value).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) bad('Enter a date'); return s; }
    case 'timestamptz': { const d = new Date(value); if (Number.isNaN(d.getTime())) bad('Enter a date and time'); return d.toISOString(); }
    case 'time': { const s = String(value); if (!/^\d{2}:\d{2}(:\d{2})?$/.test(s)) bad('Enter a time'); return s; }
    case 'uuid': if (!isUuid(String(value))) bad('Choose a record'); return String(value);
    case 'text[]': return (Array.isArray(value) ? value : String(value).split(',')).map((x) => String(x).trim()).filter(Boolean);
    case 'jsonb': return JSON.stringify(typeof value === 'string' ? JSON.parse(value) : value);
    default: return String(value);
  }
}

/** A value as the API sends it (strings for exact numbers, ISO dates, real booleans). `raw` is the column read as text (or json for arrays and objects). */
export function fromDb(field, raw) {
  if (raw === null || raw === undefined) return null;
  switch (columnOf(field)) {
    case 'boolean': return raw === true || raw === 'true' || raw === 't';
    case 'smallint': return Number(raw);
    case 'timestamptz': return new Date(raw).toISOString();
    case 'time': return String(raw).slice(0, 8).replace(/:00$/, '');
    default: return raw;
  }
}

const pad = (n) => String(n).padStart(2, '0');
/** What a block shows for a value: a choice carries its label and colour, a person their name, money its code. `names` resolves lookups and people. */
export function cellOf(field, value, names = new Map()) {
  if (value === null || value === undefined) return null;
  const s = field.settings ?? {};
  switch (field.type) {
    case 'picklist': { const o = (s.values ?? []).find((v) => v.value === value); return { value, label: o?.label ?? value, color: o?.color }; }
    case 'status_path': { const o = (s.stages ?? []).find((v) => v.value === value); return { value, label: o?.label ?? value, color: o?.color }; }
    case 'multi_picklist': return (value ?? []).map((x) => (s.values ?? []).find((v) => v.value === x)?.label ?? x).join(', ');
    case 'tags': return (value ?? []).join(', ');
    case 'currency': return `${s.currencyCode ?? 'USD'} ${Number(value).toFixed(2)}`;
    case 'percent': return `${value}%`;
    case 'number': return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
    case 'date_time': { const d = new Date(value); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`; }
    case 'user': return { name: names.get(value) ?? '—' };
    case 'lookup': case 'master_detail': return names.get(value) ?? '—';
    case 'address': return typeof value === 'object' ? [value.street, value.city, value.region, value.country].filter(Boolean).join(', ') : String(value);
    case 'location': return typeof value === 'object' ? `${value.lat ?? value.latitude}, ${value.lng ?? value.longitude}` : String(value);
    default: return value;
  }
}
