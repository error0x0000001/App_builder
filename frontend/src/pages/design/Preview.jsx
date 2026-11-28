import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { BREAKPOINTS } from '@app/shared';
import { designApi } from '../../api/endpoints.js';
import { ArtboardView } from './Render.jsx';
import { useAb, useArtboardIds, useArtboardIndex, useTokens } from './store.js';

/** A website page is shown the way visitors get it: the finished document in a frame at desktop, tablet or phone width. */
function SitePreview({ store, ab, onClose }) {
  const [bp, setBp] = useState('desktop'); const [html, setHtml] = useState(null); const [error, setError] = useState(null);
  useEffect(() => {
    let live = true; setHtml(null);
    (async () => { await store.chain; try { const r = await designApi.sitePreview(store.projectId, store.pageId); if (live) setHtml(r.html ?? r); } catch (e) { if (live) setError(e.message); } })();
    return () => { live = false; };
  }, [store, ab.id]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const width = bp === 'desktop' ? '100%' : BREAKPOINTS[bp].w;
  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-surface-2" role="dialog" aria-modal="true" aria-label="Preview">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-3">
        <span className="text-sm font-semibold text-ink">{ab.title}</span>
        {['desktop', 'tablet', 'mobile'].map((id) => <Button key={id} size="sm" variant={bp === id ? 'primary' : 'neutral'} onClick={() => setBp(id)}>{BREAKPOINTS[id].label}</Button>)}
        <Button className="ml-auto" size="sm" variant="neutral" onClick={onClose}><Icon name="x" className="size-4" />Close preview</Button>
      </div>
      <div className="flex min-h-0 flex-1 justify-center overflow-auto p-4">
        {error ? <p className="text-sm text-danger">{error}</p> : html == null ? <p className="text-sm text-muted">Building the page…</p>
          : <iframe title="Site preview" sandbox="" srcDoc={html} style={{ width, maxWidth: '100%' }} className="h-full rounded-lg border border-line bg-white shadow-xl" />}
      </div>
    </div>
  );
}

/** Full-window click-through preview: one artboard at a time, scaled to fit; elements with a link open the artboard they point to (on any page). */
export function Preview({ store, id, onClose }) {
  const tokens = useTokens(store); const ab = useAb(store, id); const ids = useArtboardIds(store); const index = useArtboardIndex(store);
  const box = useRef(null); const [scale, setScale] = useState(1);
  const go = async (target) => {
    const dest = index.find((a) => a.id === target); if (!dest) return;
    if (dest.pageId !== store.pageId) await store.switchPage(dest.pageId);
    store.setPreview(target);
  };
  useLayoutEffect(() => {
    if (!ab) return undefined;
    const fit = () => { const r = box.current.getBoundingClientRect(); setScale(Math.min(1, (r.width - 48) / ab.w, (r.height - 48) / ab.h)); };
    fit(); window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit);
  }, [ab?.w, ab?.h, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      const i = ids.indexOf(id);
      if (e.key === 'ArrowRight' && ids[i + 1]) store.setPreview(ids[i + 1]);
      if (e.key === 'ArrowLeft' && ids[i - 1]) store.setPreview(ids[i - 1]);
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [ids, id, onClose, store]);
  if (!ab) return null;
  if (ab.layout === 'column') return <SitePreview store={store} ab={ab} onClose={onClose} />;
  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-surface-2" role="dialog" aria-modal="true" aria-label="Preview">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-3">
        <span className="text-sm font-semibold text-ink">{ab.title}</span><span className="text-xs text-muted">{ids.indexOf(id) + 1} of {ids.length} · ← → to change artboard · Esc to close</span>
        <Button className="ml-auto" size="sm" variant="neutral" onClick={onClose}><Icon name="x" className="size-4" />Close preview</Button>
      </div>
      <div ref={box} className="grid min-h-0 flex-1 place-items-center overflow-auto">
        <div style={{ width: ab.w * scale, height: ab.h * scale }} className="shrink-0 shadow-xl">
          <div style={{ width: ab.w, height: ab.h, transform: `scale(${scale})`, transformOrigin: '0 0' }}><ArtboardView store={store} id={id} tokens={tokens} preview onLink={go} /></div>
        </div>
      </div>
    </div>
  );
}
