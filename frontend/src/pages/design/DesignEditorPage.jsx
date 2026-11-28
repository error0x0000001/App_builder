import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { designApi } from '../../api/endpoints.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Pane, PaneGroup } from '../../components/ui/Panes.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Canvas } from './Canvas.jsx';
import { Layers } from './Layers.jsx';
import { Preview } from './Preview.jsx';
import { Properties } from './Properties.jsx';
import { DesignStore, usePreview } from './store.js';
import { PageSwitcher, Toolbar } from './Toolbar.jsx';

/** /app/design/:projectId — the editor. The store lives outside React; this page only wires the panels to it. */
export default function DesignEditorPage() {
  const { projectId } = useParams();
  const meta = useQuery({ queryKey: ['design-meta'], queryFn: designApi.meta, staleTime: Infinity });
  const [store, setStore] = useState(null); const [error, setError] = useState(null);
  useEffect(() => {
    if (!meta.data) return undefined;
    let alive = true; setStore(null); setError(null);
    designApi.get(projectId).then((doc) => {
      if (!alive) return;
      const s = new DesignStore(projectId, meta.data); s.load(doc); s.loadAssets(); setStore(s);
      requestAnimationFrame(() => requestAnimationFrame(() => s.fit()));
    }).catch((e) => alive && setError(e));
    return () => { alive = false; };
  }, [projectId, meta.data]);
  useEffect(() => {
    if (!store) return undefined;
    const warn = (e) => { if (store.pending > 0) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [store]);
  if (error) return <div className="p-6"><Alert tone="error">{error.status === 404 ? 'This design doesn’t exist, or you can’t open it.' : error.message}</Alert></div>;
  if (!store || !meta.data) return <div className="grid h-full place-items-center text-muted"><Spinner className="size-6" /></div>;
  return <Editor store={store} meta={meta.data} />;
}

function Editor({ store, meta }) {
  const preview = usePreview(store);
  const openPreview = useCallback((artboardId) => { const id = artboardId ?? store.rootArtboard(); if (id) store.setPreview(id); }, [store]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Toolbar store={store} onPreview={openPreview} />
      <PaneGroup className="min-h-0 flex-1">
        <Pane side="left" className="flex w-64 shrink-0 flex-col"><PageSwitcher store={store} /><div className="min-h-0 flex-1 overflow-y-auto"><Layers store={store} /></div></Pane>
        <Pane className="min-w-0 flex-1"><Canvas store={store} meta={meta} onPreview={() => openPreview(store.selection.map((id) => store.elements.get(id)?.artboardId ?? id).find((id) => store.artboards.has(id)))} /></Pane>
        <Pane side="right" className="w-72 shrink-0 overflow-hidden"><Properties store={store} meta={meta} /></Pane>
      </PaneGroup>
      {preview && <Preview store={store} id={preview} onClose={() => store.setPreview(null)} />}
    </div>
  );
}
