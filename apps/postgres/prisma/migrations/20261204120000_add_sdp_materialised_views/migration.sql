-- Read-only snapshots for the Secure Data Platform. Prisma ignores materialised views, so they are not in the schema.
-- A later migration that drops or retypes a column these views read, or drops a table they read, must DROP the affected
-- views first and recreate them after. They read artefact, artefact_archive, list_types, location, location_region,
-- region, location_sub_jurisdiction, sub_jurisdiction, jurisdiction, "user", third_party_user and subscription.
-- apps/postgres/start.sh re-grants SDP access on every start. The refresh-views cron (#1273) refreshes them.
-- Columns and names match pip's SDP views (pip-data-management V1.19, V1.7; pip-account-management V1.5, V1.10) so SDP
-- can reuse its pipelines. Like pip V1.19, archived artefacts have an empty source_artefact_id and there is no is_flat_file.
-- Third-party users live in their own table in CaTH, so the user view adds them the way pip's pi_user holds them:
-- provenance THIRD_PARTY, named by provenance_user_id.
CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_artefact" AS
SELECT a."artefact_id", a."display_from", a."display_to", a."language", a."provenance", a."sensitivity",
       a."source_artefact_id", a."type", a."content_date", a."location_id", lt."name" AS "list_type",
       a."superseded_count", a."last_received_date", false AS "is_archived"
FROM "artefact" a
JOIN "list_types" lt ON lt."id" = a."list_type_id"
UNION ALL
SELECT aa."artefact_id", aa."display_from", aa."display_to", aa."language", aa."provenance", aa."sensitivity",
       '' AS "source_artefact_id", aa."type", aa."content_date", aa."location_id", aa."list_type_name" AS "list_type",
       aa."superseded_count", aa."last_received_date", true AS "is_archived"
FROM "artefact_archive" aa;

-- Welsh arrays are ordered by the English name, so each position lines up with the English array.
CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_location" AS
SELECT l."location_id",
       l."name",
       COALESCE(reg."region", '{}') AS "region",
       l."location_type",
       COALESCE(jur."jurisdiction", '{}') AS "jurisdiction",
       l."welsh_name",
       COALESCE(jur."welsh_jurisdiction", '{}') AS "welsh_jurisdiction",
       COALESCE(reg."welsh_region", '{}') AS "welsh_region"
FROM "location" l
LEFT JOIN LATERAL (
  SELECT array_agg(r."name"::text ORDER BY r."name") AS "region",
         array_agg(r."welsh_name"::text ORDER BY r."name") AS "welsh_region"
  FROM "location_region" lr
  JOIN "region" r ON r."region_id" = lr."region_id"
  WHERE lr."location_id" = l."location_id"
) reg ON true
LEFT JOIN LATERAL (
  SELECT array_agg(j."name"::text ORDER BY j."name") AS "jurisdiction",
         array_agg(j."welsh_name"::text ORDER BY j."name") AS "welsh_jurisdiction"
  FROM "jurisdiction" j
  WHERE j."jurisdiction_id" IN (
    SELECT sj."jurisdiction_id"
    FROM "location_sub_jurisdiction" lsj
    JOIN "sub_jurisdiction" sj ON sj."sub_jurisdiction_id" = lsj."sub_jurisdiction_id"
    WHERE lsj."location_id" = l."location_id"
  )
) jur ON true;

CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_pi_user" AS
SELECT "user_id", "user_provenance_id" AS "provenance_user_id", "user_provenance", "role" AS "roles", "created_date"
FROM "user"
UNION ALL
SELECT "id", "name", 'THIRD_PARTY', 'GENERAL_THIRD_PARTY', "created_at"
FROM "third_party_user";

CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_subscription" AS
SELECT s."subscription_id" AS "id", s."user_id", s."search_type", l."name" AS "search_value",
       s."date_added" AS "created_date"
FROM "subscription" s
LEFT JOIN "location" l ON s."search_type" = 'LOCATION_ID' AND l."location_id"::text = s."search_value";
