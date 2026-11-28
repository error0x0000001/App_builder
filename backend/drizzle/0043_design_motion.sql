-- Motion on website elements (entrance, hover, loop, parallax) and reusable components saved from a design.
ALTER TABLE "design_elements" ADD COLUMN "motion" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE TABLE "design_components" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "design_projects"("id") ON DELETE CASCADE,
  "name" varchar(80) NOT NULL,
  "tree" jsonb NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX "design_components_project_idx" ON "design_components" ("project_id", "created_at");
