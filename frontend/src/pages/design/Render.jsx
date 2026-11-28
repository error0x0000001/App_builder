import { memo, useEffect, useRef, useSyncExternalStore } from 'react';
import { artboardStyle, assetFamily, atBreakpoint, elementStyle, arcLetterStyle, arcLetters, mediaUrl } from '@app/shared';
import { useAb, useAssets, useBreakpoint, useEl, useKids } from './store.js';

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
  const bp = useBreakpoint(store); useAssets(store);
  const kids = useKids(store, `e:${id}`);
  const editing = useSyncExternalStore((cb) => store.on('editing', cb), () => store.editingId === id);
  if (!el0) return null;
  const el = atBreakpoint(el0, bp);
  const ghost = el.hidden && (el.motion?.rules ?? []).some((x) => x.on === 'toggle');
  if (el.hidden && !ghost) return null;
  const style = { ...elementStyle(el0, tokens, parentLayout, bp, store.assets, { editor: !preview }), ...(preview ? {} : { userSelect: 'none' }), ...(ghost && !preview ? { opacity: 0.4, outline: '1px dashed var(--accent)' } : {}) };
  if (preview && el.linkTo) style.cursor = 'pointer';
  const common = { 'data-el-id': id, 'data-kind': el.kind, 'data-container': el.kind === 'frame' ? '1' : undefined, style, onClick: preview && el.linkTo ? (e) => { e.stopPropagation(); onLink?.(el.linkTo); } : undefined };
  if (el.kind === 'text' && el.curve > 0 && !editing) return <div {...common} role="img" aria-label={el.text}>{arcLetters(el.text, el.curve).map((l, i) => <span key={i} aria-hidden="true" style={arcLetterStyle(l.deg)}>{l.ch}</span>)}</div>;
  if (el.kind === 'text' || el.kind === 'button') {
    return <div {...common}>{editing ? <Editable value={el.text} onCommit={(text) => { store.setEditing(null); if (text !== el.text) store.set([id], { text }); }} onCancel={() => store.setEditing(null)} /> : el.text}</div>;
  }
  const url = mediaUrl(el.src, store.assets);
  if (el.kind === 'video') return url ? <video {...common} src={url} poster={mediaUrl(el.poster, store.assets) || undefined} muted loop playsInline preload="metadata" autoPlay={Boolean(preview && el.autoplay)} controls={Boolean(preview && !el.autoplay)} draggable={false} /> : <div {...common} role="img" aria-label={el.alt} />;
  if (el.kind === 'image' && url) return <img {...common} src={url} alt={el.alt} draggable={false} />;
  if (el.kind === 'image') return <div {...common} role="img" aria-label={el.alt} />;
  return <div {...common}>{kids.map((c) => <ElementView key={c} store={store} id={c} tokens={tokens} parentLayout={el.kind === 'frame' && el.repeat > 1 ? 'marquee' : el.layout} preview={preview} onLink={onLink} />)}</div>;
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

const FORMAT = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };
/** @font-face for every uploaded font, so the canvas shows the real typeface. */
export function AssetFonts({ store }) {
  useAssets(store);
  const css = store.assetList.filter((a) => a.kind === 'font').map((a) => `@font-face{font-family:"${assetFamily(`asset:${a.id}`)}";src:url("${a.url}") format("${FORMAT[a.ext] ?? 'woff2'}");font-weight:100 900;font-display:swap}`).join('');
  return css ? <style>{css}</style> : null;
}
