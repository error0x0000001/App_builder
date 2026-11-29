// Builds a small CRM through the real API and creates a Lead details page from the template.
// Usage: node tools/demo/seed-lead-page.mjs [email] [password]   (API on http://localhost:4000)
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
const choices = (...labels) => ({ values: labels.map((l) => ({ value: l.toLowerCase().replace(/\W+/g, '_'), label: l, color: undefined })) });
const colored = (pairs) => ({ values: pairs.map(([l, color]) => ({ value: l.toLowerCase().replace(/\W+/g, '_'), label: l, color })) });
const existing = (await call('GET', '/objects?limit=200')).items;
async function object(key, label, pluralLabel, fields) {
  let o = existing.find((x) => x.key === key);
  if (!o) { o = (await call('POST', '/objects', { key, label, pluralLabel, icon: 'users' })).object; for (const f of fields) await call('POST', `/objects/${o.id}/fields`, { settings: {}, ...f }); }
  return o;
}
const lead = await object('Prospect', 'Lead', 'Leads', [
  { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'company', label: 'Company', type: 'text' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'phone', label: 'Phone', type: 'phone' },
  { key: 'stage', label: 'Stage', type: 'picklist', settings: colored([['New', 'blue'], ['Contacted', 'amber'], ['Qualified', 'purple'], ['Won', 'green'], ['Lost', 'red']]) },
  { key: 'source', label: 'Source', type: 'picklist', settings: choices('Web', 'Referral', 'Event', 'Partner') }, { key: 'value', label: 'Expected value', type: 'currency' }, { key: 'created', label: 'Created', type: 'date' },
]);
await object('Errand', 'Task', 'Tasks', [
  { key: 'title', label: 'Title', type: 'text', required: true }, { key: 'due', label: 'Due', type: 'date' },
  { key: 'status', label: 'Status', type: 'picklist', settings: colored([['Open', 'blue'], ['In progress', 'amber'], ['Done', 'green']]) },
  { key: 'priority', label: 'Priority', type: 'picklist', settings: colored([['Low', 'gray'], ['Normal', 'blue'], ['High', 'red']]) },
  { key: 'lead', label: 'Lead', type: 'lookup', settings: { target: 'Prospect' } },
]);
await object('Deal', 'Deal', 'Deals', [
  { key: 'name', label: 'Deal', type: 'text', required: true }, { key: 'amount', label: 'Amount', type: 'currency' },
  { key: 'stage', label: 'Stage', type: 'picklist', settings: colored([['Proposal', 'blue'], ['Negotiation', 'amber'], ['Closed won', 'green'], ['Closed lost', 'red']]) },
  { key: 'closeDate', label: 'Close date', type: 'date' }, { key: 'lead', label: 'Lead', type: 'lookup', settings: { target: 'Prospect' } },
]);

const apps = (await call('GET', '/apps')).apps;
if (apps.find((a) => a.key === 'crm')) await call('DELETE', '/apps/crm');
await call('POST', '/apps', { key: 'crm', label: 'CRM', description: 'Leads, tasks and deals', icon: 'users', color: 'purple' });
const app = await call('GET', '/apps/crm');
const home = app.routes[0]; const homePage = await call('GET', `/apps/pages/${home.id}`);
await call('PATCH', `/apps/routes/${home.id}`, { title: 'Leads', icon: 'users' });
// the details page, created from the template
const created = await call('POST', '/apps/crm/record-pages', { objectId: lead.id, title: 'Lead page', icon: 'file-search', look: 'salesforce' });
const odoo = await call('POST', '/apps/crm/record-pages', { objectId: lead.id, title: 'Lead page (Odoo look)', icon: 'file-search', look: 'odoo' });
// the Leads list: a table whose View button opens that page
const { id: tableId } = await call('POST', `/apps/tabs/${homePage.tabId}/blocks`, { kind: 'table', objectId: lead.id, title: 'Leads', showTitle: false, settings: { pageSize: 10 } });
const page = await call('GET', `/apps/pages/${home.id}`);
const table = page.layout.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === tableId);
const view = table.actions.row.find((a) => a.kind === 'view');
await call('PATCH', `/apps/actions/${view.id}`, { openMode: 'page', popupRouteId: created.route.id });
console.log('CRM ready: /app/a/crm  (Salesforce-look details page route', created.route.id + ', Odoo-look', odoo.route.id + ')');
