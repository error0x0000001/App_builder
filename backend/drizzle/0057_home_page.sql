-- The home dashboard is an ordinary Studio page owned by a hidden "system" app (one per organisation), so the owner can design it like any other page.
-- `look` is the ready-made skin the owner picked (portfolio | invoices | eco). Home blocks are real kinds with real typed settings tables, like every other block.
ALTER TABLE "apps" ADD COLUMN "system" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "look" text DEFAULT 'portfolio' NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_system_chk" CHECK ("system" IS NULL OR "system" IN ('home'));--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_look_chk" CHECK ("look" IN ('portfolio', 'invoices', 'eco'));--> statement-breakpoint
CREATE UNIQUE INDEX "apps_system_uq" ON "apps" ("tenant_id", "system") WHERE "system" IS NOT NULL;--> statement-breakpoint

CREATE TABLE "block_home_hero_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "eyebrow" text DEFAULT 'organisation' NOT NULL,
  "title" text DEFAULT 'Welcome back, {firstName}' NOT NULL,
  "subtitle" text DEFAULT '' NOT NULL,
  "art" text DEFAULT 'dome' NOT NULL,
  "show_stats" boolean DEFAULT true NOT NULL,
  "show_search" boolean DEFAULT true NOT NULL,
  "show_new_app" boolean DEFAULT true NOT NULL,
  CONSTRAINT "block_home_hero_eyebrow_chk" CHECK ("eyebrow" IN ('organisation', 'none')),
  CONSTRAINT "block_home_hero_art_chk" CHECK ("art" IN ('dome', 'tiles', 'none')),
  CONSTRAINT "block_home_hero_title_chk" CHECK (length("title") <= 120 AND length("subtitle") <= 300)
);--> statement-breakpoint
CREATE TABLE "block_home_apps_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "source" text DEFAULT 'apps' NOT NULL,
  "style" text DEFAULT 'tiles' NOT NULL,
  "columns" integer DEFAULT 2 NOT NULL,
  CONSTRAINT "block_home_apps_source_chk" CHECK ("source" IN ('apps', 'tools', 'both')),
  CONSTRAINT "block_home_apps_style_chk" CHECK ("style" IN ('tiles', 'compact', 'pills')),
  CONSTRAINT "block_home_apps_cols_chk" CHECK ("columns" BETWEEN 1 AND 4)
);--> statement-breakpoint
CREATE TABLE "block_home_recent_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "max_items" integer DEFAULT 6 NOT NULL,
  CONSTRAINT "block_home_recent_max_chk" CHECK ("max_items" BETWEEN 1 AND 12)
);--> statement-breakpoint
CREATE TABLE "block_home_stats_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "style" text DEFAULT 'cards' NOT NULL,
  CONSTRAINT "block_home_stats_style_chk" CHECK ("style" IN ('cards', 'metrics', 'capsules'))
);
