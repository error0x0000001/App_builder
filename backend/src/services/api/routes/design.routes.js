import { Router } from 'express';
import { z } from 'zod';
import { componentBodySchema, designBatchSchema, designProjectBodySchema, designProjectPatchSchema, siteBodySchema, uuidField } from '@app/shared';
import { TooManyRequestsError } from '../../../shared/errors.js';
import { designMeta } from '../../../modules/design/design.service.js';
import { receiveUpload, tooLarge } from '../middleware/upload.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireActiveTenantRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { requireWorkspace } from '../middleware/workspace.js';

const id = z.object({ id: uuidField });
const metaBody = designMeta();
const metaEtag = `W/"dm-${Buffer.from(JSON.stringify(metaBody)).length}"`;

/**
 * Design projects: the list, the document the editor opens (ETag by revision), and `POST …/ops` — the one write path of the editor.
 * Reading needs a viewer, changing a member; designs belong to the current workspace.
 */
export function designRoutes({ tokens, membershipLookup, workspaces, design, cache }) {
  const router = Router();
  router.use(authenticate(tokens), requireActiveTenantRole(membershipLookup, 'viewer'), requireWorkspace(workspaces));
  const member = requireActiveTenantRole(membershipLookup, 'member');
  const ctx = (req) => ({ tenantId: req.auth.tenantId, userId: req.auth.userId, workspaceId: req.workspaceId });
  const limited = (name, perMinute) => (req, res, next) => (cache.allow(`${name}:${req.auth.userId}`, 60, perMinute) ? next() : next(new TooManyRequestsError(60)));

  router.get('/meta', (req, res) => { res.set({ ETag: metaEtag, 'Cache-Control': 'private, max-age=3600' }); if (req.get('if-none-match') === metaEtag) return res.status(304).end(); return res.json(metaBody); });
  router.get('/projects', validate({ query: z.object({ q: z.string().trim().max(80).optional() }) }), async (req, res) => res.json(await design.list(ctx(req), req.valid.query)));
  router.post('/projects', member, limited('design-create', 60), validate({ body: designProjectBodySchema }), async (req, res) => res.status(201).json({ project: await design.create(ctx(req), req.valid.body) }));
  router.get('/projects/:id', validate({ params: id, query: z.object({ page: uuidField.optional() }) }), async (req, res) => {
    const hit = await design.document(ctx(req), req.params.id, req.valid.query.page);
    res.set({ ETag: hit.etag, 'Cache-Control': 'private, no-cache', Vary: 'Accept-Encoding' });
    if (req.get('if-none-match') === hit.etag) return res.status(304).end();
    const encoding = req.acceptsEncodings('br', 'gzip');
    if (encoding === 'br' || encoding === 'gzip') { res.set({ 'Content-Encoding': encoding, 'Content-Type': 'application/json; charset=utf-8' }); return res.send(await design.encoded(hit, encoding)); }
    return res.json(hit.body);
  });
  router.patch('/projects/:id', member, validate({ params: id, body: designProjectPatchSchema }), async (req, res) => res.json({ project: await design.update(ctx(req), req.params.id, req.valid.body) }));
  router.delete('/projects/:id', member, validate({ params: id }), async (req, res) => { await design.archive(ctx(req), req.params.id); res.status(204).end(); });
  router.post('/projects/:id/duplicate', member, limited('design-create', 60), validate({ params: id }), async (req, res) => res.status(201).json({ project: await design.duplicate(ctx(req), req.params.id) }));
  router.post('/projects/:id/ops', member, limited('design-ops', 1200), validate({ params: id, body: designBatchSchema }), async (req, res) => res.json(await design.apply(ctx(req), req.params.id, req.valid.body)));
  router.post('/projects/:id/publish', member, limited('design-publish', 30), validate({ params: id, body: siteBodySchema }), async (req, res) => res.json(await design.publish(ctx(req), req.params.id, req.valid.body)));
  router.delete('/projects/:id/publish', member, validate({ params: id }), async (req, res) => { await design.unpublish(ctx(req), req.params.id); res.status(204).end(); });
  router.get('/projects/:id/assets', validate({ params: id }), async (req, res) => res.json(await design.assets(ctx(req), req.params.id)));
  router.post('/projects/:id/assets', member, limited('design-asset', 60), validate({ params: id }), async (req, res, next) => {
    try { res.status(201).json({ asset: await receiveUpload(req, ({ stream, filename }) => design.uploadAsset(ctx(req), req.params.id, { filename, stream })).catch((e) => { throw tooLarge(e); }) }); } catch (error) { next(error); }
  });
  router.delete('/projects/:id/assets/:aid', member, validate({ params: id.extend({ aid: uuidField }) }), async (req, res) => { await design.removeAsset(ctx(req), req.params.id, req.params.aid); res.status(204).end(); });
  router.get('/projects/:id/components', validate({ params: id }), async (req, res) => res.json(await design.components(ctx(req), req.params.id)));
  router.post('/projects/:id/components', member, limited('design-component', 60), validate({ params: id, body: componentBodySchema }), async (req, res) => res.status(201).json({ component: await design.addComponent(ctx(req), req.params.id, req.valid.body) }));
  router.delete('/projects/:id/components/:cid', member, validate({ params: id.extend({ cid: uuidField }) }), async (req, res) => { await design.removeComponent(ctx(req), req.params.id, req.params.cid); res.status(204).end(); });
  router.get('/projects/:id/site-preview', validate({ params: id, query: z.object({ page: uuidField.optional() }) }), async (req, res) => res.json(await design.sitePreview(ctx(req), req.params.id, req.valid.query.page)));
  router.get('/projects/:id/export', validate({ params: id, query: z.object({ artboard: uuidField.optional(), download: z.enum(['0', '1']).default('0') }) }), async (req, res) => {
    const out = await design.exportHtml(ctx(req), req.params.id, req.valid.query.artboard);
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff' });
    if (req.valid.query.download === '1') res.set('Content-Disposition', `attachment; filename="${out.title.replace(/[^\w.-]+/g, '-').slice(0, 60) || 'design'}.html"`);
    res.send(out.html);
  });
  return router;
}
