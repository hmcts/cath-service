-- Matches pip, which sets last_updated_date when a subscription is created and never changes it
ALTER TABLE "subscription" ADD COLUMN "last_updated_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Recreated to add the column. start.sh re-grants SDP access on the same pod start, after the migrations
DROP MATERIALIZED VIEW IF EXISTS "sdp_mat_view_subscription";

CREATE MATERIALIZED VIEW "sdp_mat_view_subscription" AS
SELECT s."subscription_id" AS "id", s."user_id", s."search_type", l."name" AS "search_value",
       s."date_added" AS "created_date", s."last_updated_date"
FROM "subscription" s
LEFT JOIN "location" l ON s."search_type" = 'LOCATION_ID' AND l."location_id"::text = s."search_value";
