-- Scripts replace workflows: one piece of code with one trigger. A trigger is a button, a record event (before: can change or refuse it; after: runs
-- afterwards), a schedule or a manual run. NocoBase's workflow triggers (collection event with changed fields + condition, schedule, custom action,
-- request interception) and Odoo's automated actions (create / write / delete, "pre" and "post" domains, trigger fields, time based) are the references.
CREATE TABLE "scripts" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "code" text DEFAULT '' NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "trigger_kind" text DEFAULT 'manual' NOT NULL,
  "object_id" uuid REFERENCES "objects"("id") ON DELETE SET NULL,
  "workspace_id" uuid REFERENCES "workspaces"("id") ON DELETE SET NULL,
  "changed_fields" text[] DEFAULT '{}' NOT NULL,
  "pre_condition" jsonb,
  "condition" jsonb,
  "cron" text,
  "timezone" text DEFAULT 'UTC' NOT NULL,
  "timeout_ms" integer DEFAULT 3000 NOT NULL,
  "created_by" uuid,
  "updated_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "scripts_trigger_chk" CHECK ("trigger_kind" IN ('manual', 'button', 'before_create', 'before_update', 'before_delete', 'after_create', 'after_update', 'after_delete', 'schedule')),
  CONSTRAINT "scripts_timeout_chk" CHECK ("timeout_ms" BETWEEN 100 AND 30000)
);--> statement-breakpoint
CREATE UNIQUE INDEX "scripts_name_uq" ON "scripts" ("tenant_id", lower("name"));--> statement-breakpoint
CREATE INDEX "scripts_trigger_idx" ON "scripts" ("tenant_id", "trigger_kind", "object_id") WHERE "enabled";--> statement-breakpoint
CREATE TABLE "script_runs" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL,
  "script_id" uuid NOT NULL REFERENCES "scripts"("id") ON DELETE CASCADE,
  "trigger" text NOT NULL,
  "status" text NOT NULL,
  "record_id" uuid,
  "user_id" uuid,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "ms" integer DEFAULT 0 NOT NULL,
  "error" text,
  "result" jsonb,
  "logs" jsonb,
  CONSTRAINT "script_runs_status_chk" CHECK ("status" IN ('success', 'error', 'rejected', 'timeout'))
);--> statement-breakpoint
CREATE INDEX "script_runs_script_idx" ON "script_runs" ("script_id", "started_at" DESC);--> statement-breakpoint
ALTER TABLE "block_actions" ADD COLUMN "script_id" uuid REFERENCES "scripts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "block_actions" DROP CONSTRAINT "block_actions_behavior_chk";--> statement-breakpoint
ALTER TABLE "block_actions" ADD CONSTRAINT "block_actions_behavior_chk" CHECK ("behavior" IN ('default', 'update_record', 'next_stage', 'script'));
