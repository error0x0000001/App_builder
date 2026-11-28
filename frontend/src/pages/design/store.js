import { useSyncExternalStore } from 'react';
import { ELEMENT_BASE, ELEMENT_FIELDS, RESPONSIVE_KEYS, elementDefaults, expandElement } from '@app/shared';
import { PRESETS } from './presets.js';
import { designApi } from '../../api/endpoints.js';

const EMPTY = Object.freeze([]);
const GAP = 1000;
const uid = () => crypto.randomUUID();
const keyOf = (artboardId, parentId) => (parentId ? `e:${parentId}` : `a:${artboardId}`);
let clipboard = null; // copied elements survive switching designs

/**
 * The editor's state, outside React. Components subscribe to exactly what they draw (one element, one list of children, the selection…), so a drag
 * re-renders the element being dragged and nothing else. Every change is a batch of operations: applied here at once (the screen follows the pointer),
 * sent to the server in order, and the server's answer carries the inverse batch that undo and redo use.
 */
export class DesignStore {
  constructor(projectId, meta) {
    this.projectId = projectId; this.meta = meta;
    this.listeners = new Map();
    this.chain = Promise.resolve();
    this.pending = 0; this.status = { state: 'saved', error: null };
    this.undoStack = []; this.redoStack = []; this.history = { canUndo: false, canRedo: false };
    this.breakpoint = 'desktop'; this.selection = EMPTY; this.tool = 'select'; this.editingId = null; this.preview = null; this.guides = EMPTY; this.marquee = null;
    this.transient = new Map(); this.view = new Map();
    this.viewport = { x: 80, y: 80, zoom: 1 }; this.size = { w: 1000, h: 700 };
    this.version = 0;
    this.elements = new Map(); this.artboards = new Map(); this.kids = new Map(); this.tokens = new Map(); this.tokenList = [];
    this.assets = new Map(); this.assetList = []; this.assetsVersion = 0;
    this.pages = []; this.project = null; this.artboardIndex = []; this.pageId = null; this.rev = 0;
  }

  // ------------------------------------------------------------------------------------------------------------- subscriptions
  on(key, cb) { let set = this.listeners.get(key); if (!set) this.listeners.set(key, (set = new Set())); set.add(cb); return () => set.delete(cb); }
  emit(...keys) { for (const k of keys) this.listeners.get(k)?.forEach((cb) => cb()); }
  bump() { this.version += 1; this.emit('ver'); }
  /** Uploaded images, videos and fonts (their addresses are signed, so they work in <img>, <video> and @font-face). */
  async loadAssets() {
    try { const r = await designApi.assets(this.projectId); this.assetList = r.assets; this.assets = new Map(r.assets.map((a) => [a.id, a])); this.assetsVersion += 1; this.emit('assets'); } catch { /* the editor works without them */ }
  }

  // ------------------------------------------------------------------------------------------------------------- loading
  /** Replaces everything with a document the server sent (open, switch page, recover). Keeps the selection that still exists. */
  load(doc) {
    this.project = doc.project; this.pages = doc.pages; this.pageId = doc.pageId; this.artboardIndex = doc.artboardIndex; this.rev = doc.project.rev;
    this.tokenList = doc.tokens; this.tokens = new Map(doc.tokens.map((t) => [t.key, t.value]));
    this.artboards = new Map(doc.artboards.map((a) => [a.id, a]));
    this.elements = new Map(); this.kids = new Map(); this.view = new Map(); this.transient = new Map();
    this.kids.set('page', doc.artboards.map((a) => a.id));
    for (const raw of doc.elements) { const e = expandElement(raw); this.elements.set(e.id, e); this.view.set(e.id, e); const k = keyOf(e.artboardId, e.parentId); this.kids.set(k, [...(this.kids.get(k) ?? EMPTY), e.id]); }
    this.selection = this.selection.filter((id) => this.elements.has(id) || this.artboards.has(id));
    this.emit('doc', 'tokens', 'pages', 'project', 'sel', 'abs', 'index');
    for (const k of this.listeners.keys()) if (k.startsWith('el:') || k.startsWith('kids:') || k.startsWith('ab:')) this.emit(k);
    this.bump();
  }
  async reload(pageId = this.pageId) { const doc = await designApi.get(this.projectId, pageId); this.load(doc); }

  // ------------------------------------------------------------------------------------------------------------- reading helpers
  el(id) { return this.view.get(id); }
  ab(id) { return this.artboards.get(id); }
  childrenOf(id) { return this.kids.get(`e:${id}`) ?? EMPTY; }
  rootsOf(artboardId) { return this.kids.get(`a:${artboardId}`) ?? EMPTY; }
  isContainer(el) { return Boolean(this.meta.kinds.find((k) => k.id === el.kind)?.container); }
  ancestors(id) { const out = []; for (let e = this.elements.get(id); e?.parentId; e = this.elements.get(e.parentId)) out.push(e.parentId); return out; }
  subtree(id) { const out = []; const walk = (x) => { out.push(x); for (const c of this.childrenOf(x)) walk(c); }; walk(id); return out; }
  /** Elements that are selected but whose ancestor is not (moving a frame already moves its children). */
  selectedRoots() { const set = new Set(this.selection.filter((i) => this.elements.has(i))); return [...set].filter((i) => !this.ancestors(i).some((a) => set.has(a))); }

  // ------------------------------------------------------------------------------------------------------------- UI state
  select(ids, { add = false } = {}) {
    const next = add ? [...new Set([...this.selection, ...ids])] : ids;
    if (next.length === this.selection.length && next.every((x, i) => x === this.selection[i])) return;
    this.selection = next.length ? next : EMPTY; this.emit('sel'); this.bump();
  }
  toggle(id) { this.select(this.selection.includes(id) ? this.selection.filter((x) => x !== id) : [...this.selection, id]); }
  setBreakpoint(bp) { if (this.breakpoint === bp) return; this.breakpoint = bp; this.emit('bp'); this.bump(); }
  setTool(t) { if (this.tool === t) return; this.tool = t; this.emit('tool'); }
  setEditing(id) { this.editingId = id; this.emit('editing'); }
  setPreview(v) { this.preview = v; this.emit('preview'); }
  setGuides(g) { this.guides = g; this.emit('guides'); }
  setMarquee(m) { this.marquee = m; this.emit('marquee'); }
  setViewport(v) { this.viewport = v; this.emit('viewport'); this.bump(); }
  setSize(w, h) { this.size = { w, h }; }
  fit() {
    const abs = [...this.artboards.values()].filter((a) => !a.hidden);
    if (!abs.length) return this.setViewport({ x: 80, y: 80, zoom: 1 });
    const x0 = Math.min(...abs.map((a) => a.x)); const y0 = Math.min(...abs.map((a) => a.y)); const x1 = Math.max(...abs.map((a) => a.x + a.w)); const y1 = Math.max(...abs.map((a) => a.y + a.h));
    const pad = 80; const z = Math.min(2, Math.max(0.05, Math.min((this.size.w - pad * 2) / (x1 - x0), (this.size.h - pad * 2) / (y1 - y0))));
    this.setViewport({ zoom: z, x: (this.size.w - (x1 - x0) * z) / 2 - x0 * z, y: (this.size.h - (y1 - y0) * z) / 2 - y0 * z });
  }
  zoomTo(z, cx = this.size.w / 2, cy = this.size.h / 2) {
    const zoom = Math.min(8, Math.max(0.05, z)); const v = this.viewport;
    this.setViewport({ zoom, x: cx - ((cx - v.x) / v.zoom) * zoom, y: cy - ((cy - v.y) / v.zoom) * zoom });
  }

  // transient values while the pointer is down (not sent, not in history) — the drag, resize and draw previews
  setTransient(id, part) { const row = this.elements.get(id); if (!row) return; this.transient.set(id, { ...(this.transient.get(id) ?? {}), ...part }); this.view.set(id, { ...row, ...this.transient.get(id) }); this.emit(`el:${id}`); this.bump(); }
  clearTransient() { const ids = [...this.transient.keys()]; this.transient = new Map(); for (const id of ids) { const r = this.elements.get(id); if (r) { this.view.set(id, r); this.emit(`el:${id}`); } } this.bump(); }
  setDraft(draft) { this.draft = draft; this.emit('draft'); this.bump(); }

  // ------------------------------------------------------------------------------------------------------------- local mirror of the operations
  #renumber(key) { const list = this.kids.get(key) ?? EMPTY; list.forEach((id, i) => { const r = this.elements.get(id); if (r && r.sortOrder !== (i + 1) * GAP) { const n = { ...r, sortOrder: (i + 1) * GAP }; this.elements.set(id, n); this.view.set(id, { ...n, ...(this.transient.get(id) ?? {}) }); } }); }
  #setKids(key, list) { this.kids.set(key, list); this.emit(`kids:${key}`); }
  #insertKid(key, id, index) { const list = [...(this.kids.get(key) ?? EMPTY)]; list.splice(Math.min(index ?? list.length, list.length), 0, id); this.#setKids(key, list); }
  #removeKid(key, id) { this.#setKids(key, (this.kids.get(key) ?? EMPTY).filter((x) => x !== id)); }
  #putEl(row) { this.elements.set(row.id, row); this.view.set(row.id, { ...row, ...(this.transient.get(row.id) ?? {}) }); this.emit(`el:${row.id}`); }

  applyLocal(op) {
    switch (op.op) {
      case 'element.add': {
        const row = { id: op.id, artboardId: op.artboardId, parentId: op.parentId ?? null, kind: op.kind, sortOrder: 0, ...elementDefaults(op.kind, op.set ?? {}) };
        this.#putEl(row); const key = keyOf(row.artboardId, row.parentId); this.#insertKid(key, row.id, op.index); this.#renumber(key); break;
      }
      case 'element.set': { const r = this.elements.get(op.id); if (r) this.#putEl({ ...r, ...op.set }); break; }
      case 'element.remove': {
        const r = this.elements.get(op.id); if (!r) break;
        const ids = this.subtree(op.id); this.#removeKid(keyOf(r.artboardId, r.parentId), op.id);
        for (const id of ids) { this.elements.delete(id); this.view.delete(id); this.kids.delete(`e:${id}`); this.emit(`el:${id}`); }
        this.selection = this.selection.filter((s) => !ids.includes(s)); this.emit('sel'); break;
      }
      case 'element.move': {
        const r = this.elements.get(op.id); if (!r) break;
        const artboardId = op.artboardId ?? r.artboardId; const parentId = op.parentId === undefined ? r.parentId : op.parentId;
        const oldKey = keyOf(r.artboardId, r.parentId); const newKey = keyOf(artboardId, parentId);
        this.#removeKid(oldKey, op.id);
        if (artboardId !== r.artboardId) for (const id of this.subtree(op.id)) { const x = this.elements.get(id); this.#putEl({ ...x, artboardId }); }
        this.#putEl({ ...this.elements.get(op.id), parentId: parentId ?? null, artboardId, ...(op.set ?? {}) });
        this.#insertKid(newKey, op.id, op.index); this.#renumber(newKey); if (oldKey !== newKey) this.#renumber(oldKey); break;
      }
      case 'artboard.add': {
        const row = { id: op.id, pageId: op.pageId, title: op.title ?? `Artboard ${this.artboardIndex.length + 1}`, x: op.x ?? 0, y: op.y ?? 0, w: op.w ?? 1280, h: op.h ?? 800, fill: op.fill ?? 'token:surface', radius: 0, expand: 'fixed', layout: op.layout ?? 'absolute', heightMode: op.heightMode ?? (op.layout === 'column' ? 'hug' : 'fixed'), hidden: false, locked: false, sortOrder: 0 };
        this.artboardIndex = [...this.artboardIndex, { id: row.id, title: row.title, pageId: row.pageId }]; this.emit('index');
        if (op.pageId === this.pageId) { this.artboards.set(row.id, row); this.kids.set('page', [...(this.kids.get('page') ?? EMPTY), row.id]); this.emit('abs', `ab:${row.id}`); }
        break;
      }
      case 'artboard.set': {
        const a = this.artboards.get(op.id); if (!a) break;
        this.artboards.set(op.id, { ...a, ...op.set }); this.emit(`ab:${op.id}`, 'abs');
        if (op.set.title) { this.artboardIndex = this.artboardIndex.map((x) => (x.id === op.id ? { ...x, title: op.set.title } : x)); this.emit('index'); }
        break;
      }
      case 'artboard.remove': {
        const a = this.artboards.get(op.id);
        this.artboardIndex = this.artboardIndex.filter((x) => x.id !== op.id); this.emit('index');
        for (const [id, e] of [...this.elements]) { if (e.artboardId === op.id) { this.elements.delete(id); this.view.delete(id); this.kids.delete(`e:${id}`); this.emit(`el:${id}`); } else if (e.linkTo === op.id) this.#putEl({ ...e, linkTo: null }); }
        this.kids.delete(`a:${op.id}`); this.artboards.delete(op.id); this.kids.set('page', (this.kids.get('page') ?? EMPTY).filter((x) => x !== op.id));
        this.selection = this.selection.filter((s) => this.elements.has(s) || this.artboards.has(s)); this.emit('abs', `ab:${op.id}`, 'sel'); void a; break;
      }
      case 'artboard.order': { const list = (this.kids.get('page') ?? EMPTY).filter((x) => x !== op.id); list.splice(Math.min(op.index, list.length), 0, op.id); this.kids.set('page', list); this.emit('abs'); break; }
      case 'page.add': this.pages = [...this.pages, { id: op.id, name: op.name, slug: op.slug ?? '', seoTitle: op.seoTitle ?? '', seoDescription: op.seoDescription ?? '', sortOrder: (this.pages.at(-1)?.sortOrder ?? 0) + GAP }]; this.emit('pages'); break;
      case 'page.set': this.pages = this.pages.map((p) => (p.id === op.id ? { ...p, ...op.set } : p)); this.emit('pages'); break;
      case 'page.remove': this.pages = this.pages.filter((p) => p.id !== op.id); this.emit('pages'); break;
      case 'token.set': {
        const t = op.token; const i = this.tokenList.findIndex((x) => x.key === t.key);
        this.tokenList = i < 0 ? [...this.tokenList, { ...t, sortOrder: (this.tokenList.length + 1) * 10 }] : this.tokenList.map((x) => (x.key === t.key ? { ...x, ...t } : x));
        this.tokens = new Map(this.tokenList.map((x) => [x.key, x.value])); this.emit('tokens'); break;
      }
      case 'token.remove': this.tokenList = this.tokenList.filter((x) => x.key !== op.key); this.tokens = new Map(this.tokenList.map((x) => [x.key, x.value])); this.emit('tokens'); break;
      case 'project.set': this.project = { ...this.project, ...op.set }; this.emit('project'); break;
      default: // restore: rows come back with ids and order; easiest and always right is to read the document again once the server has them
        this.needsReload = true;
    }
  }

  /** Shows operations on screen without sending them (a drag in progress). The final `commit` sends the result; Escape sends the old values back through here. */
  local(ops) { for (const op of ops) this.applyLocal(op); this.bump(); }

  // ------------------------------------------------------------------------------------------------------------- sending
  #setStatus(state, error = null) { this.status = { state, error }; this.emit('status'); }
  #setHistory() { this.history = { canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0 }; this.emit('history'); }

  /** The one way to change the design: apply at once, send in order. `as`: 'user' (new history entry), 'undo', 'redo' or 'none'. */
  commit(ops, as = 'user') {
    if (!ops.length) return;
    this.needsReload = false;
    for (const op of ops) this.applyLocal(op);
    const reload = this.needsReload; this.needsReload = false;
    this.bump();
    this.pending += 1; this.#setStatus('saving');
    this.chain = this.chain.then(async () => {
      try {
        const res = await designApi.ops(this.projectId, ops, this.rev);
        this.rev = res.rev; this.project = { ...this.project, rev: res.rev };
        if (as === 'user') { this.undoStack.push(res.inverse); if (this.undoStack.length > 200) this.undoStack.shift(); this.redoStack = []; } else if (as === 'undo') this.redoStack.push(res.inverse); else if (as === 'redo') this.undoStack.push(res.inverse);
        this.#setHistory();
        if (reload) await this.reload();
      } catch (e) {
        this.undoStack = []; this.redoStack = []; this.#setHistory();
        this.#setStatus('error', e?.status === 409 ? 'This design changed somewhere else — reloaded.' : (e?.message ?? 'Could not save'));
        try { await this.reload(); } catch { /* offline: keep what we have */ }
      } finally { this.pending -= 1; if (this.pending === 0 && this.status.state === 'saving') this.#setStatus('saved'); }
    });
    return this.chain;
  }
  undo() { this.chain = this.chain.then(() => { const inv = this.undoStack.pop(); this.#setHistory(); if (inv) this.commit(inv, 'undo'); }); }
  redo() { this.chain = this.chain.then(() => { const inv = this.redoStack.pop(); this.#setHistory(); if (inv) this.commit(inv, 'redo'); }); }
  async switchPage(pageId) { await this.chain; this.undoStack = []; this.redoStack = []; this.#setHistory(); this.select([]); await this.reload(pageId); this.fit(); }

  // ------------------------------------------------------------------------------------------------------------- editing helpers (they only build operations)
  set(ids, part) { this.commit(ids.map((id) => (this.elements.has(id) ? { op: 'element.set', id, set: part } : { op: 'artboard.set', id, set: part }))); }
  add({ kind, artboardId, parentId = null, set = {}, index }) { const id = uid(); this.commit([{ op: 'element.add', id, artboardId, parentId, kind, set, ...(index === undefined ? {} : { index }) }]); this.select([id]); return id; }
  remove(ids = this.selection) {
    const roots = this.selectedRoots(); const abs = ids.filter((i) => this.artboards.has(i));
    this.commit([...roots.map((id) => ({ op: 'element.remove', id })), ...abs.map((id) => ({ op: 'artboard.remove', id }))]); this.select([]);
  }
  copy() { const roots = this.selectedRoots(); if (!roots.length) return; clipboard = roots.map((r) => this.subtree(r).map((id) => this.elements.get(id))); }
  /** Pastes copies next to the originals (or into the chosen frame), as one batch: new ids, parents remapped, shifted so they don't hide the source. */
  paste(offset = 16) {
    if (!clipboard) return;
    const ops = []; const ids = [];
    const target = this.selection.find((s) => this.elements.has(s));
    const targetEl = target ? this.elements.get(target) : null;
    for (const group of clipboard) {
      const map = new Map(group.map((r) => [r.id, uid()]));
      const root = group[0];
      const src = this.elements.get(root.id);
      const artboardId = src?.artboardId ?? targetEl?.artboardId ?? this.rootArtboard() ?? root.artboardId;
      if (!this.artboards.has(artboardId)) continue;
      for (const r of group) {
        const isRoot = r.id === root.id;
        const parentId = isRoot ? (src ? src.parentId : null) : map.get(r.parentId);
        const { id, artboardId: _a, parentId: _p, sortOrder: _s, ...rest } = r;
        const set = { ...rest, ...(isRoot ? { x: r.x + offset, y: r.y + offset } : {}), name: isRoot ? `${r.name || r.kind} copy`.slice(0, 80) : r.name };
        ops.push({ op: 'element.add', id: map.get(r.id), artboardId, parentId, kind: r.kind, set });
      }
      ids.push(map.get(root.id));
    }
    if (ops.length) { this.commit(ops); this.select(ids); }
  }
  duplicate() { this.copy(); this.paste(); }
  rootArtboard() { return (this.kids.get('page') ?? EMPTY)[0]; }
  /** Wraps the selection in a frame (the bounding box), keeping everything where it was. */
  group() {
    const roots = this.selectedRoots(); if (!roots.length) return;
    const rows = roots.map((r) => this.elements.get(r)); const first = rows[0];
    if (!rows.every((r) => r.artboardId === first.artboardId && r.parentId === first.parentId)) return;
    const x0 = Math.min(...rows.map((r) => r.x)); const y0 = Math.min(...rows.map((r) => r.y));
    const x1 = Math.max(...rows.map((r) => r.x + r.w)); const y1 = Math.max(...rows.map((r) => r.y + r.h));
    const frame = uid(); const index = Math.min(...roots.map((r) => (this.kids.get(keyOf(first.artboardId, first.parentId)) ?? EMPTY).indexOf(r)));
    this.commit([
      { op: 'element.add', id: frame, artboardId: first.artboardId, parentId: first.parentId, kind: 'frame', index, set: { x: x0, y: y0, w: x1 - x0, h: y1 - y0, fill: null, stroke: null, strokeWidth: 0, radius: 0, name: 'Group' } },
      ...rows.map((r) => ({ op: 'element.move', id: r.id, parentId: frame, set: { x: r.x - x0, y: r.y - y0 } })),
    ]);
    this.select([frame]);
  }
  ungroup() {
    const out = []; const picked = [];
    for (const id of this.selectedRoots()) {
      const f = this.elements.get(id); if (!f || f.kind !== 'frame') continue;
      const key = keyOf(f.artboardId, f.parentId); const at = (this.kids.get(key) ?? EMPTY).indexOf(id);
      this.childrenOf(id).forEach((c, i) => { const ch = this.elements.get(c); out.push({ op: 'element.move', id: c, parentId: f.parentId, index: at + i + 1, set: { x: ch.x + f.x, y: ch.y + f.y } }); picked.push(c); });
      out.push({ op: 'element.remove', id });
    }
    if (out.length) { this.commit(out); this.select(picked); }
  }
  /** Sets properties on the selection. On tablet or mobile, the ones that may differ per breakpoint are written to that breakpoint's overrides, not to the element. */
  setProps(ids, part) { this.commit(this.propsOps(ids, part)); }
  /** The operations that set properties on elements at the breakpoint being edited (used by setProps and by live resizing). */
  propsOps(ids, part) {
    const bp = this.breakpoint; const live = ids.filter((id) => this.elements.has(id));
    if (bp !== 'desktop' && Object.keys(part).every((k) => RESPONSIVE_KEYS.includes(k))) {
      return live.map((id) => { const cur = this.elements.get(id).responsive ?? {}; return { op: 'element.set', id, set: { responsive: { ...cur, [bp]: { ...(cur[bp] ?? {}), ...part } } } }; });
    }
    return live.map((id) => ({ op: 'element.set', id, set: part }));
  }
  clearOverrides(ids, keys) {
    const bp = this.breakpoint;
    this.commit(ids.filter((id) => this.elements.has(id)).map((id) => { const cur = this.elements.get(id).responsive ?? {}; const next = { ...(cur[bp] ?? {}) }; for (const k of keys ?? Object.keys(next)) delete next[k]; const r = { ...cur, [bp]: next }; if (!Object.keys(next).length) delete r[bp]; return { op: 'element.set', id, set: { responsive: r } }; }));
  }
  /** Puts a ready-made piece (section, grid, heading, navigation…) into the selected frame, after the selected element, or at the end of the page. */
  insertPreset(id) { const preset = PRESETS.find((x) => x.id === id); if (preset) this.insertTree(preset.build()); }
  /** A saved component as a tree of { kind, set, children } — the same shape the presets build. */
  captureTree(id) {
    const el = this.elements.get(id); if (!el) return null;
    const set = {}; for (const [k, v] of Object.entries(el)) { if (!ELEMENT_FIELDS.includes(k)) continue; if (JSON.stringify(v) !== JSON.stringify(ELEMENT_BASE[k]) && !(k === 'x' || k === 'y')) set[k] = v; }
    return { kind: el.kind, set, children: this.childrenOf(id).map((c) => this.captureTree(c)).filter(Boolean) };
  }
  insertTree(tree) {
    const sel = this.selection[0]; let artboardId; let parentId = null; let index;
    if (sel && this.elements.has(sel)) {
      const el = this.elements.get(sel); artboardId = el.artboardId;
      if (this.isContainer(el)) parentId = el.id; else { parentId = el.parentId; index = (this.kids.get(keyOf(artboardId, parentId)) ?? EMPTY).indexOf(sel) + 1; }
    } else if (sel && this.artboards.has(sel)) artboardId = sel;
    else artboardId = (this.kids.get('page') ?? EMPTY).find((a) => this.artboards.get(a)?.layout === 'column') ?? this.rootArtboard();
    if (!artboardId) return;
    const parentLayout = parentId ? this.elements.get(parentId).layout : (this.artboards.get(artboardId).layout === 'column' ? 'column' : 'absolute');
    const ops = []; let rootId;
    const walk = (node, parent, at, depth) => {
      const nid = uid(); if (depth === 0) rootId = nid;
      ops.push({ op: 'element.add', id: nid, artboardId, parentId: parent, kind: node.kind, set: { ...(depth === 0 && parentLayout === 'absolute' ? { x: 40, y: 40 } : {}), ...node.set }, ...(at === undefined ? {} : { index: at }) });
      (node.children ?? []).forEach((c) => walk(c, nid, undefined, depth + 1));
    };
    walk(tree, parentId, index, 0);
    this.commit(ops); this.select([rootId]);
  }
  /** Moves the selected elements one step (or to the end) in their parent's stacking order. */
  reorder(dir, toEnd = false) {
    const ops = [];
    for (const id of this.selectedRoots()) {
      const r = this.elements.get(id); const list = this.kids.get(keyOf(r.artboardId, r.parentId)) ?? EMPTY; const i = list.indexOf(id);
      const to = toEnd ? (dir > 0 ? list.length - 1 : 0) : Math.min(list.length - 1, Math.max(0, i + dir));
      if (to !== i) ops.push({ op: 'element.move', id, index: to });
    }
    this.commit(ops);
  }
  nudge(dx, dy) { this.commit(this.selectedRoots().map((id) => { const r = this.elements.get(id); return { op: 'element.set', id, set: { x: r.x + dx, y: r.y + dy } }; })); }
  align(how) {
    const ops = [];
    for (const id of this.selectedRoots()) {
      const r = this.elements.get(id); const parent = r.parentId ? this.elements.get(r.parentId) : this.artboards.get(r.artboardId); if (!parent) continue;
      const set = { left: { x: 0 }, center: { x: (parent.w - r.w) / 2 }, right: { x: parent.w - r.w }, top: { y: 0 }, middle: { y: (parent.h - r.h) / 2 }, bottom: { y: parent.h - r.h } }[how];
      ops.push({ op: 'element.set', id, set });
    }
    this.commit(ops);
  }
}

// ------------------------------------------------------------------------------------------------------------- hooks
const use = (store, keys, get) => useSyncExternalStore((cb) => { const offs = keys.map((k) => store.on(k, cb)); return () => offs.forEach((o) => o()); }, get);
export const useEl = (store, id) => use(store, [`el:${id}`], () => store.view.get(id));
export const useAb = (store, id) => use(store, [`ab:${id}`], () => store.artboards.get(id));
export const useKids = (store, key) => use(store, [`kids:${key}`], () => store.kids.get(key) ?? EMPTY);
export const useArtboardIds = (store) => use(store, ['abs', 'doc'], () => store.kids.get('page') ?? EMPTY);
export const useSelection = (store) => use(store, ['sel'], () => store.selection);
export const useTool = (store) => use(store, ['tool'], () => store.tool);
export const useTokens = (store) => use(store, ['tokens'], () => store.tokens);
export const useTokenList = (store) => use(store, ['tokens'], () => store.tokenList);
export const usePages = (store) => use(store, ['pages', 'doc'], () => store.pages);
export const useProject = (store) => use(store, ['project', 'doc'], () => store.project);
export const useStatus = (store) => use(store, ['status'], () => store.status);
export const useHistory = (store) => use(store, ['history'], () => store.history);
export const useEditing = (store) => use(store, ['editing'], () => store.editingId);
export const usePreview = (store) => use(store, ['preview'], () => store.preview);
export const useGuides = (store) => use(store, ['guides'], () => store.guides);
export const useMarquee = (store) => use(store, ['marquee'], () => store.marquee);
export const useDraft = (store) => use(store, ['draft'], () => store.draft ?? null);
export const useAssets = (store) => use(store, ['assets'], () => store.assetsVersion);
export const useVersion = (store) => use(store, ['ver'], () => store.version);
export const useArtboardIndex = (store) => use(store, ['index', 'doc'], () => store.artboardIndex);
export const useBreakpoint = (store) => use(store, ['bp'], () => store.breakpoint);
export const useViewport = (store) => use(store, ['viewport'], () => store.viewport);
