-- Design app: projects of pages of artboards of elements, plus colour tokens. Real tables with typed columns (no JSON documents);
-- every edit is a batch of validated operations that bumps `design_projects.rev`, which is also the cache key and the ETag.
CREATE TABLE "design_projects" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "rev" bigint DEFAULT 0 NOT NULL,
  "element_count" integer DEFAULT 0 NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "archived_at" timestamp with time zone,
  CONSTRAINT "design_projects_title_chk" CHECK (length("title") BETWEEN 1 AND 80)
);--> statement-breakpoint
CREATE INDEX "design_projects_list_idx" ON "design_projects" ("tenant_id", "workspace_id", "archived_at", "updated_at" DESC);--> statement-breakpoint

CREATE TABLE "design_pages" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "design_projects"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
CREATE INDEX "design_pages_project_idx" ON "design_pages" ("project_id", "sort_order", "id");--> statement-breakpoint

CREATE TABLE "design_artboards" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "design_projects"("id") ON DELETE CASCADE,
  "page_id" uuid NOT NULL REFERENCES "design_pages"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "x" double precision DEFAULT 0 NOT NULL,
  "y" double precision DEFAULT 0 NOT NULL,
  "w" double precision DEFAULT 1280 NOT NULL,
  "h" double precision DEFAULT 800 NOT NULL,
  "fill" text DEFAULT 'token:surface' NOT NULL,
  "radius" double precision DEFAULT 0 NOT NULL,
  "expand" text DEFAULT 'fixed' NOT NULL,
  "hidden" boolean DEFAULT false NOT NULL,
  "locked" boolean DEFAULT false NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "design_artboards_size_chk" CHECK ("w" BETWEEN 40 AND 20000 AND "h" BETWEEN 40 AND 20000),
  CONSTRAINT "design_artboards_expand_chk" CHECK ("expand" IN ('fixed', 'fill'))
);--> statement-breakpoint
CREATE INDEX "design_artboards_project_idx" ON "design_artboards" ("project_id", "page_id", "sort_order", "id");--> statement-breakpoint

CREATE TABLE "design_elements" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "design_projects"("id") ON DELETE CASCADE,
  "artboard_id" uuid NOT NULL REFERENCES "design_artboards"("id") ON DELETE CASCADE,
  "parent_id" uuid REFERENCES "design_elements"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "x" double precision DEFAULT 0 NOT NULL,
  "y" double precision DEFAULT 0 NOT NULL,
  "w" double precision DEFAULT 100 NOT NULL,
  "h" double precision DEFAULT 100 NOT NULL,
  "rotation" double precision DEFAULT 0 NOT NULL,
  "opacity" double precision DEFAULT 1 NOT NULL,
  "hidden" boolean DEFAULT false NOT NULL,
  "locked" boolean DEFAULT false NOT NULL,
  "fill" text,
  "stroke" text,
  "stroke_width" double precision DEFAULT 0 NOT NULL,
  "radius" double precision DEFAULT 0 NOT NULL,
  "shadow" text DEFAULT 'none' NOT NULL,
  "clip" boolean DEFAULT false NOT NULL,
  "text" text DEFAULT '' NOT NULL,
  "font_size" double precision DEFAULT 16 NOT NULL,
  "font_weight" integer DEFAULT 400 NOT NULL,
  "font_family" text DEFAULT 'sans' NOT NULL,
  "line_height" double precision DEFAULT 1.3 NOT NULL,
  "letter_spacing" double precision DEFAULT 0 NOT NULL,
  "text_align" text DEFAULT 'left' NOT NULL,
  "color" text DEFAULT 'token:ink' NOT NULL,
  "layout" text DEFAULT 'absolute' NOT NULL,
  "gap" double precision DEFAULT 0 NOT NULL,
  "padding" double precision DEFAULT 0 NOT NULL,
  "align_items" text DEFAULT 'start' NOT NULL,
  "justify" text DEFAULT 'start' NOT NULL,
  "src" text,
  "alt" text DEFAULT '' NOT NULL,
  "link_to" uuid REFERENCES "design_artboards"("id") ON DELETE SET NULL,
  CONSTRAINT "design_elements_kind_chk" CHECK ("kind" IN ('frame', 'rect', 'ellipse', 'text', 'line', 'image', 'button')),
  CONSTRAINT "design_elements_shadow_chk" CHECK ("shadow" IN ('none', 'sm', 'md', 'lg')),
  CONSTRAINT "design_elements_layout_chk" CHECK ("layout" IN ('absolute', 'row', 'column')),
  CONSTRAINT "design_elements_align_chk" CHECK ("align_items" IN ('start', 'center', 'end', 'stretch') AND "justify" IN ('start', 'center', 'end', 'between') AND "text_align" IN ('left', 'center', 'right')),
  CONSTRAINT "design_elements_font_chk" CHECK ("font_family" IN ('sans', 'serif', 'mono', 'display')),
  CONSTRAINT "design_elements_opacity_chk" CHECK ("opacity" BETWEEN 0 AND 1),
  CONSTRAINT "design_elements_text_chk" CHECK (length("text") <= 4000)
);--> statement-breakpoint
CREATE INDEX "design_elements_project_idx" ON "design_elements" ("project_id", "artboard_id", "parent_id", "sort_order", "id");--> statement-breakpoint
CREATE INDEX "design_elements_link_idx" ON "design_elements" ("link_to") WHERE "link_to" IS NOT NULL;--> statement-breakpoint

CREATE TABLE "design_tokens" (
  "project_id" uuid NOT NULL REFERENCES "design_projects"("id") ON DELETE CASCADE,
  "key" text NOT NULL,
  "label" text NOT NULL,
  "value" text NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  PRIMARY KEY ("project_id", "key"),
  CONSTRAINT "design_tokens_value_chk" CHECK ("value" ~ '^#[0-9a-fA-F]{6}$')
);
