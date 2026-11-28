import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createGestures } from './gestures.js';
import { Overlay } from './Overlay.jsx';
import { ArtboardView, AssetFonts } from './Render.jsx';
import { useArtboardIds, useTokens, useTool } from './store.js';

const isTyping = (t) => t instanceof Element && (t.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]') !== null);
const TOOL_KEYS = { v: 'select', f: 'frame', r: 'rect', o: 'ellipse', t: 'text', l: 'line', i: 'image', b: 'button' };

/** The infinite canvas: pan and zoom move one transformed layer (no React render per frame); artboards draw themselves; the overlay and the gestures sit on top. */
export function Canvas({ store, onPreview }) {
  const vpRef = useRef(null); const worldRef = useRef(null);
  const getVp = useCallback(() => vpRef.current, []);
  const gestures = useMemo(() => createGestures(store, getVp), [store, getVp]);
  const tokens = useTokens(store); const artboards = useArtboardIds(store); const tool = useTool(store);

  useEffect(() => {
    // while panning or zooming the layer is promoted (smooth); a moment after it stops it is released so the browser draws it sharp at the new scale
    let timer = 0;
    const apply = () => {
      const w = worldRef.current; if (!w) return; const v = store.viewport;
      w.style.willChange = 'transform'; w.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.zoom})`;
      clearTimeout(timer); timer = setTimeout(() => { w.style.willChange = 'auto'; }, 140);
    };
    apply(); const off = store.on('viewport', apply); return () => { off(); clearTimeout(timer); };
  }, [store]);

  useEffect(() => {
    const vp = vpRef.current;
    const measure = () => { const r = vp.getBoundingClientRect(); store.setSize(r.width, r.height); };
    measure(); const ro = new ResizeObserver(measure); ro.observe(vp);
    const wheel = (e) => {
      e.preventDefault(); const v = store.viewport; const r = vp.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) store.zoomTo(v.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX - r.left, e.clientY - r.top);
      else store.setViewport({ ...v, x: v.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) });
    };
    vp.addEventListener('wheel', wheel, { passive: false });
    return () => { ro.disconnect(); vp.removeEventListener('wheel', wheel); };
  }, [store]);

  useEffect(() => {
    const down = (e) => {
      if (isTyping(e.target) || store.preview) return;
      const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
      if (e.key === ' ') { e.preventDefault(); gestures.setSpace(true); vpRef.current.style.cursor = 'grab'; return; }
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); store.redo(); return; }
      if (mod && k === 'd') { e.preventDefault(); store.duplicate(); return; }
      if (mod && k === 'c') { store.copy(); return; }
      if (mod && k === 'x') { store.copy(); store.remove(); return; }
      if (mod && k === 'v') { e.preventDefault(); store.paste(); return; }
      if (mod && k === 'g') { e.preventDefault(); if (e.shiftKey) store.ungroup(); else store.group(); return; }
      if (mod && k === 'a') { e.preventDefault(); const sel = store.selection.map((id) => store.elements.get(id) ?? { artboardId: id })[0]; const ab = sel?.artboardId ?? store.rootArtboard(); if (ab) store.select([...store.rootsOf(ab)]); return; }
      if (mod && (e.key === ']' || e.key === '[')) { e.preventDefault(); store.reorder(e.key === ']' ? 1 : -1, e.shiftKey); return; }
      if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); store.zoomTo(store.viewport.zoom * 1.25); return; }
      if (mod && e.key === '-') { e.preventDefault(); store.zoomTo(store.viewport.zoom / 1.25); return; }
      if (mod && e.key === '0') { e.preventDefault(); store.zoomTo(1); return; }
      if (mod) return;
      if (e.shiftKey && e.key === '!') { store.fit(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); store.remove(); return; }
      if (e.key === 'Escape') { if (store.tool !== 'select') store.setTool('select'); else store.select([]); return; }
      if (e.key === 'Enter') { const id = store.selection[0]; const row = id && store.elements.get(id); if (row && (row.kind === 'text' || row.kind === 'button')) { e.preventDefault(); store.setEditing(id); } return; }
      const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (arrow && store.selection.length) { e.preventDefault(); const n = e.shiftKey ? 10 : 1; if (store.selection.every((s) => store.elements.has(s))) store.nudge(arrow[0] * n, arrow[1] * n); else store.set(store.selection, { x: store.artboards.get(store.selection[0]).x + arrow[0] * n, y: store.artboards.get(store.selection[0]).y + arrow[1] * n }); return; }
      if (!e.altKey && TOOL_KEYS[k]) { store.setTool(TOOL_KEYS[k]); return; }
      if (k === 'p') onPreview?.();
    };
    const up = (e) => { if (e.key === ' ') { gestures.setSpace(false); if (vpRef.current) vpRef.current.style.cursor = ''; } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [store, gestures, onPreview]);

  return (
    <div
      ref={vpRef} data-canvas className="relative size-full touch-none select-none overflow-hidden bg-surface-2"
      style={{ backgroundImage: 'radial-gradient(var(--line-strong) 1px, transparent 1px)', backgroundSize: '24px 24px', cursor: tool === 'select' ? undefined : 'crosshair' }}
      onPointerDown={gestures.onPointerDown} onDoubleClick={gestures.onDoubleClick}
    >
      <div ref={worldRef} className="absolute left-0 top-0 origin-top-left">
        <AssetFonts store={store} />
        {artboards.map((id) => <ArtboardView key={id} store={store} id={id} tokens={tokens} />)}
      </div>
      <Overlay store={store} gestures={gestures} getVp={getVp} />
    </div>
  );
}
