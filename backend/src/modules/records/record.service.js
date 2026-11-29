import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { cellOf, colOf, columnOf, fromDb, indexDdl, isStored, isUuid, SEARCHED, tableOf, toDb } from './columns.js';

const ident = (name) => sql.raw(`"${name}"`); // names are `rec_<hex>` / `f_<hex>` built from ids: nothing a person typed
const NS = (objectId) => `rec:${objectId}`; // cached reads of one object; every write to it bumps this version
const CAP = 100_000; // counts stop here: "100 000+" costs the same on a table of a thousand rows or a hundred million

/**
 * Records. One real table per object, created and extended on demand from the object's field definitions; nothing here knows what a
 * "lead" or a "deal" is. Every write is checked by the field engine (`ObjectService.evaluate`: rules, validation, autofill) before a row is
 * touched, auto-numbers are taken inside the record's own transaction, and every read is scoped to the tenant and workspace and to what
 * the person's access allows. Blocks read through `rows` / `one` / `groups` and get the same cell shapes the sample data had.
 */
export class RecordService {
  constructor({ db, repos, objectDefs, sequences, access, cache }) { Object.assign(this, { db, repos, objectDefs, sequences, access, cache }); this.signatures = new Map(); this.tables = new Map(); this.missing = new Map(); }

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
    const sig = `v3|${stored.map((f) => `${f.id}:${f.type}`).join(',')}`; // v2: indexes on sortable columns
    if (this.signatures.get(objectId) === sig) return;
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${table}))`);
      await tx.execute(sql`create table if not exists ${ident(table)} (
        id uuid primary key, tenant_id uuid not null, workspace_id uuid,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid)`);
      // ALTER … IF NOT EXISTS takes an exclusive lock even when there is nothing to add, and a waiting exclusive lock stalls every reader behind it —
      // so look first, alter only what is missing, and give up quickly instead of queueing
      await tx.execute(sql`set local lock_timeout = '3s'`);
      const have = new Set((await tx.execute(sql`select column_name from information_schema.columns where table_name = ${table}`)).rows.map((r) => r.column_name));
      for (const f of stored) if (!have.has(colOf(f.id))) await tx.execute(sql`alter table ${ident(table)} add column ${ident(colOf(f.id))} ${sql.raw(columnOf(f))}`);
      // Adding a column is instant; building an index on a big table is not and must never run inside a request —
      // big tables get theirs from `reindex` (CREATE INDEX CONCURRENTLY, no statement timeout), small ones are indexed here.
      const big = Number((await tx.execute(sql`select reltuples::bigint as n from pg_class where relname = ${table}`)).rows[0]?.n ?? 0) > 200_000;
      if (!big) for (const i of indexDdl(objectId, stored)) await tx.execute(sql.raw(i.ddl));
    });
    this.signatures.set(objectId, sig); this.tables.set(objectId, true); this.missing.delete(objectId);
  }

  /** Builds every index of a big table without blocking writes: one CREATE INDEX CONCURRENTLY per index, outside any transaction and without a statement timeout. */
  async reindex(tenantId, objectId) {
    const { stored } = await this.schema(tenantId, objectId, { create: true });
    const client = await this.db.$client.connect();
    try { await client.query('set statement_timeout = 0'); for (const i of indexDdl(objectId, stored)) await client.query(i.ddl.replace('create index if not exists', 'create index concurrently if not exists')); } finally { client.release(); }
  }

  /** Whether the object has a record table yet (blocks show sample data until it does). */
  async hasTable(objectId) {
    if (this.tables.get(objectId)) return true;
    const recent = this.missing.get(objectId); if (recent && recent > Date.now()) return false; // "no table yet" is remembered for a few seconds
    const r = await this.db.execute(sql`select to_regclass(${`public.${tableOf(objectId)}`}) as t`);
    const has = r.rows[0]?.t !== null && r.rows[0]?.t !== undefined;
    if (has) this.tables.set(objectId, true); else this.missing.set(objectId, Date.now() + 5_000);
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
  async list(ctx, objectId, opts = {}) {
    // Reads are shared: a thousand people opening the same list within a few seconds cost one query (single flight), and any write to the object
    // drops them at once. `own`-scoped people each get their own entry.
    const key = JSON.stringify([ctx.workspaceId, ctx.role, ctx.profileId, ctx.userId, opts]);
    const out = await this.cache.rememberValue(NS(objectId), `list:${key}`, { ttlMs: 5_000, staleMs: 0 }, () => this.#list(ctx, objectId, opts));
    return out;
  }

  /**
   * Rows of one object, searched, sorted, filtered and paged in SQL — built so cost doesn't grow with the table:
   *  · the default order (newest first) pages by KEYSET (`cursor` = the last row's created_at + id), never OFFSET;
   *  · counts stop at 100 000 (`total: null` beyond it, so "100 000+"), and are skipped once a cursor is given;
   *  · another sort uses OFFSET and is refused past 10 000 rows deep (narrow it instead) — the same trade-off search engines make;
   *  · `related` / equality filters ride the btree on that column, search rides a trigram index.
   * `related`: `{ fieldKey, recordId }` — only the rows whose lookup field points at that record.
   */
  async #list(ctx, objectId, { q = '', sort, dir = 'desc', page = 1, pageSize = 20, cursor = null, related = null, ids = null, where: eq = null } = {}) {
    const { object, stored, table } = await this.schema(ctx.tenantId, objectId);
    const empty = { items: [], total: 0, hasNext: false, nextCursor: null, page, pageSize, stored };
    if (!(await this.hasTable(objectId))) return empty;
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    const where = this.#where(ctx, object, perms, table);
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      const cols = stored.filter((f) => SEARCHED.has(f.type)); // only fields that carry a trigram index are searched (Odoo's `_rec_names_search`: a declared set, never every column)
      if (cols.length) where.push(sql`(${sql.join(cols.map((f) => (columnOf(f) === 'text' ? sql`${ident(colOf(f.id))} ilike ${like} escape '\\'` : sql`lower(${ident(colOf(f.id))}::text) like ${like.toLowerCase()} escape '\\'`)), sql` or `)})`);
    }
    if (related) {
      const f = stored.find((x) => x.key === related.fieldKey && columnOf(x) === 'uuid');
      if (!f) throw new ValidationError({ related: 'Unknown lookup field' });
      if (!isUuid(related.recordId)) return empty;
      where.push(sql`${ident(colOf(f.id))} = ${related.recordId}`);
    }
    if (eq) { // one equality filter (a kanban lane, a stage)
      const f = stored.find((x) => x.key === eq.fieldKey); if (!f) throw new ValidationError({ where: 'Unknown field' });
      try { const v = toDb(f, eq.equals); where.push(v === null ? sql`${ident(colOf(f.id))} is null` : sql`${ident(colOf(f.id))} = ${this.#bind(f, v)}`); } catch (e) { throw new ValidationError({ [f.key]: e.message }); }
    }
    if (ids) where.push(sql`id = any(${sql.raw(`array[${ids.filter(isUuid).map((i) => `'${i}'`).join(',') || 'null'}]::uuid[]`)})`);
    const sortField = stored.find((f) => f.key === sort);
    const d = dir === 'asc' ? 'asc' : 'desc';
    const filtered = [...where];
    let limitSql; let order;
    if (sortField) {
      if ((Math.max(1, page) - 1) * pageSize > 10_000) throw new ValidationError({ page: 'That is too deep to page to — search or filter to narrow the list' });
      // `t.` matters: a bare name in ORDER BY means the OUTPUT column, which is the ::text copy — a text sort that cannot use the index
      order = sql`t.${ident(colOf(sortField.id))} ${sql.raw(d)}, id ${sql.raw(d)}`; limitSql = sql`limit ${pageSize + 1} offset ${(Math.max(1, page) - 1) * pageSize}`;
    } else {
      order = sql`created_at ${sql.raw(d)}, id ${sql.raw(d)}`;
      if (cursor) {
        const [ts, id] = String(cursor).split('|'); if (!isUuid(id) || Number.isNaN(Date.parse(ts))) throw new ValidationError({ cursor: 'Bad cursor' });
        where.push(d === 'desc' ? sql`(created_at, id) < (${ts}::timestamptz, ${id}::uuid)` : sql`(created_at, id) > (${ts}::timestamptz, ${id}::uuid)`);
        limitSql = sql`limit ${pageSize + 1}`;
      } else limitSql = sql`limit ${pageSize + 1} offset ${(Math.max(1, page) - 1) * pageSize}`;
    }
    const w = sql.join(where, sql` and `);
    const [rows] = await Promise.all([
      this.db.execute(sql`select ${this.#select(stored)}, created_at::text as "_cursor" from ${ident(table)} as t where ${w} order by ${order} ${limitSql}`),
    ]);
    const hasNext = rows.rows.length > pageSize; const page_ = rows.rows.slice(0, pageSize);
    // Odoo's web_search_read counts only when the page came back full, and the count itself is capped (`SELECT count(*) FROM (… LIMIT n)`);
    // a short page already knows the answer: offset + rows.
    let n;
    if (!hasNext && !cursor) n = (Math.max(1, page) - 1) * pageSize + page_.length;
    else if (!cursor) { const count = await this.db.execute(sql`select count(*)::int as n from (select 1 from ${ident(table)} where ${sql.join(filtered, sql` and `)} limit ${CAP + 1}) c`); n = count.rows[0].n; }
    return {
      items: page_.map((r) => this.#item(stored, r)), total: n === undefined ? undefined : n > CAP ? null : n, totalAtLeast: n > CAP ? CAP : undefined,
      hasNext, nextCursor: hasNext && !sortField ? `${page_[page_.length - 1]._cursor}|${page_[page_.length - 1].id}` : null, page, pageSize, stored,
    };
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
  async groups(ctx, objectId, opts = {}) {
    // Aggregates over a big table are the expensive reads, so they are shared and served stale while one refresh runs: charts stay instant.
    const key = JSON.stringify([ctx.workspaceId, ctx.role, ctx.profileId, ctx.userId, opts]);
    return this.cache.rememberValue(NS(objectId), `groups:${key}`, { ttlMs: 30_000, staleMs: 120_000 }, () => this.#groups(ctx, objectId, opts));
  }
  async #groups(ctx, objectId, { groupKey = null, grain = 'none', fn = 'count', measureKey = null, related = null, limit = 50 } = {}) {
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
    await this.cache.bump(NS(objectId));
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
    await this.cache.bump(NS(objectId));
    return this.get(ctx, objectId, recordId);
  }

  async remove(ctx, objectId, recordId) {
    const { object, table } = await this.schema(ctx.tenantId, objectId);
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'delete');
    await this.get(ctx, objectId, recordId); // the same visibility rules as reading
    await this.db.execute(sql`delete from ${ident(table)} where tenant_id = ${ctx.tenantId} and id = ${recordId}`);
    await this.cache.bump(NS(objectId));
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
