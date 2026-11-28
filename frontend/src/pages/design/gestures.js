/**
 * Everything the pointer does on the canvas: pan, select (drilling into frames like Figma), move with snapping and re-parenting, resize,
 * draw a new element, marquee. They only read the DOM for positions, build operations and hand them to the store — the server decides.
 */
const MIN_DRAG = 3;
const round = (n) => Math.round(n);

const hitOf = (target) => {
  const t = target instanceof Element ? target : null;
  return { elId: t?.closest('[data-el-id]')?.dataset.elId ?? null, abId: t?.closest('[data-ab-id]')?.dataset.abId ?? null, titleId: t?.closest('[data-ab-title]')?.dataset.abTitle ?? null };
};

function track(e, vp, { onMove, onUp, onCancel }) {
  const pid = e.pointerId;
  try { vp.setPointerCapture(pid); } catch { /* the pointer is already gone */ }
  const cleanup = () => { vp.removeEventListener('pointermove', move); vp.removeEventListener('pointerup', up); vp.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key, true); try { vp.releasePointerCapture(pid); } catch { /* already released */ } };
  const move = (ev) => { if (ev.pointerId === pid) onMove(ev); };
  const up = (ev) => { if (ev.pointerId !== pid) return; cleanup(); onUp(ev); };
  const cancel = (ev) => { if (ev.pointerId !== pid) return; cleanup(); onCancel?.(); };
  const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); cleanup(); onCancel?.(); } };
  vp.addEventListener('pointermove', move); vp.addEventListener('pointerup', up); vp.addEventListener('pointercancel', cancel); window.addEventListener('keydown', key, true);
}

export function createGestures(store, getVp) {
  const state = { space: false };
  const nodeOf = (id) => getVp().querySelector(`[data-el-id="${id}"]`);
  const abNodeOf = (id) => getVp().querySelector(`[data-ab-id="${id}"]`);
  const rel = (e) => { const r = getVp().getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  // ------------------------------------------------------------------------------------------------ pan
  function pan(e) {
    const start = { x: e.clientX, y: e.clientY, v: store.viewport };
    track(e, getVp(), { onMove: (ev) => store.setViewport({ ...start.v, x: start.v.x + ev.clientX - start.x, y: start.v.y + ev.clientY - start.y }), onUp: () => {} });
  }

  // ------------------------------------------------------------------------------------------------ select
  /** The element a click means: the top-level one under the pointer, or one level deeper when the click is inside something already selected. */
  function pick(hitId) {
    const row = store.elements.get(hitId); if (!row) return null;
    const path = [...store.ancestors(hitId).reverse(), hitId];
    const sel = new Set(store.selection);
    let at = 0;
    for (let i = 0; i < path.length; i += 1) if (sel.has(path[i])) { at = Math.min(i + 1, path.length - 1); break; }
    let choice = path[at];
    while (choice && store.elements.get(choice)?.locked) { const up = path[path.indexOf(choice) - 1]; choice = up ?? null; }
    return choice;
  }

  // ------------------------------------------------------------------------------------------------ move
  function snap(rows, dx, dy) {
    const first = rows[0];
    if (!rows.every((r) => r.parentId === first.parentId && r.artboardId === first.artboardId)) return { dx, dy, guides: [] };
    const parent = first.parentId ? store.elements.get(first.parentId) : store.artboards.get(first.artboardId);
    if (!parent) return { dx, dy, guides: [] };
    const ids = new Set(rows.map((r) => r.id));
    const sibs = (first.parentId ? store.childrenOf(first.parentId) : store.rootsOf(first.artboardId)).filter((i) => !ids.has(i)).map((i) => store.elements.get(i)).filter((r) => r && !r.hidden);
    const thr = 6 / store.viewport.zoom;
    const bx0 = Math.min(...rows.map((r) => r.x)) + dx; const bx1 = Math.max(...rows.map((r) => r.x + r.w)) + dx;
    const by0 = Math.min(...rows.map((r) => r.y)) + dy; const by1 = Math.max(...rows.map((r) => r.y + r.h)) + dy;
    const xs = [0, parent.w / 2, parent.w]; const ys = [0, parent.h / 2, parent.h];
    for (const s of sibs) { xs.push(s.x, s.x + s.w / 2, s.x + s.w); ys.push(s.y, s.y + s.h / 2, s.y + s.h); }
    const best = (mine, lines) => { let b = null; for (const m of mine) for (const l of lines) { const d = l - m; if (Math.abs(d) <= thr && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, at: l }; } return b; };
    const bx = best([bx0, (bx0 + bx1) / 2, bx1], xs); const by = best([by0, (by0 + by1) / 2, by1], ys);
    const guides = [];
    if (bx) guides.push({ axis: 'x', pos: bx.at, parentId: first.parentId, artboardId: first.artboardId });
    if (by) guides.push({ axis: 'y', pos: by.at, parentId: first.parentId, artboardId: first.artboardId });
    return { dx: dx + (bx?.d ?? 0), dy: dy + (by?.d ?? 0), guides };
  }

  function dropTarget(ex, ey, exclude) {
    for (const n of document.elementsFromPoint(ex, ey)) {
      const f = n.closest?.('[data-el-id][data-container]');
      if (f && !exclude.has(f.dataset.elId)) return { parentId: f.dataset.elId, artboardId: store.elements.get(f.dataset.elId)?.artboardId };
      const a = n.closest?.('[data-ab-id]');
      if (a) return { parentId: null, artboardId: a.dataset.abId };
    }
    return null;
  }
  /** The layout an element's parent gives it: a frame's own, or — directly on a website page — a column. */
  const flowOf = (r) => (r.parentId ? store.elements.get(r.parentId)?.layout ?? 'absolute' : (store.artboards.get(r.artboardId)?.layout === 'column' ? 'column' : 'absolute'));
  /** Where in a row, column or grid the dragged element lands: the number of siblings that come before the pointer. */
  function flexIndex(parentId, dragged, ex, ey, artboardId) {
    const layout = parentId ? store.elements.get(parentId).layout : 'column';
    let idx = 0;
    for (const c of (parentId ? store.childrenOf(parentId) : store.rootsOf(artboardId))) {
      if (c === dragged) continue;
      const r = nodeOf(c)?.getBoundingClientRect(); if (!r) continue;
      const before = layout === 'row' ? r.left + r.width / 2 < ex : layout === 'grid' ? (ey > r.bottom || (ey >= r.top && ex > r.left + r.width / 2)) : r.top + r.height / 2 < ey;
      if (before) idx += 1;
    }
    return idx;
  }

  function move(e) {
    const roots = store.selectedRoots().filter((id) => !store.elements.get(id).locked);
    if (!roots.length) return;
    const rows0 = roots.map((id) => ({ ...store.elements.get(id) }));
    const inFlex = rows0.some((r) => flowOf(r) !== 'absolute');
    const z = store.viewport.zoom; const start = { x: e.clientX, y: e.clientY }; let moved = false;
    track(e, getVp(), {
      onMove: (ev) => {
        if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < MIN_DRAG) return;
        moved = true;
        if (inFlex) return;
        let dx = (ev.clientX - start.x) / z; let dy = (ev.clientY - start.y) / z;
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        let guides = [];
        if (!ev.altKey) ({ dx, dy, guides } = snap(rows0, dx, dy));
        store.setGuides(guides);
        store.local(rows0.map((r) => ({ op: 'element.set', id: r.id, set: { x: round(r.x + dx), y: round(r.y + dy) } })));
      },
      onUp: (ev) => {
        store.setGuides([]);
        if (!moved) { if (!ev.shiftKey && roots.length > 1) store.select([roots.find((id) => id === pick(hitOf(ev.target).elId)) ?? roots[0]]); return; }
        const exclude = new Set(roots.flatMap((r) => store.subtree(r)));
        const target = dropTarget(ev.clientX, ev.clientY, exclude);
        const ops = [];
        for (const r of rows0) {
          const cur = store.elements.get(r.id);
          const parentChanged = target && ((target.parentId ?? null) !== (r.parentId ?? null) || target.artboardId !== r.artboardId);
          if (inFlex && !parentChanged) { ops.push({ op: 'element.move', id: r.id, index: flexIndex(r.parentId, r.id, ev.clientX, ev.clientY, r.artboardId) }); continue; }
          if (!parentChanged) { ops.push({ op: 'element.set', id: r.id, set: { x: cur.x, y: cur.y } }); continue; }
          const cNode = target.parentId ? nodeOf(target.parentId) : abNodeOf(target.artboardId); const me = nodeOf(r.id)?.getBoundingClientRect(); const c = cNode?.getBoundingClientRect();
          const set = me && c ? { x: round((me.left - c.left) / z), y: round((me.top - c.top) / z) } : { x: 0, y: 0 };
          const intoFlex = target.parentId ? store.elements.get(target.parentId)?.layout !== 'absolute' : store.artboards.get(target.artboardId)?.layout === 'column';
          ops.push({ op: 'element.move', id: r.id, artboardId: target.artboardId, parentId: target.parentId, ...(intoFlex ? { index: flexIndex(target.parentId, r.id, ev.clientX, ev.clientY, target.artboardId) } : {}), set: intoFlex ? { x: 0, y: 0 } : set });
        }
        // the pointer-up position is where the sent values must end up; put the originals back first so the server's inverse matches what it saw
        store.local(rows0.map((r) => ({ op: 'element.set', id: r.id, set: { x: r.x, y: r.y } })));
        store.commit(ops);
      },
      onCancel: () => { store.setGuides([]); store.local(rows0.map((r) => ({ op: 'element.set', id: r.id, set: { x: r.x, y: r.y } }))); },
    });
  }

  function moveArtboard(e, id) {
    const a0 = { ...store.artboards.get(id) }; if (a0.locked) return;
    const z = store.viewport.zoom; const start = { x: e.clientX, y: e.clientY }; let moved = false;
    track(e, getVp(), {
      onMove: (ev) => { if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < MIN_DRAG) return; moved = true; store.local([{ op: 'artboard.set', id, set: { x: round(a0.x + (ev.clientX - start.x) / z), y: round(a0.y + (ev.clientY - start.y) / z) } }]); },
      onUp: () => { if (!moved) return; const a = store.artboards.get(id); store.local([{ op: 'artboard.set', id, set: { x: a0.x, y: a0.y } }]); store.commit([{ op: 'artboard.set', id, set: { x: a.x, y: a.y } }]); },
      onCancel: () => store.local([{ op: 'artboard.set', id, set: { x: a0.x, y: a0.y } }]),
    });
  }

  // ------------------------------------------------------------------------------------------------ resize
  function resizeBox(b, handle, dx, dy, { shift, alt, minW, minH }) {
    const E = handle.includes('e'); const W = handle.includes('w'); const S = handle.includes('s'); const N = handle.includes('n'); const k = alt ? 2 : 1;
    let w = b.w + (E ? dx * k : 0) - (W ? dx * k : 0); let h = b.h + (S ? dy * k : 0) - (N ? dy * k : 0);
    if (shift && (E || W) && (S || N)) { const s = Math.max(w / b.w, h / b.h); w = b.w * s; h = b.h * s; }
    w = Math.max(minW, w); h = Math.max(minH, h);
    const cx = b.x + b.w / 2; const cy = b.y + b.h / 2;
    const x = alt ? cx - w / 2 : W ? b.x + b.w - w : b.x; const y = alt ? cy - h / 2 : N ? b.y + b.h - h : b.y;
    return { x: round(x), y: round(y), w: round(w), h: round(h) };
  }
  function resize(e, handle) {
    const id = store.selection[0]; const isAb = store.artboards.has(id);
    const row0 = { ...(isAb ? store.artboards.get(id) : store.elements.get(id)) };
    const z = store.viewport.zoom; const start = { x: e.clientX, y: e.clientY }; const line = row0.kind === 'line';
    const op = (set) => ({ op: isAb ? 'artboard.set' : 'element.set', id, set });
    const minW = isAb ? 40 : 1; const minH = isAb ? 40 : (line ? 0 : 1);
    track(e, getVp(), {
      onMove: (ev) => { const box = resizeBox(row0, handle, (ev.clientX - start.x) / z, (ev.clientY - start.y) / z, { shift: ev.shiftKey, alt: ev.altKey, minW, minH }); store.local([op(line ? { x: box.x, w: box.w } : box)]); },
      onUp: () => { const cur = isAb ? store.artboards.get(id) : store.elements.get(id); const set = line ? { x: cur.x, w: cur.w } : { x: cur.x, y: cur.y, w: cur.w, h: cur.h }; store.local([op(line ? { x: row0.x, w: row0.w } : { x: row0.x, y: row0.y, w: row0.w, h: row0.h })]); store.commit([op(set)]); },
      onCancel: () => store.local([op(line ? { x: row0.x, w: row0.w } : { x: row0.x, y: row0.y, w: row0.w, h: row0.h })]),
    });
  }

  /** Resizing something that sits in a flow (row, column, grid, page): the handles set a fixed width and / or height at the breakpoint being edited. */
  const isFlowChild = (id) => { const r = store.elements.get(id); return Boolean(r) && flowOf(r) !== 'absolute'; };
  function resizeFlow(e, handle) {
    const id = store.selection[0]; const row0 = store.elements.get(id); const node = nodeOf(id); if (!row0 || !node) return;
    const z = store.viewport.zoom; const r = node.getBoundingClientRect(); const w0 = r.width / z; const h0 = r.height / z; const start = { x: e.clientX, y: e.clientY };
    const orig = { op: 'element.set', id, set: { widthMode: row0.widthMode, heightMode: row0.heightMode, w: row0.w, h: row0.h, responsive: row0.responsive ?? {} } };
    let part = null;
    const build = (ev) => { part = {}; if (handle.includes('e')) { part.widthMode = 'fixed'; part.w = round(Math.max(8, w0 + (ev.clientX - start.x) / z)); } if (handle.includes('s')) { part.heightMode = 'fixed'; part.h = round(Math.max(8, h0 + (ev.clientY - start.y) / z)); } return store.propsOps([id], part); };
    track(e, getVp(), { onMove: (ev) => store.local(build(ev)), onUp: () => { if (!part) return; const ops = store.propsOps([id], part); store.local([orig]); store.commit(ops); }, onCancel: () => store.local([orig]) });
  }

  // ------------------------------------------------------------------------------------------------ draw
  function draw(e, tool, hit) {
    let container = null;
    if (hit.elId) { let id = hit.elId; while (id && !store.isContainer(store.elements.get(id))) id = store.elements.get(id).parentId; container = id ? { el: id, artboardId: store.elements.get(id).artboardId } : (hit.abId ? { artboardId: hit.abId } : null); } else if (hit.abId) container = { artboardId: hit.abId };
    const newArtboard = tool === 'frame' && !container;
    if (!container && !newArtboard) return;
    const z = store.viewport.zoom; const v = store.viewport; const vr = getVp().getBoundingClientRect();
    const node = newArtboard ? null : (container.el ? nodeOf(container.el) : abNodeOf(container.artboardId)); const cr = node?.getBoundingClientRect();
    const local = (ev) => (cr ? { x: (ev.clientX - cr.left) / z, y: (ev.clientY - cr.top) / z } : { x: (ev.clientX - vr.left - v.x) / z, y: (ev.clientY - vr.top - v.y) / z });
    const p0 = local(e); const s0 = rel(e); let dragged = false;
    const rect = (ev) => { const p = local(ev); let w = p.x - p0.x; let h = p.y - p0.y; if (ev.shiftKey && tool !== 'line') { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } return { x: Math.min(p0.x, p0.x + w), y: Math.min(p0.y, p0.y + h), w: Math.abs(w), h: Math.abs(h), dx: w, dy: h }; };
    track(e, getVp(), {
      onMove: (ev) => {
        const s = rel(ev); if (!dragged && Math.hypot(s.x - s0.x, s.y - s0.y) < MIN_DRAG) return; dragged = true;
        const r = rect(ev);
        store.setDraft(tool === 'line' ? { line: { x1: s0.x, y1: s0.y, x2: s.x, y2: s.y } } : { x: s0.x + Math.min(0, r.dx) * z, y: s0.y + Math.min(0, r.dy) * z, w: r.w * z, h: r.h * z, label: `${round(r.w)} × ${round(r.h)}` });
      },
      onUp: (ev) => {
        store.setDraft(null);
        const r = rect(ev);
        store.setTool('select');
        if (newArtboard) {
          const w = dragged ? Math.max(40, round(r.w)) : 800; const h = dragged ? Math.max(40, round(r.h)) : 600;
          const id = crypto.randomUUID();
          store.commit([{ op: 'artboard.add', id, pageId: store.pageId, x: round(dragged ? r.x : p0.x), y: round(dragged ? r.y : p0.y), w, h }]); store.select([id]); return;
        }
        let set;
        if (tool === 'line') { const len = dragged ? Math.hypot(r.dx, r.dy) : 160; set = { x: round(p0.x), y: round(p0.y), w: Math.max(1, round(len)), rotation: dragged ? Math.round((Math.atan2(r.dy, r.dx) * 180) / Math.PI) : 0 }; }
        else if (dragged) set = { x: round(r.x), y: round(r.y), w: Math.max(1, round(r.w)), h: Math.max(1, round(r.h)) };
        else set = { x: round(p0.x), y: round(p0.y) };
        const id = store.add({ kind: tool, artboardId: container.artboardId, parentId: container.el ?? null, set });
        if (tool === 'text') store.setEditing(id);
      },
      onCancel: () => { store.setDraft(null); },
    });
  }

  // ------------------------------------------------------------------------------------------------ marquee
  function marquee(e, additive) {
    const s0 = rel(e); const base = additive ? store.selection : [];
    track(e, getVp(), {
      onMove: (ev) => {
        const s = rel(ev); const r = { x: Math.min(s0.x, s.x), y: Math.min(s0.y, s.y), w: Math.abs(s.x - s0.x), h: Math.abs(s.y - s0.y) };
        if (r.w < MIN_DRAG && r.h < MIN_DRAG) return;
        store.setMarquee(r);
        const vr = getVp().getBoundingClientRect(); const hit = new Set();
        for (const n of getVp().querySelectorAll('[data-el-id]')) {
          const b = n.getBoundingClientRect(); const row = store.elements.get(n.dataset.elId); if (!row || row.locked || row.hidden) continue;
          if (b.left - vr.left < r.x + r.w && b.right - vr.left > r.x && b.top - vr.top < r.y + r.h && b.bottom - vr.top > r.y) hit.add(row.id);
        }
        const top = [...hit].filter((id) => !store.ancestors(id).some((a) => hit.has(a)));
        store.select([...new Set([...base, ...top])]);
      },
      onUp: () => store.setMarquee(null),
      onCancel: () => store.setMarquee(null),
    });
  }

  // ------------------------------------------------------------------------------------------------ entry points
  function onPointerDown(e) {
    if (store.editingId) return;
    if (e.button === 1 || (e.button === 0 && state.space)) { e.preventDefault(); pan(e); return; }
    if (e.button !== 0) return;
    const hit = hitOf(e.target); const tool = store.tool;
    if (tool !== 'select') { draw(e, tool, hit); return; }
    if (hit.titleId) { store.select([hit.titleId]); moveArtboard(e, hit.titleId); return; }
    if (hit.elId) {
      const id = pick(hit.elId);
      if (!id) { if (hit.abId) store.select([hit.abId]); return; }
      if (e.shiftKey) { store.toggle(id); if (!store.selection.includes(id)) return; } else if (!store.selection.includes(id)) store.select([id]);
      move(e); return;
    }
    if (hit.abId) { if (!e.shiftKey) store.select([hit.abId]); marquee(e, e.shiftKey); return; }
    if (!e.shiftKey) store.select([]);
    marquee(e, e.shiftKey);
  }
  function onDoubleClick(e) {
    if (store.tool !== 'select' || store.editingId) return;
    const hit = hitOf(e.target); if (!hit.elId) return;
    const row = store.elements.get(hit.elId);
    if (row.kind === 'text' || row.kind === 'button') { store.select([hit.elId]); store.setEditing(hit.elId); } else store.select([hit.elId]);
  }
  return { onPointerDown, onDoubleClick, resize, resizeFlow, isFlowChild, setSpace: (v) => { state.space = v; }, nodeOf, abNodeOf };
}
