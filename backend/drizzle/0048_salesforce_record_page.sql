-- Salesforce-style record pages: a compact "highlights" header look, a stage Path block, and a sectioned details look.
ALTER TABLE "block_header_settings" ADD COLUMN "look" text DEFAULT 'cover' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_header_settings" ADD CONSTRAINT "block_header_look_chk" CHECK ("look" IN ('cover', 'highlights'));--> statement-breakpoint
ALTER TABLE "block_details_settings" DROP CONSTRAINT "block_details_style_chk";--> statement-breakpoint
ALTER TABLE "block_details_settings" ADD CONSTRAINT "block_details_style_chk" CHECK ("style" IN ('cards', 'plain', 'sections'));--> statement-breakpoint
CREATE TABLE "block_path_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "stage_field" text
);--> statement-breakpoint
ALTER TABLE "ui_blocks" DROP CONSTRAINT "ui_blocks_kind_chk";--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD CONSTRAINT "ui_blocks_kind_chk" CHECK ("kind" IN ('table', 'form', 'details', 'list', 'chart', 'stats', 'kanban', 'calendar', 'markdown', 'iframe', 'filter', 'record_header', 'timeline', 'buttons', 'path'));
