-- The home page is ONE clean layout now (greeting banner, one Apps card, recent pages). The experimental layouts, dome / tiles art and number cards are gone.
-- The home page only ever existed on this branch, so existing ones are dropped (cascades to their routes, tabs and blocks) and rebuilt on the next visit.
DELETE FROM "apps" WHERE "system" = 'home';--> statement-breakpoint
DROP TABLE "block_home_stats_settings";--> statement-breakpoint
ALTER TABLE "ui_blocks" DROP CONSTRAINT "ui_blocks_kind_chk";--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD CONSTRAINT "ui_blocks_kind_chk" CHECK ("kind" IN ('table', 'form', 'details', 'list', 'chart', 'stats', 'kanban', 'calendar', 'markdown', 'iframe', 'filter', 'record_header', 'timeline', 'buttons', 'path', 'smart_buttons', 'home_hero', 'home_apps', 'home_recent'));--> statement-breakpoint
ALTER TABLE "block_home_hero_settings" DROP COLUMN "eyebrow";--> statement-breakpoint
ALTER TABLE "block_home_hero_settings" DROP COLUMN "art";--> statement-breakpoint
ALTER TABLE "block_home_hero_settings" DROP COLUMN "show_stats";--> statement-breakpoint
ALTER TABLE "block_home_hero_settings" DROP COLUMN "show_new_app";--> statement-breakpoint
ALTER TABLE "block_home_hero_settings" ADD COLUMN "show_date" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "block_home_hero_settings" ALTER COLUMN "title" SET DEFAULT 'Hello, {firstName}.';--> statement-breakpoint
ALTER TABLE "block_home_apps_settings" ADD COLUMN "filterable" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "block_home_apps_settings" ALTER COLUMN "source" SET DEFAULT 'both';--> statement-breakpoint
ALTER TABLE "block_home_apps_settings" ALTER COLUMN "columns" SET DEFAULT 6;
