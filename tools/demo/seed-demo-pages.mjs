// Builds demo pages in the `logistics` app through the real API: every chart type, stat cards, kanban, calendar, forms, details, embeds.
// Usage: node tools/demo/seed-demo-pages.mjs [email] [password]  (API on http://localhost:4000; objects Shipment / Everything must exist)
const BASE = process.env.API ?? 'http://localhost:4000/api/v1';
const [email = 'demo.owner@example.com', password = 'Sup3rSecret-pass'] = process.argv.slice(2);
let token; const jar = new Map();
async function call(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const l of res.headers.getSetCookie()) { const [p] = l.split(';'); const [n, ...v] = p.split('='); jar.set(n, v.join('=')); }
  const text = await res.text(); const json = text ? JSON.parse(text) : null; if (json?.accessToken) token = json.accessToken;
  if (res.status >= 400) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
  return json;
}
await call('POST', '/auth/login', { email, password });
const objects = (await call('GET', '/objects?limit=200')).items; const obj = (key) => objects.find((o) => o.key === key)?.id;
const ship = obj('Shipment'); if (!ship) throw new Error('Create the Shipment object first');
const app = 'logistics';
const existing = (await call('GET', `/apps/${app}`)).routes;
for (const r of existing.filter((x) => x.title.startsWith('Demo '))) await call('DELETE', `/apps/routes/${r.id}`);

const page = async (title, icon) => { const r = (await call('POST', `/apps/${app}/routes`, { type: 'page', title, icon })).route ?? null; const routeId = r?.id ?? (await call('GET', `/apps/${app}`)).routes.find((x) => x.title === title).id; const p = await call('GET', `/apps/pages/${routeId}`); return { routeId, tabId: p.tabId }; };
const put = async (tabId, body, place) => { const { id } = await call('POST', `/apps/tabs/${tabId}/blocks`, body); if (place) await call('POST', `/apps/blocks/${id}/place`, place); return id; };
const cols = async (ctx, kinds) => { // one row, several blocks side by side
  const [first, ...rest] = kinds; const firstId = await put(ctx.tabId, first);
  for (const k of rest) {
    const id = await put(ctx.tabId, k);
    const blocks = (await call('GET', `/apps/pages/${ctx.routeId}`)).layout.rows.flatMap((r) => r.columns.map((c) => ({ columnId: c.id, ids: c.blocks.map((b) => b.id) })));
    const target = blocks.find((c) => c.ids.includes(firstId)); await call('POST', `/apps/blocks/${id}/place`, { target: { columnId: target.columnId, side: 'right' } });
  }
};
const chart = (chartType, extra = {}, title) => ({ kind: 'chart', objectId: ship, title: title ?? chartType, settings: { chartType, ...extra } });

// 1 — Dashboard: stat cards + the usual charts
{ const ctx = await page('Demo Dashboard', 'poll'); const { tabId } = ctx;
  await put(tabId, { kind: 'stats', objectId: ship, title: 'Shipments by stage', settings: { style: 'tinted', cardLimit: 4, columns: 4 } });
  await put(tabId, { kind: 'stats', objectId: ship, title: 'By priority — with icons', settings: { style: 'icon', measureFn: 'sum', cardLimit: 4, groupField: 'priority' } });
  await cols(ctx, [chart('area', { timeGrain: 'month', dimensionField: 'shipDate' }, 'Shipments per month'), chart('donut', { dimensionField: 'priority' }, 'Priority mix')]);
  await cols(ctx, [chart('bar', { stacked: true, seriesField: 'priority', dimensionField: 'stage' }, 'Stage × priority (stacked)'), chart('hbar', { sortBy: 'value', dimensionField: 'stage' }, 'Stages (sorted)')]);
}
// 2 — Chart gallery: one block per chart type
{ const ctx = await page('Demo Charts', 'poll'); const { tabId } = ctx;
  const gallery = [['bar', {}, 'Bar'], ['bar', { seriesField: 'priority' }, 'Grouped bars'], ['bar', { stacked: true, seriesField: 'priority' }, 'Stacked bars'], ['hbar', { showLabels: true }, 'Horizontal bar'], ['line', { timeGrain: 'month', smooth: true }, 'Smooth line'], ['line', { timeGrain: 'month', smooth: false, seriesField: 'priority' }, 'Straight multi-line'], ['area', { timeGrain: 'week' }, 'Area'], ['pie', {}, 'Pie'], ['donut', {}, 'Donut'], ['radar', {}, 'Radar'], ['funnel', {}, 'Funnel'], ['treemap', {}, 'Treemap'], ['gauge', { goal: 400 }, 'Gauge'], ['progress', { goal: 90 }, 'Progress'], ['kpi', {}, 'Number'], ['spark', {}, 'Number with trend']];
  for (let i = 0; i < gallery.length; i += 2) await cols(ctx, gallery.slice(i, i + 2).map(([t, e, n]) => chart(t, { dimensionField: ['line', 'area'].includes(t) ? 'shipDate' : 'stage', showLabels: t === 'bar', ...e }, n)));
}
// 3 — Operations: table with a data scope, kanban, calendar
{ const { tabId } = await page('Demo Operations', 'table');
  const t = await put(tabId, { kind: 'table', objectId: ship, title: 'Urgent shipments' });
  await call('PATCH', `/apps/blocks/${t}`, { dataScope: { ref: 'this.priority', operator: 'eq', value: 'urgent' }, settings: { pageSize: 8, defaultSortField: 'title', quickEdit: true } });
  await put(tabId, { kind: 'kanban', objectId: ship, title: 'Pipeline (filled)', settings: { style: 'filled', perColumn: 3, columnWidth: 260 } });
  await put(tabId, { kind: 'calendar', objectId: ship, title: 'Ship dates', settings: { colorField: 'priority', weekStart: 'monday', showWeekends: false } });
}
// 4 — Forms and details
{ const { tabId } = await page('Demo Forms', 'edit');
  const f = await put(tabId, { kind: 'form', objectId: ship, title: 'New shipment', settings: { columns: 2 } });
  const fields = (await call('GET', `/apps/pages/${(await call('GET', `/apps/${app}`)).routes.find((x) => x.title === 'Demo Forms').id}`)).layout.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === f).fields;
  await call('PUT', `/apps/blocks/${f}/fields`, { fields: fields.map((x, i) => ({ fieldKey: x.fieldKey, ...(i === 0 ? { description: 'Shown to the driver', required: true } : i === 1 ? { defaultValue: 'normal' } : i === 2 ? { readOnly: true } : {}) })) });
  await put(tabId, { kind: 'details', objectId: ship, title: 'Shipment details', settings: { columns: 2, layout: 'vertical' } });
  await put(tabId, { kind: 'list', objectId: ship, title: 'Cards', settings: { columns: 3 } });
}
// 5 — Content: text and embeds
{ const { tabId } = await page('Demo Content', 'type');
  await put(tabId, { kind: 'markdown', title: 'Welcome', settings: { content: '## Logistics\n\nThis page mixes **text**, an *embedded HTML card* and more.' } });
  await put(tabId, { kind: 'iframe', title: 'Embedded HTML', settings: { mode: 'html', html: '<div style="font-family:sans-serif;padding:24px;background:linear-gradient(135deg,#7f56d9,#9e77ed);color:#fff;border-radius:12px"><h2 style="margin:0">Hello from an embed</h2><p>Sandboxed HTML written in the block settings.</p></div>' } });
}
console.log('Demo pages created.');
