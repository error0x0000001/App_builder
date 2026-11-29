# Records and actions — what the sources do, and what we built from them

Everything in the "Read in the source" column was read in the code (Odoo `odoo/odoo` branch 20.0, NocoBase `main`), with file and symbol, not recalled. Anything not listed there was **not** read and is not claimed.

## Reading records

| Read in the source | Where | What we do |
|---|---|---|
| A list is `search_fetch(domain, fields, offset, limit, order)` then `web_read`. The total is `search_count(domain, limit=count_limit)` **only when the page came back full**; a short page returns `offset + len(records)` | `addons/web/models/models.py` `web_search_read`, `_format_web_search_read_results` | `RecordService.#list`: fetch `pageSize + 1`; a count is optional and, when asked, skipped if the page was short |
| `search_count` is `len(self._search(domain, limit=limit))`, and `Query.__len__` runs `SELECT COUNT(*) FROM (<select> LIMIT n) t` — a bounded count | `odoo/orm/models.py` `search_count`; `odoo/orm/query.py` `__len__` | **No count on the hot path.** A list knows "is there a next page" from fetching one extra row. `count=capped` (first page only, opt-in; related lists use it for their title) runs the bounded count |
| Odoo pages by OFFSET/LIMIT, default order `id` | `web_search_read` | **We differ, on purpose:** no OFFSET anywhere. Every order (newest first, or any sortable column) pages by keyset — the cursor is the last row's sort value + id and the next page is `(col, id) < (value, id)` on a `(col, id)` btree, NULLs handled; page 100 000 costs what page 1 does |
| Index per field: `index=True/'btree'/'btree_not_null'/'trigram'`; many2one defaults to `btree_not_null`; `'trigram'` = `GIN (<unaccent(col)> gin_trgm_ops)` and `ilike` is written so the index is used | `odoo/orm/fields.py` (`index`), `odoo/orm/registry.py` (index DDL), `odoo/orm/fields_textual.py` (`condition_to_sql`) | `columns.js` `indexDdl`: btree on lookup / choice / date / number columns (filter, newest first), `(col, id)` btree on sortable columns, trigram GIN on text / email / phone; only those fields are searched (Odoo's `_rec_names_search`, a declared set) |
| NocoBase `list`: when the **estimated** row count passes `SIMPLE_PAGINATION_LIMIT` the collection switches to simple pagination — `limit + 1`, `hasNext`, no count | `packages/core/actions/src/actions/list.ts` | same effect through the bounded count and `hasNext` |
| NocoBase `update` is `proxyToRepository(['filterByTk','values','whitelist','blacklist','filter','updateAssociationValues','forceUpdate','targetCollection'], 'update')` | `packages/core/actions/src/actions/update.ts` | `PATCH /records/:objectId/:id` (values only) |

## Search, filter, sort, group by

| Read in the source | Where | What we do |
|---|---|---|
| A search is `Domain.and([globalDomain, …facet groups, searchPanel])` and **each facet group is `Domain.or(its active items)`** — items inside a facet are OR'd, facets are AND'd | `addons/web/static/src/search/search_model.js` `_getDomain` | `pages/apps/search/model.js` builds exactly that tree (`searchTree`); the block's own data scope plays the role of the global (action) domain and is AND'd in on the server |
| Search items: field search ("Search Name for: x", `[field, operator, value]`), predefined filters, date filters (this / last month, quarter, year), custom filter dialog | `search_model.js` `_getFieldDomain`, `_getSearchItemDomain`; `search/utils/dates.js` | `TableSearch.jsx`: the same four kinds, generated from the object's fields (the server sends which fields can be searched / grouped, with their choices) |
| Group-by is an ordered list joined with `>`; date fields group by year / quarter / month / week / day | `_getGroupBy`, `INTERVAL_OPTIONS` | Group by menu, one chip `Group by: Source > Stage` |
| Grouped data is `web_read_group(domain, groupby, aggregates, …)` → groups with `__count`, aggregates and their own `__domain`; opening a group is a `web_search_read` with that domain; subgroups are another read inside it | `addons/web/models/models.py` `formatted_read_group`, `web_read_group` | `GET /records/:id/groups` (`RecordService.readGroup`): one level, count + sum/avg/min/max, and for each group the condition (`node`) that selects its rows; the UI opens a group with an ordinary list call carrying that condition, and a second level is the same call inside the first |
| Domain operators: `in`, `not in`, `< > <= >=`, `like`/`ilike` families; `!=` and `not in` keep records where the field is empty | `odoo/orm/domains.py` (`STANDARD_CONDITION_OPERATORS`, `NEGATIVE_CONDITION_OPERATORS`) | `records/filter.js` compiles our condition tree (`eq ne gt gte lt lte between in nin contains startsWith endsWith empty notEmpty`, and/or/not) to parameterised SQL; `ne` / `nin` also match empty values |

Sorting stays a single column plus the id, by keyset (a column header or the Sort menu).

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
| first page, newest first (distinct pages) | 47 ms | 208 ms |
| same page for everybody (cached) | 32 ms | 51 ms |
| first page with the opt-in capped count | 45 ms | 209 ms |
| keyset page halfway down the table | 50 ms | 200 ms |
| related list (one account's rows) | 60 ms | 105 ms |
| sorted by an indexed column, page 1 | 31 ms | 80 ms |
| sorted by an indexed column, 1 M rows deep (keyset) | 32 ms | 154 ms |
| one record by id | 56 ms | 175 ms |
| **search by name fragment (trigram)** | **558 ms** | **11 s — 5 % of requests hit the 8 s statement timeout** |

Search is the weak spot and is not fixed: every synthetic name starts with the same word, so each pattern drags long trigram posting lists through the GIN index, and 50 clients on 4 shared cores make it worse. Real names vary more, but I have not measured real data.

**Not measured, not claimed:** 100 million rows; millions of simultaneous users. One node cannot serve those; the design leaves room (reads use shared single-flight caches; `shared/db` already has a read-replica pool; tables could be hash-partitioned) but none of that is built or tested.

## Bugs the measurements found (fixed)

* `ORDER BY "f"` where the select list also has `"f"::text AS "f"` sorts by the **text copy** — a text sort that cannot use an index (and sorts numbers wrongly). Order by `t."f"`.
* ~~JIT~~ — **retracted.** I first blamed PostgreSQL's JIT for 600 ms page queries and set `jit=off`. Re-measured with warm caches (JIT on vs off, count and group-by over 2 M rows) there is no difference and no JIT section appears in the plans; the 600 ms was the text-sort bug above. The setting is removed.
* Searching every text-typed column (including choice columns) forced a sequential scan; only indexed search fields are searched.
* `ALTER TABLE … ADD COLUMN IF NOT EXISTS` takes an exclusive lock even when nothing is added; columns are checked first. Index builds on a big table never run inside a request (`RecordService.reindex`, `CREATE INDEX CONCURRENTLY`).
* `AccessService` cached `Map`s; the cache stores JSON, so after a restart a Redis hit returned `{}` and every permission check failed. Plain objects now.


## NocoBase actions, read in the code (second pass)

Read: `plugin-action-{bulk-update,bulk-edit,duplicate}/src/server` (empty plugins: **no server code**, the client composes the core `update` / `create`
resource actions), `plugin-action-custom-request/src/server/actions/send.ts` + `collections/customRequest.ts`, `plugin-action-export/src/server/actions/export-xlsx.ts`,
`packages/core/client/src/schema-component/antd/action/Action.Designer.tsx` (every per-button setting: `ButtonEditor`, `AssignedFieldValues`, `SkipValidation`,
`AfterSuccess`, `SecondConFirm`, `RefreshDataBlockRequest`), `modules/actions/{submit,update-record,save-record}/*Settings.tsx` (which settings each button offers), and
`docs/docs/en/interface-builder/actions/**` (per-type docs).

| NocoBase setting | Where | Ours |
|---|---|---|
| Edit button: title, icon, icon only, colour, type (default / primary / dashed / text / danger) | `ButtonEditor` | label, icon, style (4). **Added:** icon only |
| Linkage rules: show / hide / enable / disable a button by a condition on the record, user, device | `SchemaSettingsLinkageRules`, `linkage-rule.md` | **Added** `linkage` (condition tree + effect), evaluated on the server per record |
| Secondary confirmation: title + content, variables | `SecondConFirm` | **Added** `confirm_*` (was delete only) |
| Assign field values (constant or variable) | `AssignedFieldValues` | `block_action_values` (update_record) — kept |
| Skip required validation | `SkipValidation` | **Added** `skip_validation` (submit) |
| After successful submission: message, auto / manual close, stay / previous / redirect (link with variables), refresh blocks | `AfterSuccess` | **Added** `after_success` |
| Popup: drawer / dialog / sub-page, size large / medium / small | `edit-popup.md` | open mode kept; **added** `popup_size` |
| Bind workflow: before / after action events, several, sync first | `bind-workflow.md` | **Scripts replace workflows:** `before_script_id` / `after_script_id` on a button |
| Link action: URL with variables, new window | `link.md` | **Added** kind `link` |
| Custom request: method, URL, headers, params, body, timeout, response type, roles; server-side axios | `send.ts` | a script with `http.request` (same job, no second mechanism) |
| Bulk update / bulk edit: scope selected / all, assigned values; edit modes do not update / change to / clear | `bulk-update.md`, `bulk-edit.md` | see "Bulk" below |
| Duplicate: direct, or into a form with template fields; skips keys, unique, sequence, password, created / updated | `duplicate.md` | direct duplicate only (filters the same fields); form mode **not built** |
| Export: chosen fields (3 levels), xlsx, one export at a time (mutex) | `export-xlsx.ts` | CSV streamed; field choice **not built** |
| Import: xlsx template, per-type parsing | `import.md` | **not built** |
