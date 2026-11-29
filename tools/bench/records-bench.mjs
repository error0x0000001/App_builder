// Measures the record tables at scale. Creates a throw-away object "Bench" (Setup › Object Manager shows it), fills its table with N rows
// straight in SQL, then drives the real HTTP API with concurrent readers and prints latency percentiles per read pattern.
// Usage: node tools/bench/records-bench.mjs [rows=2000000] [concurrency=50] [requests=400]      (API on :4000, demo owner from seed-lead-page)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { indexDdl } from '../../backend/src/modules/records/columns.js';
const BASE = process.env.API ?? 'http://localhost:4000/api/v1';
const [N = 2_000_000, C = 50, R = 400] = process.argv.slice(2, 5).map(Number); const only = process.argv[5]; // optional: run just the scenarios whose name contains this text
const env = Object.fromEntries(readFileSync(new URL('../../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const psql = (q) => execFileSync('psql', [env.DATABASE_URL, '-At', '-c', q], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
let token; const jar = new Map();
async function call(method, path, body, ok = []) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const l of res.headers.getSetCookie()) { const [p] = l.split(';'); const [n, ...v] = p.split('='); jar.set(n, v.join('=')); }
  const text = await res.text(); const json = text ? JSON.parse(text) : null; if (json?.accessToken) token = json.accessToken;
  if (res.status >= 400 && !ok.includes(res.status)) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 200)}`);
  return json;
}
await call('POST', '/auth/login', { email: 'demo.owner@example.com', password: 'Sup3rSecret-pass' });
const existing = (await call('GET', '/objects?limit=200')).items.find((o) => o.key === 'Bench');
let object = existing;
if (!object) {
  object = (await call('POST', '/objects', { key: 'Bench', label: 'Bench row', pluralLabel: 'Bench rows', icon: 'layers' })).object;
  const stages = { values: ['new', 'open', 'won', 'lost', 'paused'].map((v) => ({ value: v, label: v })) };
  for (const f of [{ key: 'name', label: 'Name', type: 'text' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'stage', label: 'Stage', type: 'picklist', settings: stages }, { key: 'amount', label: 'Amount', type: 'decimal' }, { key: 'owner', label: 'Account', type: 'lookup', settings: { target: 'Bench' } }]) await call('POST', `/objects/${object.id}/fields`, { settings: {}, ...f });
}
await call('POST', `/records/${object.id}`, { values: { name: 'warm-up' } }); // creates the table and its indexes
const table = `rec_${object.id.replace(/-/g, '')}`;
const cols = JSON.parse(psql(`select json_object_agg(key, 'f_' || replace(id::text, '-', '')) from fields where object_id = '${object.id}'`));
const tenant = psql(`select tenant_id from objects where id = '${object.id}'`);
const ws = psql(`select id from workspaces where tenant_id = '${tenant}' order by created_at limit 1`);
const have = Number(psql(`select count(*) from ${table}`));
if (have < N) {
  console.log(`loading ${(N - have).toLocaleString()} rows…`); const t0 = Date.now();
  const owners = 20000; // accounts: every row points at one of 20 000 ids, so a related list has ~N/20000 rows
  for (let done = have; done < N; done += 500_000) {
    const n = Math.min(500_000, N - done);
    psql(`set synchronous_commit = off; insert into ${table} (id, tenant_id, workspace_id, created_at, updated_at, ${cols.name}, ${cols.email}, ${cols.stage}, ${cols.amount}, ${cols.owner})
      select gen_random_uuid(), '${tenant}', '${ws}', now() - ((${done} + g) * interval '2 seconds'), now(), 'Customer ' || md5((${done} + g)::text), 'user' || (${done} + g) || '@example.com', (array['new','open','won','lost','paused'])[1 + (g % 5)], ((g::bigint * 7919) % 100000) / 100.0,
      ('00000000-0000-4000-8000-' || lpad(((g % ${owners}))::text, 12, '0'))::uuid from generate_series(1, ${n}) g`);
  }
  psql(`analyze ${table}`); console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
// indexes: a big table is indexed from outside the request path (what RecordService.reindex does), so the bench does the same
const stored = JSON.parse(psql(`select coalesce(json_agg(json_build_object('id', id, 'type', type)), '[]') from fields where object_id = '${object.id}' and active`));
for (const row of psql(`select indexname from pg_indexes where tablename = '${table}' and indexname not like '%pkey' and indexname not like 'i\\_%'`).split('\n').filter(Boolean)) psql(`drop index if exists "${row}"`); // older, truncated names
const have_ix = new Set(psql(`select indexname from pg_indexes where tablename = '${table}'`).split('\n'));
for (const i of indexDdl(object.id, stored)) if (!have_ix.has(i.name)) { console.log(`building ${i.name}…`); psql(`set statement_timeout = 0; ${i.ddl}`); }
psql(`analyze ${table}`);
console.log(`table ${table}: ${Number(psql(`select count(*) from ${table}`)).toLocaleString()} rows, ${psql(`select pg_size_pretty(pg_total_relation_size('${table}'))`)} with indexes\n`);

const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
async function run(name, make, { requests = R, concurrency = C } = {}) {
  if (only && !name.includes(only)) return;
  const lat = []; const codes = {}; let next = 0; let failed = 0; const t0 = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    for (;;) { const i = next++; if (i >= requests) return; const s = performance.now(); try { const r = await fetch(BASE + make(i), { headers: { Authorization: `Bearer ${token}` } }); codes[r.status] = (codes[r.status] ?? 0) + 1; if (!r.ok) failed++; await r.arrayBuffer(); } catch { failed++; } lat.push(performance.now() - s); }
  }));
  lat.sort((a, b) => a - b); const wall = (performance.now() - t0) / 1000;
  console.log(`${name.padEnd(46)} p50 ${pct(lat, 50).toFixed(0).padStart(5)} ms   p95 ${pct(lat, 95).toFixed(0).padStart(5)} ms   p99 ${pct(lat, 99).toFixed(0).padStart(5)} ms   ${(requests / wall).toFixed(0).padStart(5)} req/s${failed ? `   FAILED ${failed} ${JSON.stringify(codes)}` : ''}`);
}
const mid = psql(`select created_at::text || '|' || id from ${table} order by created_at desc offset ${Math.floor(N / 2)} limit 1`);
const midSorted = psql(`select 'v' || ${cols.amount}::text || '|' || id from ${table} order by ${cols.amount} desc, id desc offset ${Math.floor(N / 2)} limit 1`);
const someOwner = (i) => `00000000-0000-4000-8000-${String(i % 20000).padStart(12, '0')}`;
const sample = psql(`select id from ${table} offset ${Math.floor(N / 3)} limit 1`);
console.log(`${C} concurrent clients, ${R} requests each scenario\n`);
await run('first page, newest first (distinct pages)', (i) => `/records/${object.id}?pageSize=${1 + (i % 100)}`);
await run('first page, same page for everybody (cached)', () => `/records/${object.id}?pageSize=20`);
await run('first page WITH a capped count (opt-in)', (i) => `/records/${object.id}?count=capped&pageSize=${1 + (i % 100)}`);
await run('keyset page, halfway down the table', (i) => `/records/${object.id}?pageSize=${1 + (i % 100)}&cursor=${encodeURIComponent(mid)}`);
await run('related list (rows of one account)', (i) => `/records/${object.id}?related=owner:${someOwner(i)}`);
await run('search by name fragment (trigram index)', (i) => `/records/${object.id}?q=${encodeURIComponent(`ustomer ${(i * 2654435761 >>> 0).toString(16).slice(0, 5)}`)}`);
await run('sorted by amount, 1M rows deep (keyset)', (i) => `/records/${object.id}?sort=amount&dir=desc&pageSize=${1 + (i % 100)}&cursor=${encodeURIComponent(midSorted)}`);
await run('sorted by amount, page 1', (i) => `/records/${object.id}?sort=amount&dir=desc&pageSize=${1 + (i % 100)}`);
await run('one record by id', () => `/records/${object.id}/${sample}`);
console.log('\n(aggregates run in the apps layer: charts and stat cards, cached 30 s and served stale while refreshing)');
