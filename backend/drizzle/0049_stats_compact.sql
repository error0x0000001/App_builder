-- A compact look for stat cards: one slim row of small number tiles (the "quick stats" of a details page).
ALTER TABLE "block_stats_settings" DROP CONSTRAINT "block_stats_opts_chk";--> statement-breakpoint
ALTER TABLE "block_stats_settings" ADD CONSTRAINT "block_stats_opts_chk" CHECK ("measure_fn" IN ('count', 'sum', 'avg', 'min', 'max') AND "style" IN ('tinted', 'plain', 'icon', 'compact') AND "card_limit" BETWEEN 1 AND 12 AND "columns" BETWEEN 1 AND 6);
