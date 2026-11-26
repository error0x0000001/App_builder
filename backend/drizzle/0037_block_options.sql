-- Block options for NocoBase parity: data scope on every data block, per-field form options, richer chart / kanban / calendar / table / iframe
-- settings, a details settings table and the new "stats" (cards) block. Still real typed columns; no JSON bag of settings.
ALTER TABLE "ui_blocks" ADD COLUMN "data_scope" jsonb;--> statement-breakpoint
ALTER TABLE "ui_blocks" DROP CONSTRAINT "ui_blocks_kind_chk";--> statement-breakpoint
ALTER TABLE "ui_blocks" ADD CONSTRAINT "ui_blocks_kind_chk" CHECK ("kind" IN ('table', 'form', 'details', 'list', 'chart', 'stats', 'kanban', 'calendar', 'markdown', 'iframe', 'filter'));--> statement-breakpoint

ALTER TABLE "block_fields" ADD COLUMN "required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "block_fields" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "block_fields" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "block_fields" ADD COLUMN "default_value" text;--> statement-breakpoint

ALTER TABLE "block_table_settings" ADD COLUMN "quick_edit" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "block_table_settings" ADD COLUMN "show_total" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "block_form_settings" ADD COLUMN "after_submit" text DEFAULT 'clear' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_form_settings" ADD CONSTRAINT "block_form_after_chk" CHECK ("after_submit" IN ('keep', 'clear'));--> statement-breakpoint

ALTER TABLE "block_chart_settings" DROP CONSTRAINT "block_chart_type_chk";--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD CONSTRAINT "block_chart_type_chk" CHECK ("chart_type" IN ('bar', 'hbar', 'line', 'area', 'pie', 'donut', 'radar', 'funnel', 'treemap', 'gauge', 'progress', 'kpi', 'spark'));--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD COLUMN "series_field" text;--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD COLUMN "sort_by" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD COLUMN "sort_dir" text DEFAULT 'desc' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD COLUMN "smooth" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD COLUMN "legend_position" text DEFAULT 'bottom' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD COLUMN "goal" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "block_chart_settings" ADD CONSTRAINT "block_chart_sort_chk" CHECK ("sort_by" IN ('none', 'label', 'value') AND "sort_dir" IN ('asc', 'desc') AND "legend_position" IN ('bottom', 'right') AND "goal" BETWEEN 1 AND 1000000000);--> statement-breakpoint

ALTER TABLE "block_kanban_settings" ADD COLUMN "style" text DEFAULT 'classic' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_kanban_settings" ADD COLUMN "quick_create" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "block_kanban_settings" ADD COLUMN "per_column" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "block_kanban_settings" ADD COLUMN "column_width" integer DEFAULT 280 NOT NULL;--> statement-breakpoint
ALTER TABLE "block_kanban_settings" ADD COLUMN "click_to_open" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "block_kanban_settings" ADD CONSTRAINT "block_kanban_opts_chk" CHECK ("style" IN ('classic', 'filled') AND "per_column" BETWEEN 1 AND 100 AND "column_width" BETWEEN 200 AND 480);--> statement-breakpoint

ALTER TABLE "block_calendar_settings" DROP CONSTRAINT "block_calendar_view_chk";--> statement-breakpoint
ALTER TABLE "block_calendar_settings" ADD CONSTRAINT "block_calendar_view_chk" CHECK ("default_view" IN ('month', 'week', 'day'));--> statement-breakpoint
ALTER TABLE "block_calendar_settings" ADD COLUMN "color_field" text;--> statement-breakpoint
ALTER TABLE "block_calendar_settings" ADD COLUMN "week_start" text DEFAULT 'monday' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_calendar_settings" ADD COLUMN "show_weekends" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "block_calendar_settings" ADD CONSTRAINT "block_calendar_week_chk" CHECK ("week_start" IN ('sunday', 'monday'));--> statement-breakpoint

ALTER TABLE "block_iframe_settings" ADD COLUMN "mode" text DEFAULT 'url' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_iframe_settings" ADD COLUMN "html" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "block_iframe_settings" ADD CONSTRAINT "block_iframe_mode_chk" CHECK ("mode" IN ('url', 'html') AND length("html") <= 20000);--> statement-breakpoint

CREATE TABLE "block_details_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "layout" text DEFAULT 'horizontal' NOT NULL,
  "columns" integer DEFAULT 2 NOT NULL,
  "hide_empty" boolean DEFAULT false NOT NULL,
  CONSTRAINT "block_details_opts_chk" CHECK ("layout" IN ('vertical', 'horizontal') AND "columns" BETWEEN 1 AND 3)
);--> statement-breakpoint
CREATE TABLE "block_stats_settings" (
  "block_id" uuid PRIMARY KEY REFERENCES "ui_blocks"("id") ON DELETE CASCADE,
  "measure_fn" text DEFAULT 'count' NOT NULL,
  "measure_field" text,
  "group_field" text,
  "card_limit" integer DEFAULT 4 NOT NULL,
  "columns" integer DEFAULT 4 NOT NULL,
  "style" text DEFAULT 'tinted' NOT NULL,
  "show_trend" boolean DEFAULT true NOT NULL,
  CONSTRAINT "block_stats_opts_chk" CHECK ("measure_fn" IN ('count', 'sum', 'avg', 'min', 'max') AND "style" IN ('tinted', 'plain', 'icon') AND "card_limit" BETWEEN 1 AND 12 AND "columns" BETWEEN 1 AND 6)
);
