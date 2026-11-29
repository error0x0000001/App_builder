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
// Adds a Lead details page that carries every record-page component, so you can see them together.
// Needs the CRM demo (node tools/demo/seed-lead-page.mjs first). Usage: node tools/demo/seed-components-page.mjs
const objects = (await call('GET', '/objects?limit=200')).items;
const lead = objects.find((o) => o.key === 'Prospect'); const deal = objects.find((o) => o.key === 'Deal');
if (!lead || !deal) throw new Error('Run tools/demo/seed-lead-page.mjs first');
for (const r of (await call('GET', '/apps/crm')).routes.filter((x) => x.title === 'Lead page (all components)')) await call('DELETE', `/apps/routes/${r.id}`);
const made = await call('POST', '/apps/crm/record-pages', { objectId: lead.id, title: 'Lead page (all components)', icon: 'layers', look: 'salesforce' });
const routeId = made.route.id;
const page = await call('GET', `/apps/pages/${routeId}`);
const add = (tabId, body) => call('POST', `/apps/tabs/${tabId}/blocks`, body);
const button = (blockId, label, icon, style = 'default') => call('POST', `/apps/blocks/${blockId}/actions`, { scope: 'block', kind: 'custom', label, icon, style, openMode: 'none' });
const { topTabId, sideTabId } = page.frame; const details = page.tabs[0].id;
// top zone: quick actions, smart buttons (tiles), related list quick links
const quick = await add(topTabId, { kind: 'buttons', title: 'Actions', showTitle: false });
for (const [l, i, s] of [['Convert', 'check', 'primary'], ['Clone', 'copy'], ['Change owner', 'users'], ['Delete', 'trash']]) await button(quick.id, l, i, s ?? 'default');
await add(topTabId, { kind: 'smart_buttons', objectId: lead.id, title: 'Related records', showTitle: false });
// Details tab: two field sections (accordion), rich text, report chart, embed, then every related list
await add(details, { kind: 'details', objectId: lead.id, title: 'Contact details', showTitle: true, collapsible: true, settings: { columns: 2, style: 'sections' } });
await add(details, { kind: 'details', objectId: lead.id, title: 'Sales details', showTitle: true, collapsible: true, collapsed: true, settings: { columns: 2, style: 'sections' } });
await add(details, { kind: 'markdown', title: 'Notes', showTitle: true, settings: { content: '### Next steps\n\n- Send the proposal by Friday\n- Book a call with the **buyer**\n- Ask about the *budget* cycle' } });
await add(details, { kind: 'chart', objectId: deal.id, relatedField: 'lead', title: 'Deals by stage', showTitle: true, settings: { chartType: 'donut', dimensionField: 'stage' } });
await add(details, { kind: 'iframe', title: 'Embed', showTitle: true, settings: { mode: 'html', html: '<body style="font-family:sans-serif;display:grid;place-items:center;height:100%;margin:0;background:#f4f3ff;color:#4a3aa7">Your own HTML or another web page goes here</body>' } });
await call('POST', `/apps/tabs/${details}/related-lists`, {});
// side column: chatter and quick links under the template's Activity
const chatter = await add(sideTabId, { kind: 'timeline', objectId: lead.id, title: 'Chatter', collapsible: true });
for (const [l, i, s] of [['Send message', 'mail', 'primary'], ['Log note', 'edit'], ['Activity', 'clock']]) await button(chatter.id, l, i, s ?? 'default');
await add(sideTabId, { kind: 'smart_buttons', objectId: lead.id, title: 'Related lists', settings: { style: 'links' } });
console.log('Components page ready: /app/a/crm/' + routeId + '?record=1');
