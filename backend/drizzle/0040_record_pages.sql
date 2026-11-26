-- Record (details) pages: a fixed frame — a top zone shown above the tabs, the tabs, and an optional right-hand column — about one object.
-- The top zone and the side column are stored as two hidden tabs of the page (kind 'top' / 'side'), so they hold rows, columns and blocks like any tab.
ALTER TABLE "page_tabs" ADD COLUMN "kind" text DEFAULT 'tab' NOT NULL;--> statement-breakpoint
ALTER TABLE "page_tabs" ADD CONSTRAINT "page_tabs_kind_chk" CHECK ("kind" IN ('tab', 'top', 'side'));--> statement-breakpoint
ALTER TABLE "app_routes" ADD COLUMN "record_object_id" uuid REFERENCES "objects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "app_routes" ADD COLUMN "show_side" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Every block can fold; a block can be limited to the records related to the page's record through one of its lookup fields.
ALTER TABLE "ui_blocks" ADD COLUMN "collapsible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD COLUMN "collapsed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD COLUMN "related_field" text;--> statement-breakpoint
ALTER TABLE "ui_blocks" DROP CONSTRAINT "ui_blocks_kind_chk";--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD CONSTRAINT "ui_blocks_kind_chk" CHECK ("kind" IN ('table', 'form', 'details', 'list', 'chart', 'stats', 'kanban', 'calendar', 'markdown', 'iframe', 'filter', 'record_header', 'timeline', 'buttons'));
