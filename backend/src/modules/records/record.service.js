import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { andTrees, bindValue, compileFilter } from './filter.js';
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
    // "no table yet" is remembered briefly, but only for the cache version it was seen at: a write by another process (which may have just
    // created the table) bumps that version, so the memory never outlives the change that made it wrong.
    const version = await this.cache.version(NS(objectId));
    const recent = this.missing.get(objectId); if (recent && recent.until > Date.now() && recent.version === version) return false;
    const r = await this.db.execute(sql`select to_regclass(${`public.${tableOf(objectId)}`}) as t`);
    const has = r.rows[0]?.t !== null && r.rows[0]?.t !== undefined;
    if (has) this.tables.set(objectId, true); else this.missing.set(objectId, { until: Date.now() + 5_000, version });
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
   * Reads are shared between people: the cache key carries the workspace and the query, and the person only when their sharing scope is
   * `own` (they see only their own rows). Whether they may read at all is decided BEFORE the key is used, so nobody is served a copy
   * made for someone who could.
   */
  async #cacheKey(ctx, objectId, opts) {
    const { object } = await this.schema(ctx.tenantId, objectId);
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    return JSON.stringify([ctx.workspaceId, perms.scope === 'own' ? ctx.userId : null, opts]);
  }

  async list(ctx, objectId, opts = {}) {
    // Reads are shared: a thousand people opening the same list within a few seconds cost one query (single flight), and any write to the object
    // drops them at once. `own`-scoped people each get their own entry.
    const key = await this.#cacheKey(ctx, objectId, opts);
    return this.cache.rememberValue(NS(objectId), `list:${key}`, { ttlMs: 5_000, staleMs: 0 }, () => this.#list(ctx, objectId, opts));
  }

  /**
   * Rows of one object, searched, sorted, filtered and paged in SQL — and nothing on the hot path grows with the table:
   *  · NO OFFSET anywhere. Every order pages by KEYSET: `cursor` carries the last row's sort value and id, and the next page is
   *    `(col, id) < (value, id)` on the (col, id) btree, so page 1 and page 100 000 cost the same;
   *  · NO COUNT unless asked (`count: 'capped'`, first page only, stops at 100 000). A list knows "is there a next page" from fetching one extra row;
   *  · search is trigram on the record-name / email / phone fields only (below 3 characters: a prefix on the name);
   *  · `related` / equality filters ride the btree on that column.
   * `related`: `{ fieldKey, recordId }` — only the rows whose lookup field points at that record.
   */
  async #list(ctx, objectId, { q = '', sort, dir = 'desc', pageSize = 20, cursor = null, count = 'none', related = null, ids = null, where: eq = null, filter = null } = {}) {
    const { object, fields, stored, table } = await this.schema(ctx.tenantId, objectId);
    const empty = { items: [], total: count === 'capped' ? 0 : undefined, hasNext: false, nextCursor: null, pageSize, stored };
    if (!(await this.hasTable(objectId))) return empty;
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    const where = this.#where(ctx, object, perms, table);
    if (q) {
      // Odoo's `_rec_names_search`: a declared set of fields, never every column. Here: the record-name field, emails and phones.
      const named = object.recordName?.kind === 'field' ? fields.find((f) => f.key === object.recordName.fieldKey) : null;
      const nameField = [named, ...stored.filter((f) => f.type === 'text')].find((f) => f && SEARCHED.has(f.type) && isStored(f));
      const searchFields = [...new Set([nameField, ...stored.filter((f) => ['email', 'phone'].includes(f.type))].filter(Boolean))];
      const esc = q.replace(/[\\%_]/g, '\\$&');
      if (searchFields.length) {
        if (q.length < 3) where.push(sql`${ident(colOf(nameField.id))} ilike ${`${esc}%`} escape '\\'`); // a trigram needs three characters; a prefix stops at the first 21 matches
        else where.push(sql`(${sql.join(searchFields.map((f) => sql`${ident(colOf(f.id))} ilike ${`%${esc}%`} escape '\\'`), sql` or `)})`);
      }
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
    const compiled = compileFilter(filter, stored, ctx); if (compiled) where.push(compiled); // the block's data scope AND the person's search, as Odoo ANDs the action domain with the facets
    if (ids) where.push(sql`id = any(${sql.raw(`array[${ids.filter(isUuid).map((i) => `'${i}'`).join(',') || 'null'}]::uuid[]`)})`);
    const sortField = stored.find((f) => f.key === sort && !['text[]', 'jsonb'].includes(columnOf(f)));
    if (sort && !sortField) throw new ValidationError({ sort: 'This field can’t be sorted' });
    const d = dir === 'asc' ? 'asc' : 'desc';
    const filtered = [...where];
    let order; let sortValue = sql`null::text`;
    if (sortField) {
      // `t.` matters: a bare name in ORDER BY means the OUTPUT column, which is the ::text copy — a text sort that cannot use the index.
      // Postgres puts NULLs first on DESC and last on ASC, which is what the keyset below assumes.
      const c = sql`t.${ident(colOf(sortField.id))}`; const type = sql.raw(columnOf(sortField));
      order = sql`${c} ${sql.raw(d)}, id ${sql.raw(d)}`; sortValue = sql`${c}::text`;
      if (cursor) {
        const at = String(cursor).lastIndexOf('|'); const id = String(cursor).slice(at + 1); const kind = String(cursor)[0]; const v = String(cursor).slice(1, at);
        if (!isUuid(id) || !['v', 'n'].includes(kind)) throw new ValidationError({ cursor: 'Bad cursor' });
        if (d === 'desc') where.push(kind === 'n' ? sql`((${c} is null and id < ${id}::uuid) or ${c} is not null)` : sql`((${c}, id) < (${v}::${type}, ${id}::uuid))`);
        else where.push(kind === 'n' ? sql`(${c} is null and id > ${id}::uuid)` : sql`(((${c}, id) > (${v}::${type}, ${id}::uuid)) or ${c} is null)`);
      }
    } else {
      order = sql`created_at ${sql.raw(d)}, id ${sql.raw(d)}`;
      if (cursor) {
        const [ts, id] = String(cursor).split('|'); if (!isUuid(id) || Number.isNaN(Date.parse(ts))) throw new ValidationError({ cursor: 'Bad cursor' });
        where.push(d === 'desc' ? sql`(created_at, id) < (${ts}::timestamptz, ${id}::uuid)` : sql`(created_at, id) > (${ts}::timestamptz, ${id}::uuid)`);
      }
    }
    const w = sql.join(where, sql` and `);
    const rows = await this.db.execute(sql`select ${this.#select(stored)}, created_at::text as "_cursor", ${sortValue} as "_sv" from ${ident(table)} as t where ${w} order by ${order} limit ${pageSize + 1}`);
    const hasNext = rows.rows.length > pageSize; const page_ = rows.rows.slice(0, pageSize); const last = page_[page_.length - 1];
    const nextCursor = !hasNext || !last ? null : sortField ? `${last._sv === null ? 'n' : 'v'}${last._sv ?? ''}|${last.id}` : `${last._cursor}|${last.id}`;
    let total;
    if (count === 'capped' && !cursor) { // only when asked, only on the first page: a bounded count (SELECT count(*) FROM (… LIMIT n)), as Odoo does
      if (!hasNext) total = page_.length;
      else { const n = (await this.db.execute(sql`select count(*)::int as n from (select 1 from ${ident(table)} where ${sql.join(filtered, sql` and `)} limit ${CAP + 1}) c`)).rows[0].n; total = n > CAP ? null : n; }
    }
    return { items: page_.map((r) => this.#item(stored, r)), total, totalAtLeast: total === null ? CAP : undefined, hasNext, nextCursor, pageSize, stored };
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
    const key = await this.#cacheKey(ctx, objectId, opts);
    return this.cache.rememberValue(NS(objectId), `groups:${key}`, { ttlMs: 30_000, staleMs: 120_000 }, () => this.#groups(ctx, objectId, opts));
  }
  async #groups(ctx, objectId, { groupKey = null, grain = 'none', fn = 'count', measureKey = null, related = null, limit = 50, filter = null } = {}) {
    const { object, stored, table } = await this.schema(ctx.tenantId, objectId);
    if (!(await this.hasTable(objectId))) return { groups: [], total: 0 };
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    const where = this.#where(ctx, object, perms, table);
    if (related) { const f = stored.find((x) => x.key === related.fieldKey && columnOf(x) === 'uuid'); if (!f) throw new ValidationError({ related: 'Unknown lookup field' }); if (!isUuid(related.recordId)) return { groups: [], total: 0 }; where.push(sql`${ident(colOf(f.id))} = ${related.recordId}`); }
    const scoped = compileFilter(filter, stored, ctx); if (scoped) where.push(scoped);
    const measureField = stored.find((f) => f.key === measureKey && ['numeric', 'bigint', 'smallint'].includes(columnOf(f)));
    const agg = fn !== 'count' && measureField && ['sum', 'avg', 'min', 'max'].includes(fn) ? sql`${sql.raw(fn)}(${ident(colOf(measureField.id))})::float8` : sql`count(*)::float8`;
    const g = stored.find((f) => f.key === groupKey);
    const gr = ['day', 'week', 'month', 'year'].includes(grain) ? grain : 'none';
    const keyExpr = !g ? sql`'' ` : ['date', 'timestamptz'].includes(columnOf(g)) && gr !== 'none' ? sql`to_char(date_trunc(${gr}, ${ident(colOf(g.id))}), ${gr === 'year' ? 'YYYY' : gr === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'})` : sql`${ident(colOf(g.id))}::text`;
    const r = await this.db.execute(sql`select ${keyExpr} as k, ${agg} as v from ${ident(table)} where ${sql.join(where, sql` and `)} group by 1 order by 1 limit ${limit}`);
    const out = r.rows.map((x) => ({ key: x.k, value: Number(x.v) }));
    return { groups: out, total: out.reduce((s, x) => s + x.value, 0), field: g ?? null };
  }

  /**
   * Odoo's `formatted_read_group` over a record table (`addons/web/models/models.py`): one level of grouping by a field — a date field with a
   * granularity (year / quarter / month / week / day, as the search model offers) — with `count` and `sum / avg / min / max` aggregates, and for every group
   * the condition that selects its rows (Odoo's `__domain`), so the client loads a group's rows with an ordinary list call. A nested group-by is the same
   * call again with the parent group's condition added to `filter`, which is how Odoo's `web_read_group` opens subgroups.
   */
  async readGroup(ctx, objectId, opts = {}) {
    const key = await this.#cacheKey(ctx, objectId, opts);
    return this.cache.rememberValue(NS(objectId), `rg:${key}`, { ttlMs: 15_000, staleMs: 60_000 }, () => this.#readGroup(ctx, objectId, opts));
  }
  async #readGroup(ctx, objectId, { groupBy, grain = 'none', aggregates = [], filter = null, related = null, order = 'key', dir = 'asc', limit = 80 } = {}) {
    const { object, fields, stored, table } = await this.schema(ctx.tenantId, objectId);
    if (!(await this.hasTable(objectId))) return { groups: [], hasMore: false, field: null };
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'read');
    const g = stored.find((f) => f.key === groupBy); if (!g) throw new ValidationError({ groupBy: 'Unknown field' });
    const type = columnOf(g); if (['text[]', 'jsonb'].includes(type)) throw new ValidationError({ groupBy: 'This field can’t be grouped' });
    const where = this.#where(ctx, object, perms, table);
    if (related) { const f = stored.find((x) => x.key === related.fieldKey && columnOf(x) === 'uuid'); if (!f) throw new ValidationError({ related: 'Unknown lookup field' }); if (!isUuid(related.recordId)) return { groups: [], hasMore: false, field: g }; where.push(sql`${ident(colOf(f.id))} = ${related.recordId}`); }
    const scoped = compileFilter(filter, stored, ctx); if (scoped) where.push(scoped);
    const dated = ['date', 'timestamptz'].includes(type); const gr = dated && ['day', 'week', 'month', 'quarter', 'year'].includes(grain) ? grain : dated ? 'month' : 'none';
    const col = ident(colOf(g.id));
    const FMT = { year: 'YYYY', quarter: 'YYYY-"Q"Q', month: 'YYYY-MM', week: 'YYYY-MM-DD', day: 'YYYY-MM-DD' };
    const keyExpr = dated ? sql`to_char(date_trunc(${gr}, ${col}), ${FMT[gr]})` : sql`${col}::text`;
    const aggs = aggregates.filter((a) => ['sum', 'avg', 'min', 'max'].includes(a.fn)).map((a) => ({ ...a, field: stored.find((f) => f.key === a.field && ['numeric', 'bigint', 'smallint'].includes(columnOf(f))) })).filter((a) => a.field).slice(0, 8);
    const aggSql = aggs.map((a, i) => sql`${sql.raw(a.fn)}(${ident(colOf(a.field.id))})::text as ${ident(`a${i}`)}`);
    const orderSql = order === 'count' ? sql`count(*) ${sql.raw(dir === 'desc' ? 'desc' : 'asc')}, 1` : sql`1 ${sql.raw(dir === 'desc' ? 'desc' : 'asc')} nulls last`;
    const sel = sql`select ${keyExpr} as k, count(*)::int as c${aggs.length ? sql`, ${sql.join(aggSql, sql`, `)}` : sql``} from ${ident(table)} where ${sql.join(where, sql` and `)} group by 1 order by ${orderSql} limit ${limit + 1}`;
    const rows = (await this.db.execute(sel)).rows;
    const hasMore = rows.length > limit; const page = rows.slice(0, limit);
    // the condition that selects a group's rows, and its label
    const names = new Map();
    if (['lookup', 'master_detail', 'user'].includes(g.type)) for (const [k, v] of await this.#namesFor(ctx.tenantId, ctx.workspaceId, g, page.map((r) => r.k))) names.set(k, v);
    const choices = g.type === 'status_path' ? g.settings?.stages : g.settings?.values;
    const nextStart = (k) => { const d = new Date(`${gr === 'year' ? `${k}-01-01` : gr === 'quarter' ? `${k.slice(0, 4)}-${String((Number(k.slice(-1)) - 1) * 3 + 1).padStart(2, '0')}-01` : gr === 'month' ? `${k}-01` : k}T00:00:00Z`); if (gr === 'year') d.setUTCFullYear(d.getUTCFullYear() + 1); else if (gr === 'quarter') d.setUTCMonth(d.getUTCMonth() + 3); else if (gr === 'month') d.setUTCMonth(d.getUTCMonth() + 1); else if (gr === 'week') d.setUTCDate(d.getUTCDate() + 7); else d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
    const startOf = (k) => (gr === 'year' ? `${k}-01-01` : gr === 'quarter' ? `${k.slice(0, 4)}-${String((Number(k.slice(-1)) - 1) * 3 + 1).padStart(2, '0')}-01` : gr === 'month' ? `${k}-01` : k);
    let groups = page.map((r) => {
      const empty = r.k === null || r.k === undefined;
      const node = empty ? { ref: `this.${g.key}`, operator: 'empty' } : dated ? { op: 'and', conditions: [{ ref: `this.${g.key}`, operator: 'gte', value: startOf(r.k) }, { ref: `this.${g.key}`, operator: 'lt', value: nextStart(r.k) }] } : { ref: `this.${g.key}`, operator: 'eq', value: r.k };
      const label = empty ? 'None' : names.get(r.k) ?? choices?.find((v) => v.value === r.k)?.label ?? (dated && gr === 'quarter' ? r.k.replace('-', ' ') : r.k);
      return { key: r.k, label, color: choices?.find((v) => v.value === r.k)?.color ?? null, count: r.c, aggregates: Object.fromEntries(aggs.map((a, i) => [`${a.fn}:${a.field.key}`, r[`a${i}`]])), node };
    });
    if (order === 'key' && choices?.length) { const rank = new Map(choices.map((v, i) => [v.value, i])); groups = groups.sort((x, y) => (rank.get(x.key) ?? 1e9) - (rank.get(y.key) ?? 1e9)); } // a choice field keeps its own order, as Odoo's selection fields do
    return { groups, hasMore, field: { key: g.key, label: g.label, type: g.type }, grain: dated ? gr : null };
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
    if (this.scripts) input = await this.scripts.before('create', ctx, objectId, { values: input }); // may change the values or refuse the save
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
      await this.scripts?.enqueueAfter(tx, 'create', ctx, objectId, { recordId: id }); // committed with the record
    });
    await this.cache.bump(NS(objectId));
    return this.get(ctx, objectId, id);
  }

  async update(ctx, objectId, recordId, patch) {
    const { object, fields, stored, table } = await this.schema(ctx.tenantId, objectId, { create: true });
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'edit');
    const current = await this.get(ctx, objectId, recordId);
    if (this.scripts) patch = await this.scripts.before('update', ctx, objectId, { values: patch, current, id: recordId });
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
    const changedKeys = Object.keys(patch).filter((k) => JSON.stringify(current.values[k] ?? null) !== JSON.stringify(result.fields[k]?.value ?? merged[k] ?? null));
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`update ${ident(table)} set ${sql.join([...sets, sql`updated_at = now()`, sql`updated_by = ${ctx.userId}`], sql`, `)} where tenant_id = ${ctx.tenantId} and id = ${recordId}`);
      await this.scripts?.enqueueAfter(tx, 'update', ctx, objectId, { recordId, original: current, changedKeys }); // committed with the change
    });
    await this.cache.bump(NS(objectId));
    const updated = await this.get(ctx, objectId, recordId);
    return updated;
  }

  async remove(ctx, objectId, recordId) {
    const { object, table } = await this.schema(ctx.tenantId, objectId);
    const perms = await this.#perms(ctx, object); this.access.assert(perms, 'delete');
    const current = await this.get(ctx, objectId, recordId); // the same visibility rules as reading
    if (this.scripts) await this.scripts.before('delete', ctx, objectId, { current, id: recordId });
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`delete from ${ident(table)} where tenant_id = ${ctx.tenantId} and id = ${recordId}`);
      await this.scripts?.enqueueAfter(tx, 'delete', ctx, objectId, { recordId, record: current, original: current });
    });
    await this.cache.bump(NS(objectId));
  }

  #knownKeys(fields, input) {
    const keys = new Set(fields.filter((f) => f.active).map((f) => f.key));
    const unknown = Object.keys(input).filter((k) => !keys.has(k));
    if (unknown.length) throw new ValidationError(Object.fromEntries(unknown.map((k) => [k, 'Unknown field'])));
  }
  #bind(field, v) { return bindValue(field, v); }

}

const FIELD_COMPUTED = new Set(['formula', 'rollup']);
