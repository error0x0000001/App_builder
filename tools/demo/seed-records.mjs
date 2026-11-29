const BASE = process.env.API ?? 'http://localhost:4000/api/v1';
const [email = 'demo.owner@example.com', password = 'Sup3rSecret-pass'] = process.argv.slice(2);
let token; const jar = new Map();
async function call(method, path, body, ok = []) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const l of res.headers.getSetCookie()) { const [p] = l.split(';'); const [n, ...v] = p.split('='); jar.set(n, v.join('=')); }
  const text = await res.text(); const json = text ? JSON.parse(text) : null; if (json?.accessToken) token = json.accessToken;
  if (res.status >= 400 && !ok.includes(res.status)) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
  return json;
}
await call('POST', '/auth/login', { email, password });
// Real records for the CRM demo (Lead, Deal, Task live in their own tables). Run after tools/demo/seed-lead-page.mjs.
// Usage: node tools/demo/seed-records.mjs [leads=24]
const N = Number(process.argv[4] ?? 24);
const objects = (await call('GET', '/objects?limit=200')).items;
const by = (k) => objects.find((o) => o.key === k) ?? (() => { throw new Error(`Run tools/demo/seed-lead-page.mjs first (no ${k})`); })();
const [lead, deal, task] = [by('Prospect'), by('Deal'), by('Errand')];
for (const o of [task, deal, lead]) { // start clean
  for (;;) { const page = await call('GET', `/records/${o.id}?pageSize=100`); if (!page.items.length) break; for (const r of page.items) await call('DELETE', `/records/${o.id}/${r.id}`); }
}
const companies = ['Northwind Traders', 'Acme Corp', 'Globex', 'Initech', 'Umbrella Labs', 'Stark Supply', 'Wayne Freight', 'Hooli', 'Soylent', 'Vandelay', 'Wonka', 'Tyrell'];
const people = ['Priya Sharma', 'Marcus Chen', 'Elena Rossi', 'Tomás Alvarez', 'Aisha Khan', 'Noah Fischer', 'Mei Tanaka', 'Oliver Grant'];
const stages = ['new', 'contacted', 'qualified', 'won', 'lost']; const sources = ['web', 'referral', 'event', 'partner'];
const dealStages = ['proposal', 'negotiation', 'closed_won', 'closed_lost']; const statuses = ['open', 'in_progress', 'done']; const priorities = ['low', 'normal', 'high'];
const day = (o) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
const leads = [];
for (let i = 0; i < N; i++) {
  const { record } = await call('POST', `/records/${lead.id}`, { values: { name: `${companies[i % companies.length]}${i >= companies.length ? ` ${Math.floor(i / companies.length) + 1}` : ''}`, company: companies[(i + 3) % companies.length], email: `${people[i % people.length].split(' ')[0].toLowerCase()}${i}@example.com`, phone: `+1 555 01${String(10 + i).padStart(2, '0')}`, stage: stages[i % stages.length], source: sources[i % sources.length], value: String(500 + ((i * 937) % 9000)), created: day(-i) } });
  leads.push(record);
  for (let d = 0; d < 1 + (i % 4); d++) await call('POST', `/records/${deal.id}`, { values: { name: `${record.values.name} — deal ${d + 1}`, amount: String(1000 + ((i * 313 + d * 777) % 8000)), stage: dealStages[(i + d) % dealStages.length], closeDate: day(5 + i + d * 3), lead: record.id } });
  for (let t = 0; t < 1 + (i % 3); t++) await call('POST', `/records/${task.id}`, { values: { title: `Follow up with ${people[(i + t) % people.length]}`, due: day(t + (i % 7)), status: statuses[(i + t) % statuses.length], priority: priorities[(i * 2 + t) % priorities.length], lead: record.id } });
}
console.log(`Seeded ${leads.length} leads with deals and tasks. Open /app/a/crm`);
