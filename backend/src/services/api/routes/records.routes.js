import { Router } from 'express';
import { z } from 'zod';
import { uuidField } from '@app/shared';
import { TooManyRequestsError } from '../../../shared/errors.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireActiveTenantRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { requireWorkspace } from '../middleware/workspace.js';
import { parseFilter } from '../../../modules/records/filter.js';

const objectParam = z.object({ objectId: uuidField });
const recordParam = objectParam.extend({ id: uuidField });
const listQuery = z.object({
  q: z.string().trim().max(120).default(''), sort: z.string().max(41).optional(), cursor: z.string().max(80).optional(), dir: z.enum(['asc', 'desc']).default('desc'),
  count: z.enum(['none', 'capped']).default('none'), filter: z.string().max(8000).optional(), pageSize: z.coerce.number().int().min(1).max(100).default(20),
  related: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,40}:[0-9a-f-]{36}$/i).optional(), // fieldKey:recordId
}).strict();
const bodySchema = z.object({ values: z.record(z.any()) }).strict();

/**
 * Records of any object. Every read and write goes through RecordService: the field engine validates, the tenant, workspace and the
 * person's access scope the rows. Members and above may read; what they may change is decided per object by their profile and sharing.
 */
export function recordsRoutes({ tokens, membershipLookup, records, workspaces, cache }) {
  const router = Router();
  router.use(authenticate(tokens), requireActiveTenantRole(membershipLookup, 'viewer'), requireWorkspace(workspaces));
  const limited = (name, perMinute) => (req, res, next) => (cache.allow(`${name}:${req.auth.userId}`, 60, perMinute) ? next() : next(new TooManyRequestsError(60)));
  const ctx = (req) => ({ tenantId: req.auth.tenantId, userId: req.auth.userId, role: req.membership.role, profileId: req.membership.profileId, workspaceId: req.workspaceId });

  router.get('/:objectId', validate({ params: objectParam, query: listQuery }), async (req, res) => {
    const { related, filter, ...query } = req.valid.query;
    const [fieldKey, recordId] = related ? related.split(':').reduce((a, p, i) => (i === 0 ? [p, ''] : [a[0], a[1] ? `${a[1]}:${p}` : p]), []) : [];
    const out = await records.list(ctx(req), req.params.objectId, { ...query, filter: parseFilter(filter), related: related ? { fieldKey, recordId } : null });
    res.json({ items: out.items, total: out.total, totalAtLeast: out.totalAtLeast, hasNext: out.hasNext, nextCursor: out.nextCursor, pageSize: out.pageSize, fields: out.stored.map((f) => ({ key: f.key, label: f.label, type: f.type })) });
  });
  // Odoo's read_group: one level of grouping, with aggregates, and the condition that selects each group's rows
  const groupQuery = z.object({
    groupBy: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,40}$/), grain: z.enum(['none', 'day', 'week', 'month', 'quarter', 'year']).default('none'), filter: z.string().max(8000).optional(),
    aggregates: z.string().max(400).default(''), order: z.enum(['key', 'count']).default('key'), dir: z.enum(['asc', 'desc']).default('asc'), limit: z.coerce.number().int().min(1).max(200).default(80),
  }).strict();
  router.get('/:objectId/groups', validate({ params: objectParam, query: groupQuery }), async (req, res) => {
    const { filter, aggregates, ...q } = req.valid.query;
    res.json(await records.readGroup(ctx(req), req.params.objectId, { ...q, filter: parseFilter(filter), aggregates: aggregates.split(',').filter(Boolean).map((a) => { const [fn, field] = a.split(':'); return { fn, field }; }) }));
  });
  router.get('/:objectId/:id', validate({ params: recordParam }), async (req, res) => res.json({ record: await records.get(ctx(req), req.params.objectId, req.params.id) }));
  router.post('/:objectId', limited('records-write', 300), validate({ params: objectParam, body: bodySchema }), async (req, res) => res.status(201).json({ record: await records.create(ctx(req), req.params.objectId, req.valid.body.values) }));
  router.patch('/:objectId/:id', limited('records-write', 300), validate({ params: recordParam, body: bodySchema }), async (req, res) => res.json({ record: await records.update(ctx(req), req.params.objectId, req.params.id, req.valid.body.values) }));
  router.delete('/:objectId/:id', limited('records-write', 120), validate({ params: recordParam }), async (req, res) => { await records.remove(ctx(req), req.params.objectId, req.params.id); res.status(204).end(); });
  return router;
}
