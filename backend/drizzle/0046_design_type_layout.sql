-- Editorial layout and type: a full-screen menu with a Menu / Close word, content revealed on hover, text set on a ring or vertically, offsets and per-element alignment inside a flow, text case.
ALTER TABLE "design_elements" ADD COLUMN "menu_style" text DEFAULT 'dropdown' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "menu_label" text;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "menu_always" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "hover_reveal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "ring" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "vertical" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "shift_x" double precision;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "self_align" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "text_case" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD CONSTRAINT "design_elements_editorial_chk" CHECK ("menu_style" IN ('dropdown', 'fullscreen') AND "self_align" IN ('auto', 'start', 'center', 'end') AND "text_case" IN ('none', 'upper', 'lower', 'capitalize') AND ("shift_x" IS NULL OR "shift_x" BETWEEN -100 AND 100) AND ("menu_label" IS NULL OR length("menu_label") <= 16));
