# Records and actions — what the sources do, and what we built from them

Everything in the "Read in the source" column was read in the code (Odoo `odoo/odoo` branch 20.0, NocoBase `main`), with file and symbol, not recalled. Anything not listed there was **not** read and is not claimed.

## Reading records

| Read in the source | Where | What we do |
|---|---|---|
| A list is `search_fetch(domain, fields, offset, limit, order)` then `web_read`. The total is `search_count(domain, limit=count_limit)` **only when the page came back full**; a short page returns `offset + len(records)` | `addons/web/models/models.py` `web_search_read`, `_format_web_search_read_results` | `RecordService.#list`: fetch `pageSize + 1`, count only when the page is full, otherwise `offset + rows` |
| `search_count` is `len(self._search(domain, limit=limit))`, and `Query.__len__` runs `SELECT COUNT(*) FROM (<select> LIMIT n) t` — a bounded count | `odoo/orm/models.py` `search_count`; `odoo/orm/query.py` `__len__` | same bounded count (cap 100 000 → `total: null`, `totalAtLeast`) |
| Odoo pages by OFFSET/LIMIT, default order `id` | `web_search_read` | **We differ:** the default (newest first) order pages by keyset (`cursor` = last `created_at` + `id`); a chosen sort uses OFFSET and is refused past 10 000 rows |
| Index per field: `index=True/'btree'/'btree_not_null'/'trigram'`; many2one defaults to `btree_not_null`; `'trigram'` = `GIN (<unaccent(col)> gin_trgm_ops)` and `ilike` is written so the index is used | `odoo/orm/fields.py` (`index`), `odoo/orm/registry.py` (index DDL), `odoo/orm/fields_textual.py` (`condition_to_sql`) | `columns.js` `indexDdl`: btree on lookup / choice / date / number columns (filter, newest first), `(col, id)` btree on sortable columns, trigram GIN on text / email / phone; only those fields are searched (Odoo's `_rec_names_search`, a declared set) |
| NocoBase `list`: when the **estimated** row count passes `SIMPLE_PAGINATION_LIMIT` the collection switches to simple pagination — `limit + 1`, `hasNext`, no count | `packages/core/actions/src/actions/list.ts` | same effect through the bounded count and `hasNext` |
| NocoBase `update` is `proxyToRepository(['filterByTk','values','whitelist','blacklist','filter','updateAssociationValues','forceUpdate','targetCollection'], 'update')` | `packages/core/actions/src/actions/update.ts` | `PATCH /records/:objectId/:id` (values only) |

## Actions (buttons)

| Read in the source | Where | What we do |
|---|---|---|
| Odoo server action types: `object_write` (update record), `object_create`, `object_copy` (duplicate), `code`, `webhook`, `multi` | `odoo/addons/base/models/ir_actions.py` `IrActionsServer.state`, `_run_action_*` | `block_actions.behavior`: `default` (the kind's own: delete, duplicate), `update_record` (fixed field values, `block_action_values`), `next_stage`. **Not built:** create record, webhook, multi, code |
| `run()`: checks access (`group_ids`, else `check_access('write')`), ignores the action when `active_model` differs (except code/multi), `_run` calls "multi" runners once with all records and others once per `active_id` | `ir_actions.py` `run`, `_run`, `_can_execute_action_on_records` | `AppService.runAction`: ids from the call, runs once per id, every write goes through `RecordService` (same permission checks as any write) |
| `multi` runs `child_ids.sorted()` in sequence order | `ir_actions.py` `_run_action_multi` | not built |
| NocoBase resource actions: `list get create update destroy`, association `add remove set toggle`, `first-or-create`, `update-or-create`; plugins `action-bulk-edit`, `-bulk-update`, `-custom-request`, `-duplicate`, `-export`, `-import`, `-print` | `packages/core/actions/src/actions/`, `packages/plugins/@nocobase/plugin-action-*` (directory names read; the plugin bodies were **not** read) | delete / duplicate / update-record run on the server; export is a streamed CSV (`GET /apps/blocks/:id/export`); print is the browser's; import, bulk edit and custom request are not built |

## Measured (tools/bench/records-bench.mjs)

2 000 000 rows in one object table (1.3 GB with indexes), 50 concurrent HTTP clients, **API, PostgreSQL and the load generator on one 4-core container**:

| Read | p50 | p99 |
|---|---|---|
| first page, newest first (distinct pages) | 68 ms | 324 ms |
| same page for everybody (cached) | 48 ms | 71 ms |
| keyset page halfway down the table | 58 ms | 116 ms |
| related list (one account's rows) | 80 ms | 132 ms |
| search by name fragment (trigram) | 693 ms | 908 ms (CPU bound: ~65 ms of index scan per search × 50 clients on 4 cores) |
| sorted by an indexed numeric column | 50 ms | 350 ms |
| one record by id | 38 ms | 49 ms |

**Not measured, not claimed:** 100 million rows; millions of simultaneous users. One node cannot serve those; the design leaves room (reads use shared single-flight caches; `shared/db` already has a read-replica pool; tables could be hash-partitioned) but none of that is built or tested.

## Bugs the measurements found (fixed)

* `ORDER BY "f"` where the select list also has `"f"::text AS "f"` sorts by the **text copy** — a text sort that cannot use an index (and sorts numbers wrongly). Order by `t."f"`.
* ~~JIT~~ — **retracted.** I first blamed PostgreSQL's JIT for 600 ms page queries and set `jit=off`. Re-measured with warm caches (JIT on vs off, count and group-by over 2 M rows) there is no difference and no JIT section appears in the plans; the 600 ms was the text-sort bug above. The setting is removed.
* Searching every text-typed column (including choice columns) forced a sequential scan; only indexed search fields are searched.
* `ALTER TABLE … ADD COLUMN IF NOT EXISTS` takes an exclusive lock even when nothing is added; columns are checked first. Index builds on a big table never run inside a request (`RecordService.reindex`, `CREATE INDEX CONCURRENTLY`).
* `AccessService` cached `Map`s; the cache stores JSON, so after a restart a Redis hit returned `{}` and every permission check failed. Plain objects now.
