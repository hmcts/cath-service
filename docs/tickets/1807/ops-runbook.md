# #1807 PR A: ops runbook (AAT, DEMO, PERFTEST)

Run once per environment after PR A is deployed. Before PR A, the deploy seed wrote 27 locations
(IDs 1-27) whose IDs mean different courts in OG CaTH. After PR A, the seed never writes locations,
and each environment gets OG's locations from a CSV converted from its OG export. No CSV is committed;
they are shared within the team.

| Environment | CSV to upload | Converted from | Rows |
|---|---|---|---|
| AAT | `reference-data-aat.csv` | OG STG | 290 |
| DEMO | `reference-data-demo.csv` | OG DEMO | 365 |
| PERFTEST | `reference-data-perftest.csv` | OG TEST | 364 |

Produce each one from the OG export with the converter, outside the repo:

```sh
yarn tsx libs/location/reference-data/convert-og-reference-data.ts <og-export.csv> <output.csv> <report.md>
```

The service is not live, so nothing on IDs 1-27 needs remapping. It is deleted (decision 11: targeted
SQL, no database reset).

## 1. Deploy PR A

Wait for the postgres deploy pod to finish `start.sh`: migrations, then the generated seed SQL. This
deploy doesn't change any locations. The SJP caution insert does nothing for now if location 9 has
already been deleted, and does nothing either if location 9 already has a metadata row.

## 2. Check what is on IDs 1-27 (read-only)

```sql
SELECT
  (SELECT count(*) FROM location WHERE location_id BETWEEN 1 AND 27)                     AS seeded_locations,
  (SELECT count(*) FROM artefact WHERE location_id IN (SELECT generate_series(1, 27)::text)) AS artefacts,
  (SELECT count(*) FROM subscription WHERE search_type = 'LOCATION_ID'
                                       AND search_value IN (SELECT generate_series(1, 27)::text)) AS location_subscriptions,
  (SELECT count(*) FROM location WHERE location_id NOT BETWEEN 1 AND 27)                  AS other_locations;
```

`other_locations` should only be test locations: E2E fixtures (9001-9010, prefixed names), E2E CSV
upload locations (80000-89999) and generated test locations (90000-99999). The committed CSVs use IDs
up to 9999 (AAT) and none in 9001-9010, so nothing clashes. A future CSV (e.g. PROD) must be checked
against these test ranges too.

`artefact.location_id` and `subscription.search_value` are strings, so they are compared as text.
Casting them to `int` would fail on a value like `99999999999` or a non-numeric value.

## 3. Clear the old seeded data

```sql
BEGIN;

-- artefact.location_id is a string with no foreign key. artefact_search cascades and
-- ingestion_log.artefact_id is set to NULL.
DELETE FROM artefact
WHERE location_id IN (SELECT generate_series(1, 27)::text);

-- Location subscriptions are keyed by search_value. notification_audit_log cascades.
DELETE FROM subscription
WHERE search_type = 'LOCATION_ID'
  AND search_value IN (SELECT generate_series(1, 27)::text);

-- Cascades to location_reference (including the fake seedref_* SNL rows), location_region,
-- location_sub_jurisdiction and location_metadata (including the old SJP caution on 9).
DELETE FROM location WHERE location_id BETWEEN 1 AND 27;

-- Aborts the transaction (and so rolls everything back) if anything is left
DO $$
BEGIN
  IF (SELECT count(*) FROM location WHERE location_id BETWEEN 1 AND 27) > 0
     OR (SELECT count(*) FROM location_reference WHERE location_reference_id LIKE 'seedref_%') > 0 THEN
    RAISE EXCEPTION 'Seeded locations or seedref_* references remain; rolling back';
  END IF;
END $$;

COMMIT;
```

Not removed by the SQL: blob storage files (JSON payloads, PDFs, Excel) for the deleted artefacts, and
`third_party_push_log` rows that name them. Neither affects the service, because nothing reads them
once the artefact is gone. Remove the blobs separately if storage hygiene matters.

## 4. Upload the CSV

1. Sign in as a system admin and go to System Admin > Reference data upload.
2. Upload the environment's CSV from the table above.
3. On the summary page, check the row count and confirm.

If validation reports that a location name "already exists in the database with a different
location ID", step 3 didn't run, or another location holds that name. Fix that and upload again.
Re-uploading the same CSV is idempotent (it upserts by location ID).

The upload transaction has a 120 second timeout. Locally, a 290-row load takes about 1-2 seconds.

## 5. Add the SJP caution message on location 9

The deploy seed inserts it only when location 9 exists, so redeploy the postgres app (it reruns
`start.sh`), or insert it directly with the same values as `locationMetadata` in
`libs/location/src/location-data.ts`:

```sql
INSERT INTO location_metadata (location_metadata_id, location_id, caution_message, welsh_caution_message, created_at, updated_at)
SELECT 'seedmeta_9', 9, '<cautionMessage from location-data.ts>', '<welshCautionMessage from location-data.ts>', NOW(), NOW()
FROM location WHERE location_id = 9
ON CONFLICT (location_id) DO NOTHING;
```

Then check:

```sql
SELECT count(*) FROM location;                                     -- 290 / 365 / 364
SELECT count(*) FROM location_reference WHERE location_reference_id LIKE 'seedref_%';  -- 0
SELECT location_id, left(caution_message, 40) FROM location_metadata WHERE location_id = 9;
SELECT location_id, name FROM location WHERE location_id IN (2, 3, 9, 21, 23, 24) ORDER BY 1;
-- 2 Reading County Court and Family Court, 3 Oxford Combined Court Centre, 9 Single Justice Procedure,
-- 21 Leeds Magistrates Court and Family Court, 23 Alloa Sheriff Court, 24 Belfast Laganside Court
```

Then open `/summary-of-publications?locationId=9` and check that the SJP caution message shows.

## Local development

`yarn dev` no longer creates any locations. Load the team's shared CSV once (for example the AAT one):

```sh
yarn db:seed:locations <path-to-csv>
```

Existing local databases still hold the old 27 locations, so that load stops with name-clash errors
and a reset hint. To fix it:

```sh
yarn db:drop && yarn db:migrate && yarn db:seed && yarn db:seed:locations <path-to-csv>
```
