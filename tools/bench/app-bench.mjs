// Whole-app capacity test: a realistic mix of what people do (open pages, browse and search records, edit, chat, admin lists), driven through
// the real HTTP API at rising concurrency, reporting throughput, latency percentiles, errors and the CPU the server cores used.
//   node --env-file=.env.bench tools/bench/app-bench.mjs seed [users=60] [rows=300000]     (boots the API in-process once to build the data)
//   API=http://127.0.0.1:4100/api/v1 node tools/bench/app-bench.mjs run [levels=10,25,50,100,200] [seconds=20]
// Intended setup (the "small box"): server side pinned to cores 0-1 (taskset -c 0,1: API, Postgres, Redis), this client on the other cores.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { v7 as uuidv7 } from 'uuid';

const SEED = process.env.SEED_FILE ?? '/tmp/bench-seed.json';
const [cmd = 'run', ...args] = process.argv.slice(2);

// --------------------------------------------------------------------------------------------------------------------------------- seed
if (cmd === 'seed') {
  const { startServer, registerUser, Client, PASSWORD, uniqueEmail } = await import('../../backend/tests/helpers.js');
  const { pool } = await import('../../backend/src/shared/db/index.js');
  const [users = 60, rows = 300_000] = args.map(Number);
  const server = await startServer();
  const owner = (await registerUser(server)); const boss = owner.client;
  const me = (await boss.get('/me')).body; const tenantId = me.activeTenantId;
  const people = [];
  for (let i = 0; i < users; i += 1) {
    const email = uniqueEmail(); await boss.post(`/tenants/${tenantId}/invitations`, { invitations: [{ email, role: 'member' }] });
    const token = new URL(server.mailTo(email, 'invitation').data.url).searchParams.get('token');
    const c = new Client(server.base);
    await c.post('/invitations/accept', { token, firstName: `User${i}`, lastName: 'Bench', password: PASSWORD, acceptTerms: true });
    await c.post(`/tenants/${tenantId}/switch`);
    people.push({ email, id: (await c.get('/me')).body.user.id });
  }
  const obj = (await boss.post('/objects', { key: 'Deal', label: 'Deal', pluralLabel: 'Deals' })).body.object;
  const stages = { values: ['new', 'open', 'won', 'lost', 'paused'].map((v) => ({ value: v, label: v })) };
  for (const f of [{ key: 'name', label: 'Name', type: 'text' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'stage', label: 'Stage', type: 'picklist', settings: stages }, { key: 'amount', label: 'Amount', type: 'decimal' }, { key: 'closing', label: 'Closing', type: 'date' }]) await boss.post(`/objects/${obj.id}/fields`, { settings: {}, ...f });
  // everyone may work with deals (members read and write)
  await boss.post('/scripts', { name: 'On new deal', description: '', enabled: true, triggerKind: 'after_create', objectId: obj.id, changedFields: [], preCondition: null, condition: null, timeoutMs: 3000, code: 'return 1;' }); // exercises the queue on every create
  await boss.post('/apps', { key: 'sales', label: 'Sales' });
  const route = (await boss.get('/apps/sales')).body.routes[0]; const page = (await boss.get(`/apps/pages/${route.id}`)).body;
  const block = (await boss.post(`/apps/tabs/${page.tabId}/blocks`, { kind: 'table', objectId: obj.id })).body;
  await boss.post(`/records/${obj.id}`, { values: { name: 'warm-up' } });
  const table = `rec_${obj.id.replace(/-/g, '')}`; const psql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-At', '-c', q], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
  const cols = JSON.parse(psql(`select json_object_agg(key, 'f_' || replace(id::text, '-', '')) from fields where object_id = '${obj.id}'`));
  const ws = psql(`select id from workspaces where tenant_id = '${tenantId}' order by created_at limit 1`);
  console.log(`loading ${rows.toLocaleString()} deals…`);
  for (let done = 0; done < rows; done += 100_000) {
    const n = Math.min(100_000, rows - done);
    psql(`set synchronous_commit = off; insert into ${table} (id, tenant_id, workspace_id, created_at, updated_at, ${cols.name}, ${cols.email}, ${cols.stage}, ${cols.amount}, ${cols.closing}) select gen_random_uuid(), '${tenantId}', '${ws}', now() - ((${done} + g) * interval '30 seconds'), now(), 'Customer ' || md5((${done} + g)::text), 'user' || (${done} + g) || '@example.com', (array['new','open','won','lost','paused'])[1 + (g % 5)], (random() * 10000)::numeric(12,2), current_date + (g % 365) from generate_series(1, ${n}) g`);
  }
  await server.container.records.reindex(tenantId, obj.id); // indexes of a big table are built outside any request
  psql(`analyze ${table}`);
  const ids = psql(`select id from ${table} order by random() limit 3000`).split('\n');
  // chat: each person has a DM with the next one
  const clients = []; for (const p of people) { const c = new Client(server.base); await c.post('/auth/login', { email: p.email, password: PASSWORD }); await c.post(`/tenants/${tenantId}/switch`); clients.push(c); }
  const convs = [];
  for (let i = 0; i < people.length; i += 1) {
    const j = (i + 1) % people.length; const conv = (await clients[i].post('/chat/dm', { userId: people[j].id })).body.conversation.id; convs.push(conv);
    for (let k = 0; k < 15; k += 1) await clients[i].post(`/chat/conversations/${conv}/messages`, { id: uuidv7(), body: `hello ${k}` });
  }
  writeFileSync(SEED, JSON.stringify({ tenantId, ownerEmail: owner.email, objectId: obj.id, routeId: route.id, blockId: block.id, people, convs, ids, rows }));
  console.log(`seeded: ${users} users, ${rows.toLocaleString()} deals, ${convs.length} chats → ${SEED}`);
  await server.stop(); process.exit(0);
}

// ----------------------------------------------------------------------------------------------------------------------------------- run
const BASE = process.env.API ?? 'http://127.0.0.1:4100/api/v1';
const PASSWORD = 'Sup3rSecret-pass';
const seed = JSON.parse(readFileSync(SEED, 'utf8'));
const [levelsArg = '10,25,50,100,200', secondsArg = '20'] = args; const levels = levelsArg.split(',').map(Number); const seconds = Number(secondsArg);
const rnd = (n) => Math.floor(Math.random() * n); const pick = (a) => a[rnd(a.length)];
const ipOf = (i) => `10.${(i >> 8) & 255}.${i & 255}.${1 + (i % 250)}`;

class User {
  constructor(i, email) { this.i = i; this.email = email; this.etag = null; this.token = null; this.conv = seed.convs[i % seed.convs.length]; }
  async req(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ipOf(this.i), 'X-Forwarded-Proto': 'https', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); return { status: res.status, text, headers: res.headers };
  }
  async login() {
    const r = await this.req('POST', '/auth/login', { email: this.email, password: PASSWORD }); const j = JSON.parse(r.text); this.token = j.accessToken;
    const m = await this.req('POST', `/tenants/${seed.tenantId}/switch`); const k = JSON.parse(m.text); if (k.accessToken) this.token = k.accessToken;
  }
}
import { readdirSync } from 'node:fs';
const group = (comm, cmd) => (/postgres/.test(comm) ? 'postgres' : /redis/.test(comm) ? 'redis' : /node/.test(comm) && /services\/api/.test(cmd) ? 'api (node)' : null);
const procTicks = () => { const t = new Map(); for (const pid of readdirSync('/proc').filter((x) => /^\d+$/.test(x))) { try { const st = readFileSync(`/proc/${pid}/stat`, 'utf8'); const comm = st.slice(st.indexOf('(') + 1, st.lastIndexOf(')')); const f = st.slice(st.lastIndexOf(')') + 2).split(' '); const g = group(comm, readFileSync(`/proc/${pid}/cmdline`, 'utf8')); if (g) t.set(pid, { g, ticks: Number(f[11]) + Number(f[12]) }); } catch { /* process ended */ } } return t; };
const shareOf = (a, b, secs) => { const out = {}; for (const [pid, x] of b) { const y = a.get(pid); if (y) out[x.g] = (out[x.g] ?? 0) + (x.ticks - y.ticks); } return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Math.round((v / 100 / secs) * 100)])); };
const cpuTimes = () => readFileSync('/proc/stat', 'utf8').split('\n').filter((l) => /^cpu[01] /.test(l)).map((l) => l.trim().split(/\s+/).slice(1).map(Number)).map((a) => ({ busy: a[0] + a[1] + a[2] + a[5] + a[6], total: a.reduce((x, y) => x + y, 0) }));
const O = seed.objectId;
const SELECTIVE = process.env.SEARCH === 'selective'; // selective = what people really type (a name, an email: a handful of matches); default = worst case (a fragment that matches thousands of rows)
const hex = () => rnd(65536).toString(16).padStart(4, '0');
const listTerm = () => (SELECTIVE ? pick([`Customer ${hex()}`, `user${rnd(300000)}@`, `Customer ${hex()}`]) : pick(['Customer a', 'Customer 7', 'user12', 'Customer ff']));
const globalTerm = () => (SELECTIVE ? pick([`user${rnd(300000)}`, `Customer ${hex()}`, 'sales', 'bench']) : pick(['cust', 'user1', 'sales', 'bench']));
// ---------------------------------------------------------------------------------------------------------------------------- queue burst
if (cmd === 'queue') {
  const [n = 3000, conc = 20] = args.map(Number); const psql = (qq) => execFileSync('psql', [process.env.DATABASE_URL, '-At', '-c', qq], { encoding: 'utf8' }).trim();
  const people = seed.people.map((p, i) => new User(i, p.email)); for (let i = 0; i < people.length; i += 10) await Promise.all(people.slice(i, i + 10).map((u) => u.login()));
  const since = psql('select now()'); let sent = 0; let failed = 0; const t0 = Date.now();
  await Promise.all(Array.from({ length: conc }, async (_, v) => { const u = people[v % people.length]; while (sent < n) { sent += 1; const r = await u.req('POST', `/records/${seed.objectId}`, { values: { name: `Burst ${uuidv7().slice(-8)}`, stage: 'new', amount: '1' } }, { 'Idempotency-Key': uuidv7() }).catch(() => ({ status: 0 })); if (r.status !== 201) failed += 1; } }));
  const createSecs = (Date.now() - t0) / 1000; const open = () => Number(psql(`select count(*) from pgboss.job where name in ('scripts-event','scripts-run') and state in ('created','retry','active') and created_on >= '${since}'`));
  console.log(`created ${n - failed} records in ${createSecs.toFixed(1)} s (${Math.round((n - failed) / createSecs)}/s, ${failed} refused); each queues an after-script`);
  let peak = open(); const w0 = Date.now(); while (open() > 0 && Date.now() - w0 < 120_000) { peak = Math.max(peak, open()); await new Promise((r) => setTimeout(r, 250)); }
  const done = Number(psql(`select count(*) from pgboss.job where name = 'scripts-run' and state = 'completed' and created_on >= '${since}'`)); const lag = (Date.now() - w0) / 1000;
  console.log(`queue backlog right after the burst: ${peak} jobs; fully drained ${lag.toFixed(1)} s later; scripts executed: ${done} of ${n - failed}`);
  const fail = psql(`select name, state, count(*) from pgboss.job where created_on >= '${since}' and state in ('failed','retry') group by 1,2`); if (fail) console.log('failed jobs:', fail);
  process.exit(0);
}

const owner = new User(9999, seed.ownerEmail);
const OPS = [
  [22, 'page', (u) => u.req('GET', `/apps/pages/${seed.routeId}`, undefined, u.etag ? { 'If-None-Match': u.etag } : {}).then((r) => { u.etag = r.headers.get('etag') ?? u.etag; return r; }), (s) => s === 200 || s === 304],
  [20, 'list', (u) => u.req('GET', `/records/${O}?pageSize=20${pick(['', '&sort=amount&dir=desc', '&sort=closing&dir=asc'])}`), (s) => s === 200],
  [8, 'search-in-list', (u) => u.req('GET', `/records/${O}?pageSize=20&q=${encodeURIComponent(listTerm())}`), (s) => s === 200],
  [10, 'get', (u) => u.req('GET', `/records/${O}/${pick(seed.ids)}`), (s) => s === 200],
  [8, 'global-search', (u) => u.req('GET', `/search?q=${encodeURIComponent(globalTerm())}`), (s) => s === 200],
  [6, 'me', (u) => u.req('GET', '/me'), (s) => s === 200],
  [8, 'block-data', (u) => u.req('GET', `/apps/blocks/${seed.blockId}/data?pageSize=20`), (s) => s === 200],
  [3, 'chat-inbox', (u) => u.req('GET', '/chat/conversations'), (s) => s === 200],
  [4, 'chat-send', (u) => u.req('POST', `/chat/conversations/${u.conv}/messages`, { id: uuidv7(), body: `msg ${Date.now()}` }), (s) => s === 201],
  [5, 'create', (u) => u.req('POST', `/records/${O}`, { values: { name: `New ${uuidv7().slice(-8)}`, stage: pick(['new', 'open']), amount: String(rnd(5000)) } }, { 'Idempotency-Key': uuidv7() }), (s) => s === 201],
  [3, 'update', (u) => u.req('PATCH', `/records/${O}/${pick(seed.ids)}`, { values: { stage: pick(['open', 'won', 'lost']) } }), (s) => s === 200],
  [3, 'setup-list', () => owner.req('GET', '/setup/pages/users/records?limit=20'), (s) => s === 200], // an administrator's list
];
const total = OPS.reduce((n, o) => n + o[0], 0);
const choose = () => { let r = Math.random() * total; for (const o of OPS) { r -= o[0]; if (r <= 0) return o; } return OPS[0]; };
const pct = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))] : 0);

const users = seed.people.map((p, i) => new User(i, p.email));
console.log(`logging in ${users.length} people…`);
for (let i = 0; i < users.length; i += 10) await Promise.all(users.slice(i, i + 10).map((u) => u.login()));
await owner.login();
const stats = {};
console.log(`searches: ${SELECTIVE ? 'selective (a name or email: a handful of matches)' : 'worst case (fragments matching thousands of rows)'}`);
console.log(`mix: ${OPS.map((o) => `${o[1]} ${o[0]}%`).join(', ')}`);
console.log('\nusers | req/s | p50 ms | p95 ms | p99 ms | errors | 429 | server CPU (2 cores)');
const results = [];
for (const level of levels) {
  const lat = []; let ok = 0; let bad = 0; let limited = 0; const per = {}; const before = cpuTimes(); const ticks0 = procTicks(); const t0 = Date.now(); const end = t0 + seconds * 1000;
  await Promise.all(Array.from({ length: level }, async (_, v) => {
    const u = users[v % users.length];
    while (Date.now() < end) {
      const [, name, run, good] = choose(); const s = performance.now();
      let r; try { r = await run(u); } catch { bad += 1; continue; }
      const ms = performance.now() - s;
      if (r.status === 401) { await u.login().catch(() => {}); }
      if (r.status === 429) { limited += 1; continue; }
      if (good(r.status)) { ok += 1; lat.push(ms); (per[name] ??= []).push(ms); } else { bad += 1; (stats[`${name}:${r.status}`] ??= 0); stats[`${name}:${r.status}`] += 1; }
    }
  }));
  const secs = (Date.now() - t0) / 1000; const after = cpuTimes(); const share = shareOf(ticks0, procTicks(), secs);
  const cpu = after.map((a, i) => Math.round(((a.busy - before[i].busy) / (a.total - before[i].total)) * 100));
  lat.sort((a, b) => a - b);
  const row = { level, rps: Math.round(ok / secs), p50: pct(lat, 50), p95: pct(lat, 95), p99: pct(lat, 99), errors: bad, limited, cpu, share };
  results.push({ ...row, per: Object.fromEntries(Object.entries(per).map(([k, v]) => { v.sort((a, b) => a - b); return [k, { n: v.length, p50: pct(v, 50), p95: pct(v, 95), p99: pct(v, 99) }]; })) });
  console.log(`${String(level).padStart(5)} | ${String(row.rps).padStart(5)} | ${row.p50.toFixed(0).padStart(6)} | ${row.p95.toFixed(0).padStart(6)} | ${row.p99.toFixed(0).padStart(6)} | ${String(bad).padStart(6)} | ${String(limited).padStart(3)} | ${cpu.join('% / ')}%  [${Object.entries(share).map(([k, v]) => `${k} ${v}%`).join(', ')}]`);
}
const best = results.reduce((a, b) => (b.rps > a.rps ? b : a));
console.log(`\nhighest throughput: ${best.rps} req/s at ${best.level} concurrent users (p95 ${best.p95.toFixed(0)} ms)`);
console.log('\nlatency by operation at the highest level tested (p50 / p95 / p99 ms):');
for (const [k, v] of Object.entries(results.at(-1).per)) console.log(`  ${k.padEnd(15)} n=${String(v.n).padStart(6)}  ${v.p50.toFixed(0)} / ${v.p95.toFixed(0)} / ${v.p99.toFixed(0)}`);
if (Object.keys(stats).length) console.log('\nnon-success responses:', stats);
writeFileSync('/tmp/bench-results.json', JSON.stringify(results, null, 1));
