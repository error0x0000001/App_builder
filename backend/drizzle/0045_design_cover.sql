-- An image or video that fills its parent as a background (hero videos, full-bleed pictures behind content).
ALTER TABLE "design_elements" ADD COLUMN "cover" boolean DEFAULT false NOT NULL;
