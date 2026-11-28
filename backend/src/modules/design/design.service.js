import { createHash } from 'node:crypto';
import { brotliCompress, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import {
  DEFAULT_TOKENS, DESIGN_LIMITS, ELEMENT_FIELDS, ELEMENT_KINDS, ELEMENT_KIND_IDS, FONT_FAMILIES, GROUPS, COMPONENT_LIMIT, PRESET_SIZES, countNodes, PROPS, SHADOWS,
  KIND_TAGS, artboardSetSchema, designToHtml, elementDefaults, elementSetSchema, isDesignColor, siteToHtml, sparseElement,
} from '@app/shared';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { ASSET_KINDS, ASSET_LIMITS, assetSignatureValid, assetUrl, peek, sniff } from './assets.js';
import { pgArray } from '../../shared/db/helpers.js';

const GAP = 1000;
const compress = { br: promisify(brotliCompress), gzip: promisify(gzip) };
const snake = (k) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const camel = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v]));
const col = (k) => sql.raw(`"${snake(k)}"`);
const ARTBOARD_FIELDS = ['title', 'x', 'y', 'w', 'h', 'fill', 'radius', 'hidden', 'locked', 'expand', 'layout', 'heightMode'];
const RESERVED = new Set(['api', 'app', 's', 'www', 'admin', 'static', 'assets', 'login', 'mail', 'help', 'status', 'support', 'docs', 'blog']);
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
const bad = (i, message) => new ValidationError({ [`ops.${i}`]: message }, message);

/** The editor's catalogue: element kinds, their properties and bounds. The properties panel is generated from it. */
export const designMeta = () => ({
  kinds: Object.entries(ELEMENT_KINDS).map(([id, k]) => ({ id, label: k.label, icon: k.icon, key: k.key, container: Boolean(k.container), props: k.props, defaults: elementDefaults(id) })),
  props: PROPS, groups: GROUPS, limits: DESIGN_LIMITS, presets: PRESET_SIZES, fonts: Object.keys(FONT_FAMILIES), shadows: Object.keys(SHADOWS), defaultTokens: DEFAULT_TOKENS,
});

/**
 * Design projects. Everything an editor does is a batch of operations (`apply`): each is validated against the real document inside one transaction,
 * the project's `rev` goes up by one, and the answer carries the *inverse* batch — so undo and redo are just more batches. Reads are cached by `rev`
 * (a change makes a new key, nothing to invalidate) and answered with an ETag.
 */
export class DesignService {
  constructor({ db, repos, storage, secret }) { this.db = db; this.repos = repos; this.storage = storage; this.secret = secret; this.docs = new Map(); this.siteCache = new Map(); }

  async #rows(executor, query) { return (await executor.execute(query)).rows; }
  async #one(executor, query) { return (await this.#rows(executor, query))[0] ?? null; }
  #inWorkspace = (ctx) => sql`tenant_id = ${ctx.tenantId} and workspace_id = ${ctx.workspaceId}`;

  async #project(ctx, id, executor = this.db, lock = false) {
    const r = await this.#one(executor, lock
      ? sql`select * from design_projects where id = ${id} and ${this.#inWorkspace(ctx)} and archived_at is null for update`
      : sql`select * from design_projects where id = ${id} and ${this.#inWorkspace(ctx)} and archived_at is null`);
    if (!r) throw new NotFoundError('Design not found');
    return { ...camel(r), rev: Number(r.rev) };
  }

  // ------------------------------------------------------------------------------------------------------------- projects

  async list(ctx, { q = '' } = {}) {
    const like = q ? `%${q.toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
    const rows = await this.#rows(this.db, sql`select p.id, p.title, p.description, p.rev, p.element_count, p.updated_at,
        (select count(*)::int from design_artboards a where a.project_id = p.id) as artboard_count
      from design_projects p where p.tenant_id = ${ctx.tenantId} and p.workspace_id = ${ctx.workspaceId} and p.archived_at is null
        and (${like}::text is null or lower(p.title) like ${like} escape '\\') order by p.updated_at desc, p.id limit 200`);
    return { items: rows.map((r) => ({ ...camel(r), rev: Number(r.rev) })) };
  }

  async create(ctx, body) {
    const id = uuidv7(); const pageId = uuidv7();
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`insert into design_projects (id, tenant_id, workspace_id, title, description, created_by) values (${id}, ${ctx.tenantId}, ${ctx.workspaceId}, ${body.title}, ${body.description ?? ''}, ${ctx.userId})`);
      await tx.execute(sql`insert into design_pages (id, tenant_id, project_id, name, sort_order) values (${pageId}, ${ctx.tenantId}, ${id}, ${body.preset === 'website' ? 'Home' : 'Page 1'}, ${GAP})`);
      for (const [i, t] of DEFAULT_TOKENS.entries()) await tx.execute(sql`insert into design_tokens (project_id, key, label, value, sort_order) values (${id}, ${t.key}, ${t.label}, ${t.value}, ${(i + 1) * 10})`);
      const preset = PRESET_SIZES.find((p) => p.id === body.preset);
      if (preset) await tx.execute(sql`insert into design_artboards (id, tenant_id, project_id, page_id, title, x, y, w, h, layout, height_mode, sort_order) values (${uuidv7()}, ${ctx.tenantId}, ${id}, ${pageId}, ${preset.layout ? 'Home' : preset.label}, 0, 0, ${preset.w}, ${preset.h}, ${preset.layout ?? 'absolute'}, ${preset.layout ? 'hug' : 'fixed'}, ${GAP})`);
    });
    await this.repos.auditLog.record(ctx.tenantId, ctx.userId, 'design', 'create', `Created the design ${body.title}`);
    return this.#project(ctx, id);
  }

  async update(ctx, id, patch) {
    const p = await this.#project(ctx, id);
    await this.db.execute(sql`update design_projects set title = coalesce(${patch.title ?? null}, title), description = coalesce(${patch.description ?? null}, description), rev = rev + 1, updated_at = now() where id = ${p.id}`);
    return this.#project(ctx, id);
  }

  async archive(ctx, id) {
    const p = await this.#project(ctx, id);
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`delete from design_publications where project_id = ${p.id}`);
      await tx.execute(sql`update design_projects set archived_at = now(), site_slug = null, published_rev = null, published_at = null where id = ${p.id}`);
    });
    this.siteCache.clear();
    this.#forget(id);
    await this.repos.auditLog.record(ctx.tenantId, ctx.userId, 'design', 'delete', `Deleted the design ${p.title}`);
  }

  async duplicate(ctx, id) {
    const p = await this.#project(ctx, id);
    const all = await this.#load(p.id);
    const nid = uuidv7(); const map = new Map(); const remap = (old) => { if (!map.has(old)) map.set(old, uuidv7()); return map.get(old); };
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`insert into design_projects (id, tenant_id, workspace_id, title, description, created_by, element_count) values (${nid}, ${ctx.tenantId}, ${ctx.workspaceId}, ${`${p.title} copy`.slice(0, 80)}, ${p.description}, ${ctx.userId}, ${all.elements.length})`);
      await this.insertRows(tx, ctx, nid, {
        pages: all.pages.map((r) => ({ ...r, id: remap(r.id) })),
        artboards: all.artboards.map((r) => ({ ...r, id: remap(r.id), pageId: remap(r.pageId) })),
        elements: all.elements.map((r) => ({ ...r, id: remap(r.id), artboardId: remap(r.artboardId), parentId: r.parentId ? remap(r.parentId) : null, linkTo: r.linkTo && map.has(r.linkTo) ? map.get(r.linkTo) : null })),
        tokens: all.tokens,
      });
    });
    await this.repos.auditLog.record(ctx.tenantId, ctx.userId, 'design', 'duplicate', `Duplicated the design ${p.title}`);
    return this.#project(ctx, nid);
  }

  // ------------------------------------------------------------------------------------------------------------- reads

  /** Every row of a project (used by duplicate and export). */
  async #load(projectId, executor = this.db) {
    const [pages, artboards, elements, tokens] = await Promise.all([
      this.#rows(executor, sql`select id, name, slug, seo_title, seo_description, sort_order from design_pages where project_id = ${projectId} order by sort_order, id`),
      this.#rows(executor, sql`select id, page_id, title, x, y, w, h, fill, radius, expand, layout, height_mode, hidden, locked, sort_order from design_artboards where project_id = ${projectId} order by sort_order, id`),
      this.#rows(executor, sql`select * from design_elements where project_id = ${projectId} order by sort_order, id`),
      this.#rows(executor, sql`select key, label, value, sort_order from design_tokens where project_id = ${projectId} order by sort_order, key`),
    ]);
    const el = ({ tenant_id, project_id, ...r }) => camel(r);
    const assets = (await this.#rows(executor, sql`select id, kind, name, ext from design_assets where project_id = ${projectId}`)).map((a) => ({ ...a, url: assetUrl(this.secret, a) }));
    return { pages: pages.map(camel), artboards: artboards.map(camel), elements: elements.map(el), tokens: tokens.map(camel), assets };
  }

  /** The document the editor opens: pages and tokens, plus the artboards and elements of one page. Cached per revision. */
  async document(ctx, id, pageId) {
    const p = await this.#project(ctx, id);
    const key = `${p.id}:${p.rev}:${p.publishedRev ?? 0}:${pageId ?? ''}`;
    let hit = this.docs.get(key);
    if (!hit) {
      const [pages, tokens, index] = await Promise.all([
        this.#rows(this.db, sql`select id, name, slug, seo_title, seo_description, sort_order from design_pages where project_id = ${p.id} order by sort_order, id`),
        this.#rows(this.db, sql`select key, label, value, sort_order from design_tokens where project_id = ${p.id} order by sort_order, key`),
        this.#rows(this.db, sql`select id, title, page_id from design_artboards where project_id = ${p.id} order by sort_order, id`),
      ]);
      const page = pages.find((x) => x.id === pageId) ?? pages[0];
      const [artboards, elements] = await Promise.all([
        this.#rows(this.db, sql`select id, page_id, title, x, y, w, h, fill, radius, expand, layout, height_mode, hidden, locked, sort_order from design_artboards where project_id = ${p.id} and page_id = ${page.id} order by sort_order, id`),
        this.#rows(this.db, sql`select e.* from design_elements e join design_artboards a on a.id = e.artboard_id where e.project_id = ${p.id} and a.page_id = ${page.id} order by e.sort_order, e.id`),
      ]);
      const body = {
        project: { id: p.id, title: p.title, description: p.description, rev: p.rev, siteSlug: p.siteSlug ?? null, publishedAt: p.publishedAt ?? null, publishedRev: p.publishedRev == null ? null : Number(p.publishedRev) }, pageId: page.id, pages: pages.map(camel), tokens: tokens.map(camel), artboardIndex: index.map(camel),
        artboards: artboards.map(camel), elements: elements.map(({ tenant_id, project_id, ...r }) => sparseElement(camel(r))),
      };
      hit = { body, etag: `W/"d${p.rev}-${page.id.slice(0, 8)}-${p.publishedRev ?? 0}"` };
      this.docs.set(key, hit);
      if (this.docs.size > 150) this.docs.delete(this.docs.keys().next().value); // oldest revision first
    }
    return hit;
  }
  /** The document as compressed bytes, made once per revision and kept with it (a repeat open sends the same buffer). */
  encoded(hit, encoding) { hit.json ??= Buffer.from(JSON.stringify(hit.body)); hit[encoding] ??= compress[encoding](hit.json); return hit[encoding]; }
  #forget(id) { for (const k of this.docs.keys()) if (k.startsWith(`${id}:`)) this.docs.delete(k); }

  async exportHtml(ctx, id, artboardId) {
    const p = await this.#project(ctx, id);
    const all = await this.#load(p.id);
    if (artboardId && !all.artboards.some((a) => a.id === artboardId)) throw new NotFoundError('Artboard not found');
    return { title: p.title, html: designToHtml({ title: p.title, tokens: all.tokens, artboards: all.artboards, elements: all.elements }, artboardId) };
  }

  // ------------------------------------------------------------------------------------------------------------- websites

  /** The pages that make a site: every page that has a flow (website) artboard, with the address each one is served at. */
  #sitePages(all) {
    return all.pages.map((page) => {
      const artboard = all.artboards.find((a) => a.pageId === page.id && a.layout === 'column');
      return artboard ? { page, artboard, path: page.slug ? `/${page.slug}` : '/' } : null;
    }).filter(Boolean);
  }
  #render(p, all, entry, { base, preview }) {
    const pages = this.#sitePages(all).map((x) => x.page);
    return siteToHtml({ site: { title: p.title, description: p.description }, page: entry.page, artboard: entry.artboard, elements: all.elements.filter((e) => e.artboardId === entry.artboard.id), tokens: all.tokens, pages, base, preview, assets: all.assets });
  }

  /** The current (unpublished) state of one page as the finished document — the editor shows it in a frame, at the width of each breakpoint. */
  async sitePreview(ctx, id, pageId) {
    const p = await this.#project(ctx, id);
    const all = await this.#load(p.id);
    const sites = this.#sitePages(all);
    if (!sites.length) throw new ValidationError({ page: 'Add a website page first (an artboard with a flow layout)' });
    const entry = sites.find((x) => x.page.id === pageId) ?? sites.find((x) => !x.page.slug) ?? sites[0];
    return { html: this.#render(p, all, entry, { base: '', preview: true }), pages: sites.map((x) => ({ id: x.page.id, name: x.page.name, path: x.path })) };
  }

  /** Turns the design into a public site at /s/<slug>/: renders every page to a finished document and stores it. Visitors never touch the editor's data. */
  async publish(ctx, id, { slug }) {
    if (RESERVED.has(slug)) throw new ValidationError({ slug: 'That address is reserved' });
    const p = await this.#project(ctx, id);
    const all = await this.#load(p.id);
    const sites = this.#sitePages(all);
    if (!sites.length) throw new ValidationError({ slug: 'Add a website page first (an artboard with a flow layout)' });
    if (!sites.some((x) => !x.page.slug)) throw new ValidationError({ slug: 'One page must be the home page: leave its address empty' });
    const docs = sites.map((x) => { const html = this.#render(p, all, x, { base: `/s/${slug}`, preview: false }); return { path: x.path, title: x.page.seoTitle || x.page.name, html, etag: `"${createHash('sha1').update(html).digest('hex').slice(0, 20)}"` }; });
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`update design_projects set site_slug = ${slug}, published_rev = rev, published_at = now() where id = ${p.id}`).catch((e) => { if (e?.code === '23505' || e?.cause?.code === '23505') throw new ConflictError('That address is already taken'); throw e; });
      await tx.execute(sql`delete from design_publications where project_id = ${p.id}`);
      for (const d of docs) await tx.execute(sql`insert into design_publications (project_id, path, title, html, etag) values (${p.id}, ${d.path}, ${d.title}, ${d.html}, ${d.etag})`);
    });
    this.siteCache.clear();
    await this.repos.auditLog.record(ctx.tenantId, ctx.userId, 'design', 'publish', `Published ${p.title} at /s/${slug}/`);
    const fresh = await this.#project(ctx, id);
    return { slug, url: `/s/${slug}/`, publishedAt: fresh.publishedAt, paths: docs.map((d) => d.path) };
  }
  // ------------------------------------------------------------------------------------------------------------- assets

  /** The uploads of a design with their addresses (signed, so <img>, <video> and @font-face work without a token; the same address is used on the published site). */
  async assets(ctx, id) {
    const p = await this.#project(ctx, id);
    const rows = await this.#rows(this.db, sql`select id, kind, name, ext, mime, size, created_at from design_assets where project_id = ${p.id} order by created_at desc limit 400`);
    return { assets: rows.map((a) => ({ id: a.id, kind: a.kind, name: a.name, ext: a.ext, mime: a.mime, size: Number(a.size), createdAt: a.created_at, url: assetUrl(this.secret, a) })) };
  }
  async uploadAsset(ctx, id, { filename, stream }) {
    const p = await this.#project(ctx, id);
    const tot = await this.#one(this.db, sql`select count(*)::int as n, coalesce(sum(size), 0)::bigint as bytes from design_assets where project_id = ${p.id}`);
    if (tot.n >= ASSET_LIMITS.perProject) { stream.resume(); throw new ValidationError({ file: `A design can hold ${ASSET_LIMITS.perProject} files` }); }
    const { head, stream: body } = await peek(stream);
    const type = sniff(head);
    if (!type) { body.resume(); throw new ValidationError({ file: 'Use a PNG, JPG, WebP, GIF, AVIF or SVG image, an MP4 or WebM video, or a WOFF2, WOFF, TTF or OTF font' }); }
    const max = ASSET_KINDS[type.kind].max;
    if (Number(tot.bytes) + 1 > ASSET_LIMITS.bytesPerProject) { body.resume(); throw new ValidationError({ file: 'This design has used its storage' }); }
    const aid = uuidv7(); const key = `design/${ctx.tenantId}/${p.id}/${aid}.${type.ext}`;
    const stored = await this.storage.put(key, body, { maxBytes: max });
    const name = String(filename || `file.${type.ext}`).replace(/[\u0000-\u001f/\\]+/g, '_').slice(0, 160);
    await this.db.execute(sql`insert into design_assets (id, tenant_id, project_id, kind, name, mime, ext, size, checksum, storage_key, created_by) values (${aid}, ${ctx.tenantId}, ${p.id}, ${type.kind}, ${name}, ${type.mime}, ${type.ext}, ${stored.size}, ${stored.checksum}, ${key}, ${ctx.userId})`);
    return { id: aid, kind: type.kind, name, ext: type.ext, mime: type.mime, size: stored.size, url: assetUrl(this.secret, { id: aid, name, ext: type.ext }) };
  }
  async removeAsset(ctx, id, assetId) {
    const p = await this.#project(ctx, id);
    const a = await this.#one(this.db, sql`select id, storage_key from design_assets where id = ${assetId} and project_id = ${p.id}`);
    if (!a) throw new NotFoundError('File not found');
    const ref = `asset:${a.id}`;
    const used = await this.#one(this.db, sql`select count(*)::int as n from design_elements where project_id = ${p.id} and (src = ${ref} or bg_src = ${ref} or poster = ${ref} or font_family = ${ref})`);
    if (used.n > 0) throw new ValidationError({ file: `It is used by ${used.n} element${used.n === 1 ? '' : 's'} — change them first` });
    await this.db.execute(sql`delete from design_assets where id = ${a.id}`);
    await this.storage.remove(a.storage_key);
  }
  /** For the public file route: the bytes of one asset, if the signature is right. */
  async assetFile(assetId, signature) {
    if (!assetSignatureValid(this.secret, assetId, signature)) return null;
    const a = await this.#one(this.db, sql`select a.id, a.mime, a.ext, a.size, a.storage_key, a.name from design_assets a join design_projects p on p.id = a.project_id where a.id = ${assetId} and p.archived_at is null`);
    return a ? { id: a.id, mime: a.mime, ext: a.ext, size: Number(a.size), key: a.storage_key, name: a.name } : null;
  }
  assetStream(file, range) { return this.storage.open(file.key, range); }

  async components(ctx, id) {
    const p = await this.#project(ctx, id);
    return { components: (await this.#rows(this.db, sql`select id, name, tree, created_at as "createdAt" from design_components where project_id = ${p.id} order by created_at desc limit 200`)) };
  }
  async addComponent(ctx, id, body) {
    const p = await this.#project(ctx, id);
    if (countNodes(body.tree) > COMPONENT_LIMIT.nodes) throw new ValidationError({ tree: `A component can hold at most ${COMPONENT_LIMIT.nodes} elements, nested ${COMPONENT_LIMIT.depth} deep` });
    const count = await this.#one(this.db, sql`select count(*)::int as n from design_components where project_id = ${p.id}`);
    if (count.n >= 200) throw new ValidationError({ name: 'This design already has 200 components' });
    const cid = uuidv7();
    await this.db.execute(sql`insert into design_components (id, tenant_id, project_id, name, tree, created_by) values (${cid}, ${ctx.tenantId}, ${p.id}, ${body.name}, ${JSON.stringify(body.tree)}::jsonb, ${ctx.userId})`);
    return { id: cid, name: body.name, tree: body.tree };
  }
  async removeComponent(ctx, id, componentId) {
    const p = await this.#project(ctx, id);
    const r = await this.db.execute(sql`delete from design_components where id = ${componentId} and project_id = ${p.id}`);
    if (!(r.rowCount ?? r.count)) throw new NotFoundError('Component not found');
  }
  async unpublish(ctx, id) {
    const p = await this.#project(ctx, id);
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`delete from design_publications where project_id = ${p.id}`);
      await tx.execute(sql`update design_projects set site_slug = null, published_rev = null, published_at = null where id = ${p.id}`);
    });
    this.siteCache.clear();
    await this.repos.auditLog.record(ctx.tenantId, ctx.userId, 'design', 'unpublish', `Took ${p.title} offline`);
  }
  /** A published page for the public route. Finished documents are cached in memory (a publish clears them). */
  async publishedPage(slug, path) {
    const key = `${slug}|${path}`;
    let hit = this.siteCache.get(key);
    if (hit === undefined) {
      const r = await this.#one(this.db, sql`select pub.html, pub.etag from design_publications pub join design_projects p on p.id = pub.project_id where p.site_slug = ${slug} and pub.path = ${path} and p.archived_at is null`);
      hit = r ? { html: r.html, etag: r.etag } : null;
      this.siteCache.set(key, hit); if (this.siteCache.size > 500) this.siteCache.delete(this.siteCache.keys().next().value);
    }
    return hit;
  }
  async publishedPaths(slug) {
    const rows = await this.#rows(this.db, sql`select pub.path from design_publications pub join design_projects p on p.id = pub.project_id where p.site_slug = ${slug} and p.archived_at is null order by pub.path`);
    return rows.map((r) => r.path);
  }

  // ------------------------------------------------------------------------------------------------------------- inserting rows

  /** Inserts whole rows (pages, artboards, elements, tokens) with their ids — used by restore (undo) and duplicate. Validates every row and parent chain. */
  async insertRows(tx, ctx, projectId, payload) {
    const pages = payload.pages ?? []; const artboards = payload.artboards ?? []; const elements = payload.elements ?? []; const tokens = payload.tokens ?? [];
    const exists = async (table, ids) => { if (!ids.length) return new Set(); return new Set((await this.#rows(tx, sql`select id from ${sql.raw(table)} where id = any(${pgArray(ids, 'uuid')})`)).map((r) => r.id)); };
    for (const t of [['design_pages', pages], ['design_artboards', artboards], ['design_elements', elements]]) { const taken = await exists(t[0], t[1].map((r) => r.id)); if (taken.size) throw new ConflictError('Those items already exist'); }
    for (const r of pages) await tx.execute(sql`insert into design_pages (id, tenant_id, project_id, name, slug, seo_title, seo_description, sort_order) values (${r.id}, ${ctx.tenantId}, ${projectId}, ${String(r.name).slice(0, 80)}, ${String(r.slug ?? '').slice(0, 40)}, ${String(r.seoTitle ?? '').slice(0, 120)}, ${String(r.seoDescription ?? '').slice(0, 300)}, ${Number(r.sortOrder) || 0})`);
    for (const r of artboards) {
      const set = artboardSetSchema.parse(pick(r, ARTBOARD_FIELDS));
      const v = { title: 'Artboard', x: 0, y: 0, w: 1280, h: 800, fill: 'token:surface', radius: 0, expand: 'fixed', layout: 'absolute', heightMode: 'fixed', hidden: false, locked: false, ...set };
      await tx.execute(sql`insert into design_artboards (id, tenant_id, project_id, page_id, title, x, y, w, h, fill, radius, expand, layout, height_mode, hidden, locked, sort_order)
        values (${r.id}, ${ctx.tenantId}, ${projectId}, ${r.pageId}, ${v.title}, ${v.x}, ${v.y}, ${v.w}, ${v.h}, ${v.fill}, ${v.radius}, ${v.expand}, ${v.layout}, ${v.heightMode}, ${v.hidden}, ${v.locked}, ${Number(r.sortOrder) || 0})`);
    }
    // parents first
    const byId = new Map(elements.map((r) => [r.id, r]));
    const depth = (r, seen = 0) => (r.parentId && byId.has(r.parentId) && seen < 60 ? 1 + depth(byId.get(r.parentId), seen + 1) : 0);
    for (const r of [...elements].sort((a, b) => depth(a) - depth(b))) {
      if (!ELEMENT_KIND_IDS.includes(r.kind)) throw new ValidationError({ elements: 'Unknown element kind' });
      const set = elementSetSchema.parse(pick(r, ELEMENT_FIELDS));
      const v = elementDefaults(r.kind, set);
      const cols = ['id', 'artboardId', 'parentId', 'kind', 'sortOrder', ...ELEMENT_FIELDS];
      const vals = { id: r.id, artboardId: r.artboardId, parentId: r.parentId ?? null, kind: r.kind, sortOrder: Number(r.sortOrder) || 0, ...Object.fromEntries(ELEMENT_FIELDS.map((k) => [k, v[k] ?? null])) };
      await tx.execute(sql`insert into design_elements (tenant_id, project_id, ${sql.join(cols.map(col), sql`, `)}) values (${ctx.tenantId}, ${projectId}, ${sql.join(cols.map((k) => sql`${vals[k]}`), sql`, `)})`);
    }
    for (const t of tokens) await tx.execute(sql`insert into design_tokens (project_id, key, label, value, sort_order) values (${projectId}, ${t.key}, ${String(t.label).slice(0, 80)}, ${t.value}, ${Number(t.sortOrder) || 0}) on conflict (project_id, key) do update set label = excluded.label, value = excluded.value`);
    return { pages: pages.length, artboards: artboards.length, elements: elements.length };
  }

  // ------------------------------------------------------------------------------------------------------------- operations

  /**
   * Applies one batch atomically. Returns the new revision and the inverse batch (apply it to undo). `baseRev` (when sent) must be the current revision,
   * otherwise someone else changed the design in between and the editor reloads.
   */
  async apply(ctx, id, { baseRev, ops }) {
    const result = await this.db.transaction(async (tx) => {
      const p = await this.#project(ctx, id, tx, true);
      if (baseRev !== undefined && baseRev !== p.rev) { const e = new ConflictError('This design changed in the meantime'); e.details = { rev: p.rev }; throw e; }
      const run = new Batch(this, tx, ctx, p);
      for (const [i, op] of ops.entries()) await run.step(i, op);
      await run.flush();
      const rev = p.rev + 1;
      await tx.execute(sql`update design_projects set rev = ${rev}, element_count = ${run.elementCount}, updated_at = now(), title = ${run.title}, description = ${run.description} where id = ${p.id}`);
      return { rev, inverse: run.inverse, created: run.created };
    });
    return result;
  }
}

/** One batch inside one transaction: loads what it needs once, mutates, and writes the inverse of everything it did. */
class Batch {
  constructor(service, tx, ctx, project) {
    this.s = service; this.tx = tx; this.ctx = ctx; this.pid = project.id; this.title = project.title; this.description = project.description;
    this.elementCount = project.elementCount ?? 0; this.inverse = []; this.created = []; this.tokenKeys = null;
    this.abs = new Map(); this.parents = new Map(); this.sib = new Map(); this.dirty = new Set(); // lookups made once per batch; sibling order is renumbered once at the end
  }
  rows(query) { return this.tx.execute(query).then((r) => r.rows); }
  async one(query) { return (await this.rows(query))[0] ?? null; }
  push(...inv) { this.inverse.unshift(...inv); }

  async tokens() { if (!this.tokenKeys) this.tokenKeys = new Set((await this.rows(sql`select key from design_tokens where project_id = ${this.pid}`)).map((r) => r.key)); return this.tokenKeys; }
  async checkColors(i, set, fields) {
    const keys = await this.tokens();
    for (const f of fields) { const v = set[f]; if (v && v.startsWith('token:') && !keys.has(v.slice(6))) throw bad(i, `Unknown colour token ${v.slice(6)}`); }
  }
  async checkLink(i, set) {
    if (!set.linkTo) return;
    if (!(await this.one(sql`select 1 from design_artboards where id = ${set.linkTo} and project_id = ${this.pid}`))) throw bad(i, 'The linked artboard is not in this design');
  }
  async element(i, id) { const r = await this.one(sql`select * from design_elements where id = ${id} and project_id = ${this.pid}`); if (!r) throw bad(i, 'Element not found'); return r; }
  /** The little a parent is checked for (its artboard and whether it can hold children) — read once per batch. */
  async parentInfo(i, id) {
    let p = this.parents.get(id);
    if (!p) { const r = await this.one(sql`select artboard_id, kind from design_elements where id = ${id} and project_id = ${this.pid}`); if (!r) throw bad(i, 'Element not found'); p = r; this.parents.set(id, p); }
    return p;
  }
  async artboard(i, id) {
    let r = this.abs.get(id);
    if (!r) { r = await this.one(sql`select * from design_artboards where id = ${id} and project_id = ${this.pid}`); if (!r) throw bad(i, 'Artboard not found'); this.abs.set(id, r); }
    return r;
  }
  sibKey(artboardId, parentId) { return `${artboardId}|${parentId ?? ''}`; }
  /** The ordered ids of one group of siblings, kept in memory for the rest of the batch (the order is written once, in `flush`). */
  async siblings(artboardId, parentId) {
    const key = this.sibKey(artboardId, parentId);
    let list = this.sib.get(key);
    if (!list) { list = (await this.rows(sql`select id from design_elements where project_id = ${this.pid} and artboard_id = ${artboardId} and parent_id is not distinct from ${parentId} order by sort_order, id`)).map((r) => r.id); this.sib.set(key, list); }
    return list;
  }
  touch(artboardId, parentId) { this.dirty.add(this.sibKey(artboardId, parentId)); }
  async flush() {
    for (const key of this.dirty) { const list = this.sib.get(key); if (list) await this.renumber('design_elements', list); }
    this.dirty.clear();
  }
  forget() { this.sib.clear(); this.parents.clear(); this.abs.clear(); this.dirty.clear(); }
  async renumber(table, ids) {
    if (!ids.length) return;
    await this.tx.execute(sql`update ${sql.raw(table)} t set sort_order = v.o from (select * from unnest(${pgArray(ids, 'uuid')}, ${pgArray(ids.map((_, n) => (n + 1) * GAP), 'int')}) as x(id, o)) v where t.id = v.id`);
  }
  async subtree(rootId) {
    return (await this.rows(sql`with recursive t as (select * from design_elements where id = ${rootId} and project_id = ${this.pid} union all select e.* from design_elements e join t on e.parent_id = t.id) select * from t`));
  }
  static slugConflict(i) { return (e) => { if (e?.code === '23505' || e?.cause?.code === '23505') throw bad(i, 'Another page already uses that address'); throw e; }; }
  static #snapshot(r) { const { tenant_id, project_id, ...rest } = r; return camel(rest); }

  async step(i, op) {
    const fn = this[op.op.replace('.', '_')];
    if (!fn) throw bad(i, 'Unknown operation');
    await fn.call(this, i, op);
  }

  // ---- project / tokens
  async project_set(i, { set }) {
    this.push({ op: 'project.set', set: pick({ title: this.title, description: this.description }, Object.keys(set)) });
    this.title = set.title ?? this.title; this.description = set.description ?? this.description;
  }
  async token_set(i, { token }) {
    const keys = await this.tokens();
    const old = await this.one(sql`select key, label, value from design_tokens where project_id = ${this.pid} and key = ${token.key}`);
    if (!old && keys.size >= 60) throw bad(i, 'A design can have 60 colour tokens at most');
    await this.tx.execute(sql`insert into design_tokens (project_id, key, label, value, sort_order) values (${this.pid}, ${token.key}, ${token.label}, ${token.value}, ${(keys.size + 1) * 10})
      on conflict (project_id, key) do update set label = excluded.label, value = excluded.value`);
    keys.add(token.key);
    this.push(old ? { op: 'token.set', token: { key: old.key, label: old.label, value: old.value } } : { op: 'token.remove', key: token.key });
  }
  async token_remove(i, { key }) {
    const old = await this.one(sql`select key, label, value from design_tokens where project_id = ${this.pid} and key = ${key}`);
    if (!old) throw bad(i, 'Unknown colour token');
    const ref = `token:${key}`;
    const used = await this.one(sql`select 1 from design_elements where project_id = ${this.pid} and (fill = ${ref} or stroke = ${ref} or color = ${ref}) union all select 1 from design_artboards where project_id = ${this.pid} and fill = ${ref} limit 1`);
    if (used) throw bad(i, 'That colour is still used in the design');
    await this.tx.execute(sql`delete from design_tokens where project_id = ${this.pid} and key = ${key}`);
    (await this.tokens()).delete(key);
    this.push({ op: 'token.set', token: { key: old.key, label: old.label, value: old.value } });
  }

  // ---- pages
  async page_add(i, op) {
    const n = (await this.one(sql`select count(*)::int as n, coalesce(max(sort_order), 0) as m from design_pages where project_id = ${this.pid}`));
    if (n.n >= DESIGN_LIMITS.pagesPerProject) throw bad(i, 'A design can have 30 pages at most');
    const id = op.id ?? uuidv7();
    await this.tx.execute(sql`insert into design_pages (id, tenant_id, project_id, name, slug, seo_title, seo_description, sort_order) values (${id}, ${this.ctx.tenantId}, ${this.pid}, ${op.name}, ${op.slug ?? ''}, ${op.seoTitle ?? ''}, ${op.seoDescription ?? ''}, ${Number(n.m) + GAP})`).catch(Batch.slugConflict(i));
    this.created.push(id); this.push({ op: 'page.remove', id });
  }
  async page_set(i, { id, set }) {
    const old = await this.one(sql`select name, slug, seo_title, seo_description from design_pages where id = ${id} and project_id = ${this.pid}`);
    if (!old) throw bad(i, 'Page not found');
    const was = { name: old.name, slug: old.slug, seoTitle: old.seo_title, seoDescription: old.seo_description };
    const keys = Object.keys(set);
    if (keys.length) await this.tx.execute(sql`update design_pages set ${sql.join(keys.map((k) => sql`${col(k)} = ${set[k]}`), sql`, `)} where id = ${id}`).catch(Batch.slugConflict(i));
    this.push({ op: 'page.set', id, set: Object.fromEntries(keys.map((k) => [k, was[k]])) });
  }
  async page_remove(i, { id }) {
    await this.flush();
    const page = await this.one(sql`select * from design_pages where id = ${id} and project_id = ${this.pid}`);
    if (!page) throw bad(i, 'Page not found');
    if ((await this.one(sql`select count(*)::int as n from design_pages where project_id = ${this.pid}`)).n <= 1) throw bad(i, 'A design needs at least one page');
    const artboards = await this.rows(sql`select * from design_artboards where page_id = ${id}`);
    const elements = artboards.length ? await this.rows(sql`select * from design_elements where artboard_id = any(${pgArray(artboards.map((a) => a.id), 'uuid')})`) : [];
    await this.tx.execute(sql`delete from design_pages where id = ${id}`);
    this.forget();
    this.elementCount -= elements.length;
    this.push({ op: 'restore', pages: [Batch.#snapshot(page)], artboards: artboards.map(Batch.#snapshot), elements: elements.map(Batch.#snapshot) });
  }

  // ---- artboards
  async artboard_add(i, op) {
    if (!(await this.one(sql`select 1 from design_pages where id = ${op.pageId} and project_id = ${this.pid}`))) throw bad(i, 'Page not found');
    const n = await this.one(sql`select count(*)::int as n, coalesce(max(sort_order), 0) as m from design_artboards where project_id = ${this.pid}`);
    if (n.n >= DESIGN_LIMITS.artboardsPerProject) throw bad(i, 'A design can have 80 artboards at most');
    await this.checkColors(i, { fill: op.fill }, ['fill']);
    const id = op.id ?? uuidv7();
    await this.tx.execute(sql`insert into design_artboards (id, tenant_id, project_id, page_id, title, x, y, w, h, fill, layout, height_mode, sort_order) values (${id}, ${this.ctx.tenantId}, ${this.pid}, ${op.pageId},
      ${op.title ?? `Artboard ${n.n + 1}`}, ${op.x ?? 0}, ${op.y ?? 0}, ${op.w ?? 1280}, ${op.h ?? 800}, ${op.fill ?? 'token:surface'}, ${op.layout ?? 'absolute'}, ${op.heightMode ?? (op.layout === 'column' ? 'hug' : 'fixed')}, ${Number(n.m) + GAP})`);
    this.created.push(id); this.push({ op: 'artboard.remove', id });
  }
  async artboard_set(i, { id, set }) {
    const old = { ...(await this.artboard(i, id)) };
    await this.checkColors(i, set, ['fill']);
    const keys = Object.keys(set);
    if (keys.length) { await this.tx.execute(sql`update design_artboards set ${sql.join(keys.map((k) => sql`${col(k)} = ${set[k]}`), sql`, `)} where id = ${id}`); this.abs.set(id, { ...old, ...Object.fromEntries(keys.map((k) => [snake(k), set[k]])) }); }
    this.push({ op: 'artboard.set', id, set: Object.fromEntries(keys.map((k) => [k, old[snake(k)]])) });
  }
  async artboard_remove(i, { id }) {
    await this.flush();
    const old = await this.artboard(i, id);
    const elements = await this.rows(sql`select * from design_elements where artboard_id = ${id}`);
    const linked = await this.rows(sql`select id from design_elements where project_id = ${this.pid} and link_to = ${id} and artboard_id <> ${id}`);
    await this.tx.execute(sql`delete from design_artboards where id = ${id}`);
    this.forget();
    this.elementCount -= elements.length;
    this.push({ op: 'restore', artboards: [Batch.#snapshot(old)], elements: elements.map(Batch.#snapshot) }, ...linked.map((l) => ({ op: 'element.set', id: l.id, set: { linkTo: id } })));
  }
  async artboard_order(i, { id, index }) {
    const old = await this.artboard(i, id);
    const ids = (await this.rows(sql`select id from design_artboards where project_id = ${this.pid} and page_id = ${old.page_id} order by sort_order, id`)).map((r) => r.id);
    const from = ids.indexOf(id); ids.splice(from, 1); ids.splice(Math.min(index, ids.length), 0, id);
    await this.renumber('design_artboards', ids);
    this.push({ op: 'artboard.order', id, index: from });
  }

  // ---- elements
  async #checkElementSet(i, kind, set) {
    await this.checkColors(i, set, ['fill', 'stroke', 'color', 'fill2', 'hoverFill', 'hoverColor']);
    for (const r of Object.values(set.responsive ?? {})) await this.checkColors(i, r, ['fill', 'color']);
    for (const rule of set.motion?.rules ?? []) for (const st of [rule.from, rule.to, rule.set]) if (st) await this.checkColors(i, st, ['fill', 'color']);
    await this.checkLink(i, set);
    const lays = [set.layout, ...Object.values(set.responsive ?? {}).map((r) => r.layout)].filter((l) => l && l !== 'absolute');
    if (lays.length && !ELEMENT_KINDS[kind].container) throw bad(i, 'Only a frame can lay out its content');
    if (set.tag && !KIND_TAGS[kind].includes(set.tag)) throw bad(i, `A ${ELEMENT_KINDS[kind].label.toLowerCase()} can’t be a <${set.tag}>`);
  }
  async element_add(i, op) {
    const ab = await this.artboard(i, op.artboardId);
    if (this.elementCount >= DESIGN_LIMITS.elementsPerProject) throw bad(i, 'A design can have 3000 elements at most');
    if (op.parentId) {
      const parent = await this.parentInfo(i, op.parentId);
      if (parent.artboard_id !== ab.id) throw bad(i, 'The parent is on another artboard');
      if (!ELEMENT_KINDS[parent.kind].container) throw bad(i, 'Only a frame can hold other elements');
    }
    const set = op.set ?? {};
    await this.#checkElementSet(i, op.kind, set);
    const v = elementDefaults(op.kind, set);
    const id = op.id ?? uuidv7();
    const sib = await this.siblings(ab.id, op.parentId ?? null);
    const at = Math.min(op.index ?? sib.length, sib.length);
    const cols = ['id', 'artboardId', 'parentId', 'kind', 'sortOrder', ...ELEMENT_FIELDS];
    const vals = { id, artboardId: ab.id, parentId: op.parentId ?? null, kind: op.kind, sortOrder: (at + 1) * GAP, ...Object.fromEntries(ELEMENT_FIELDS.map((k) => [k, v[k] ?? null])) };
    await this.tx.execute(sql`insert into design_elements (tenant_id, project_id, ${sql.join(cols.map(col), sql`, `)}) values (${this.ctx.tenantId}, ${this.pid}, ${sql.join(cols.map((k) => sql`${vals[k]}`), sql`, `)})`);
    sib.splice(at, 0, id); if (at < sib.length - 1) this.touch(ab.id, op.parentId ?? null);
    this.parents.set(id, { artboard_id: ab.id, kind: op.kind });
    this.elementCount += 1; this.created.push(id);
    this.push({ op: 'element.remove', id });
  }
  async element_set(i, { id, set }) {
    const keys = Object.keys(set);
    if (!keys.length) { await this.element(i, id); return; }
    if (set.layout || set.tag || set.responsive || set.motion) await this.#checkElementSet(i, (await this.parentInfo(i, id)).kind, set);
    else { await this.checkColors(i, set, ['fill', 'stroke', 'color', 'fill2', 'hoverFill', 'hoverColor']); await this.checkLink(i, set); }
    // one statement: the self-join sees the row as it was before the update, which is exactly what the inverse needs
    const old = await this.one(sql`update design_elements e set ${sql.join(keys.map((k) => sql`${col(k)} = ${set[k]}`), sql`, `)} from design_elements o where o.id = e.id and e.id = ${id} and e.project_id = ${this.pid} returning ${sql.join(keys.map((k) => sql`o.${col(k)} as ${col(k)}`), sql`, `)}`);
    if (!old) throw bad(i, 'Element not found');
    this.push({ op: 'element.set', id, set: Object.fromEntries(keys.map((k) => [k, old[snake(k)]])) });
  }
  async element_remove(i, { id }) {
    await this.flush();
    await this.element(i, id);
    const sub = await this.subtree(id);
    await this.tx.execute(sql`delete from design_elements where id = ${id}`);
    this.forget();
    this.elementCount -= sub.length;
    this.push({ op: 'restore', elements: sub.map(Batch.#snapshot) });
  }
  async element_move(i, op) {
    await this.flush();
    const el = await this.element(i, op.id);
    const artboardId = op.artboardId ?? el.artboard_id;
    await this.artboard(i, artboardId);
    const parentId = op.parentId === undefined ? el.parent_id : op.parentId;
    if (parentId) {
      const parent = await this.parentInfo(i, parentId);
      if (parent.artboard_id !== artboardId) throw bad(i, 'The parent is on another artboard');
      if (!ELEMENT_KINDS[parent.kind].container) throw bad(i, 'Only a frame can hold other elements');
      if (parentId === op.id || await this.one(sql`with recursive a as (select id, parent_id from design_elements where id = ${parentId} union all select e.id, e.parent_id from design_elements e join a on e.id = a.parent_id) select 1 from a where id = ${op.id}`)) throw bad(i, 'An element can’t go inside itself');
    }
    const set = op.set ?? {};
    await this.#checkElementSet(i, el.kind, set);
    const oldSib = await this.siblings(el.artboard_id, el.parent_id);
    const oldIndex = oldSib.indexOf(op.id);
    const sameGroup = el.artboard_id === artboardId && (el.parent_id ?? null) === (parentId ?? null);
    if (artboardId !== el.artboard_id) {
      const sub = await this.subtree(op.id);
      await this.tx.execute(sql`update design_elements set artboard_id = ${artboardId} where id = any(${pgArray(sub.map((r) => r.id), 'uuid')})`);
      for (const r of sub) this.parents.delete(r.id);
    }
    await this.tx.execute(sql`update design_elements set parent_id = ${parentId ?? null} where id = ${op.id}`);
    const keys = Object.keys(set);
    if (keys.length) await this.tx.execute(sql`update design_elements set ${sql.join(keys.map((k) => sql`${col(k)} = ${set[k]}`), sql`, `)} where id = ${op.id}`);
    const sib = sameGroup ? oldSib : await this.siblings(artboardId, parentId ?? null);
    const without = sib.filter((x) => x !== op.id);
    without.splice(Math.min(op.index ?? without.length, without.length), 0, op.id);
    this.sib.set(this.sibKey(artboardId, parentId ?? null), without); this.touch(artboardId, parentId ?? null);
    if (!sameGroup) { this.sib.set(this.sibKey(el.artboard_id, el.parent_id), oldSib.filter((x) => x !== op.id)); this.touch(el.artboard_id, el.parent_id); }
    this.push({ op: 'element.move', id: op.id, artboardId: el.artboard_id, parentId: el.parent_id ?? null, index: oldIndex, set: Object.fromEntries(keys.map((k) => [k, el[snake(k)]])) });
  }

  // ---- restore (the inverse of every removal)
  async restore(i, op) {
    await this.flush();
    this.forget();
    const counts = await this.s.insertRows(this.tx, this.ctx, this.pid, op).catch((e) => { if (e.name === 'ZodError') throw bad(i, 'A restored row is not valid'); throw e; });
    this.elementCount += counts.elements;
    if (this.elementCount > DESIGN_LIMITS.elementsPerProject) throw bad(i, 'A design can have 3000 elements at most');
    if (op.tokens?.length) this.tokenKeys = null;
    const elIds = new Set((op.elements ?? []).map((e) => e.id)); const abIds = new Set((op.artboards ?? []).map((a) => a.id));
    this.push(
      ...(op.elements ?? []).filter((e) => !(e.parentId && elIds.has(e.parentId)) && !abIds.has(e.artboardId)).map((e) => ({ op: 'element.remove', id: e.id })),
      ...(op.artboards ?? []).filter((a) => !(op.pages ?? []).some((p) => p.id === a.pageId)).map((a) => ({ op: 'artboard.remove', id: a.id })),
      ...(op.pages ?? []).map((p) => ({ op: 'page.remove', id: p.id })),
    );
  }
}
