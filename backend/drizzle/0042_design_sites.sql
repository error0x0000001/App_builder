-- Websites: responsive, fluid elements; semantic tags and links; page addresses and SEO; and publishing a design as a public site.
ALTER TABLE "design_elements" ADD COLUMN "tag" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "href" text;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "width_mode" text DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "height_mode" text DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "max_width" double precision;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "wrap" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "columns" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "fill2" text;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "angle" double precision DEFAULT 180 NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "bg_src" text;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "hover_fill" text;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "hover_color" text;--> statement-breakpoint
-- the tablet and mobile differences, validated by the same schema as the element itself (only the properties that may differ per breakpoint)
ALTER TABLE "design_elements" ADD COLUMN "responsive" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" DROP CONSTRAINT "design_elements_layout_chk";--> statement-breakpoint
ALTER TABLE "design_elements" ADD CONSTRAINT "design_elements_layout_chk" CHECK ("layout" IN ('absolute', 'row', 'column', 'grid'));--> statement-breakpoint
ALTER TABLE "design_elements" ADD CONSTRAINT "design_elements_site_chk" CHECK ("width_mode" IN ('fixed', 'fill', 'hug') AND "height_mode" IN ('fixed', 'fill', 'hug') AND "columns" BETWEEN 1 AND 12 AND "tag" ~ '^[a-z0-9]{1,10}$');--> statement-breakpoint

ALTER TABLE "design_artboards" ADD COLUMN "layout" text DEFAULT 'absolute' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_artboards" ADD COLUMN "height_mode" text DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_artboards" ADD CONSTRAINT "design_artboards_layout_chk" CHECK ("layout" IN ('absolute', 'column') AND "height_mode" IN ('fixed', 'hug'));--> statement-breakpoint

ALTER TABLE "design_pages" ADD COLUMN "slug" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_pages" ADD COLUMN "seo_title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_pages" ADD COLUMN "seo_description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_pages" ADD CONSTRAINT "design_pages_slug_chk" CHECK ("slug" ~ '^([a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?)?$');--> statement-breakpoint
-- one home page ('') and one page per address in a design; existing pages get their own address so nothing collides
UPDATE "design_pages" SET "slug" = '' WHERE "slug" = '';--> statement-breakpoint
CREATE UNIQUE INDEX "design_pages_slug_uq" ON "design_pages" ("project_id", "slug") WHERE "slug" <> '';--> statement-breakpoint

ALTER TABLE "design_projects" ADD COLUMN "site_slug" text;--> statement-breakpoint
ALTER TABLE "design_projects" ADD COLUMN "published_rev" bigint;--> statement-breakpoint
ALTER TABLE "design_projects" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "design_projects" ADD CONSTRAINT "design_projects_site_slug_chk" CHECK ("site_slug" IS NULL OR "site_slug" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$');--> statement-breakpoint
CREATE UNIQUE INDEX "design_projects_site_slug_uq" ON "design_projects" ("site_slug") WHERE "site_slug" IS NOT NULL;--> statement-breakpoint

-- What visitors get: one finished document per page of a published site (replaced as a whole on every publish).
CREATE TABLE "design_publications" (
  "project_id" uuid NOT NULL REFERENCES "design_projects"("id") ON DELETE CASCADE,
  "path" text NOT NULL,
  "title" text NOT NULL,
  "html" text NOT NULL,
  "etag" text NOT NULL,
  PRIMARY KEY ("project_id", "path"),
  CONSTRAINT "design_publications_path_chk" CHECK ("path" ~ '^/([a-z0-9-]+)?$')
);
