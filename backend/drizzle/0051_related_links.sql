-- Smart buttons get a second look: Salesforce's "Related list quick links" (a vertical list of links, each with a count).
ALTER TABLE "block_smart_settings" ADD COLUMN "style" text DEFAULT 'tiles' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_smart_settings" ADD CONSTRAINT "block_smart_style_chk" CHECK ("style" IN ('tiles', 'links'));
