-- Home: a clean "grid" tile look for apps (the new default), and no "search everything" button (global search already exists on ⌘K).
ALTER TABLE "block_home_apps_settings" DROP CONSTRAINT "block_home_apps_style_chk";--> statement-breakpoint
ALTER TABLE "block_home_apps_settings" ADD CONSTRAINT "block_home_apps_style_chk" CHECK ("style" IN ('grid', 'tiles', 'compact', 'pills'));--> statement-breakpoint
ALTER TABLE "block_home_apps_settings" ALTER COLUMN "style" SET DEFAULT 'grid';--> statement-breakpoint
ALTER TABLE "block_home_apps_settings" ALTER COLUMN "columns" SET DEFAULT 3;--> statement-breakpoint
ALTER TABLE "block_home_hero_settings" DROP COLUMN "show_search";
