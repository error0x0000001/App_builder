import { createHash } from 'node:crypto';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { ACTION_KINDS, ACTION_STYLES, BLOCK_KINDS, OPEN_MODES, blockKindCatalog, defaultSettings, parseBlockSettings, settingsOf } from './blockKinds.js';
import { conditionRefs } from '../objects/engine/conditions.js';
import { evaluateCondition } from '../objects/engine/conditions.js';
import { DEFAULT_HOME_LAYOUT, HOME_LAYOUTS, HOME_LAYOUT_IDS, homeLayoutCatalog } from './homeLayouts.js';
import { realBlockData } from './realData.js';
import { andTrees, parseFilter } from '../records/filter.js';
import { sampleSmartButtons, samplePath, sampleCalendar, sampleCards, sampleChart, sampleKanban, saltOf, sampleStats, sampleHeader, sampleTimeline, sampleRecordFields, sampleTable } from './sampleData.js';

const NS = (tenantId) => `ui:${tenantId}`;
const TTL = { ttlMs: 300_000 };
const GAP = 1000;
const ICONS = ['grid', 'layers', 'building', 'users', 'user', 'target', 'briefcase', 'life-buoy', 'megaphone', 'check-square', 'trend-up', 'package', 'folder', 'calendar', 'mail', 'phone', 'tag', 'star', 'flag', 'globe', 'server', 'shield', 'database', 'cube', 'rocket', 'key', 'home', 'chat', 'poll', 'table', 'zap', 'palette'];
const COLOURS = ['gray', 'brand', 'blue', 'green', 'amber', 'red', 'purple', 'pink', 'teal', 'indigo'];
const isAdmin = (role) => role === 'owner' || role === 'admin';
const HEAVY = new Set(['password', 'line_items', 'signature', 'photo', 'file', 'html', 'rich_text', 'long_text', 'checklist', 'timer']);

const appDto = (a) => ({ id: a.id, key: a.key, label: a.label, description: a.description, icon: a.icon, color: a.color, sortOrder: a.sortOrder, active: a.active, ...(a.assignmentCount === undefined ? {} : { assignmentCount: a.assignmentCount }) });
const etagOf = (body) => `"${createHash('sha1').update(JSON.stringify(body)).digest('base64url').slice(0, 20)}"`;

/**
 * Apps, navigation, pages and blocks (configuration). Every read of a page is one cached bundle (with an ETag, so a repeat visit is a 304);
 * every Studio edit is a command that is validated here, written in one transaction-sized step, and bumps the organisation's cache version.
 */
export class AppService {
  constructor({ repos, cache, objectDefs, db }) { Object.assign(this, { repos, cache, objectDefs, db }); }
  get r() { return this.repos.apps; }

  meta() {
    return { blockKinds: blockKindCatalog(), actionKinds: ACTION_KINDS, actionStyles: ACTION_STYLES, openModes: OPEN_MODES, icons: ICONS, colours: COLOURS, homeLayouts: homeLayoutCatalog() };
  }

  // ---------------------------------------------------------------------------------------------------------- home

  /**
   * The home dashboard: a page of a hidden system app (made on first visit), laid out from the default entry of `homeLayouts.js`. After that it is an ordinary Studio page.
   * Only the request that inserts the app builds the layout; a racing request waits for it.
   */
  async home({ tenantId, userId }) {
    let app = await this.r.homeApp(tenantId); let built = false;
    if (!app) { app = await this.r.createHomeApp({ tenantId, createdBy: userId }); built = Boolean(app); app ??= await this.r.homeApp(tenantId); }
    if (built) {
      const route = await this.r.createRoute({ tenantId, appId: app.id, type: 'page', title: 'Home', icon: 'home' });
      await this.#newPage(tenantId, route.id);
      await this.#layoutHome({ tenantId, userId, routeId: route.id, layout: DEFAULT_HOME_LAYOUT });
    }
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const route = (await this.r.routes(app.id)).find((r) => r.type === 'page');
      const tab = route && (await this.r.tabs(route.id)).find((t) => t.kind === 'tab');
      if (tab && (await this.r.rowCount(tab.id)) > 0) return { appKey: app.key, routeId: route.id };
      if (built) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const route = (await this.r.routes(app.id)).find((r) => r.type === 'page');
    return { appKey: app.key, routeId: route.id };
  }

  /** Replaces the home page's blocks with one of the ready-made layouts (the owner's own arrangement is lost). */
  async setHomeLayout({ tenantId, userId, layout }) {
    if (!HOME_LAYOUT_IDS.includes(layout)) throw new ValidationError({ layout: 'Unknown layout' });
    const { routeId } = await this.home({ tenantId, userId });
    await this.#layoutHome({ tenantId, userId, routeId, layout });
    await this.#changed(tenantId, userId, 'home-layout', `Home layout: ${layout}`);
    return this.home({ tenantId, userId });
  }

  async #layoutHome({ tenantId, userId, routeId, layout }) {
    const def = HOME_LAYOUTS.find((l) => l.id === layout) ?? HOME_LAYOUTS[0];
    const tab = (await this.r.tabs(routeId)).find((t) => t.kind === 'tab');
    await this.r.clearTab(tenantId, tab.id);
    for (const cols of def.rows) {
      const rowId = await this.r.createRow(tenantId, tab.id);
      for (const c of cols) {
        const columnId = await this.r.createColumn(tenantId, tab.id, rowId, c.width);
        for (const b of c.blocks) await this.addBlock({ tenantId, userId, tabId: tab.id, body: { kind: b.kind, title: b.title, showTitle: b.showTitle, settings: b.settings, columnId } });
      }
    }
  }

  // ---------------------------------------------------------------------------------------------------------- apps

  async #person(tenantId, auth, membership, workspaceId) {
    const ids = await this.cache.rememberValue(NS(tenantId), `ids:${auth.userId}`, { ttlMs: 30_000 }, () => this.r.personIds(tenantId, auth.userId));
    return { role: membership.role, workspaceId, ...ids };
  }

  /** The apps this person may open (admins see every active app). */
  async launcher(tenantId, auth, membership, workspaceId) {
    const person = await this.#person(tenantId, auth, membership, workspaceId);
    const apps = await this.cache.rememberValue(NS(tenantId), `launch:${auth.userId}:${workspaceId}:${membership.role}`, TTL, async () => (isAdmin(membership.role)
      ? (await this.r.allApps(tenantId)).filter((a) => a.active) : await this.r.visibleApps(tenantId, person)).map(appDto));
    return { apps };
  }
  async adminApps(tenantId) { return { apps: (await this.r.allApps(tenantId)).map(appDto) }; }

  async #app(tenantId, key) {
    const app = await this.r.appByKey(tenantId, key);
    if (!app) throw new NotFoundError('App not found');
    return app;
  }
  async #assertVisible(tenantId, app, auth, membership, workspaceId) {
    if (isAdmin(membership.role)) return;
    const { apps } = await this.launcher(tenantId, auth, membership, workspaceId);
    if (!apps.some((a) => a.id === app.id)) throw new NotFoundError('App not found'); // never reveal an app the person can't open
  }

  async createApp({ tenantId, userId, body }) {
    const app = await this.r.createApp({ tenantId, createdBy: userId, ...body }).catch(this.#conflict('An app with that address already exists'));
    const route = await this.r.createRoute({ tenantId, appId: app.id, type: 'page', title: 'Home', icon: 'home' });
    await this.#newPage(tenantId, route.id);
    await this.#changed(tenantId, userId, 'app-create', `Created app ${app.label}`);
    return appDto(app);
  }
  async updateApp({ tenantId, userId, key, body }) {
    const app = await this.#app(tenantId, key);
    const updated = await this.r.updateApp(tenantId, app.id, body);
    await this.#changed(tenantId, userId, 'app-update', `Updated app ${updated.label}`);
    return appDto(updated);
  }
  async deleteApp({ tenantId, userId, key }) {
    const app = await this.#app(tenantId, key);
    if (app.system) throw new ConflictError('The home page can’t be deleted');
    await this.r.deleteApp(tenantId, app.id);
    await this.#changed(tenantId, userId, 'app-delete', `Deleted app ${app.label}`);
  }
  async reorderApps({ tenantId, userId, ids }) { await this.r.setAppOrder(tenantId, ids); await this.#changed(tenantId, userId, 'app-order', 'Reordered apps'); }
  async getAssignments(tenantId, key) { const app = await this.#app(tenantId, key); return { assignments: await this.r.assignments(app.id) }; }
  async setAssignments({ tenantId, userId, key, items }) {
    const app = await this.#app(tenantId, key);
    await this.r.setAssignments(tenantId, app.id, items);
    await this.#changed(tenantId, userId, 'app-access', `Changed who can open ${app.label}`);
    return { assignments: await this.r.assignments(app.id) };
  }

  /** An app and its navigation tree (cached). */
  async appBundle({ tenantId, key, auth, membership, workspaceId }) {
    const app = await this.#app(tenantId, key);
    await this.#assertVisible(tenantId, app, auth, membership, workspaceId);
    return this.#cached(tenantId, `app:${app.id}`, async () => ({ app: appDto(app), routes: await this.r.routes(app.id) }));
  }

  // ---------------------------------------------------------------------------------------------------------- routes and tabs

  async createRoute({ tenantId, userId, key, body }) {
    const app = await this.#app(tenantId, key);
    if (body.parentId) await this.#assertGroup(tenantId, app.id, body.parentId);
    if (body.type === 'link' && !body.linkUrl) throw new ValidationError({ linkUrl: 'Enter the address to open' });
    const route = await this.r.createRoute({ tenantId, appId: app.id, ...body });
    if (route.type === 'page') await this.#newPage(tenantId, route.id);
    await this.#changed(tenantId, userId, 'route-create', `Added ${route.type} ${route.title} to ${app.label}`);
    return route;
  }
  async updateRoute({ tenantId, userId, routeId, body }) {
    const route = await this.#route(tenantId, routeId);
    if (body.parentId) { await this.#assertGroup(tenantId, route.appId, body.parentId); if (body.parentId === routeId || (await this.#descendants(route.appId, routeId)).has(body.parentId)) throw new ValidationError({ parentId: 'A group can’t be moved inside itself' }); }
    const updated = await this.r.updateRoute(tenantId, routeId, body);
    await this.#changed(tenantId, userId, 'route-update', `Updated ${route.title}`);
    return updated;
  }
  async deleteRoute({ tenantId, userId, routeId }) {
    const route = await this.#route(tenantId, routeId);
    await this.r.deleteRoute(tenantId, routeId);
    await this.#changed(tenantId, userId, 'route-delete', `Deleted ${route.title}`);
  }
  /** Moves a menu item under a group (or to the top) at a position among its new siblings. */
  async moveRoute({ tenantId, userId, routeId, parentId, index }) {
    const route = await this.#route(tenantId, routeId);
    if (parentId) { await this.#assertGroup(tenantId, route.appId, parentId); if (parentId === routeId || (await this.#descendants(route.appId, routeId)).has(parentId)) throw new ValidationError({ parentId: 'A group can’t be moved inside itself' }); }
    const siblings = (await this.r.routes(route.appId)).filter((x) => (x.parentId ?? null) === (parentId ?? null) && x.id !== routeId).map((x) => x.id);
    siblings.splice(Math.max(0, Math.min(index, siblings.length)), 0, routeId);
    await this.r.updateRoute(tenantId, routeId, { parentId: parentId ?? null });
    await this.r.setRouteOrder(tenantId, siblings);
    await this.#changed(tenantId, userId, 'route-move', `Moved ${route.title}`);
  }
  async reorderRoutes({ tenantId, userId, ids }) { await this.r.setRouteOrder(tenantId, ids); await this.#changed(tenantId, userId, 'route-order', 'Reordered the menu'); }
  async #route(tenantId, id) { const r = await this.r.route(tenantId, id); if (!r) throw new NotFoundError('Page not found'); return r; }
  async #assertGroup(tenantId, appId, id) { const g = await this.r.route(tenantId, id); if (!g || g.appId !== appId || g.type !== 'group') throw new ValidationError({ parentId: 'Choose a group of this app' }); }
  async #descendants(appId, id) {
    const routes = await this.r.routes(appId); const out = new Set(); const walk = (p) => routes.filter((x) => x.parentId === p).forEach((x) => { out.add(x.id); walk(x.id); }); walk(id); return out;
  }
  /** A new page starts with one tab. */
  async #newPage(tenantId, routeId) { await this.r.createTab({ tenantId, routeId, title: 'Main' }); }

  async createTab({ tenantId, userId, routeId, body }) {
    const route = await this.#route(tenantId, routeId);
    if (!['page', 'popup'].includes(route.type)) throw new ValidationError({ routeId: 'Only pages have tabs' });
    const tab = await this.r.createTab({ tenantId, routeId, ...body });
    await this.#changed(tenantId, userId, 'tab-create', `Added tab ${tab.title}`);
    return tab;
  }
  async updateTab({ tenantId, userId, tabId, body }) { const tab = await this.#tab(tenantId, tabId); const t = await this.r.updateTab(tenantId, tabId, body); await this.#changed(tenantId, userId, 'tab-update', `Updated tab ${tab.title}`); return t; }
  async deleteTab({ tenantId, userId, tabId }) {
    const tab = await this.#tab(tenantId, tabId);
    if (tab.kind !== 'tab') throw new ConflictError('The top zone and the right-hand column can’t be deleted');
    if ((await this.r.tabs(tab.routeId)).filter((t) => t.kind === 'tab').length <= 1) throw new ConflictError('A page needs at least one tab');
    await this.r.deleteTab(tenantId, tabId);
    await this.#changed(tenantId, userId, 'tab-delete', `Deleted tab ${tab.title}`);
  }
  async reorderTabs({ tenantId, userId, ids }) { await this.r.setTabOrder(tenantId, ids); await this.#changed(tenantId, userId, 'tab-order', 'Reordered tabs'); }
  async #tab(tenantId, id) { const t = await this.r.tab(tenantId, id); if (!t) throw new NotFoundError('Tab not found'); return t; }

  // ---------------------------------------------------------------------------------------------------------- page bundle

  /** A page: its route, tabs and the layout of one tab. Cached per tab; the whole response carries an ETag. */
  async pageBundle({ tenantId, routeId, tabId, auth, membership, workspaceId }) {
    const route = await this.#route(tenantId, routeId);
    await this.#assertVisible(tenantId, { id: route.appId }, auth, membership, workspaceId);
    if (!['page', 'popup'].includes(route.type)) throw new ValidationError({ routeId: 'This is not a page' });
    return this.#cached(tenantId, `page:${routeId}:${tabId ?? ''}`, async () => {
      const all = await this.r.tabs(routeId); const tabs = all.filter((t) => t.kind === 'tab');
      const tab = tabs.find((t) => t.id === tabId) ?? tabs.find((t) => !t.hidden) ?? tabs[0];
      const out = { route: { id: route.id, appKey: route.appKey, title: route.title, icon: route.icon, showHeader: route.showHeader, enableTabs: route.enableTabs }, tabs, tabId: tab?.id ?? null, layout: tab ? await this.#layout(tenantId, tab.id) : { rows: [] } };
      if (route.recordObjectId) { // a details page: the frame around the tabs — a top zone and an optional right-hand column
        const top = all.find((t) => t.kind === 'top'); const side = all.find((t) => t.kind === 'side');
        const object = await this.objectDefs.get(tenantId, route.recordObjectId).then((o) => ({ id: o.object.id, key: o.object.key, label: o.object.label, pluralLabel: o.object.pluralLabel })).catch(() => null);
        out.frame = { object, look: route.recordLook ?? 'salesforce', showSide: route.showSide, topTabId: top?.id ?? null, sideTabId: side?.id ?? null, top: top ? await this.#layout(tenantId, top.id) : { rows: [] }, side: side ? await this.#layout(tenantId, side.id) : { rows: [] } };
      }
      return out;
    });
  }

  async #layout(tenantId, tabId) {
    const l = await this.r.loadLayout(tabId);
    const objectIds = [...new Set(l.blocks.map((b) => b.objectId).filter(Boolean))];
    const objects = new Map();
    await Promise.all(objectIds.map(async (id) => { try { const { object } = await this.objectDefs.get(tenantId, id); objects.set(id, { id: object.id, key: object.key, label: object.label, pluralLabel: object.pluralLabel, icon: object.icon, color: object.color }); } catch { /* deleted */ } }));
    const fieldsOf = (id) => l.fields.filter((f) => f.blockId === id).map(({ blockId, ...f }) => f);
    const actionsOf = (id, scope) => l.actions.filter((a) => a.blockId === id && a.scope === scope).map(({ blockId, scope: _s, ...a }) => a);
    const block = (b) => ({ id: b.id, kind: b.kind, title: b.title, showTitle: b.showTitle, heightPx: b.heightPx, dataScope: b.dataScope ?? null, collapsible: b.collapsible, collapsed: b.collapsed, relatedField: b.relatedField ?? null, object: objects.get(b.objectId) ?? null, settings: { ...defaultSettings(b.kind), ...(l.settings[b.id] ?? {}) }, fields: fieldsOf(b.id), actions: { block: actionsOf(b.id, 'block'), row: actionsOf(b.id, 'row') } });
    return { rows: l.rows.map((row) => ({ id: row.id, columns: l.columns.filter((c) => c.rowId === row.id).map((c) => ({ id: c.id, widthPct: c.widthPct, blocks: l.blocks.filter((b) => b.columnId === c.id).map(block) })) })) };
  }

  /** A cached value with its ETag. Anything an admin edits bumps the namespace, so every worker drops it at once. */
  async #cached(tenantId, key, load) {
    return this.cache.rememberValue(NS(tenantId), key, TTL, async () => { const body = await load(); return { body, etag: etagOf(body) }; });
  }

  // ---------------------------------------------------------------------------------------------------------- Studio: blocks

  async addBlock({ tenantId, userId, tabId, body }) {
    const tab = await this.#tab(tenantId, tabId);
    const kind = BLOCK_KINDS[body.kind];
    if (!kind) throw new ValidationError({ kind: 'Unknown block' });
    let objectData = null;
    if (kind.needsObject) {
      if (!body.objectId) throw new ValidationError({ objectId: `A ${kind.label.toLowerCase()} needs an object` });
      objectData = await this.objectDefs.get(tenantId, body.objectId).catch(() => { throw new ValidationError({ objectId: 'Unknown object' }); });
      if (objectData.object.archivedAt) throw new ConflictError('That object is archived');
    }
    const parsed = parseBlockSettings(body.kind, body.settings ?? {});
    if (parsed.issues) throw new ValidationError(Object.fromEntries(parsed.issues.map((i) => [i.path, i.message])));
    if (body.relatedField) await this.#assertRelated(tenantId, tab, kind, objectData, body.relatedField);
    let columnId = body.columnId;
    if (columnId) { const c = await this.r.column(tenantId, columnId); if (!c || c.tabId !== tab.id) throw new ValidationError({ columnId: 'Choose a column of this tab' }); }
    else { const rowId = await this.r.createRow(tenantId, tab.id); columnId = await this.r.createColumn(tenantId, tab.id, rowId, 100); }
    const id = await this.r.createBlock({ tenantId, tabId: tab.id, columnId, kind: body.kind, title: body.title ?? (objectData ? objectData.object.pluralLabel : kind.label), showTitle: body.showTitle ?? true, objectId: body.objectId ?? null, collapsible: body.collapsible, collapsed: body.collapsed, relatedField: body.relatedField ?? null });
    const picks = objectData ? this.#autoSettings(body.kind, objectData.fields) : {};
    await this.r.saveSettings(body.kind, id, { ...defaultSettings(body.kind), ...picks, ...parsed.settings });
    if (kind.fields) await this.r.replaceFields(id, this.#autoFields(body.kind, objectData?.fields ?? []).map((f) => ({ fieldKey: f.key })));
    for (const scope of ['block', 'row']) for (const actionKind of kind.defaults[scope]) { const a = ACTION_KINDS.find((x) => x.id === actionKind); await this.r.createAction({ tenantId, blockId: id, scope, kind: a.id, label: a.label, icon: a.icon, style: a.style, openMode: a.openMode }); }
    await this.#changed(tenantId, userId, 'block-add', `Added a ${kind.label.toLowerCase()} block`);
    return { id };
  }

  /** The fields a new block shows: the first few of the object, skipping heavy ones. */
  #autoFields(kind, fields) { const n = BLOCK_KINDS[kind].defaultFields; return fields.filter((f) => f.active && !(kind === 'table' || kind === 'list' || kind === 'kanban' ? HEAVY.has(f.type) : ['password'].includes(f.type))).slice(0, n); }
  #autoSettings(kind, fields) {
    const first = (...types) => fields.find((f) => f.active && types.includes(f.type))?.key ?? null;
    if (kind === 'kanban') return { groupField: first('picklist', 'status_path'), titleField: first('text') };
    if (kind === 'calendar') { const dates = fields.filter((f) => f.active && ['date', 'date_time'].includes(f.type)); return { titleField: first('text'), startField: dates[0]?.key ?? null, endField: dates[1]?.key ?? null }; }
    if (kind === 'stats') return { groupField: first('picklist', 'status_path'), measureField: first('number', 'decimal', 'currency') };
    if (kind === 'chart') return { dimensionField: first('picklist', 'status_path'), measureField: first('number', 'decimal', 'currency') };
    if (kind === 'list') return { titleField: first('text') };
    if (kind === 'path') return { stageField: first('status_path', 'picklist') };
    if (kind === 'record_header') return { titleField: first('text'), subtitleField: first('email'), statusField: first('picklist', 'status_path') };
    return {};
  }

  async updateBlock({ tenantId, userId, blockId, body }) {
    const block = await this.r.block(tenantId, blockId);
    if (!block) throw new NotFoundError('Block not found');
    const kind = BLOCK_KINDS[block.kind];
    let objectId = block.objectId;
    if (body.objectId !== undefined) {
      if (!kind.needsObject && body.objectId) throw new ValidationError({ objectId: `A ${kind.label.toLowerCase()} doesn’t use an object` });
      if (kind.needsObject && !body.objectId) throw new ValidationError({ objectId: 'This block needs an object' });
      if (body.objectId) await this.objectDefs.get(tenantId, body.objectId).catch(() => { throw new ValidationError({ objectId: 'Unknown object' }); });
      objectId = body.objectId;
    }
    if (body.settings) {
      const parsed = parseBlockSettings(block.kind, body.settings);
      if (parsed.issues) throw new ValidationError(Object.fromEntries(parsed.issues.map((i) => [i.path, i.message])));
      await this.#assertFieldKeys(tenantId, objectId, block.kind, parsed.settings);
      await this.r.saveSettings(block.kind, blockId, parsed.settings);
    }
    if (body.dataScope) {
      if (!kind.scoped) throw new ValidationError({ dataScope: `A ${kind.label.toLowerCase()} has no data scope` });
      if (!objectId) throw new ValidationError({ dataScope: 'Choose an object first' });
      const { fields } = await this.objectDefs.get(tenantId, objectId);
      for (const ref of conditionRefs(body.dataScope)) { const [src, key] = ref.split('.'); if (src === 'this' && !fields.some((f) => f.key === key)) throw new ValidationError({ dataScope: `Unknown field ${key}` }); }
    }
    if (body.relatedField) { const tab = await this.#tab(tenantId, block.tabId); await this.#assertRelated(tenantId, tab, kind, objectId ? await this.objectDefs.get(tenantId, objectId) : null, body.relatedField); }
    await this.r.updateBlock(tenantId, blockId, { title: body.title, showTitle: body.showTitle, heightPx: body.heightPx, objectId: body.objectId, collapsible: body.collapsible, collapsed: body.collapsed, relatedField: body.relatedField !== undefined ? body.relatedField : body.objectId !== undefined && body.objectId !== block.objectId ? null : undefined, dataScope: body.dataScope !== undefined ? body.dataScope : body.objectId !== undefined && body.objectId !== block.objectId ? null : undefined });
    if (body.objectId !== undefined && body.objectId !== block.objectId && kind.fields) { const od = await this.objectDefs.get(tenantId, objectId); await this.r.replaceFields(blockId, this.#autoFields(block.kind, od.fields).map((f) => ({ fieldKey: f.key }))); }
    await this.#changed(tenantId, userId, 'block-update', `Changed a ${kind.label.toLowerCase()} block`);
  }

  /** Settings that name a field must name a field of the block's object. */
  async #assertFieldKeys(tenantId, objectId, kind, settings) {
    const names = settingsOf(kind).filter((d) => d.kind === 'fieldKey' && settings[d.key]).map((d) => [d, settings[d.key]]);
    if (!names.length) return;
    if (!objectId) throw new ValidationError({ settings: 'Choose an object first' });
    const { fields } = await this.objectDefs.get(tenantId, objectId);
    for (const [d, key] of names) if (!fields.some((f) => f.key === key)) throw new ValidationError({ [`settings.${d.key}`]: `Unknown field ${key}` });
  }

  async setBlockFields({ tenantId, userId, blockId, items }) {
    const block = await this.r.block(tenantId, blockId);
    if (!block) throw new NotFoundError('Block not found');
    if (!BLOCK_KINDS[block.kind].fields) throw new ValidationError({ fields: 'This block has no field list' });
    if (items.length) {
      if (!block.objectId) throw new ValidationError({ fields: 'Choose an object first' });
      const { fields } = await this.objectDefs.get(tenantId, block.objectId);
      for (const f of items) if (!fields.some((x) => x.key === f.fieldKey)) throw new ValidationError({ fields: `Unknown field ${f.fieldKey}` });
      if (new Set(items.map((i) => i.fieldKey)).size !== items.length) throw new ValidationError({ fields: 'A field can be listed once' });
    }
    await this.r.replaceFields(blockId, items);
    await this.#changed(tenantId, userId, 'block-fields', 'Changed the fields of a block');
  }

  async deleteBlock({ tenantId, userId, blockId }) {
    const block = await this.r.block(tenantId, blockId);
    if (!block) throw new NotFoundError('Block not found');
    await this.r.deleteBlock(tenantId, blockId);
    const cols = await this.r.columnsOfRow(block.rowId);
    if (cols.length === 1 && (await this.r.countBlocksInColumn(cols[0].id)) === 0) await this.#dropRow(tenantId, block.rowId, cols[0].id);
    await this.#changed(tenantId, userId, 'block-delete', 'Removed a block');
  }
  async #dropRow(tenantId, rowId, columnId) { await this.r.deleteColumn(tenantId, columnId); await this.r.deleteRowIfEmpty(rowId); }

  /** Moves a block one step: up / down inside its column (or the whole row when it is alone), left / right into the neighbouring column. */
  async moveBlock({ tenantId, userId, blockId, direction }) {
    const block = await this.r.block(tenantId, blockId);
    if (!block) throw new NotFoundError('Block not found');
    if (direction === 'up' || direction === 'down') {
      const d = direction === 'up' ? -1 : 1;
      const siblings = await this.r.blocksOfColumn(block.columnId);
      if (siblings.length > 1) {
        const ids = siblings.map((b) => b.id); const i = ids.indexOf(blockId); const j = i + d;
        if (j >= 0 && j < ids.length) { [ids[i], ids[j]] = [ids[j], ids[i]]; await this.r.setBlockOrder(tenantId, ids); }
      } else if ((await this.r.columnsOfRow(block.rowId)).length === 1) {
        const rows = (await this.r.rowsOfTab(block.tabId)).map((r) => r.id); const i = rows.indexOf(block.rowId); const j = i + d;
        if (j >= 0 && j < rows.length) { [rows[i], rows[j]] = [rows[j], rows[i]]; await this.r.setRowOrder(tenantId, rows); }
      }
    } else {
      const cols = await this.r.columnsOfRow(block.rowId); const i = cols.findIndex((c) => c.id === block.columnId); const target = cols[i + (direction === 'left' ? -1 : 1)];
      if (!target) throw new ConflictError(direction === 'left' ? 'There is no column to the left' : 'There is no column to the right');
      const last = (await this.r.blocksOfColumn(target.id)).at(-1)?.sortOrder ?? 0;
      await this.r.moveBlock(tenantId, blockId, target.id, last + GAP);
    }
    await this.#changed(tenantId, userId, 'block-move', 'Moved a block');
  }

  /**
   * Drops a block somewhere: into a column at an index, beside a column (a new column), or into a new row at an index.
   * `target`: { columnId, index } | { columnId, side: 'left' | 'right' } | { rowIndex }.
   * Whatever the block leaves empty (a column, then its row) is cleaned up afterwards, and a row's widths are evened out when columns come or go.
   */
  async placeBlock({ tenantId, userId, blockId, target }) {
    const block = await this.r.block(tenantId, blockId);
    if (!block) throw new NotFoundError('Block not found');
    const from = { columnId: block.columnId, rowId: block.rowId };
    let toColumnId; let toRowId;
    if (target.rowIndex !== undefined) {
      const rows = (await this.r.rowsOfTab(block.tabId)).map((x) => x.id);
      const rowId = await this.r.createRow(tenantId, block.tabId);
      toColumnId = await this.r.createColumn(tenantId, block.tabId, rowId, 100); toRowId = rowId;
      const at = Math.max(0, Math.min(target.rowIndex, rows.length)); rows.splice(at, 0, rowId);
      await this.r.setRowOrder(tenantId, rows);
      await this.r.moveBlock(tenantId, blockId, toColumnId, GAP);
    } else {
      const col = await this.r.column(tenantId, target.columnId);
      if (!col || col.tabId !== block.tabId) throw new ValidationError({ columnId: 'Choose a column of this page' });
      if (target.side) {
        const cols = await this.r.columnsOfRow(col.rowId);
        if (cols.length >= 4 && col.rowId !== from.rowId) throw new ConflictError('A row holds at most four columns');
        if (cols.length === 1 && cols[0].id === from.columnId && (await this.r.countBlocksInColumn(from.columnId)) === 1) return; // alone in its own column: nothing to do
        const newId = await this.r.createColumn(tenantId, block.tabId, col.rowId, 50);
        const order = cols.map((c) => c.id); const i = order.indexOf(col.id); order.splice(target.side === 'left' ? i : i + 1, 0, newId);
        await this.r.setColumnOrder(tenantId, order);
        toColumnId = newId; toRowId = col.rowId;
        await this.r.moveBlock(tenantId, blockId, newId, GAP);
        await this.#evenWidths(tenantId, col.rowId);
      } else {
        toColumnId = col.id; toRowId = col.rowId;
        const ids = (await this.r.blocksOfColumn(col.id)).map((b) => b.id).filter((id) => id !== blockId);
        ids.splice(Math.max(0, Math.min(target.index ?? ids.length, ids.length)), 0, blockId);
        if (from.columnId !== col.id) await this.r.moveBlock(tenantId, blockId, col.id, GAP * (ids.length + 1));
        await this.r.setBlockOrder(tenantId, ids);
      }
    }
    if (from.columnId !== toColumnId && (await this.r.countBlocksInColumn(from.columnId)) === 0) {
      await this.r.deleteColumn(tenantId, from.columnId);
      if ((await this.r.columnsOfRow(from.rowId)).length === 0) await this.r.deleteRowIfEmpty(from.rowId); else await this.#evenWidths(tenantId, from.rowId);
    }
    await this.#changed(tenantId, userId, 'block-place', 'Moved a block');
  }
  /** Sets the width of every column of a row in one go (from dragging a divider). The widths must add up to 100. */
  async setRowWidths({ tenantId, userId, rowId, widths }) {
    const cols = await this.r.columnsOfRow(rowId);
    if (!cols.length || cols.some((c) => !widths.some((w) => w.id === c.id)) || widths.length !== cols.length) throw new ValidationError({ widths: 'Send a width for every column of the row' });
    if ((await this.r.column(tenantId, cols[0].id)) === null) throw new NotFoundError('Row not found');
    if (widths.reduce((n, w) => n + w.widthPct, 0) !== 100) throw new ValidationError({ widths: 'The widths must add up to 100' });
    for (const w of widths) await this.r.setColumnWidth(tenantId, w.id, w.widthPct);
    await this.#changed(tenantId, userId, 'column-width', 'Resized columns');
  }

  async reorderRows({ tenantId, userId, tabId, ids }) {
    const tab = await this.#tab(tenantId, tabId);
    const current = (await this.r.rowsOfTab(tab.id)).map((r) => r.id);
    if (ids.length !== current.length || !ids.every((id) => current.includes(id))) throw new ValidationError({ ids: 'Send every row once' });
    await this.r.setRowOrder(tenantId, ids);
    await this.#changed(tenantId, userId, 'row-order', 'Reordered rows');
  }

  async addColumn({ tenantId, userId, rowId, tabId }) {
    const tab = await this.#tab(tenantId, tabId);
    const rows = await this.r.rowsOfTab(tab.id);
    if (!rows.some((r) => r.id === rowId)) throw new NotFoundError('Row not found');
    const cols = await this.r.columnsOfRow(rowId);
    if (cols.length >= 4) throw new ConflictError('A row holds at most four columns');
    const id = await this.r.createColumn(tenantId, tab.id, rowId, 50);
    await this.#evenWidths(tenantId, rowId);
    await this.#changed(tenantId, userId, 'column-add', 'Added a column');
    return { id };
  }
  async setColumnWidth({ tenantId, userId, columnId, widthPct }) {
    const c = await this.r.column(tenantId, columnId);
    if (!c) throw new NotFoundError('Column not found');
    await this.r.setColumnWidth(tenantId, columnId, widthPct);
    await this.#changed(tenantId, userId, 'column-width', 'Resized a column');
  }
  async deleteColumn({ tenantId, userId, columnId }) {
    const c = await this.r.column(tenantId, columnId);
    if (!c) throw new NotFoundError('Column not found');
    await this.r.deleteColumn(tenantId, columnId);
    if ((await this.r.columnsOfRow(c.rowId)).length === 0) await this.r.deleteRowIfEmpty(c.rowId); else await this.#evenWidths(tenantId, c.rowId);
    await this.#changed(tenantId, userId, 'column-delete', 'Removed a column');
  }
  async #evenWidths(tenantId, rowId) { const cols = await this.r.columnsOfRow(rowId); const w = Math.floor(100 / cols.length); for (const [i, c] of cols.entries()) await this.r.setColumnWidth(tenantId, c.id, i === cols.length - 1 ? 100 - w * (cols.length - 1) : w); }

  // ---------------------------------------------------------------------------------------------------------- Studio: buttons

  async addAction({ tenantId, userId, blockId, body }) {
    const block = await this.r.block(tenantId, blockId);
    if (!block) throw new NotFoundError('Block not found');
    const kind = BLOCK_KINDS[block.kind]; const a = ACTION_KINDS.find((x) => x.id === body.kind);
    if (!a) throw new ValidationError({ kind: 'Unknown button' });
    if (!kind.actions[body.scope]?.includes(body.kind)) throw new ValidationError({ kind: `A ${kind.label.toLowerCase()} can’t have a ${a.label.toLowerCase()} button ${body.scope === 'row' ? 'on each row' : 'in its toolbar'}` });
    const created = await this.r.createAction({ tenantId, blockId, scope: body.scope, kind: a.id, label: body.label ?? a.label, icon: body.icon ?? a.icon, style: body.style ?? a.style, openMode: body.openMode ?? a.openMode, popupTitle: body.popupTitle, behavior: body.behavior });
    await this.#changed(tenantId, userId, 'action-add', `Added a ${a.label.toLowerCase()} button`);
    return created;
  }
  /**
   * Gives a button its popup page (once): a hidden route with a tab and sensible first content for what the button is —
   * View → details of the clicked record, Edit → an edit form, Add new / Duplicate → a create form, anything else → text.
   * The popup is an ordinary page: Studio edits it like any other and its blocks receive the clicked record.
   */
  async ensurePopup({ tenantId, userId, actionId }) {
    const action = await this.r.action(tenantId, actionId);
    if (!action) throw new NotFoundError('Button not found');
    if (action.popupRouteId) return { routeId: action.popupRouteId };
    if (action.openMode === 'none') throw new ValidationError({ openMode: 'Set the button to open a drawer, dialog or page first' });
    const block = await this.r.block(tenantId, action.blockId);
    const tab = await this.#tab(tenantId, block.tabId);
    if (!block.objectId) block.objectId = (await this.r.route(tenantId, tab.routeId))?.recordObjectId ?? null; // a buttons block on a details page acts on the page's object
    const route = await this.r.createRoute({ tenantId, appId: tab.appId, type: 'popup', title: action.popupTitle || action.label, icon: action.icon || '', hidden: true });
    await this.#newPage(tenantId, route.id);
    const popupTab = (await this.r.tabs(route.id))[0];
    await this.r.setActionPopup(tenantId, actionId, route.id);
    const bind = block.objectId ? { objectId: block.objectId } : null;
    const plan = { view: bind && { kind: 'details', title: 'Details', settings: { columns: 2 } }, edit: bind && { kind: 'form', title: 'Edit', settings: { mode: 'edit', columns: 2 } }, add_new: bind && { kind: 'form', title: 'New record', settings: { mode: 'create', columns: 2 } }, duplicate: bind && { kind: 'form', title: 'Duplicate', settings: { mode: 'create', columns: 2 } } }[action.kind];
    const first = plan ? { ...plan, ...bind } : { kind: 'markdown', title: action.label, settings: { content: `## ${action.label}\n\nAdd blocks to this popup in Studio.` } };
    if (action.kind === 'view' && bind) await this.#detailsPage({ tenantId, userId, tabId: popupTab.id, objectId: block.objectId });
    else await this.addBlock({ tenantId, userId, tabId: popupTab.id, body: first });
    await this.#changed(tenantId, userId, 'popup-create', `Created the popup of the ${action.label} button`);
    return { routeId: route.id };
  }
  /** The object a button acts on: its block's object, or the page's object for a buttons block on a details page. */
  async #actionObject(tenantId, block) {
    if (block.objectId) return block.objectId;
    const tab = await this.#tab(tenantId, block.tabId);
    return (await this.r.route(tenantId, tab.routeId))?.recordObjectId ?? null;
  }

  /**
   * Runs a button on the server — NocoBase's resource actions over our record tables: delete, duplicate, "update record" (fixed values),
   * and "next stage". Opening a form is the popup's job; a form's own Submit saves through the records API. Permissions are the records',
   * so a person who may not delete can't delete from a button either.
   */
  /** The values a button sets may use variables, filled in here on the server: {{user.id}}, {{user.role}}, {{now}}, {{today}} and {{this.<field>}} (the record it was clicked on). */
  static resolveAssign(assign, { who, record }) {
    const out = {};
    for (const [k, v] of Object.entries(assign ?? {})) {
      out[k] = typeof v === 'string' ? v.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, ref) => {
        if (ref === 'user.id') return who?.userId ?? '';
        if (ref === 'user.role') return who?.role ?? '';
        if (ref === 'now') return new Date().toISOString();
        if (ref === 'today') return new Date().toISOString().slice(0, 10);
        if (ref.startsWith('this.')) { const x = record?.values?.[ref.slice(5)]; return x === null || x === undefined ? '' : String(x); }
        return '';
      }) : v;
    }
    return out;
  }

  /** What a button's linkage rules say about one record (NocoBase's action linkage rules): hidden / disabled by a condition on the record, the user and the time. */
  static linkageState(action, values, who) {
    const state = {};
    for (const rule of action.linkage ?? []) if (evaluateCondition(rule.condition, { this: values ?? {}, user: { id: who?.userId, role: who?.role }, now: new Date() })) state[rule.effect] = true;
    return state;
  }

  /** A button's server side: the linkage rules are checked here, then it runs (a script, or one of the older built-in behaviours). */
  async runAction({ tenantId, actionId, who, body }) {
    const action = await this.r.action(tenantId, actionId); if (!action) throw new NotFoundError('Button not found');
    const ids = [...new Set(body.recordIds ?? (body.recordId ? [body.recordId] : []))];
    if (action.linkage?.length) { // the server decides, the browser only hides: a hidden or disabled button refuses
      const raw = await this.r.block(tenantId, action.blockId); const objectId = await this.#actionObject(tenantId, raw);
      for (const id of ids) {
        const rec = objectId && this.records ? await this.records.get({ tenantId, ...who }, objectId, id).catch(() => null) : null;
        const st = AppService.linkageState(action, rec?.values, who);
        if (st.hidden || st.disabled) throw new ValidationError({ action: `${action.label} is not available for this record` });
      }
    }
    return this.#runAction({ tenantId, action, who, body });
  }

  async #runAction({ tenantId, action, who, body }) {
    if (!this.records) throw new ValidationError({ action: 'Records are not available' });
    const raw = await this.r.block(tenantId, action.blockId);
    const objectId = await this.#actionObject(tenantId, raw);
    if (!objectId) throw new ValidationError({ action: 'This button has no object to act on' });
    const hasTable = await this.records.hasTable(objectId);
    if (!hasTable && action.behavior !== 'upsert') throw new ValidationError({ action: 'There are no records yet' }); // an upsert creates the first record (and with it the table)
    const ctx = { tenantId, ...who };
    const ids = [...new Set(body.recordIds ?? (body.recordId ? [body.recordId] : []))];
    if (action.behavior === 'upsert') { // create or update by key fields, e.g. one "daily summary" per day: find a record whose key fields equal these values, else create it
      const keys = action.matchFields ?? [];
      if (!keys.length) throw new ValidationError({ matchFields: 'Choose the fields that identify the record' });
      if (!Object.keys(action.assign ?? {}).length) throw new ValidationError({ action: 'Choose the values this button sets' });
      const rec = ids[0] && hasTable ? await this.records.get(ctx, objectId, ids[0]) : null;
      const values = AppService.resolveAssign(action.assign, { who, record: rec });
      const blank = keys.filter((k) => values[k] === undefined || values[k] === null || values[k] === '');
      if (blank.length) throw new ValidationError({ matchFields: `Give a value for ${blank.join(', ')}` });
      const filter = { op: 'and', conditions: keys.map((k) => ({ ref: `this.${k}`, operator: 'eq', value: values[k] })) };
      const found = hasTable ? await this.records.list(ctx, objectId, { pageSize: 1, filter, dir: 'desc' }) : { items: [] };
      if (found.items[0]) { await this.records.update(ctx, objectId, found.items[0].id, values); return { done: 1, updated: [found.items[0].id] }; }
      const made = await this.records.create(ctx, objectId, values); return { done: 1, created: [made.id] };
    }
    if (!ids.length && action.kind !== 'delete') { const latest = await this.records.latestId(ctx, objectId); if (latest) ids.push(latest); } // a page opened without a record (Studio preview) acts on the newest one, like its blocks show
    if (!ids.length) throw new ValidationError({ recordId: 'Choose a record' });
    if (action.kind === 'delete') { for (const id of ids) await this.records.remove(ctx, objectId, id); return { done: ids.length }; }
    if (action.kind === 'duplicate') {
      const { fields } = await this.objectDefs.get(tenantId, objectId); const created = [];
      for (const id of ids) {
        const rec = await this.records.get(ctx, objectId, id);
        const values = Object.fromEntries(fields.filter((f) => f.active && !['auto_number', 'formula', 'rollup'].includes(f.type) && rec.values[f.key] !== null && rec.values[f.key] !== undefined).map((f) => [f.key, rec.values[f.key]]));
        created.push((await this.records.create(ctx, objectId, values)).id);
      }
      return { done: created.length, created };
    }
    if (action.behavior === 'update_record') {
      if (!Object.keys(action.assign ?? {}).length) throw new ValidationError({ action: 'Choose the values this button sets' });
      const usesRecord = Object.values(action.assign).some((v) => typeof v === 'string' && v.includes('{{this.'));
      for (const id of ids) {
        const rec = usesRecord ? await this.records.get(ctx, objectId, id) : null;
        await this.records.update(ctx, objectId, id, AppService.resolveAssign(action.assign, { who, record: rec }));
      }
      return { done: ids.length };
    }
    if (action.behavior === 'next_stage') {
      const layout = await this.#cached(tenantId, `layout:${raw.tabId}`, () => this.#layout(tenantId, raw.tabId));
      const block = layout.body.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === raw.id);
      const { fields } = await this.objectDefs.get(tenantId, objectId);
      const field = fields.find((f) => f.key === block?.settings?.stageField && f.active); if (!field) throw new ValidationError({ action: 'Choose the stage field of this path first' });
      const stages = (field.type === 'status_path' ? field.settings?.stages : field.settings?.values) ?? [];
      for (const id of ids) {
        const rec = await this.records.get(ctx, objectId, id); const at = stages.findIndex((x) => x.value === rec.values[field.key]);
        if (at >= stages.length - 1) throw new ValidationError({ action: 'This record is already at the last stage' });
        await this.records.update(ctx, objectId, id, { [field.key]: stages[at + 1].value });
      }
      return { done: ids.length };
    }
    throw new ValidationError({ action: 'This button does nothing on the server' });
  }

  /** A block may only be limited to "records related to this record" on a details page, through a lookup of its object that points at the page's object. */
  async #assertRelated(tenantId, tab, kind, objectData, fieldKey) {
    if (!kind.scoped) throw new ValidationError({ relatedField: `A ${kind.label.toLowerCase()} can’t be limited to related records` });
    const route = await this.r.route(tenantId, tab.routeId);
    if (!route?.recordObjectId) throw new ValidationError({ relatedField: 'Only a details page has a record to relate to' });
    if (!objectData) throw new ValidationError({ relatedField: 'Choose an object first' });
    const target = (await this.objectDefs.get(tenantId, route.recordObjectId)).object;
    const field = objectData.fields.find((f) => f.key === fieldKey && f.active);
    if (!field || !['lookup', 'master_detail'].includes(field.type) || String(field.settings?.target ?? '').toLowerCase() !== target.key.toLowerCase()) throw new ValidationError({ relatedField: `Choose a lookup field that points at ${target.label}` });
  }

  /**
   * Creates a details page for an object from the template: a top zone (header, counts of the related records, buttons), tabs (Details and one per related
   * object, each a table scoped to the record) and a right-hand column (related list, activity). Everything it makes is an ordinary block the admin then edits.
   */
  /** Objects that point at this one through a lookup (their fields, and the lookup's key). */
  async #relationsOf(tenantId, target) {
    const relations = [];
    for (const item of (await this.objectDefs.listObjects(tenantId, { q: '', kind: 'all', archived: 'false', sort: 'label', order: 'asc', limit: 200, offset: 0 })).items) {
      if (item.id === target.id) continue;
      const other = await this.objectDefs.get(tenantId, item.id);
      const via = other.fields.find((f) => f.active && ['lookup', 'master_detail'].includes(f.type) && String(f.settings?.target ?? '').toLowerCase() === target.key.toLowerCase());
      if (via) relations.push({ object: other.object, fields: other.fields, via: via.key });
    }
    return relations;
  }
  /** One collapsible related list (a table limited to the record) with its New and View all buttons. */
  async #relatedList(tenantId, userId, tabId, rel, columnId) {
    const list = await this.addBlock({ tenantId, userId, tabId, body: { kind: 'table', objectId: rel.object.id, relatedField: rel.via, title: rel.object.pluralLabel, showTitle: true, collapsible: true, columnId, settings: { pageSize: 5, density: 'compact' } } });
    for (const aid of await this.r.actionsOf(list.id, 'block')) await this.r.deleteAction(tenantId, aid); // only the two buttons below
    await this.addAction({ tenantId, userId, blockId: list.id, body: { scope: 'block', kind: 'add_new', label: 'New', icon: 'plus', style: 'default', openMode: 'drawer' } });
    await this.addAction({ tenantId, userId, blockId: list.id, body: { scope: 'block', kind: 'custom', label: 'View all', icon: 'chevron-right', style: 'link', openMode: 'none' } });
    return list;
  }
  /** "Related lists" component: one related list for every object that has a lookup to the page's object. */
  async addRelatedLists({ tenantId, userId, tabId, body }) {
    const tab = await this.#tab(tenantId, tabId); const route = await this.#route(tenantId, tab.routeId);
    if (!route.recordObjectId) throw new ValidationError({ tabId: 'Only a details page has related lists' });
    const target = await this.objectDefs.get(tenantId, route.recordObjectId);
    const relations = (await this.#relationsOf(tenantId, target.object)).slice(0, 8);
    if (!relations.length) throw new ValidationError({ tabId: `No object has a lookup field that points at ${target.object.label}` });
    for (const rel of relations) await this.#relatedList(tenantId, userId, tabId, rel, body.columnId);
    return { count: relations.length };
  }
  async createRecordPage({ tenantId, userId, key, body }) {
    const app = await this.#app(tenantId, key);
    if (body.parentId) await this.#assertGroup(tenantId, app.id, body.parentId);
    const target = await this.objectDefs.get(tenantId, body.objectId).catch(() => { throw new ValidationError({ objectId: 'Unknown object' }); });
    if (target.object.archivedAt) throw new ConflictError('That object is archived');
    const relations = await this.#relationsOf(tenantId, target.object);
    const route = await this.r.createRoute({ tenantId, appId: app.id, type: 'page', title: body.title, icon: body.icon, parentId: body.parentId ?? null, hidden: true, recordObjectId: target.object.id, showSide: true, recordLook: body.look ?? 'salesforce' });
    const mk = async (title, kind) => (await this.r.createTab({ tenantId, routeId: route.id, title, kind })).id;
    const top = await mk('Top', 'top'); const main = await mk('Details', 'tab'); const side = await mk('Side', 'side');
    const add = (tabId, spec) => this.addBlock({ tenantId, userId, tabId, body: spec });
    const quiet = async (made) => { for (const aid of await this.r.actionsOf(made.id, 'block')) await this.r.deleteAction(tenantId, aid); return made; }; // the template puts the buttons in one row, not on every block
    const objectId = target.object.id;
    const odoo = body.look === 'odoo'; const first = relations[0];
    const related = async () => { // one "Related" tab: every related list stacked, collapsible, with a New button and a View all link
      if (!relations.length) return;
      const tab = await mk('Related', 'tab');
      for (const rel of relations.slice(0, 4)) await this.#relatedList(tenantId, userId, tab, rel);
    };
    const button = (blockId, label, icon, style = 'default', behavior = 'default') => this.addAction({ tenantId, userId, blockId, body: { scope: 'block', kind: 'custom', label, icon, style, openMode: 'none', behavior } });
    if (!odoo) {
      // Salesforce-style: a compact highlights panel, the stage path and quick stats above; the tabs on the left; activity (with its quick buttons) and related records on the right
      await add(top, { kind: 'record_header', objectId, title: 'Highlights', showTitle: false, settings: { look: 'highlights' } }); // keeps its Edit and Print buttons
      const pathBlock = await quiet(await add(top, { kind: 'path', objectId, title: 'Path', showTitle: false }));
      if (first) { // quick stats: how many related records, by stage — one slim row
        const group = first.fields.find((f) => f.active && ['picklist', 'status_path'].includes(f.type));
        await quiet(await add(top, { kind: 'stats', objectId: first.object.id, relatedField: first.via, title: `${first.object.pluralLabel} for this ${target.object.label.toLowerCase()}`, showTitle: false, settings: { style: 'compact', cardLimit: 6, showTrend: false, ...(group ? { groupField: group.key } : {}) } }));
      }
      await button(pathBlock.id, 'Mark status as complete', 'check', 'primary', 'next_stage');
      await quiet(await add(main, { kind: 'details', objectId, title: 'Details', showTitle: false, settings: { columns: 2, style: 'sections' } }));
      await related();
      const feed = await quiet(await add(side, { kind: 'timeline', objectId, title: 'Activity', collapsible: true }));
      for (const [label, icon] of [['Log a call', 'phone'], ['New task', 'check-square'], ['Email', 'mail']]) await button(feed.id, label, icon);
      if (first) await quiet(await add(side, { kind: 'list', objectId: first.object.id, relatedField: first.via, title: first.object.pluralLabel, collapsible: true, collapsed: false, settings: { columns: 1, pageSize: 4 } }));
    } else {
      // Odoo-style: the status bar with its action buttons is the control panel; the sheet holds smart buttons, the title, key figures and the fields, then a notebook of tabs;
      // the chatter (send message, log note, activity) sits to the side on wide screens and below on narrow ones
      const bar = await quiet(await add(top, { kind: 'path', objectId, title: 'Status', showTitle: false, settings: { look: 'statusbar' } }));
      await button(bar.id, 'Mark complete', 'check', 'primary', 'next_stage'); await button(bar.id, 'Mark lost', 'x');
      if (relations.length) await quiet(await add(main, { kind: 'smart_buttons', objectId, title: 'Related records', showTitle: false }));
      await quiet(await add(main, { kind: 'record_header', objectId, title: 'Title', showTitle: false, settings: { look: 'sheet' } }));
      await quiet(await add(main, { kind: 'details', objectId, title: 'Details', showTitle: false, settings: { columns: 2, style: 'plain', layout: 'horizontal' } }));
      await related();
      const chatter = await quiet(await add(side, { kind: 'timeline', objectId, title: 'Chatter', collapsible: true }));
      for (const [label, icon, style] of [['Send message', 'mail', 'primary'], ['Log note', 'edit', 'default'], ['Activity', 'clock', 'default']]) await button(chatter.id, label, icon, style);
    }
    await this.#changed(tenantId, userId, 'record-page', `Created the details page ${body.title}`);
    return route;
  }

  /** The starting layout of a details page: header (cover, tile, status, key facts), then the field cards beside an activity feed. */
  async #detailsPage({ tenantId, userId, tabId, objectId }) {
    await this.addBlock({ tenantId, userId, tabId, body: { kind: 'record_header', objectId, title: 'Record', showTitle: false } });
    const details = (await this.addBlock({ tenantId, userId, tabId, body: { kind: 'details', objectId, title: 'Details', settings: { columns: 2 } } })).id;
    const feed = (await this.addBlock({ tenantId, userId, tabId, body: { kind: 'timeline', objectId, title: 'Activity' } })).id;
    const d = await this.r.block(tenantId, details);
    await this.placeBlock({ tenantId, userId, blockId: feed, target: { columnId: d.columnId, side: 'right' } });
    const f = await this.r.block(tenantId, feed);
    await this.setRowWidths({ tenantId, userId, rowId: d.rowId, widths: [{ id: d.columnId, widthPct: 65 }, { id: f.columnId, widthPct: 35 }] });
  }
  async updateAction({ tenantId, userId, actionId, body }) {
    const current = await this.r.action(tenantId, actionId);
    if (!current) throw new NotFoundError('Button not found');
    if (body.popupRouteId) {
      const target = await this.r.route(tenantId, body.popupRouteId); const tab = await this.#tab(tenantId, current.tabId);
      if (!target || target.appId !== tab.appId || !['page', 'popup'].includes(target.type)) throw new ValidationError({ popupRouteId: 'Choose a page of this app' });
    }
    if (body.assign) {
      const blockRow = await this.r.block(tenantId, current.blockId); const objectId = await this.#actionObject(tenantId, blockRow);
      const keys = new Set(objectId ? (await this.objectDefs.get(tenantId, objectId)).fields.filter((f) => f.active).map((f) => f.key) : []);
      const bad = Object.keys(body.assign).filter((k) => !keys.has(k));
      if (bad.length) throw new ValidationError({ assign: `Unknown field: ${bad.join(', ')}` });
    }
    const updated = await this.r.updateAction(tenantId, actionId, body);
    await this.#changed(tenantId, userId, 'action-update', 'Changed a button');
    return updated;
  }
  async deleteAction({ tenantId, userId, actionId }) { if (!(await this.r.action(tenantId, actionId))) throw new NotFoundError('Button not found'); await this.r.deleteAction(tenantId, actionId); await this.#changed(tenantId, userId, 'action-delete', 'Removed a button'); }
  async reorderActions({ tenantId, userId, blockId, scope, ids }) {
    const current = await this.r.actionsOf(blockId, scope);
    if (ids.length !== current.length || !ids.every((id) => current.includes(id))) throw new ValidationError({ ids: 'Send every button once' });
    await this.r.setActionOrder(tenantId, ids);
    await this.#changed(tenantId, userId, 'action-order', 'Reordered buttons');
  }

  // ---------------------------------------------------------------------------------------------------------- data

  /** CSV of what a table / list block shows (same search and sort), streamed in batches of 1000 and capped at 100 000 rows. */
  async *exportBlock({ tenantId, blockId, query, who }) {
    const raw = await this.r.block(tenantId, blockId); if (!raw) throw new NotFoundError('Block not found');
    const layout = await this.#cached(tenantId, `layout:${raw.tabId}`, () => this.#layout(tenantId, raw.tabId));
    const block = layout.body.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === blockId);
    if (!block?.object || !this.records || !(await this.records.hasTable(block.object.id))) throw new ValidationError({ block: 'There are no records to export' });
    const objectFields = (await this.objectDefs.get(tenantId, block.object.id)).fields.filter((f) => f.active);
    const fields = block.fields.filter((bf) => !bf.hidden).map((bf) => objectFields.find((f) => f.key === bf.fieldKey)).filter(Boolean);
    const ctx = { tenantId, ...who }; const esc = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const flat = (v) => (v && typeof v === 'object' ? (v.label ?? v.name ?? '') : v);
    yield `${fields.map((f) => esc(f.label)).join(',')}\r\n`;
    const related = block.relatedField && query.recordId ? { fieldKey: block.relatedField, recordId: query.recordId } : null;
    // keyset, 1000 rows at a time, 100 000 at most — no OFFSET, so the last batch costs what the first did
    let cursor = null;
    for (let batch = 0; batch < 100; batch += 1) {
      const out = await this.records.list(ctx, block.object.id, { q: query.q ?? '', sort: query.sort, dir: query.dir ?? 'desc', pageSize: 1000, cursor, related, filter: andTrees(block.dataScope ?? null, parseFilter(query.filter)) });
      const rows = await this.records.cells(ctx, out.items, fields);
      if (!rows.length) return;
      yield rows.map((r) => fields.map((f) => esc(flat(r.cells[f.key]))).join(',')).join('\r\n') + '\r\n';
      if (!out.hasNext) return;
      cursor = out.nextCursor;
    }
  }

  /** What a block shows. Sorted, searched and paged here. Until records exist the content is clearly marked sample data. */
  async blockData({ tenantId, blockId, query, who = null }) {
    const raw = await this.r.block(tenantId, blockId);
    if (!raw) throw new NotFoundError('Block not found');
    const layout = await this.#cached(tenantId, `layout:${raw.tabId}`, () => this.#layout(tenantId, raw.tabId));
    const block = layout.body.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === blockId);
    const objectFields = block.object ? (await this.objectDefs.get(tenantId, block.object.id)).fields.filter((f) => f.active) : [];
    const chosen = block.fields.filter((bf) => !bf.hidden).map((bf) => ({ ...objectFields.find((f) => f.key === bf.fieldKey), widthPx: bf.widthPx, fixed: bf.fixed, label: bf.label ?? objectFields.find((f) => f.key === bf.fieldKey)?.label })).filter((f) => f.key);
    const b = { id: block.id, objectId: block.object?.id ?? block.id, settings: block.settings, salt: block.relatedField && query.recordId ? saltOf(query.recordId) : null };
    if (who && this.records && block.object) { // the object has a record table: show its rows (sample data otherwise)
      const relations = block.kind === 'smart_buttons' ? (await this.#relationsOf(tenantId, block.object)).map((r) => ({ objectId: r.object.id, label: r.object.pluralLabel, via: r.via })) : [];
      const real = await realBlockData({ records: this.records, ctx: { tenantId, ...who }, block, chosen, objectFields, query, label: block.object.label, relations, linkageOf: (a, values) => AppService.linkageState(a, values, who) });
      if (real) return real;
    }
    switch (block.kind) {
      case 'table': return sampleTable({ block: b, fields: chosen, query });
      case 'list': return sampleCards({ block: b, fields: chosen, objectFields, query });
      case 'record_header': return sampleHeader({ block: b, objectFields, fields: chosen, recordId: query.recordId, label: block.object?.label });
      case 'smart_buttons': return sampleSmartButtons({ block: b, relations: (await this.#relationsOf(tenantId, block.object)).map((r) => ({ objectId: r.object.id, label: r.object.pluralLabel, via: r.via })), recordId: query.recordId });
      case 'path': return samplePath({ block: b, objectFields, recordId: query.recordId });
      case 'timeline': return sampleTimeline({ block: b, recordId: query.recordId });
      case 'details': return sampleRecordFields({ block: b, fields: chosen, recordId: query.recordId });
      case 'chart': return sampleChart({ block: b, objectFields });
      case 'stats': return sampleStats({ block: b, objectFields });
      case 'kanban': return sampleKanban({ block: b, objectFields, fields: chosen });
      case 'calendar': return sampleCalendar({ block: b, objectFields });
      case 'form': case 'filter': return { fields: chosen.map((f) => ({ key: f.key, label: f.label })), sample: false };
      default: return { sample: false };
    }
  }

  // ---------------------------------------------------------------------------------------------------------- internals

  #conflict(message) { return (error) => { if (error?.code === '23505' || error?.cause?.code === '23505') throw new ConflictError(message); throw error; }; }
  async #changed(tenantId, userId, action, summary) {
    await Promise.all([this.cache.bump(NS(tenantId)), this.repos.auditLog.record(tenantId, userId, 'apps', action, summary)]);
  }
}

export { ForbiddenError };
