-- NocoBase's per-button settings (Action.Designer: ButtonEditor, SecondConFirm, SkipValidation, AfterSuccess, linkage rules, bind workflow, link action).
-- `linkage` = [{ condition, effect: 'hidden' | 'disabled' }]. What a button DOES is a script (block_actions.script_id); these are only what a script cannot do: how the button looks and when it may be used.
ALTER TABLE "block_actions"
  ADD COLUMN "icon_only" boolean DEFAULT false NOT NULL,
  ADD COLUMN "popup_size" text DEFAULT 'medium' NOT NULL,
  ADD COLUMN "confirm_enabled" boolean DEFAULT false NOT NULL,
  ADD COLUMN "confirm_title" text DEFAULT '' NOT NULL,
  ADD COLUMN "confirm_content" text DEFAULT '' NOT NULL,
  ADD COLUMN "skip_validation" boolean DEFAULT false NOT NULL,
  ADD COLUMN "after_message" text DEFAULT '' NOT NULL,
  ADD COLUMN "after_close" text DEFAULT 'auto' NOT NULL,
  ADD COLUMN "after_then" text DEFAULT 'stay' NOT NULL,
  ADD COLUMN "after_link" text DEFAULT '' NOT NULL,
  ADD COLUMN "link_url" text DEFAULT '' NOT NULL,
  ADD COLUMN "link_new_window" boolean DEFAULT false NOT NULL,
  ADD COLUMN "linkage" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "block_actions" ADD CONSTRAINT "block_actions_popup_size_chk" CHECK ("popup_size" IN ('small', 'medium', 'large'));--> statement-breakpoint
ALTER TABLE "block_actions" ADD CONSTRAINT "block_actions_after_chk" CHECK ("after_close" IN ('auto', 'manual') AND "after_then" IN ('stay', 'previous', 'redirect'));--> statement-breakpoint
ALTER TABLE "block_actions" DROP CONSTRAINT "block_actions_kind_chk";--> statement-breakpoint
ALTER TABLE "block_actions" ADD CONSTRAINT "block_actions_kind_chk" CHECK ("kind" IN ('add_new', 'filter', 'refresh', 'delete', 'export', 'import', 'print', 'bulk_edit', 'view', 'edit', 'duplicate', 'submit', 'reset', 'custom', 'link'));
