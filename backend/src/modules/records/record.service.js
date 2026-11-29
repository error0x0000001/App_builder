import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { cellOf, colOf, columnOf, fromDb, isStored, isUuid, tableOf, toDb } from './columns.js';

const ident = (name) => sql.raw(`"${name}"`); // names are `rec_<hex>` / `f_<hex>` built from ids: nothing a person typed
const COLUMN_NS = (objectId) => `rec:${objectId}`;

/**
 * Records. One real table per object, created and extended on demand from the object's field definitions; nothing here knows what a
 * "lead" or a "deal" is. Every write is checked by the field engine (`ObjectService.evaluate`: rules, validation, autofill) before a row is
 * touched, auto-numbers are taken inside the record's own transaction, and every read is scoped to the tenant and workspace and to what
 * the person's access allows. Blocks read through `rows` / `one` / `groups` and get the same cell shapes the sample data had.
 */
export class RecordService {
  constructor({ db, repos, objectDefs, sequences, access }) { Object.assign(this, { db, repos, objectDefs, sequences, access }); this.signatures = new Map(); this.tables = new Map(); }

  // ------------------------------------------------------------------------------------------------------------- schema

  /** The object, its stored fields and (when `create`) its table made to match them. */
  async schema(tenantId, objectId, { create = false } = {}) {
    const def = await this.objectDefs.get(tenantId, objectId);
    const stored = def.fields.filter((f) => isStored(f));
    const table = tableOf(objectId);
    if (create) await this.#sync(objectId, table, stored);
    return { object: def.object, fields: def.fields, stored, table };
  }

  async #sync(objectId, table, stored) {
    const sig = stored.map((f) => `${f.id}:${f.type}`).join(',');
    if (this.signatures.get(objectId) === sig) return;
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${table}))`);
      await tx.execute(sql`create table if not exists ${ident(table)} (
        id uuid primary key, tenant_id uuid not null, workspace_id uuid,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid)`);
      await tx.execute(sql`create index if not exists ${ident(`${table}_scope`)} on ${ident(table)} (tenant_id, workspace_id, created_at desc)`);
      for (const f of stored) await tx.execute(sql`alter table ${ident(table)} add column if not exists ${ident(colOf(f.id))} ${sql.raw(columnOf(f))}`);
    });
    this.signatures.set(objectId, sig); this.tables.set(objectId, true);
  }

  /** Whether the object has a record table yet (blocks show sample data until it does). */
  async hasTable(objectId) {
    if (this.tables.get(objectId)) return true;
    const r = await this.db.execute(sql`select to_regclass(${`public.${tableOf(objectId)}`}) as t`);
    const has = r.rows[0]?.t !== null && r.rows[0]?.t !== undefined;
    if (has) this.tables.set(objectId, true);
    return has;
  }

  // ------------------------------------------------------------------------------------------------------------- access + scope

  async #perms(ctx, object) {
    return this.access.forObject({ tenantId: ctx.tenantId, userId: ctx.userId, email: ctx.email, actor: { role: ctx.role, profileId: ctx.profileId } }, object.key);
  }
  #where(ctx, object, perms, table) {
    const parts = [sql`tenant_id = ${ctx.tenantId}`];
    if (object.workspaceScope !== 'tenant') parts.push(sql`workspace_id = ${ctx.workspaceId}`);
    if (perms.scope === 'own') parts.push(sql`created_by = ${ctx.userId}`);
    return parts;
  }

  // ------------------------------------------------------------------------------------------------------------- reading

  #select(stored) {
    return sql.join([sql`id`, sql`created_at::text as "_created"`, sql`updated_at::text as "_updated"`, ...stored.map((f) => {
      const c = ident(colOf(f.id)); const t = columnOf(f);
      return t === 'text[]' || t === 'jsonb' ? sql`to_jsonb(${c}) as ${c}` : sql`${c}::text as ${c}`;
    })], sql`, `);
  }
  #item(stored, r) { return { id: r.id, createdAt: new Date(r._created).toISOString(), updatedAt: new Date(r._updated).toISOString(), values: this.#values(stored, r) }; }
  #values(stored, row) { return Object.fromEntries(stored.map((f) => [f.key, fromDb(f, row[colOf(f.id)])])); }

  /**
   * Rows of one object, searched, sorted, filtered and paged in SQL.
   * `related`: `{ fieldKey, recordId }` — only the rows whose lookup field points at that record.
   */
  async list(ctx, objectId, { q = '', sort, dir = 'desc', page = 1, pageSize = 20, related = null, ids = null, where: eq = null } = {}) {
    const { object, stored, table } = await this.schema(ctx.tenantId, objectId);
    if (!(await this.hasTable(objectId))) return { items: [], total: 0, page, pageSize, stored };
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    const where = this.#where(ctx, object, perms, table);
    if (q) { const cols = stored.filter((f) => ['text', 'text[]'].includes(columnOf(f)) || ['email', 'phone'].includes(f.type)); if (cols.length) where.push(sql`(${sql.join(cols.map((f) => sql`lower(${ident(colOf(f.id))}::text) like ${`%${q.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`} escape '\\'`), sql` or `)})`); }
    if (related) {
      const f = stored.find((x) => x.key === related.fieldKey && columnOf(x) === 'uuid');
      if (!f) throw new ValidationError({ related: 'Unknown lookup field' });
      if (!isUuid(related.recordId)) return { items: [], total: 0, page, pageSize, stored };
      where.push(sql`${ident(colOf(f.id))} = ${related.recordId}`);
    }
    if (eq) { // one equality filter (a kanban lane, a stage)
      const f = stored.find((x) => x.key === eq.fieldKey); if (!f) throw new ValidationError({ where: 'Unknown field' });
      try { const v = toDb(f, eq.equals); where.push(v === null ? sql`${ident(colOf(f.id))} is null` : sql`${ident(colOf(f.id))} = ${this.#bind(f, v)}`); } catch (e) { throw new ValidationError({ [f.key]: e.message }); }
    }
    if (ids) where.push(sql`id = any(${sql.raw(`array[${ids.filter(isUuid).map((i) => `'${i}'`).join(',') || 'null'}]::uuid[]`)})`);
    const sortField = stored.find((f) => f.key === sort);
    const order = sortField ? sql`${ident(colOf(sortField.id))} ${sql.raw(dir === 'asc' ? 'asc' : 'desc')} nulls last, id` : sql`created_at ${sql.raw(dir === 'asc' ? 'asc' : 'desc')}, id`;
    const w = sql.join(where, sql` and `);
    const [rows, total] = await Promise.all([
      this.db.execute(sql`select ${this.#select(stored)} from ${ident(table)} where ${w} order by ${order} limit ${pageSize} offset ${(Math.max(1, page) - 1) * pageSize}`),
      this.db.execute(sql`select count(*)::int as n from ${ident(table)} where ${w}`),
    ]);
    return { items: rows.rows.map((r) => this.#item(stored, r)), total: total.rows[0].n, page, pageSize, stored };
  }

  async get(ctx, objectId, recordId) {
    const { object, stored, table } = await this.schema(ctx.tenantId, objectId);
    if (!isUuid(recordId) || !(await this.hasTable(objectId))) throw new NotFoundError('Record not found');
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    const r = await this.db.execute(sql`select ${this.#select(stored)} from ${ident(table)} where ${sql.join([...this.#where(ctx, object, perms, table), sql`id = ${recordId}`], sql` and `)}`);
    if (!r.rows[0]) throw new NotFoundError('Record not found');
    return this.#item(stored, r.rows[0]);
  }

  /** The newest record the person may see — what a details page shows when it is opened without choosing one. */
  async latestId(ctx, objectId) {
    const { items } = await this.list(ctx, objectId, { page: 1, pageSize: 1, dir: 'desc' });
    return items[0]?.id ?? null;
  }

  /** The newest record of the object a lookup field points at (what a "related to this record" block follows when no record is chosen). */
  async latestOfTarget(ctx, objectId, fieldKey) {
    const { fields } = await this.schema(ctx.tenantId, objectId);
    const key = fields.find((f) => f.key === fieldKey)?.settings?.target; if (!key) return null;
    const target = await this.repos.objects.findObjectByKey(ctx.tenantId, key);
    return target && (await this.hasTable(target.id)) ? this.latestId(ctx, target.id) : null;
  }

  /** The text shown for a record of another object (a lookup): its record-name field, else the first text field. */
  async #namesFor(tenantId, workspaceId, field, ids) {
    const want = [...new Set(ids.filter(isUuid))];
    if (!want.length) return new Map();
    if (field.type === 'user') {
      const r = await this.db.execute(sql`select id, first_name, last_name, email from users where id = any(${sql.raw(`array[${want.map((i) => `'${i}'`).join(',')}]::uuid[]`)})`);
      return new Map(r.rows.map((u) => [u.id, `${u.first_name} ${u.last_name}`.trim() || u.email]));
    }
    const targetKey = field.settings?.target; if (!targetKey) return new Map();
    const target = await this.repos.objects.findObjectByKey(tenantId, targetKey); if (!target || !(await this.hasTable(target.id))) return new Map();
    const def = await this.objectDefs.get(tenantId, target.id);
    const named = def.object.recordName?.kind === 'field' ? def.fields.find((f) => f.key === def.object.recordName.fieldKey) : null;
    const nameField = [named, ...def.fields.filter((f) => f.type === 'text')].find((f) => f && isStored(f)); if (!nameField) return new Map();
    const r = await this.db.execute(sql`select id, ${ident(colOf(nameField.id))}::text as name from ${ident(tableOf(target.id))} where tenant_id = ${tenantId} and id = any(${sql.raw(`array[${want.map((i) => `'${i}'`).join(',')}]::uuid[]`)})`);
    return new Map(r.rows.map((x) => [x.id, x.name ?? '—']));
  }

  /** Rows turned into what a block shows (choices with colour, lookups by name, money with its code). */
  async cells(ctx, items, fields) {
    const names = new Map();
    for (const f of fields.filter((x) => ['lookup', 'master_detail', 'user'].includes(x.type))) {
      const got = await this.#namesFor(ctx.tenantId, ctx.workspaceId, f, items.map((i) => i.values[f.key]));
      for (const [k, v] of got) names.set(k, v);
    }
    return items.map((i) => ({ id: i.id, cells: Object.fromEntries(fields.map((f) => [f.key, cellOf(f, i.values[f.key], names)])) }));
  }

  /** `group by` over one field (or none): counts, sums and so on — what charts, stat cards and smart buttons show. */
  async groups(ctx, objectId, { groupKey = null, grain = 'none', fn = 'count', measureKey = null, related = null, limit = 50 } = {}) {
    const { object, stored, table } = await this.schema(ctx.tenantId, objectId);
    if (!(await this.hasTable(objectId))) return { groups: [], total: 0 };
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    const where = this.#where(ctx, object, perms, table);
    if (related) { const f = stored.find((x) => x.key === related.fieldKey && columnOf(x) === 'uuid'); if (!f) throw new ValidationError({ related: 'Unknown lookup field' }); if (!isUuid(related.recordId)) return { groups: [], total: 0 }; where.push(sql`${ident(colOf(f.id))} = ${related.recordId}`); }
    const measureField = stored.find((f) => f.key === measureKey && ['numeric', 'bigint', 'smallint'].includes(columnOf(f)));
    const agg = fn !== 'count' && measureField && ['sum', 'avg', 'min', 'max'].includes(fn) ? sql`${sql.raw(fn)}(${ident(colOf(measureField.id))})::float8` : sql`count(*)::float8`;
    const g = stored.find((f) => f.key === groupKey);
    const gr = ['day', 'week', 'month', 'year'].includes(grain) ? grain : 'none';
    const keyExpr = !g ? sql`'' ` : ['date', 'timestamptz'].includes(columnOf(g)) && gr !== 'none' ? sql`to_char(date_trunc(${gr}, ${ident(colOf(g.id))}), ${gr === 'year' ? 'YYYY' : gr === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'})` : sql`${ident(colOf(g.id))}::text`;
    const r = await this.db.execute(sql`select ${keyExpr} as k, ${agg} as v from ${ident(table)} where ${sql.join(where, sql` and `)} group by 1 order by 1 limit ${limit}`);
    const out = r.rows.map((x) => ({ key: x.k, value: Number(x.v) }));
    return { groups: out, total: out.reduce((s, x) => s + x.value, 0), field: g ?? null };
  }

  /** How many rows of `objectId` point at one record through `fieldKey`. */
  async countRelated(ctx, objectId, fieldKey, recordId) { return (await this.groups(ctx, objectId, { related: { fieldKey, recordId } })).total; }

  // ------------------------------------------------------------------------------------------------------------- writing

  async #person(ctx) { return this.objectDefs.personFor(ctx.tenantId, { userId: ctx.userId }, { role: ctx.role }, ctx.workspaceId); }
  #errors(result) {
    const e = {};
    for (const [k, v] of Object.entries(result.fields)) if (v.errors?.length) e[k] = v.errors[0].message ?? String(v.errors[0]);
    if (result.recordErrors?.length) e._record = result.recordErrors[0].message ?? String(result.recordErrors[0]);
    return e;
  }

  async create(ctx, objectId, input) {
    const { object, fields, stored, table } = await this.schema(ctx.tenantId, objectId, { create: true });
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'create');
    this.#knownKeys(fields, input);
    const result = await this.objectDefs.evaluate({ tenantId: ctx.tenantId, objectId, body: { values: input, context: { mode: 'create' } }, person: await this.#person(ctx) });
    const bad = this.#errors(result); if (Object.keys(bad).length) throw new ValidationError(bad);
    const id = uuidv7();
    await this.db.transaction(async (tx) => {
      const cols = []; const vals = [];
      for (const f of stored) {
        let v = result.fields[f.key]?.value;
        if (f.type === 'auto_number') v = (await this.sequences.next({ tenantId: ctx.tenantId, workspaceId: ctx.workspaceId, field: { ...f, objectId }, executor: tx })).value;
        else if (FIELD_COMPUTED.has(f.type)) continue;
        let bound; try { bound = toDb(f, v); } catch (e) { throw new ValidationError({ [f.key]: e.message }); }
        cols.push(ident(colOf(f.id))); vals.push(this.#bind(f, bound));
      }
      await tx.execute(sql`insert into ${ident(table)} (id, tenant_id, workspace_id, created_by, updated_by${cols.length ? sql`, ${sql.join(cols, sql`, `)}` : sql``}) values (${id}, ${ctx.tenantId}, ${ctx.workspaceId ?? null}, ${ctx.userId}, ${ctx.userId}${vals.length ? sql`, ${sql.join(vals, sql`, `)}` : sql``})`);
    });
    return this.get(ctx, objectId, id);
  }

  async update(ctx, objectId, recordId, patch) {
    const { object, fields, stored, table } = await this.schema(ctx.tenantId, objectId, { create: true });
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'edit');
    const current = await this.get(ctx, objectId, recordId);
    this.#knownKeys(fields, patch);
    const merged = { ...current.values, ...patch };
    const result = await this.objectDefs.evaluate({ tenantId: ctx.tenantId, objectId, body: { values: merged, original: current.values, context: { mode: 'edit' } }, person: await this.#person(ctx) });
    const bad = this.#errors(result); if (Object.keys(bad).length) throw new ValidationError(bad);
    const sets = [];
    for (const f of stored) {
      if (!(f.key in patch) || FIELD_COMPUTED.has(f.type) || f.type === 'auto_number') continue;
      let bound; try { bound = toDb(f, result.fields[f.key]?.value ?? merged[f.key]); } catch (e) { throw new ValidationError({ [f.key]: e.message }); }
      sets.push(sql`${ident(colOf(f.id))} = ${this.#bind(f, bound)}`);
    }
    await this.db.execute(sql`update ${ident(table)} set ${sql.join([...sets, sql`updated_at = now()`, sql`updated_by = ${ctx.userId}`], sql`, `)} where tenant_id = ${ctx.tenantId} and id = ${recordId}`);
    return this.get(ctx, objectId, recordId);
  }

  async remove(ctx, objectId, recordId) {
    const { object, table } = await this.schema(ctx.tenantId, objectId);
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'delete');
    await this.get(ctx, objectId, recordId); // the same visibility rules as reading
    await this.db.execute(sql`delete from ${ident(table)} where tenant_id = ${ctx.tenantId} and id = ${recordId}`);
  }

  #knownKeys(fields, input) {
    const keys = new Set(fields.filter((f) => f.active).map((f) => f.key));
    const unknown = Object.keys(input).filter((k) => !keys.has(k));
    if (unknown.length) throw new ValidationError(Object.fromEntries(unknown.map((k) => [k, 'Unknown field'])));
  }
  #bind(field, v) {
    const t = columnOf(field);
    if (v === null) return sql`null`;
    if (t === 'text[]') return sql`${sql.raw(`array[${v.map((x) => `'${String(x).replace(/'/g, "''")}'`).join(',') || ''}]`)}::text[]`;
    if (t === 'jsonb') return sql`${v}::jsonb`;
    return sql`${v}::${sql.raw(t)}`;
  }
}

const FIELD_COMPUTED = new Set(['formula', 'rollup']);
export { COLUMN_NS };
