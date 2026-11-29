-- A button no longer runs a script (a script on a click would run user code on the request path). Buttons run generic server actions
-- (set values, move to the next stage, create-or-update by key fields), and each button's visibility rule decides when it is available.
-- Scripts stay for record triggers (before / after save) and schedules.
UPDATE "block_actions" SET "behavior" = 'default' WHERE "behavior" = 'script';--> statement-breakpoint
ALTER TABLE "block_actions" DROP CONSTRAINT "block_actions_behavior_chk";--> statement-breakpoint
ALTER TABLE "block_actions" DROP COLUMN "script_id";--> statement-breakpoint
ALTER TABLE "block_actions" ADD COLUMN "match_fields" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_actions" ADD CONSTRAINT "block_actions_behavior_chk" CHECK ("behavior" IN ('default', 'update_record', 'next_stage', 'upsert'));--> statement-breakpoint
UPDATE "scripts" SET "trigger_kind" = 'manual' WHERE "trigger_kind" = 'button';--> statement-breakpoint
ALTER TABLE "scripts" DROP CONSTRAINT "scripts_trigger_chk";--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_trigger_chk" CHECK ("trigger_kind" IN ('manual', 'before_create', 'before_update', 'before_delete', 'after_create', 'after_update', 'after_delete', 'schedule'));
