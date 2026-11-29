import { Router } from 'express';
import { z } from 'zod';
import { uuidField } from '@app/shared';
import { TooManyRequestsError } from '../../../shared/errors.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireActiveTenantRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { requireWorkspace } from '../middleware/workspace.js';
import { checkBodySchema, runBodySchema, scriptBodySchema, scriptPatchSchema } from '../../../modules/scripts/schemas.js';

const idParam = z.object({ id: uuidField });

/** Scripts: code with a trigger. Writing and running them is for administrators; what a script does, it does with the access of whoever triggered it. */
export function scriptsRoutes({ tokens, membershipLookup, scripts, workspaces, cache }) {
  const router = Router();
  router.use(authenticate(tokens), requireActiveTenantRole(membershipLookup, 'admin'), requireWorkspace(workspaces));
  const t = (req) => req.auth.tenantId; const u = (req) => req.auth.userId;
  const limited = (name, perMinute) => (req, res, next) => (cache.allow(`${name}:${u(req)}`, 60, perMinute) ? next() : next(new TooManyRequestsError(60)));
  const who = (req) => ({ userId: u(req), role: req.membership.role, profileId: req.membership.profileId, workspaceId: req.workspaceId });

  router.get('/', async (req, res) => res.json({ scripts: await scripts.list(t(req)) }));
  router.post('/check', validate({ body: checkBodySchema }), async (req, res) => res.json(await scripts.check(req.valid.body.code)));
  router.post('/', limited('scripts-write', 60), validate({ body: scriptBodySchema }), async (req, res) => res.status(201).json({ script: await scripts.create({ tenantId: t(req), userId: u(req), body: req.valid.body }) }));
  router.get('/:id', validate({ params: idParam }), async (req, res) => res.json({ script: await scripts.get(t(req), req.params.id) }));
  router.patch('/:id', limited('scripts-write', 60), validate({ params: idParam, body: scriptPatchSchema }), async (req, res) => res.json({ script: await scripts.update({ tenantId: t(req), userId: u(req), id: req.params.id, patch: req.valid.body }) }));
  router.delete('/:id', limited('scripts-write', 60), validate({ params: idParam }), async (req, res) => { await scripts.remove({ tenantId: t(req), userId: u(req), id: req.params.id }); res.status(204).end(); });
  router.get('/:id/runs', validate({ params: idParam }), async (req, res) => res.json({ runs: await scripts.runs(t(req), req.params.id) }));
  router.post('/:id/run', limited('scripts-run', 60), validate({ params: idParam, body: runBodySchema }), async (req, res) => {
    const out = await scripts.runNow({ tenantId: t(req), id: req.params.id, who: who(req), recordId: req.valid.body.recordId ?? null, params: req.valid.body.params ?? {} });
    res.json({ ok: out.ok, status: out.status, value: out.value ?? null, error: out.ok ? null : out.error, logs: out.logs, ms: out.ms });
  });
  return router;
}
