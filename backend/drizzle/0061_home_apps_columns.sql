-- The clean launcher grid can be up to six tiles wide.
ALTER TABLE "block_home_apps_settings" DROP CONSTRAINT "block_home_apps_cols_chk";--> statement-breakpoint
ALTER TABLE "block_home_apps_settings" ADD CONSTRAINT "block_home_apps_cols_chk" CHECK ("columns" BETWEEN 1 AND 6);
