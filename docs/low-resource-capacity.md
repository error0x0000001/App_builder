# What a small box can carry

Measured, not estimated. **Server side: 2 CPU cores shared by everything** (2 API workers with the queue consumers embedded, PostgreSQL 16 with
2 GB shared buffers, Redis, pg-boss queue). The load generator ran on the other cores. Data: 60 people, one object with **300 000 records** (311 MB
database), 60 chats. Tool: `tools/bench/app-bench.mjs` (`seed`, `run`, `queue`). Memory could not be capped in the test sandbox (16 GB host): the numbers
below are what each part actually used.

## Mixed workload, closed loop (every virtual user fires the next request as soon as the last one is answered)
Mix: pages 22 %, record lists 20 %, search in a list 8 %, record by id 10 %, global search 8 %, `/me` 6 %, block data 8 %, chat 7 %, create 5 %, update 3 %, admin lists 3 %.

| Setup | Throughput | p50 / p95 / p99 at 25 users | at 100 users |
|---|---|---|---|
| default (worst-case searches that match thousands of rows) | **≈ 690–750 req/s** | 23 / 103 / 157 ms | 111 / 448 / 688 ms |
| selective searches (a name or an e-mail) | **≈ 700–750 req/s** | 25 / 99 / 166 ms | 95 / 390 / 583 ms |
| `L2_CACHE=off` (no Redis cache) | ≈ 760 req/s | 26 / 110 / 176 ms | 94 / 384 / 614 ms |
| one API worker (`API_WORKERS=1`) | ≈ 650–750 req/s | 28 / 111 / 160 ms | 104 / 425 / 642 ms |

No errors in any run. Both cores are at 100 % from about 25 concurrent users, so **throughput stops growing there and extra users only wait longer**.
CPU split at saturation: PostgreSQL ≈ 1.1–1.2 cores, API ≈ 0.75–0.9 core, Redis ≈ 3 %. Unloaded, a request costs about 2 ms.

**In people:** if someone acts about every 10 s, 700 req/s is about 7 000 people working at once; at one action every 30 s, about 20 000. Treat the first number as the comfortable one.

## Writes and the queue
* Burst of 5 000 record creations at 30 concurrent clients: **369 creates/s** sustained, each queueing an after-script.
* The queue backlog (≈ 3 700 jobs right after the burst) drained **38 s later**; all 5 000 scripts ran exactly once, none failed (≈ 190 jobs/s while the CPU was saturated).
* Mixed run: the queue never fell more than a few dozen jobs behind.

## Memory (loaded, after ~150 000 requests)
API workers ≈ 0.8 GB each (they retire themselves at `API_MAX_RSS_MB`, default 1 GB), PostgreSQL ≈ 2 GB shared buffers + ≈ 0.6 GB backends, Redis ≈ 10 MB.
Total ≈ 4–5 GB, which fits 8 GB. Redis is optional: with `L2_CACHE=off` throughput did not drop.

## Where the time goes (found with the statement log) and what was changed because of it
* **Record lists were cached per person**, so 60 people never shared a result. The key now carries the person only when their sharing scope is "own"; read permission is still checked first.
* **The workspace check ran ~2.5 times per request**; it is now remembered for 2 s (and forgotten at once by any change made in the same process).
* **Queue workers took 5 jobs per poll**, which capped throughput and backed the queue up. They now take 25 per poll, handle 5 at a time, and a failing job fails alone (before, one failure repeated its whole batch).
* **Search is the heaviest query**: a fragment such as "cust" matches almost every row and costs ≈ 45 ms of database time (72 % of all database time in the worst-case mix, with only 8 % of the requests). Global search is still cached per person; sharing that cache between people who see the same things is the next step.

## Settings for a 2-core / 8 GB box
`API_WORKERS=2`, `WORKER_EMBEDDED=true` (no separate worker service), `DB_POOL_MAX=14` per API worker, PostgreSQL `shared_buffers=2GB`, `max_connections=100`.
Redis is optional (`L2_CACHE=off`). Everything is at-least-once: jobs are retried with backoff, writes accept an `Idempotency-Key`, and the Setup › Background Jobs page shows what is queued, running, done or failed and why.
