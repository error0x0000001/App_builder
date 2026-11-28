-- Uploaded images, videos and fonts for a design, plus the element properties that use them (video, sticky, mobile menu, fit) and 'screen' sizing.
CREATE TABLE "design_assets" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "design_projects"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "name" varchar(160) NOT NULL,
  "mime" varchar(80) NOT NULL,
  "ext" varchar(8) NOT NULL,
  "size" bigint NOT NULL,
  "checksum" varchar(64) NOT NULL,
  "storage_key" text NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "design_assets_kind_chk" CHECK ("kind" IN ('image', 'video', 'font'))
);--> statement-breakpoint
CREATE INDEX "design_assets_project_idx" ON "design_assets" ("project_id", "created_at" DESC);--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "sticky" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "menu" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "poster" text;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "autoplay" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "fit" text DEFAULT 'cover' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" DROP CONSTRAINT "design_elements_kind_chk";--> statement-breakpoint
ALTER TABLE "design_elements" ADD CONSTRAINT "design_elements_kind_chk" CHECK ("kind" IN ('frame', 'rect', 'ellipse', 'text', 'line', 'image', 'button', 'video'));--> statement-breakpoint
ALTER TABLE "design_elements" DROP CONSTRAINT "design_elements_site_chk";--> statement-breakpoint
ALTER TABLE "design_elements" ADD CONSTRAINT "design_elements_site_chk" CHECK ("width_mode" IN ('fixed', 'fill', 'hug') AND "height_mode" IN ('fixed', 'fill', 'hug', 'screen') AND "columns" BETWEEN 1 AND 12 AND "tag" ~ '^[a-z0-9]{1,10}$' AND "fit" IN ('cover', 'contain'));
--> statement-breakpoint
ALTER TABLE "design_elements" DROP CONSTRAINT "design_elements_font_chk";--> statement-breakpoint
ALTER TABLE "design_elements" ADD CONSTRAINT "design_elements_font_chk" CHECK ("font_family" IN ('sans', 'serif', 'mono', 'display') OR "font_family" ~ '^asset:[0-9a-f-]{36}$');
