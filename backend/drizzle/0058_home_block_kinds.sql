-- The home dashboard's block kinds join the list of kinds a block may have.
ALTER TABLE "ui_blocks" DROP CONSTRAINT "ui_blocks_kind_chk";--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD CONSTRAINT "ui_blocks_kind_chk" CHECK ("kind" IN ('table', 'form', 'details', 'list', 'chart', 'stats', 'kanban', 'calendar', 'markdown', 'iframe', 'filter', 'record_header', 'timeline', 'buttons', 'path', 'smart_buttons', 'home_hero', 'home_apps', 'home_recent', 'home_stats'));
