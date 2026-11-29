import { z } from 'zod';
import { boundedCondition } from '../objects/engine/conditions.js';

export const TRIGGERS = ['manual', 'button', 'before_create', 'before_update', 'before_delete', 'after_create', 'after_update', 'after_delete', 'schedule'];
export const RECORD_TRIGGERS = TRIGGERS.filter((t) => /^(before|after)_/.test(t));
const uuid = z.string().uuid();
const cron = z.string().trim().regex(/^(\S+\s+){4}\S+$/, 'A cron schedule has five fields, for example 0 9 * * 1');

export const scriptBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(''),
  code: z.string().max(60_000),
  enabled: z.boolean().default(true),
  triggerKind: z.enum(TRIGGERS).default('manual'),
  objectId: uuid.nullable().default(null),
  workspaceId: uuid.nullable().default(null),
  changedFields: z.array(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,40}$/)).max(30).default([]),
  preCondition: boundedCondition.nullable().default(null),
  condition: boundedCondition.nullable().default(null),
  cron: cron.nullable().default(null),
  timezone: z.string().trim().max(60).default('UTC'),
  timeoutMs: z.number().int().min(100).max(30_000).default(3000),
}).strict();
export const scriptPatchSchema = scriptBodySchema.partial().strict();
export const runBodySchema = z.object({ recordId: uuid.optional(), params: z.record(z.any()).optional() }).strict();
export const checkBodySchema = z.object({ code: z.string().max(60_000) }).strict();
