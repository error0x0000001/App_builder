-- Record page blocks: a header (cover, tile, title, status, key facts), an activity timeline, and a card style for details.
ALTER TABLE "ui_blocks" DROP CONSTRAINT "ui_blocks_kind_chk";--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD CONSTRAINT "ui_blocks_kind_chk" CHECK ("kind" IN ('table', 'form', 'details', 'list', 'chart', 'stats', 'kanban', 'calendar', 'markdown', 'iframe', 'filter', 'record_header', 'timeline'));--> statement-breakpoint
ALTER TABLE "block_details_settings" ADD COLUMN "style" text DEFAULT 'cards' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_details_settings" ADD CONSTRAINT "block_details_style_chk" CHECK ("style" IN ('cards', 'plain'));--> statement-breakpoint
CREATE TABLE "block_header_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "title_field" text,
  "subtitle_field" text,
  "status_field" text,
  "show_cover" boolean DEFAULT true NOT NULL
);--> statement-breakpoint
CREATE TABLE "block_timeline_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "max_items" integer DEFAULT 8 NOT NULL,
  CONSTRAINT "block_timeline_max_chk" CHECK ("max_items" BETWEEN 3 AND 30)
);
