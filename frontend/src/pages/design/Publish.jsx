import { useState } from 'react';
import { designApi } from '../../api/endpoints.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Input } from '../../components/ui/Input.jsx';

export const slugify = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 38);

/** Publish the design as a public website at /s/<address>/. Every page with a website artboard is rendered to a finished document; the address is yours alone. */
export function PublishDialog({ store, project, onClose }) {
  const [slug, setSlug] = useState(project.siteSlug ?? slugify(project.title)); const [busy, setBusy] = useState(null); const [error, setError] = useState(null); const [done, setDone] = useState(null);
  const live = project.siteSlug; const dirty = live && project.publishedRev !== project.rev;
  const run = async (kind) => {
    setBusy(kind); setError(null);
    try {
      await store.chain; // everything typed so far has reached the server
      if (kind === 'publish') setDone(await designApi.publish(store.projectId, slug)); else { await designApi.unpublish(store.projectId); setDone(null); }
      await store.reload();
    } catch (e) { setError(e.details && typeof e.details === 'object' ? Object.values(e.details)[0] : e.message); } finally { setBusy(null); }
  };
  return (
    <Dialog open onClose={onClose} label="Publish">
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-link"><Icon name="site-globe" className="size-5" /></span>
          <div><h2 className="text-base font-semibold text-ink">{live ? 'Your site is live' : 'Publish as a website'}</h2><p className="text-sm text-muted">{live ? (dirty ? 'You have changes that are not published yet.' : 'Everything you see here is published.') : 'Every website page becomes a public page. You can take it offline any time.'}</p></div>
        </div>
        <Input label="Address" prefix={<span className="text-sm text-muted">{window.location.host}/s/</span>} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={40} hint="3–40 lower-case letters, numbers and dashes." />
        {error && <Alert tone="error">{error}</Alert>}
        {(live || done) && <p className="text-sm"><a className="font-semibold text-link hover:underline" href={`/s/${live ?? done.slug}/`} target="_blank" rel="noreferrer">{`${window.location.host}/s/${live ?? done.slug}/`}</a> <Icon name="external" className="inline size-3.5 text-muted" /></p>}
        <div className="flex items-center justify-between gap-2">
          {live ? <Button variant="neutral" loading={busy === 'unpublish'} onClick={() => run('unpublish')}>Take offline</Button> : <span />}
          <div className="flex gap-2"><Button variant="neutral" onClick={onClose}>Close</Button><Button loading={busy === 'publish'} disabled={slug.length < 3} onClick={() => run('publish')}>{live ? (dirty ? 'Publish changes' : 'Publish again') : 'Publish'}</Button></div>
        </div>
      </div>
    </Dialog>
  );
}

/** A page's name, address and what search engines and link previews show. */
export function PageSettingsDialog({ store, page, onClose }) {
  const [v, setV] = useState({ name: page.name, slug: page.slug ?? '', seoTitle: page.seoTitle ?? '', seoDescription: page.seoDescription ?? '' }); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const save = async () => {
    const set = Object.fromEntries(Object.entries(v).filter(([k, val]) => val.trim() !== (page[k] ?? '')).map(([k, val]) => [k, val.trim()]));
    if (!Object.keys(set).length) return onClose();
    setBusy(true); setError(null);
    try { await store.commit([{ op: 'page.set', id: page.id, set }]); if (store.status.state === 'error') throw new Error(store.status.error); onClose(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} label="Page settings">
      <div className="space-y-4 p-5">
        <h2 className="text-base font-semibold text-ink">Page settings</h2>
        <Input label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={80} />
        <Input label="Address" prefix={<span className="text-sm text-muted">/</span>} value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value.toLowerCase() })} maxLength={40} hint="Leave empty for the home page." />
        <Input label="Search title" value={v.seoTitle} onChange={(e) => setV({ ...v, seoTitle: e.target.value })} maxLength={120} hint="Shown in browser tabs and search results." />
        <Input label="Search description" value={v.seoDescription} onChange={(e) => setV({ ...v, seoDescription: e.target.value })} maxLength={300} hint="Shown under the title in search results and link previews." />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button variant="neutral" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></div>
      </div>
    </Dialog>
  );
}
