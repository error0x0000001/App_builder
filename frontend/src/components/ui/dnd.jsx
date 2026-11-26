import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/cn.js';

/**
 * Pointer-based drag and drop, written for this app (no library): mouse, pen and touch behave the same.
 *   beginDrag      – one drag session (threshold, floating ghost, auto-scroll, Escape cancels, swallows the click that follows)
 *   useSortable    – reorder any list of elements marked `data-sort-id` by dragging a handle
 *   DropIndicator  – the accent line / box that shows where something will land
 * Dragging is always an addition: every place that can be dragged keeps its buttons for keyboard use.
 */
const EDGE = 56; const SPEED = 18;

const scrollParent = (el) => { for (let n = el?.parentElement; n; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; } return document.scrollingElement; };

function makeGhost(element, rect, offset) {
  const ghost = document.createElement('div');
  if (element.tagName === 'TR' || element.dataset.dragLabel) {
    ghost.textContent = (element.dataset.dragLabel ?? element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 48);
    ghost.className = 'rounded-lg border border-accent bg-surface px-3 py-1.5 text-sm font-semibold text-ink';
    ghost.style.cssText += `;position:fixed;z-index:300;pointer-events:none;box-shadow:0 12px 28px rgba(16,24,40,.18);left:0;top:0`;
  } else {
    ghost.appendChild(element.cloneNode(true));
    ghost.style.cssText = `position:fixed;z-index:300;pointer-events:none;left:0;top:0;width:${rect.width}px;opacity:.92;box-shadow:0 16px 36px rgba(16,24,40,.22);border-radius:12px;background:var(--surface);max-height:360px;overflow:hidden`;
  }
  ghost.dataset.dndGhost = 'true';
  document.body.appendChild(ghost);
  const place = (x, y) => { ghost.style.transform = `translate(${x - offset.x}px, ${y - offset.y}px)`; };
  return { place, remove: () => ghost.remove() };
}

/**
 * Starts a drag from a pointerdown event. Nothing happens until the pointer moves `threshold` px, so a plain click still clicks.
 * `onMove({ x, y })` runs on every move; `onEnd({ x, y })` on drop; `onCancel()` on Escape / pointercancel. `ghost: false` for resizing.
 * Returns a function that aborts the session.
 */
export function beginDrag({ event, element, onStart, onMove, onEnd, onCancel, ghost = true, threshold = 4, cursor = 'grabbing' }) {
  if (event.button !== undefined && event.button !== 0) return () => {};
  event.preventDefault?.();
  const rect = element.getBoundingClientRect();
  const start = { x: event.clientX, y: event.clientY };
  const offset = { x: start.x - rect.left, y: start.y - rect.top };
  const scroller = scrollParent(element);
  let started = false; let g = null; let last = start; let raf = null;
  const style = document.createElement('style'); style.textContent = `*{user-select:none!important;cursor:${cursor}!important}`;

  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (!started || !scroller) return;
    const box = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const dy = last.y < box.top + EDGE ? -SPEED : last.y > box.bottom - EDGE ? SPEED : 0;
    if (dy) { scroller.scrollBy(0, dy); onMove?.({ x: last.x, y: last.y }); }
  };
  const move = (e) => {
    last = { x: e.clientX, y: e.clientY };
    if (!started) {
      if (Math.hypot(last.x - start.x, last.y - start.y) < threshold) return;
      started = true; document.head.appendChild(style); if (ghost) g = makeGhost(element, rect, offset); onStart?.(); raf = requestAnimationFrame(tick);
    }
    g?.place(last.x, last.y);
    onMove?.({ x: last.x, y: last.y });
  };
  const finish = (cancelled) => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key, true);
    cancelAnimationFrame(raf); g?.remove(); style.remove();
    if (started) {
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; // the click that follows a drop must not activate what was under the pointer
      window.addEventListener('click', swallow, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      if (cancelled) onCancel?.(); else onEnd?.({ ...last });
    }
  };
  const up = () => finish(false); const cancel = () => finish(true);
  const key = (e) => { if (e.key === 'Escape' && started) { e.stopPropagation(); finish(true); } };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', key, true);
  return () => finish(true);
}

/** The line (or outlined box) that shows where a drop will land. `rect` is viewport coordinates; `kind` 'line' draws a 3px accent bar, 'box' an outline. */
export function DropIndicator({ rect, kind = 'line' }) {
  if (!rect) return null;
  return createPortal(
    <div aria-hidden="true" className={cn('pointer-events-none fixed z-[290] transition-[left,top,width,height] duration-75', kind === 'box' ? 'rounded-lg border-2 border-accent bg-accent/10' : 'rounded-full bg-accent')} style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }} />,
    document.body,
  );
}

const line = (rect, axis, atEnd) => (axis === 'y'
  ? { left: rect.left, width: rect.width, top: (atEnd ? rect.bottom : rect.top) - 1.5, height: 3 }
  : { top: rect.top, height: rect.height, left: (atEnd ? rect.right : rect.left) - 1.5, width: 3 });

/**
 * Reorder a list by dragging. Mark each item `data-sort-id={id}` inside the element that gets `containerRef`; give the grab area `handleProps(id)`.
 * `onReorder(newIds)` is called once on drop. `axis`: 'y' (vertical lists, tables) or 'x' (tabs).
 */
export function useSortable({ ids, onReorder, axis = 'y', disabled = false }) {
  const containerRef = useRef(null);
  const [state, setState] = useState(null); // { id, rect }
  const live = useRef({ to: null });
  const idsRef = useRef(ids); idsRef.current = ids;
  const itemEl = (id) => containerRef.current?.querySelector(`[data-sort-id="${CSS.escape(String(id))}"]`);

  const slotFor = useCallback((id, x, y) => {
    const others = idsRef.current.filter((i) => i !== id).map((i) => ({ id: i, el: itemEl(i) })).filter((o) => o.el);
    const p = axis === 'y' ? y : x;
    let to = 0;
    for (const o of others) { const r = o.el.getBoundingClientRect(); const mid = axis === 'y' ? r.top + r.height / 2 : r.left + r.width / 2; if (p > mid) to += 1; }
    const before = others[to]; const after = others[to - 1];
    const rect = before ? line(before.el.getBoundingClientRect(), axis, false) : after ? line(after.el.getBoundingClientRect(), axis, true) : null;
    return { to, rect };
  }, [axis]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProps = useCallback((id) => ({
    onPointerDown: (e) => {
      if (disabled) return;
      const element = itemEl(id); if (!element) return;
      const from = idsRef.current.indexOf(id);
      beginDrag({
        event: e, element,
        onStart: () => { live.current.to = null; setState({ id, rect: null }); },
        onMove: ({ x, y }) => { const s = slotFor(id, x, y); live.current.to = s.to; setState({ id, rect: s.rect }); },
        onEnd: () => { const to = live.current.to; setState(null); if (to === null || to === from) return; const next = idsRef.current.filter((i) => i !== id); next.splice(to, 0, id); onReorder(next); },
        onCancel: () => setState(null),
      });
    },
    style: { touchAction: 'none', cursor: disabled ? 'default' : 'grab' },
  }), [disabled, onReorder, slotFor]); // eslint-disable-line react-hooks/exhaustive-deps

  return { containerRef, handleProps, draggingId: state?.id ?? null, indicator: <DropIndicator rect={state?.rect} /> };
}

/** The grip shown on a draggable row. */
export const gripClass = 'inline-grid size-7 shrink-0 cursor-grab touch-none place-items-center rounded-md text-placeholder outline-none hover:bg-surface-2 hover:text-ink active:cursor-grabbing';
