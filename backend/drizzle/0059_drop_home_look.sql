-- The home look moved to the app theme (Customize › Theme presets), so the page no longer carries its own.
ALTER TABLE "apps" DROP CONSTRAINT "apps_look_chk";--> statement-breakpoint
ALTER TABLE "apps" DROP COLUMN "look";
