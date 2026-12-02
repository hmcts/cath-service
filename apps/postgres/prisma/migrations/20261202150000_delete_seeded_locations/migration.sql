-- One-time clear-down of the locations the old seed wrote, whose IDs mean different courts in
-- OG CaTH. Locations now come only from the OG reference data CSV, uploaded after this runs.
-- Being a migration, it runs once per database, so a CSV loaded afterwards is never cleared.

-- artefact.location_id and subscription.search_value are strings with no foreign key, so remove
-- the publications and location subscriptions first or they would attach to the OG court that
-- later takes the same ID. artefact_search and notification_audit_log cascade.
DELETE FROM "artefact"
WHERE "location_id" IN (SELECT "location_id"::text FROM "location");

DELETE FROM "subscription"
WHERE "search_type" = 'LOCATION_ID'
  AND "search_value" IN (SELECT "location_id"::text FROM "location");

-- Cascades to location_reference, location_region, location_sub_jurisdiction and location_metadata.
DELETE FROM "location";
