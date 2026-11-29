-- What a button does on the server (NocoBase's "update record" and friends): a button can set fixed field values on the record it is
-- clicked for, or move it to the next stage of its choice field. `default` = whatever its kind does (delete deletes, duplicate copies…).
ALTER TABLE "block_actions" ADD COLUMN "behavior" text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_actions" ADD CONSTRAINT "block_actions_behavior_chk" CHECK ("behavior" IN ('default', 'update_record', 'next_stage'));--> statement-breakpoint
CREATE TABLE "block_action_values" (
  "action_id" uuid NOT NULL REFERENCES "block_actions"("id") ON DELETE CASCADE,
  "field_key" text NOT NULL,
  "value" text NOT NULL DEFAULT '',
  PRIMARY KEY ("action_id", "field_key")
);
