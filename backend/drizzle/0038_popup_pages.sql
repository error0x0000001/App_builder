-- Popup pages: a button that opens a drawer / dialog / page gets its own page (tabs, rows, blocks) that receives the clicked record.
-- A popup is an app route of type 'popup' (hidden from the menu, owned by the button).
ALTER TABLE "app_routes" DROP CONSTRAINT "app_routes_type_chk";--> statement-breakpoint
ALTER TABLE "app_routes" ADD CONSTRAINT "app_routes_type_chk" CHECK ("type" IN ('group', 'page', 'link', 'popup'));--> statement-breakpoint
ALTER TABLE "block_actions" ADD COLUMN "popup_route_id" uuid REFERENCES "app_routes"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX "block_actions_popup_idx" ON "block_actions" ("popup_route_id") WHERE "popup_route_id" IS NOT NULL;
