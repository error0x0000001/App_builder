import { useLayoutEffect, useState } from 'react';
import { useDraft, useGuides, useMarquee, useSelection, useVersion } from './store.js';

const HANDLES = { nw: ['0%', '0%', 'nwse-resize'], n: ['50%', '0%', 'ns-resize'], ne: ['100%', '0%', 'nesw-resize'], e: ['100%', '50%', 'ew-resize'], se: ['100%', '100%', 'nwse-resize'], s: ['50%', '100%', 'ns-resize'], sw: ['0%', '100%', 'nesw-resize'], w: ['0%', '50%', 'ew-resize'] };

/**
 * Selection boxes, resize handles, snap guides, the marquee and the shape being drawn. It sits above the canvas in screen space, so lines stay one pixel
 * wide at any zoom; positions are measured from the real elements (so nesting, auto layout and rotation are all right).
 */
export function Overlay({ store, gestures, getVp }) {
  const version = useVersion(store);
  const selection = useSelection(store);
  const guides = useGuides(store); const marquee = useMarquee(store); const draft = useDraft(store);
  const [boxes, setBoxes] = useState({ sel: [], guides: [] });
  useLayoutEffect(() => {
    const vp = getVp(); if (!vp) return;
    const vr = vp.getBoundingClientRect();
    const sel = selection.map((id) => {
      const n = store.artboards.has(id) ? gestures.abNodeOf(id) : gestures.nodeOf(id); if (!n) return null;
      const r = n.getBoundingClientRect(); const row = store.elements.get(id) ?? store.artboards.get(id);
      return { id, x: r.left - vr.left, y: r.top - vr.top, w: r.width, h: r.height, locked: row?.locked, label: `${Math.round(row?.w ?? 0)} × ${Math.round(row?.h ?? 0)}` };
    }).filter(Boolean);
    const z = store.viewport.zoom;
    const g = guides.map((l) => { const n = l.parentId ? gestures.nodeOf(l.parentId) : gestures.abNodeOf(l.artboardId); if (!n) return null; const r = n.getBoundingClientRect(); return l.axis === 'x' ? { axis: 'x', at: r.left - vr.left + l.pos * z, from: r.top - vr.top, len: r.height } : { axis: 'y', at: r.top - vr.top + l.pos * z, from: r.left - vr.left, len: r.width }; }).filter(Boolean);
    setBoxes({ sel, guides: g });
  }, [version, selection, guides, store, gestures, getVp]);
  const flowPage = boxes.sel.length === 1 && store.artboards.get(boxes.sel[0].id)?.layout === 'column';
  const single = boxes.sel.length === 1 && !boxes.sel[0].locked && !flowPage && !store.editingId && store.tool === 'select';
  const flowEl = single && boxes.sel.length === 1 && gestures.isFlowChild(boxes.sel[0].id);
  const line = single && store.elements.get(boxes.sel[0].id)?.kind === 'line';
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {boxes.sel.map((b) => (
        <div key={b.id} className="absolute rounded-[1px] border-[1.5px] border-accent" style={{ left: b.x, top: b.y, width: Math.max(b.w, 1), height: Math.max(b.h, 1) }}>
          {single && boxes.sel.length === 1 && (flowEl ? ['e', 's', 'se'] : line ? ['w', 'e'] : Object.keys(HANDLES)).map((h) => (
            <span key={h} data-handle={h} onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); (flowEl ? gestures.resizeFlow : gestures.resize)(e, h); }} className="pointer-events-auto absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-[1.5px] border-accent bg-surface"
              style={{ left: HANDLES[h][0], top: HANDLES[h][1], cursor: HANDLES[h][2], touchAction: 'none' }} />
          ))}
          {boxes.sel.length === 1 && <span className="absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-ink">{b.label}</span>}
        </div>
      ))}
      {boxes.guides.map((g, i) => <span key={i} className="absolute bg-(--fi-pink)" style={g.axis === 'x' ? { left: g.at, top: g.from, width: 1, height: g.len } : { top: g.at, left: g.from, height: 1, width: g.len }} />)}
      {marquee && <span className="absolute rounded-[2px] border border-accent bg-accent/10" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
      {draft?.line && <svg className="absolute inset-0 size-full"><line x1={draft.line.x1} y1={draft.line.y1} x2={draft.line.x2} y2={draft.line.y2} stroke="var(--accent)" strokeWidth="2" /></svg>}
      {draft && !draft.line && <span className="absolute rounded-[2px] border-[1.5px] border-dashed border-accent bg-accent/10" style={{ left: draft.x, top: draft.y, width: draft.w, height: draft.h }}><span className="absolute left-0 top-full mt-1 whitespace-nowrap rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-ink">{draft.label}</span></span>}
    </div>
  );
}
