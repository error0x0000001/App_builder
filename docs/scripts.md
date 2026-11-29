# Scripts

Scripts replace workflows. NocoBase workflows (collection events, schedules, custom-action triggers, request interception) and Odoo's
automated actions + server actions (`base_automation`, `ir.actions.server`) all do the same thing: *when X happens, run these steps*.
Here that is one thing: **code with a trigger**.

## Triggers
| Trigger | Runs | NocoBase | Odoo |
|---|---|---|---|
| `button` / `manual` | when a record button (behaviour "Runs a script") is clicked, or from the Test run panel | custom action trigger | server action |
| `before_create/update/delete` | inline, inside the save; may change values or `reject("…")` | request interception / sync collection trigger | `create`/`write` override, `on_*` pre |
| `after_create/update/delete` | queued on pg-boss `scripts-run` after commit (inline when `SCRIPTS_INLINE`) | async collection trigger | `base_automation` on_create / on_write / on_unlink |
| `schedule` | pg-boss `scripts-cron`, 5-field cron + time zone + workspace | schedule trigger (static) | time based |

Update triggers can be limited to `changedFields`, a `preCondition` (what the record matched before) and a `condition` (what it matches now)
— the same condition tree as data scopes (`modules/objects/engine/conditions.js`).

## Sandbox (`modules/scripts/sandbox.js`)
QuickJS compiled to WASM (`quickjs-emscripten`, asyncify build). No Node globals, no `require`, no timers. Limits: wall-clock deadline
(`timeoutMs`, 100–30000), 8 MB memory, 512 KB stack, capped log size, at most 100 `db`, 10 `http`, 10 `notify` calls per run.
Globals: `record`, `original`, `changes`, `user`, `params`, `db.find/count/get/create/update/delete`, `http.request` (public hosts only, 256 KB),
`notify`, `reject(message)`, `console.log`. A script acts **as the person who triggered it**: every `db` call goes through `RecordService`
(field rules, validation, access scope). Scripts that write records can trigger other scripts up to depth 3.

## API (admin only) — `/api/v1/scripts`
`GET /`, `POST /`, `GET|PATCH|DELETE /:id`, `POST /check` (syntax), `POST /:id/run` (`{recordId?, params?}`), `GET /:id/runs` (last 200).
Tables: `scripts`, `script_runs`, `block_actions.script_id` (migration 0053).

## UI
`/app/scripts` (admin): list, code editor with live syntax check, Trigger tab, Test run, Runs. Studio → block → Buttons → "When clicked" → Runs a script.
A script's returned `{ message }` is shown under the button.

## Not built
Date-field schedules (cron only), inbound webhook trigger, approvals/manual-task pauses, per-script secrets, versioned code.
