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

## 2. Old seeded data is cleared by migration

The migration `20261202150000_delete_seeded_locations` runs once as part of step 1 (`prisma migrate
deploy` in `start.sh`). It deletes every location, plus the artefacts and `LOCATION_ID` subscriptions
on them, and cascades to `location_reference` (including the `seedref_*` SNL rows), `location_region`,
`location_sub_jurisdiction` and `location_metadata`. Prisma records it in `_prisma_migrations`, so it
never runs again and the CSV uploaded below is never cleared.

E2E fixture locations are deleted too; E2E global setup re-seeds them on its next run.

Not removed: blob storage files (JSON payloads, PDFs, Excel) for the deleted artefacts, and
`third_party_push_log` rows that name them. Nothing reads them once the artefact is gone.

Check before uploading:

```sql
SELECT count(*) FROM location;  -- 0
```

## 3. (removed: handled by the migration in step 2)

## 4. Upload the CSV

1. Sign in as a system admin and go to System Admin > Reference data upload.
2. Upload the environment's CSV from the table above.
3. On the summary page, check the row count and confirm.

If validation reports that a location name "already exists in the database with a different
location ID", another location created after the migration holds that name. Fix that and upload again.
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

`yarn dev` runs `db:migrate:dev`, which applies the clean-up migration once and deletes the old 27
locations. The seed no longer creates any. Then load the team's shared CSV once (for example the AAT one):

```sh
yarn db:seed:locations <path-to-csv>
```

No `db:drop` is needed. Later runs of `yarn dev` leave the loaded locations alone.
