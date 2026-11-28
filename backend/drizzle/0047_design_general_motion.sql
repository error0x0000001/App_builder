-- Effects become general building blocks instead of one-off switches: interaction rules (trigger + from/to style) in `motion`, a position / inset / z-index
-- group, a toggle state (scope + toggler), text split and curve, and repeated content. The special-purpose columns from 0044–0046 are folded into those.
ALTER TABLE "design_elements" ADD COLUMN "position" text DEFAULT 'flow' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "inset_top" double precision;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "inset_right" double precision;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "inset_bottom" double precision;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "inset_left" double precision;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "z_index" integer;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "split" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "curve" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "toggle_scope" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "toggler" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_elements" ADD COLUMN "repeat" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
-- carry over what the old switches meant
UPDATE "design_elements" SET "position" = 'sticky' WHERE "sticky";--> statement-breakpoint
UPDATE "design_elements" SET "position" = 'absolute', "inset_top" = 0, "inset_right" = 0, "inset_bottom" = 0, "inset_left" = 0, "width_mode" = 'fill', "height_mode" = 'fill' WHERE "cover";--> statement-breakpoint
UPDATE "design_elements" SET "curve" = 360, "split" = 'chars' WHERE "ring";--> statement-breakpoint
UPDATE "design_elements" SET "motion" = '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "design_elements" DROP CONSTRAINT "design_elements_editorial_chk";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "sticky";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "menu";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "menu_style";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "menu_label";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "menu_always";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "hover_reveal";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "ring";--> statement-breakpoint
ALTER TABLE "design_elements" DROP COLUMN "cover";--> statement-breakpoint
ALTER TABLE "design_elements" ADD CONSTRAINT "design_elements_editorial_chk" CHECK ("self_align" IN ('auto', 'start', 'center', 'end') AND "text_case" IN ('none', 'upper', 'lower', 'capitalize') AND ("shift_x" IS NULL OR "shift_x" BETWEEN -100 AND 100) AND "position" IN ('flow', 'sticky', 'absolute', 'fixed') AND "split" IN ('none', 'words', 'chars') AND "curve" BETWEEN 0 AND 360 AND "repeat" BETWEEN 1 AND 4);
