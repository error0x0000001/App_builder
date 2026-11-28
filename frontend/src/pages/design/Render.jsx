import { memo, useEffect, useRef, useSyncExternalStore } from 'react';
import { artboardStyle, atBreakpoint, elementStyle } from '@app/shared';
import { useAb, useBreakpoint, useEl, useKids } from './store.js';

/** In-place text editing: a plain contentEditable box (not a form control) that selects its text, commits on blur, cancels on Escape. */
function Editable({ value, onCommit, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    const n = ref.current; n.focus();
    const range = document.createRange(); range.selectNodeContents(n);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
  }, []);
  return (
    <span
      ref={ref} contentEditable suppressContentEditableWarning spellCheck={false} role="textbox" aria-label="Edit text"
      style={{ outline: 'none', display: 'block', width: '100%', cursor: 'text', userSelect: 'text' }}
      onBlur={(e) => onCommit(e.currentTarget.innerText.replace(/\n$/, ''))}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); onCancel(); } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.blur(); } }}
      onPointerDown={(e) => e.stopPropagation()}
    >{value}</span>
  );
}

/**
 * One element, drawn from its row by the shared `elementStyle` (the same function the HTML export uses). It subscribes to its own row and its own
 * children only, so changing one element re-renders that element and nothing around it.
 */
export const ElementView = memo(function ElementView({ store, id, tokens, parentLayout, preview, onLink }) {
  const el0 = useEl(store, id);
  const bp = useBreakpoint(store);
  const kids = useKids(store, `e:${id}`);
  const editing = useSyncExternalStore((cb) => store.on('editing', cb), () => store.editingId === id);
  if (!el0) return null;
  const el = atBreakpoint(el0, bp);
  if (el.hidden) return null;
  const style = { ...elementStyle(el0, tokens, parentLayout, bp), ...(preview ? {} : { userSelect: 'none' }) };
  if (preview && el.linkTo) style.cursor = 'pointer';
  const common = { 'data-el-id': id, 'data-kind': el.kind, 'data-container': el.kind === 'frame' ? '1' : undefined, style, onClick: preview && el.linkTo ? (e) => { e.stopPropagation(); onLink?.(el.linkTo); } : undefined };
  if (el.kind === 'text' || el.kind === 'button') {
    return <div {...common}>{editing ? <Editable value={el.text} onCommit={(text) => { store.setEditing(null); if (text !== el.text) store.set([id], { text }); }} onCancel={() => store.setEditing(null)} /> : el.text}</div>;
  }
  if (el.kind === 'image' && el.src) return <img {...common} src={el.src} alt={el.alt} draggable={false} />;
  if (el.kind === 'image') return <div {...common} role="img" aria-label={el.alt} />;
  return <div {...common}>{kids.map((c) => <ElementView key={c} store={store} id={c} tokens={tokens} parentLayout={el.kind === 'frame' && el.motion?.loop?.effect === 'marquee' ? 'marquee' : el.layout} preview={preview} onLink={onLink} />)}</div>;
});

/** One artboard: its title strip (the handle for moving it) and its frame, with the elements inside. Off-screen artboards skip layout and paint by themselves. */
export const ArtboardView = memo(function ArtboardView({ store, id, tokens, preview, onLink }) {
  const ab = useAb(store, id);
  const bp = useBreakpoint(store);
  const roots = useKids(store, `a:${id}`);
  if (!ab || ab.hidden) return null;
  const page = ab.layout === 'column';
  return (
    <div style={preview ? { position: 'relative', width: ab.w } : { position: 'absolute', left: ab.x, top: ab.y, width: page ? undefined : ab.w }}>
      {!preview && <div data-ab-title={id} className="absolute -top-7 left-0 flex h-6 max-w-full cursor-grab items-center gap-1.5 truncate text-[13px] font-medium text-muted hover:text-ink" style={{ width: Math.max(ab.w, 120) }}>{ab.title}</div>}
      <div data-ab-id={id} style={{ ...artboardStyle(ab, tokens, bp), ...(page ? {} : { contentVisibility: preview ? 'visible' : 'auto', containIntrinsicSize: `${ab.w}px ${ab.h}px` }) }}>
        {roots.map((c) => <ElementView key={c} store={store} id={c} tokens={tokens} parentLayout={page ? 'column' : 'absolute'} preview={preview} onLink={onLink} />)}
      </div>
    </div>
  );
});
