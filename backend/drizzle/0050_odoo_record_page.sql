-- A second record-page look (Odoo's form: status bar with action buttons, a sheet with smart buttons, chatter to the side on wide screens).
ALTER TABLE "app_routes" ADD COLUMN "record_look" text DEFAULT 'salesforce' NOT NULL;--> statement-breakpoint
ALTER TABLE "app_routes" ADD CONSTRAINT "app_routes_record_look_chk" CHECK ("record_look" IN ('salesforce', 'odoo'));--> statement-breakpoint
ALTER TABLE "block_path_settings" ADD COLUMN "look" text DEFAULT 'chevrons' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_path_settings" ADD CONSTRAINT "block_path_look_chk" CHECK ("look" IN ('chevrons', 'statusbar'));--> statement-breakpoint
ALTER TABLE "block_header_settings" DROP CONSTRAINT "block_header_look_chk";--> statement-breakpoint
ALTER TABLE "block_header_settings" ADD CONSTRAINT "block_header_look_chk" CHECK ("look" IN ('cover', 'highlights', 'sheet'));--> statement-breakpoint
CREATE TABLE "block_smart_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "max_buttons" integer DEFAULT 6 NOT NULL,
  CONSTRAINT "block_smart_max_chk" CHECK ("max_buttons" BETWEEN 1 AND 12)
);--> statement-breakpoint
ALTER TABLE "ui_blocks" DROP CONSTRAINT "ui_blocks_kind_chk";--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD CONSTRAINT "ui_blocks_kind_chk" CHECK ("kind" IN ('table', 'form', 'details', 'list', 'chart', 'stats', 'kanban', 'calendar', 'markdown', 'iframe', 'filter', 'record_header', 'timeline', 'buttons', 'path', 'smart_buttons'));
