import { useState } from 'react';
import { assetFamily } from '@app/shared';
import { designApi } from '../../api/endpoints.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { DropZone, useFilePicker } from '../../components/ui/FilePicker.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { useAssets } from './store.js';

const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const TONE = { image: 'accent', video: 'warning', font: 'success' };
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml,video/mp4,video/webm,.woff2,.woff,.ttf,.otf';

/** A tile for one upload: the picture, the first frame of the video, or the letters of the font. */
function Preview({ a }) {
  if (a.kind === 'image') return <img src={a.url} alt="" className="size-full object-cover" loading="lazy" />;
  if (a.kind === 'video') return <video src={a.url} muted preload="metadata" className="size-full object-cover" />;
  return <span className="text-3xl text-ink" style={{ fontFamily: `"${assetFamily(`asset:${a.id}`)}", sans-serif` }}>Aa</span>;
}

/** The design's files — images, videos and fonts. Upload by button or drop; as a picker (`pick`) a click chooses one. */
export function AssetsDialog({ store, pick = null, onPick, onClose }) {
  useAssets(store);
  const [busy, setBusy] = useState(0); const [error, setError] = useState(null);
  const send = async (files) => {
    setError(null);
    for (const file of files) {
      setBusy((n) => n + 1);
      try { const r = await designApi.uploadAsset(store.projectId, file); await store.loadAssets(); if (pick && (pick === 'any' || pick === r.asset.kind)) { onPick?.(r.asset); return; } }
      catch (e) { setError(`${file.name}: ${e.details && typeof e.details === 'object' ? Object.values(e.details)[0] : e.message}`); } finally { setBusy((n) => n - 1); }
    }
  };
  const { open, input } = useFilePicker({ multiple: true, accept: ACCEPT, onPick: send });
  const remove = async (a) => { setError(null); try { await designApi.removeAsset(store.projectId, a.id); await store.loadAssets(); } catch (e) { setError(e.details && typeof e.details === 'object' ? Object.values(e.details)[0] : e.message); } };
  const list = store.assetList.filter((a) => !pick || pick === 'any' || a.kind === pick);
  return (
    <Dialog open onClose={onClose} label="Files" className="max-w-3xl">
      <DropZone onFiles={send} label="Drop to upload" className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-link"><Icon name="image" className="size-5" /></span>
          <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-ink">{pick ? `Choose ${pick === 'any' ? 'a file' : `a ${pick}`}` : 'Images, videos and fonts'}</h2><p className="text-sm text-muted">PNG, JPG, WebP, GIF, AVIF, SVG · MP4, WebM · WOFF2, WOFF, TTF, OTF. Drop files here or upload.</p></div>
          <Button loading={busy > 0} onClick={open}><Icon name="plus" className="size-4" />Upload</Button>{input}
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        {list.length === 0 ? <p className="rounded-xl border border-dashed border-line py-12 text-center text-sm text-muted">Nothing here yet — upload a file to use it on the page.</p> : (
          <ul className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-auto sm:grid-cols-3 md:grid-cols-4">
            {list.map((a) => (
              <li key={a.id} className="group overflow-hidden rounded-xl border border-line bg-surface">
                <button type="button" disabled={!pick} onClick={() => onPick?.(a)} className="grid aspect-[4/3] w-full place-items-center overflow-hidden bg-surface-2 outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:cursor-pointer enabled:hover:opacity-90"><Preview a={a} /></button>
                <div className="space-y-1 p-2.5">
                  <p className="truncate text-sm font-medium text-ink" title={a.name}>{a.name}</p>
                  <div className="flex items-center justify-between"><span className="flex items-center gap-1.5"><Badge tone={TONE[a.kind]}>{a.kind}</Badge><span className="text-xs text-muted">{size(a.size)}</span></span><Button size="icon" variant="ghost" className="size-7" aria-label={`Delete ${a.name}`} onClick={() => remove(a)}><Icon name="trash" className="size-4" /></Button></div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end"><Button variant="neutral" onClick={onClose}>Close</Button></div>
      </DropZone>
    </Dialog>
  );
}
