# Technical Plan: #1839 System Admin: Migration > Locations

TEMPLATE SOURCE: write fresh

OG pip-frontend has no location migration screen, so there is nothing to port. This is a new System Admin page built from GOV.UK Design System components.

## 1. Technical Approach

### Strategy

This is a standalone PR to `master`. It does not depend on or reference the migration framework on `feat/1483-migration-users` / `feat/1484-migration-publications`. It builds only what this tile needs:

1. A **client function** in `@hmcts/pip-api-client` that fetches OG data-management's location export, `GET /locations/download/csv`, using the same client-credentials token flow as the existing connection check plus an `x-requester-id` header for an OG system admin.
2. A **new library `@hmcts/location-migration`** that holds the business logic: parse the OG payload, normalise it with the existing OG converter rules, match it to AI locations, build a plan, write the Excel comparison, apply the plan in one transaction, and keep the run history.
3. **Three System Admin pages** in `apps/web/src/pages/(system-admin)/`, plus a download route and a new tile on the existing Migration page.
4. **Location seeding stops** in both seed paths. Regions, jurisdictions, sub-jurisdictions and list types are still seeded.

### Architecture decisions

| Decision | Choice | Why |
|---|---|---|
| How a run executes | **A synchronous request.** The POST handler runs the whole thing and then redirects (Post/Redirect/Get). | OG has a few hundred locations. The work is one HTTP fetch (30 s timeout already built into `sendOutboundRequest`), some in-memory diffing, an Excel file of about 100 KB and a transaction of a few hundred statements. That should take well under 10 s. A background job would need a worker, polling and recovery, and would add nothing here. A run row is still written as `IN_PROGRESS` first, so a crash leaves a trace. |
| Where the logic lives | New lib `libs/location-migration`, not `libs/location` | `apps/postgres/prisma/generate-seed-sql.ts` imports `@hmcts/location/location-data` into a cut-down deploy image without exceljs. Adding pip-api-client and exceljs dependencies to `@hmcts/location` would put that image at risk. |
| Where the Excel file is stored | A `bytea` column (`excel_file`) on the run row | It is about 100 KB per run and is only downloaded by System Admins. Blob storage would mean a new container, credentials and a way to clean it up. The run history query must not select this column. |
| How the location write is reused | Move the body of `upsertLocations` (`libs/system-admin-pages/src/reference-data-upload/repository/upload-repository.ts`) into `@hmcts/location` as `writeLocation(tx, data)`. Both the upload and the migration call it. | `upsertLocations` opens its own `prisma.$transaction`, so it cannot be used inside the migration's transaction. Putting the shared function in `@hmcts/location` keeps dependencies pointing one way: `system-admin-pages → location ← location-migration`. |
| How the OG converter rules are reused | Move the pure rules out of `libs/location/reference-data/og-reference-data-converter.ts` into `libs/location/src/og-reference-data/og-location-rules.ts` and export them. The CSV converter and the migration's CSV parser and normaliser both call them. | `reference-data/` is outside `rootDir: src`, so its code cannot currently be imported by other packages. The CLI behaviour stays the same, and its existing tests still pass. |
| Audit log | The controller calls `logAction` directly with its own details and sets `req.auditMetadata = { shouldLog: false }`. This is the pattern in `third-party-subscribers/[id]/status`. | The generic middleware adds "Status: Completed successfully" to any explicit redirect, which would be wrong for a failed run. |
| Concurrent runs | A partial unique index allows only one `IN_PROGRESS` row. A run left `IN_PROGRESS` for more than 15 minutes is marked `FAILED` (`interrupted`) before a new run starts. | No locks are held between requests, and a pod crash cannot block runs forever. |
| Confirmation integrity | A dry run stores a `plan_hash` (SHA-256 of the canonical write set). Start migration rebuilds the plan inside the transaction and stops if the hash differs. | What the admin confirmed is exactly what gets written. If OG or AI changed in between, the admin is told to do a new dry run. |
| Source of OG locations | `GET /locations/download/csv`, not `GET /locations` | `LocationController.getLocationList()` is annotated `@JsonView(LocationViews.BaseView.class)` and `Location.locationReferenceList` is `@JsonView(LocationViews.ReferenceView.class)`, so `GET /locations` never returns references: a migration from it would empty `location_reference`. The CSV export (`LocationService.downloadLocations()`, written by OpenCSV from `LocationCsv`) has one row per location reference and carries them all. It is the same format `libs/location/reference-data/og-reference-data-converter.ts` already reads. |
| OG requester | New env var `PIP_REQUESTER_ID`: the UUID of an OG SYSTEM_ADMIN user, set per environment | `AuthorisationService.userCanGetLocationCsv` requires `x-requester-id` to be an OG system admin as well as the admin OAuth role. If the value is missing or not a UUID, the fetch is `not-configured`. It is never logged. |
| OG base URL | New env var `PIP_DATA_MANAGEMENT_URL` (for example `https://pip-data-management.staging.platform.hmcts.net`). The token scope is resolved through the existing `getPipApiScope(host)`. | No data-management URL is configured today. The connection check takes the URL from the admin. Checking the host with `getPipApiScope` also stops a token being sent anywhere except `pip-data-management.<env>.platform.hmcts.net`. |

### Seeding decision: stop seeding locations entirely, keep the taxonomy

- **Stop seeding** `location`, `location_region`, `location_sub_jurisdiction`, `location_reference` and `location_metadata` in both paths. Also remove the location `generateRealignSql(...)` call from `generate-seed-sql.ts`. That call renames any `location` row whose name matches a seed name, so it would overwrite migrated OG names on the next deploy.
- **Keep seeding** `region`, `jurisdiction`, `sub_jurisdiction`, `list_types` and `list_types_sub_jurisdictions`. These are the reference taxonomy. The migration maps OG's region and jurisdiction type *names* onto these rows and never creates them. `list_types_sub_jurisdictions` also points at sub-jurisdiction IDs, so they must stay stable and seeded.
- **Why stop entirely rather than "stop once a migration has completed":** a conditional deploy seed would make the generated SQL depend on database state, which means a `DO $$ ... IF EXISTS` block and tests for both branches. Since OG is the source of locations from now on, seed locations have no value in a deployed environment. Locally, developers load courts with System Admin > Reference data upload, and E2E already creates its own (see below).
- `locationData.locations` stays in `libs/location/src/location-data.ts`. `apps/ui-baseline` (`cath/run.ts`, `cath/journeys/steps.ts`, `pip/seed.ts`, `pip/journeys/steps.ts`, `fixtures/generate.ts`) uses it as fixture court definitions, not as seeded rows. A header comment will say that the array is fixture data and is not seeded.

### E2E impact (checked)

- `e2e-tests/global-setup.ts` → `seedAllReferenceData()` (`utils/seed-reference-data.ts`) uses only `locationData.jurisdictions`, `subJurisdictions` and `regions`. **No change needed.**
- `e2e-tests/utils/seed-location-data.ts` creates its own courts (IDs 9001–9010 with an `E2E_<ts>_` prefix) from `fixtures/test-reference-data.csv` through test-support. `verify-seed-data.ts` checks only those IDs. **No change needed.**
- Specs create their own courts with `createUniqueTestLocation` / `createTestLocation` (search, courts-tribunals-list, sjp-press-list, email-subscriptions, smoke). Only two specs mention seeded courts:
  - `verified-user/account-home.spec.ts` checks that the href `/summary-of-publications?locationId=9` is present. It asserts the URL only, not a page that needs location 9. No change.
  - `admin/manual-upload.spec.ts` has `"Oxford Combined Court Centre"` as text inside the JSON payload, not as a location lookup. No change.
- **What changes in the product:** `apps/web/src/pages/(verified)/account-home/index.njk` and `(public)/view-option/index.ts` hardcode `locationId=9` (SJP). In a freshly created environment, location 9 no longer exists until the migration has run. In OG, location 9 owns `COMMON_PLATFORM::0` (`REFERENCE_OWNER`), which is consistent with 9 being SJP in OG. See Clarifications.
- `.github/workflows/nightly.yml` applies the generated seed SQL. It keeps working, but without locations.

### Every table that holds a location ID (from the schema directory)

| Table.column | Type | FK to `location` | Handled by |
|---|---|---|---|
| `location_region.location_id` | Int | yes, `ON DELETE CASCADE ON UPDATE CASCADE` | Follows the PK change; replaced by `writeLocation` |
| `location_sub_jurisdiction.location_id` | Int | yes, CASCADE / CASCADE | Same as above |
| `location_reference.location_id` | Int | yes, CASCADE / CASCADE | Same as above |
| `location_metadata.location_id` | Int, unique | yes, CASCADE / CASCADE | Follows the PK change automatically. Removed with its location. |
| `artefact.location_id` | **String**, no FK | no | Explicit two-phase remap |
| `artefact_archive.location_id` | **String**, no FK | no | Explicit two-phase remap |
| `subscription.search_value` where `search_type = 'LOCATION_ID'` | **String**, no FK (dropped in `20260119151000`) | no | Explicit two-phase remap |
| `ingestion_log.court_id` | String | no | **Not remapped.** It is the raw inbound `x-court-id` header (a provenance court ID), kept as a historical log. |
| `audit_log.details` | Text | no | **Not remapped.** Historical. |

No other schema file (`list-search-config`, `notification`, `third-party-*`, `user-archive`, `MediaApplication`, `SubscriptionListType`) holds a location ID. Artefacts with `location_id = 'NoMatch<courtId>'` (`buildNoMatchLocationId`) hold provenance IDs, not location IDs, and are left alone.

## 2. Implementation Details

### File structure

```
libs/pip-api-client/src/
├── og-locations-client.ts            # fetchOgLocationsCsv(): Promise<OgLocationsCsvFetchResult>
├── og-locations-client.test.ts
└── index.ts                          # + export fetchOgLocationsCsv, isOgLocationsFetchConfigured, types

libs/third-party-user/src/
├── outbound-request.ts               # + readTextBody(response, maxBytes): bounded, streamed, UTF-8 only
└── index.ts                          # + export readTextBody

libs/location/src/
├── og-reference-data/
│   ├── og-location-rules.ts          # extracted pure rules (see below)
│   ├── og-location-rules.test.ts
│   ├── og-location-csv.ts            # OG CSV header names, row type, header normaliser, "; " list splitter
│   └── og-location-csv.test.ts
├── repository/
│   ├── location-write.ts             # writeLocation(tx, LocationWrite), moved from upload-repository
│   └── location-write.test.ts
└── index.ts                          # + exports
libs/location/reference-data/og-reference-data-converter.ts   # now imports ../src/og-reference-data/og-location-rules.js

libs/system-admin-pages/src/
├── reference-data-upload/repository/upload-repository.ts     # resolves names → IDs, calls writeLocation in its own tx
└── audit-log/logger.ts               # + LOCATION_MIGRATION, LOCATION_MIGRATION_DRY_RUN

libs/location-migration/              # NEW @hmcts/location-migration
├── package.json                      # deps: @hmcts/location, @hmcts/pip-api-client, @hmcts/postgres-prisma, exceljs 4.4.0, papaparse 5.5.4
├── tsconfig.json
└── src/
    ├── index.ts                      # business logic exports only (no config.ts: no pages, assets or routes)
    ├── og-locations/
    │   ├── og-location-parser.ts     # OG CSV text → OgLocation[] (one per row) | ParseError
    │   ├── og-location-parser.test.ts
    │   ├── og-location-normaliser.ts # OgLocation[] → NormalisedOgLocation[] + issues (uses og-location-rules)
    │   └── og-location-normaliser.test.ts
    ├── plan/
    │   ├── location-matcher.ts       # three-pass matching
    │   ├── location-matcher.test.ts
    │   ├── migration-plan.ts         # buildMigrationPlan(og, ai, dependents, taxonomy) → MigrationPlan (pure)
    │   ├── migration-plan.test.ts
    │   ├── ai-location-queries.ts    # load AI locations with regions/subs/refs; taxonomy; dependent counts
    │   └── ai-location-queries.test.ts
    ├── excel/
    │   ├── comparison-workbook.ts    # MigrationPlan → Buffer (exceljs)
    │   └── comparison-workbook.test.ts
    ├── apply/
    │   ├── apply-migration.ts        # applyMigrationPlan(tx, plan)
    │   └── apply-migration.test.ts
    ├── run/
    │   ├── run-queries.ts            # create/complete/fail/list/getExcel/getLatest/markStale
    │   └── run-queries.test.ts
    ├── location-migration-service.ts # runDryRun(actor), runMigration(actor, dryRunId)
    └── location-migration-service.test.ts

libs/postgres-prisma/prisma/schema/location-migration.prisma  # NEW
apps/postgres/prisma/migrations/<timestamp>_add_location_migration_run/migration.sql  # NEW

apps/web/src/pages/(system-admin)/
├── migration/{en,cy}.ts                        # + Locations tile
├── migration-locations/                        # NEW: summary, buttons, history, not removed
│   ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts
├── migration-locations-confirm/                # NEW: confirmation page
│   ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts
└── migration-locations-download/               # NEW: xlsx download (GET only)
    ├── index.ts  index.test.ts

apps/web/package.json                # + "@hmcts/location-migration": "workspace:*"
tsconfig.json (root)                 # + "@hmcts/location-migration": ["libs/location-migration/src"]
apps/web/helm/values.yaml, values.dev.yaml   # + PIP_DATA_MANAGEMENT_URL, PIP_REQUESTER_ID (commented placeholder, see OG client)
```

### Extracted OG rules (`libs/location/src/og-reference-data/og-location-rules.ts`)

These are pure, input-agnostic functions. The CSV converter and the migration's CSV parser and normaliser both pass row values in. The CSV format itself (header names, row type, `toOgLocationCsvHeader`, `splitOgList`) is shared from `og-location-csv.ts`; papaparse stays out of `libs/location/src`, so each caller parses.

- `normaliseRegionNames(ogNames: string[]): string[]` (`REGION_MAP`)
- `normaliseSubJurisdictionNames(ogNames: string[]): string[]` (`SUB_JURISDICTION_MAP`)
- `withEmploymentTribunal(name, subJurisdictions): { subJurisdictions, isAdded }`
- `resolveReferences(ogLocationId, rawRefs): { references, dropped }`. This applies `VALID_PROVENANCES`, `REFERENCE_OWNER` and `TYPE_MAP`, and throws on an unknown type. The migration catches that error and turns it into a blocking issue.
- `findDuplicateReferences(locations): string[]` (replaces `assertUniqueReferences`, which returns clashes instead of throwing)
- `findDisagreements(id, records, fields): string[]` (replaces `assertRowsAgree`)
- `toOgLocationId(raw): number`

The CSV converter keeps its own `throw` behaviour by wrapping these functions.

### OG payload adapter (`og-location-parser.ts`, `og-location-normaliser.ts`)

`GET /locations/download/csv` returns the bytes of a CSV written by OpenCSV from `LocationCsv`: **one row per location reference**, every field quoted, list columns joined with `"; "`. The header names are `P&I ID`, `COURT DESC`, `REGION`, `JURISDICTION`, `JURISDICTION TYPE`, `PROVENANCE`, `PROVENANCE LOCATION ID`, `PROVENANCE LOCATION TYPE`, `WELSH COURT DESC`, `WELSH REGION`, `WELSH JURISDICTION`, `WELSH JURISDICTION TYPE`, `EMAIL` and `CONTACT NO`. Column order is not relied on.

**Caveat: a location with no references produces no rows**, so it is absent from the CSV. The migration sees it as not in OG: an AI location matching it would be removed (or kept as "not removed" if in use), and it is never added. In OG such a location cannot receive publications, so this is accepted.

- The **parser** (papaparse 5.5.4) matches headers by name, case-insensitively, after trimming and dropping a byte order mark (`toOgLocationCsvHeader`). It needs the eleven columns AI reads (all but the three Welsh list columns). Each row becomes one `OgLocation` with a single-element `locationReferenceList`. The location type comes from that row's `PROVENANCE LOCATION TYPE`, as OG's `Location` takes `LocationType.valueOfCsv(provenanceLocationType)`. Blank provenance cells are kept as empty strings, as the converter does, and `resolveReferences` drops them with a warning. It returns `{ kind: "invalid", reason }` for an empty body, missing columns, a CSV structure error (wrong cell count, unterminated quote), a non-integer `P&I ID` or a blank `COURT DESC`. `reason` gives the data row number and column name, never a cell value.
- The **normaliser** groups records by `locationId`. If a location has more than one row, `findDisagreements` runs on name, Welsh name, email and contact number, and regions, jurisdiction types and references are merged. This is how the converter's rule that "every row must agree" applies. It then maps `region` → AI region names and `jurisdictionType` → AI sub-jurisdiction names, adds Employment Tribunal, and resolves references.
- **Location type per location:** rows for one location can carry different provenance location types, so location type is not one of the fields that must agree. The first row's value is used, matching OG's upload (`new Location(groupedLocation.get(0))`), and a `location-type-rows-disagree` warning (not blocking) is raised if the rows' recognised types differ.
- OG `WELSH REGION`, `WELSH JURISDICTION` and `WELSH JURISDICTION TYPE` are not used, because AI's taxonomy rows already hold their Welsh names. OG `JURISDICTION` is checked against the AI parent jurisdiction of each mapped sub-jurisdiction, and a mismatch is a warning. The location type is stored in the new `location.location_type` column (see "Location type column" below). A value outside `VENUE`, `REGION`, `OWNING_HEARING_LOCATION` and `NATIONAL` is a blocking `unknown-location-type` issue.

### Matching (`location-matcher.ts`)

Name keys are trimmed, internal whitespace is collapsed, and the comparison ignores case. Exempt test locations (see Edge cases) are left out before matching. Matching runs in three passes:

1. **The same ID with a corroborating name or reference:** OG `id` = AI `id`, and the English name, Welsh name or any `(provenance, provenanceLocationId)` agrees. This is a definite match.
2. **Name or reference among the locations still unmatched:** an OG location and an AI location share an English name, Welsh name or provenance reference. **This is an ID change** to OG's ID. If an OG location matches more than one AI location, or an AI location is matched by more than one OG location, that is a blocking `ambiguous-match` issue.
3. **ID only among the locations still unmatched:** the IDs are equal but nothing else agrees. This is treated as a change (a rename), with a warning: "Matched by ID only; names differ".

After the three passes, OG locations with no match are **added** and AI locations with no match are **removed**, unless they are in use, in which case they are **not removed**.

Why the ID-only match comes last, even though the ticket names ID first: AI's current IDs are arbitrary seed values (1–27). An equal ID with a different name is more likely to be a different court than a renamed one. Doing pass 2 before pass 3 stops AI "Oxford Combined Court Centre" (ID 1) being renamed to OG's court 1 when OG also has Oxford under another ID. Once a migration has run, every location matches in pass 1.

### Plan (`migration-plan.ts`, pure)

`MigrationPlan` contains:

- `entries[]`, one per location: `status` (`added | changed | idChanged | removed | notRemoved | unchanged | skippedTest`), the OG view, the AI view, `changedFields[]` and `notes[]`
- `idChanges[]`: `{ fromId, toId }`
- `removals[]`: IDs
- `notRemoved[]`: `{ locationId, name, artefacts, archivedArtefacts, subscriptions }`
- `dependents`: per changed or removed ID, the counts of artefacts, archived artefacts, subscriptions and location metadata
- `counts`: added, changed, idChanged, removed, unchanged, notRemoved, ogLocations, aiLocations
- `blockingIssues[]` and `warnings[]`, as codes with OG/AI IDs only and no free-text payload values
- `planHash`: SHA-256 of the canonical JSON of the final location rows (sorted), `idChanges`, `removals` and `notRemoved` IDs

Fields compared: name, Welsh name, location type, email, contact number (blank becomes null), region set, sub-jurisdiction set and reference set. Sets are compared without regard to order.

**In use** means the location has at least one `artefact`, `artefact_archive` or `subscription` (`LOCATION_ID`) row. Archived artefacts are included so that the acceptance criterion "none left pointing at a missing location" holds. Location metadata does not block removal; it is deleted with the location and shown in the dependents sheet.

Dependent counts use `groupBy` on `artefact.locationId` / `artefactArchive.locationId` with `in: ids.map(String)`, `subscription` grouped by `searchValue` where `searchType = "LOCATION_ID"`, and `locationMetadata.findMany({ where: { locationId: { in } } })`.

### Applying the plan (`apply-migration.ts`) in one interactive transaction

`prisma.$transaction(fn, { timeout: 60_000, maxWait: 10_000, isolationLevel: "Serializable" })`

1. `LOCK TABLE location, artefact, artefact_archive, subscription IN SHARE ROW EXCLUSIVE MODE` (raw). This blocks concurrent inserts, such as publication ingestion, for the few seconds the transaction takes, so no artefact or subscription can be written under an old ID after it has been remapped. Reads carry on as normal.
2. **Rebuild the plan** from the OG data fetched for this request and the AI state read through `tx`. Stop with `plan-changed` if `planHash` differs from the confirmed dry run, or with `blocked` if `blockingIssues` is not empty.
3. **Delete removable locations** (`tx.location.deleteMany({ where: { locationId: { in: removals } } })`). This cascades to their regions, sub-jurisdictions, references and metadata, and frees their IDs, names and references.
4. **Free unique names.** For every matched location whose name or Welsh name changes, or whose ID changes, set `name = '__location_migration_' || location_id` and `welsh_name = '__location_migration_w_' || location_id`. This avoids `UNIQUE(name)` / `UNIQUE(welsh_name)` clashes when names swap, using the same idea as `generateRealignSql`.
5. **Change IDs in two phases.** This is needed because Postgres checks non-deferrable unique constraints row by row, so a chain or swap such as 1→300 and 300→5 would fail in one pass.
   - 5a. For each `{fromId}`: `tx.location.update({ where: { locationId: fromId }, data: { locationId: -fromId } })`. `ON UPDATE CASCADE` moves `location_region`, `location_sub_jurisdiction`, `location_reference` and `location_metadata`. AI IDs are positive; planning checks that no AI location has a negative ID.
   - 5b. For each `{fromId, toId}`: `-fromId → toId`, which cascades again.
   - 5c. For each mapping: `artefact`, `artefact_archive`, and `subscription` (with `searchType: "LOCATION_ID"`) `updateMany` from `String(fromId)` to `__location_migration_<fromId>`, then from `__location_migration_<fromId>` to `String(toId)`. Using a temporary value per mapping means an already-moved row is never moved twice. `subscription @@unique([userId, searchType, searchValue])` cannot clash, because the mappings are one-to-one and a target ID taken by a kept location is a blocking issue.
6. **Delete references** for every location being written: `locationReference.deleteMany({ where: { locationId: { in: targetIds } } })`. This lets a reference move from one location to another.
7. **`writeLocation(tx, row)`** for every added, changed and ID-changed location. It upserts name, Welsh name, email and contact number, and replaces the region, sub-jurisdiction and reference sets.
8. Return the counts. The service then sets the run to `COMPLETED` outside the transaction.

If any step throws, the transaction rolls back, the run is set to `FAILED` with `failure_reason = 'transaction-failed'`, and the error is logged with the run ID and Prisma error code only.

### Service orchestration (`location-migration-service.ts`)

- `runDryRun(actor)`:
  1. Mark stale runs, then create an `IN_PROGRESS` row. A P2002 error here means a run is already in progress.
  2. `fetchOgLocations` → parse → normalise.
  3. Load AI state and dependents, then `buildMigrationPlan`.
  4. Build the workbook.
  5. Mark the row `COMPLETED` with counts, `planHash`, `notRemoved`, `blockingIssueCount` and `excel_file`. Any failure marks it `FAILED` with a reason code, and an Excel file is still written if a plan exists.
  6. Return a `RunOutcome` for the controller's audit entry.
- `runMigration(actor, dryRunId)`: checks that `dryRunId` is the latest run, is a `COMPLETED` dry run and has no blocking issues. Then it creates an `IN_PROGRESS` row with `dry_run_id`, fetches and normalises OG data, runs the transaction, writes the Excel file of the applied plan, and marks the row `COMPLETED` or `FAILED`.

`actor` is `{ userId, email }`, taken from `req.user`.

### Database schema: `libs/postgres-prisma/prisma/schema/location-migration.prisma`

```prisma
model LocationMigrationRun {
  id                 String    @id @default(uuid()) @db.Uuid
  isDryRun           Boolean   @map("is_dry_run")
  status             String    @db.VarChar(20)          // IN_PROGRESS | COMPLETED | FAILED
  startedAt          DateTime  @default(now()) @map("started_at")
  completedAt        DateTime? @map("completed_at")
  startedByUserId    String    @map("started_by_user_id") @db.VarChar(255)
  startedByEmail     String    @map("started_by_email") @db.VarChar(255)
  dryRunId           String?   @map("dry_run_id") @db.Uuid
  failureReason      String?   @map("failure_reason") @db.VarChar(50)   // code only, never payload text
  ogLocationCount    Int?      @map("og_location_count")
  aiLocationCount    Int?      @map("ai_location_count")
  addedCount         Int?      @map("added_count")
  changedCount       Int?      @map("changed_count")
  idChangedCount     Int?      @map("id_changed_count")
  removedCount       Int?      @map("removed_count")
  unchangedCount     Int?      @map("unchanged_count")
  notRemovedCount    Int?      @map("not_removed_count")
  blockingIssueCount Int?      @map("blocking_issue_count")
  dependentCounts    Json?     @map("dependent_counts")    // { artefacts, archivedArtefacts, subscriptions, locationMetadata }
  notRemoved         Json?     @map("not_removed")         // [{ locationId, name, artefacts, archivedArtefacts, subscriptions }]
  planHash           String?   @map("plan_hash") @db.Char(64)
  excelFile          Bytes?    @map("excel_file")

  @@index([startedAt])
  @@map("location_migration_run")
}
```

The migration (`yarn db:migrate:dev --create-only --name add_location_migration_run`) gets one hand-added line, because Prisma schema cannot express a partial index:

```sql
CREATE UNIQUE INDEX "location_migration_run_single_in_progress" ON "location_migration_run" ((true)) WHERE "status" = 'IN_PROGRESS';
```

### Location type column: `location.location_type`

AI CaTH gets OG's location type. OG's `LocationType` enum (pip-data-models) has `VENUE`, `REGION`, `OWNING_HEARING_LOCATION` and `NATIONAL`, and is stored as a string.

- `libs/postgres-prisma/prisma/schema/location.prisma`: `locationType String? @map("location_type") @db.VarChar(50)` on `Location`. This follows `list_types.location_type`. It is nullable because existing rows have no value until the migration or an upload sets one. OG's column is `NOT NULL`, so every migrated row gets a value.
- Migration `<timestamp>_add_location_type/migration.sql`: `ALTER TABLE "location" ADD COLUMN "location_type" VARCHAR(50);`
- `LOCATION_TYPES` constant and `parseLocationType(value)` in `libs/location/src/location-type.ts`. These take the value case-insensitively and accept OG's CSV forms (`venue`, `owning hearing location`) as well as the enum names. `null` means the value is not recognised.
- `writeLocation` writes `locationType`.
- **Reference data upload**, matching OG's `LocationType.valueOfCsv(provenanceLocationType)`: the location type comes from the first reference's `PROVENANCE_LOCATION_TYPE`. An unrecognised non-blank value is a validation error. The upload and download CSV formats do not change.
- The Excel comparison has OG and AI location type columns. A difference is coloured amber.

### OG client (`libs/pip-api-client/src/og-locations-client.ts`)

`fetchOgLocationsCsv()` works like this:

1. Read `PIP_DATA_MANAGEMENT_URL`, parse it, and get the scope with `getPipApiScope(url.hostname)`. Read `PIP_REQUESTER_ID` and check it is a UUID. If the URL is missing or invalid, there is no scope or no credentials, or the requester ID is missing or not a UUID, return `not-configured`.
2. Get a token with `requestAccessToken`. On failure return `token-failure`.
3. Call `sendOutboundRequest(GET <base>/locations/download/csv, Accept: text/csv, application/octet-stream, Bearer, x-requester-id)` and read the body with `readTextBody(response, 5 MB)`. It refuses a declared `Content-Length` over the limit without reading, stops streaming once the limit is passed, and rejects bytes that are not UTF-8. The request's 30 s timeout covers the body read.
4. Return `ok { body: string }`, `http-status { status }`, `timeout`, `network-error { code? }` or `invalid-body` (which includes too large, logged as `reason=too-large`).

The client logs `host`, `stage` and `reason` only, as `connection-check.ts` does, and never logs the body, the token or the requester ID.

**Configuring `PIP_REQUESTER_ID`:** the UUID of an OG system admin user differs per environment and is not known yet, so `values.yaml` and `values.dev.yaml` carry a commented placeholder next to `PIP_DATA_MANAGEMENT_URL`, and the page reports "not configured" until it is set. It is not added as a Key Vault entry yet because the chart mounts every listed secret through the CSI driver: listing `pip-requester-id` before it exists in `cath-aat` / `cath-prod` would fail the mount and stop every web pod starting, not just this page. (It would also have to be added to `helm/cath-service/values.preview.template.yaml`, which `values.yaml.test.ts` keeps in step.) Once the IDs are known, either create `pip-requester-id` in each vault and add it to both `keyVaults` lists with alias `PIP_REQUESTER_ID`, or set it per environment in `environment`. Locally, set it in `.env`. `readClientCredentials` and `toClientCredentialsScope` are shared with `connection-check.ts` by moving them into `client-credentials.ts` inside the package; neither is exported from the package.

### Routes and pages

All handlers are `[requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`.

| Route | Method | Behaviour |
|---|---|---|
| `/migration` | GET | Existing page, with a new tile: "Locations" → `/migration-locations` |
| `/migration-locations` | GET | Shows the summary panel, the buttons, the latest run outcome, the run history (latest 20, without `excel_file`) and the locations not removed |
| `/migration-locations` | POST | Runs a dry run → audit entry → redirect `/migration-locations` (with `?lng=cy` kept). A run that starts but fails still redirects, and the history shows the red Failed tag with the reason. Only an "already in progress" conflict re-renders with an error summary. |
| `/migration-locations-confirm?dryRunId=<uuid>` | GET | Checks the UUID and that the dry run can be used (latest, completed, no blocking issues); otherwise redirects to `/migration-locations`. Shows the counts and the dependent record counts, a warning text, and **Start migration** and **Cancel** controls. |
| `/migration-locations-confirm` | POST | Runs the migration with `dryRunId` from a hidden field → audit entry → redirect `/migration-locations` |
| `/migration-locations-download?runId=<uuid>` | GET | Checks the UUID and loads `excel_file`; returns 404 (`errors/not-found`) if it is missing. Headers: `Content-Type` xlsx, `Content-Disposition: attachment; filename="location-migration-<yyyy-mm-dd-HHmm>-<dry-run|migration>.xlsx"`, `Cache-Control: no-store` |

**Page layout of `migration-locations/index.njk`**, which extends `layouts/base-template.njk`, uses `{% block page_content %}` and has a back link to `/migration`:

- `h1` "Locations".
- **Summary panel:** a `govukSummaryList` showing:
  - Locations in AI CaTH, counted live.
  - Locations in OG CaTH at the last run. This comes from the latest run, so page loads never wait on OG.
  - Last run: date and time (Europe/London) and who ran it, or "No runs yet".
- If the latest run is a completed dry run: `govukNotificationBanner` with the counts and a **Download comparison (Excel)** link. If it has blocking issues, `govukWarningText` says the migration cannot start and the Excel "Problems" sheet lists the reasons.
- `<form method="post" novalidate>` with a **Dry run** `govukButton`. Next to it, **Start migration** as a `govukButton` with `href` to the confirm page, shown only when the latest run is a usable dry run. Otherwise inset text says "Do a dry run with no problems before you start the migration". The button is never shown disabled, in line with GOV.UK guidance.
- **Run history:** a `govukTable` with these columns:
  - Started (date and time)
  - Run by
  - Type: a grey `govukTag` "Dry run", or "Migration"
  - Status: green "Completed", blue "In progress" or red "Failed", with the reason as text
  - Added, Changed, ID changed, Removed, Unchanged, Not removed
  - File: a link "Download<span class="govuk-visually-hidden"> Excel file for run started {date}</span>"

  The caption is "Run history". When there are no runs, a paragraph says so.
- **Locations not removed:** a `govukTable` from the latest completed run's `notRemoved`, with columns Location ID, Name, Reason. The reason reads, for example, "Used by 3 publications, 1 archived publication and 2 subscriptions". The table is hidden when the list is empty.

**`migration-locations-confirm/index.njk`:** the `h1` is "Are you sure you want to start the location migration?". It has:

- a summary list of the location counts
- a summary list of the records that will move to a new location ID (artefacts, archived artefacts, subscriptions, location metadata)
- `govukWarningText` saying that the change updates live data and cannot be undone from this screen
- a form with a hidden `dryRunId`, a **Start migration** button, and a Cancel link back to `/migration-locations`

**Locale files:** `en.ts` and `cy.ts` sit next to each page and have the same keys. Every Welsh value is `"[WELSH TRANSLATION REQUIRED: '<English>']"`. They cover status labels, failure-reason labels (`notConfigured`, `tokenFailure`, `unreachable`, `timeout`, `httpError`, `invalidPayload`, `blocked`, `planChanged`, `transactionFailed`, `interrupted`, `alreadyRunning`, `staleDryRun`), table headings and the reason template. The migration tile entries are added to the existing `migration/en.ts` and `cy.ts`.

**Excel workbook (`comparison-workbook.ts`)**, built with exceljs 4.4.0 in the style of `mi-report-excel-generator.ts`. The workbook content is English only (see Clarifications).

- **Sheet "Locations":** one row per location, sorted by final ID and then AI ID. The columns are:
  - Status: the text "Added", "Changed", "ID changed", "Removed", "Not removed (in use)", "Unchanged" or "Skipped (test location)"
  - OG location ID / AI location ID
  - OG / AI name
  - OG / AI Welsh name
  - OG / AI email
  - OG / AI contact number
  - OG / AI regions
  - OG / AI sub-jurisdictions
  - OG / AI provenance references
  - Notes

  Fills:
  - green `FFC6EFCE`: the whole row, for added
  - amber `FFFFEB9C`: the Status cell and each changed OG/AI cell pair
  - blue `FFBDD7EE`: the Status cell and both ID cells, for an ID change (changed fields are also amber)
  - red `FFFFC7CE`: the whole row, for removed and not removed
  - no fill: unchanged

  The Status text column means colour is never the only way information is shown.
- **Sheet "Dependent records":** one row per ID change or removal, with columns:
  - Old location ID
  - New location ID ("Removed" if removed)
  - Name
  - Artefacts, Archived artefacts, Subscriptions, Location metadata
  - Action: "Moved", "Deleted with location" or "Not removed (in use)"
- **Sheet "Problems":** blocking issues and warnings, each with a code, a plain-English description, and the OG and AI IDs. This is not in the ticket, but without it an admin cannot see why the migration is blocked.

**Audit (controller)**

- Actions: `AuditLogAction.LOCATION_MIGRATION_DRY_RUN = "Location migration dry run"` and `AuditLogAction.LOCATION_MIGRATION = "Location migration"`.
- Details: `Run: <uuid>; Status: Completed|Failed; Reason: <code>; OG: n; AI: n; Added: n; Changed: n; ID changed: n; Removed: n; Unchanged: n; Not removed: n`. There are no location names or payload values.
- The entry is written for every run that was started, including failures. An "already in progress" rejection is also audited, with `Status: Rejected`.

### Seeding changes

- `apps/postgres/prisma/generate-seed-sql.ts`: remove the location realign and `generateLocationsSql`, `generateLocationReferencesSql`, `generateLocationRegionsSql`, `generateLocationSubJurisdictionsSql` and `generateLocationMetadataSql`, along with the constants they use. The `data` parameter type becomes `Pick<typeof locationData, "regions" | "jurisdictions" | "subJurisdictions">`.
- `apps/postgres/prisma/generate-seed-sql.test.ts`: remove the location assertions and add a test that the SQL contains no `location`, `location_region`, `location_sub_jurisdiction`, `location_reference` or `location_metadata` statements.
- `libs/location/src/seed-data.ts`:
  - Remove the location loops, `seedLocationMetadata` and the location junction and reference writes.
  - `shouldSeed` stops counting `location`.
  - Both branches only upsert the taxonomy and call `seedListTypes()`.
  - Rename the function to `seedReferenceData`, keep `seedLocationData` as an alias in `index.ts` for one release, and update `apps/postgres/prisma/seed.ts` to call the new name. A plain rename is also acceptable.
- `libs/location/src/seed-data.test.ts` and `apps/postgres/prisma/seed.test.ts`: update for the above.
- `libs/location/src/location-data.ts`: a header comment saying that `locations` is fixture data for `apps/ui-baseline` and is not seeded. The taxonomy is still seeded.
- `CLAUDE.md` section 7 and `apps/postgres/README.md`: reword so that `location-data.ts` is the source of truth for regions, jurisdictions and sub-jurisdictions only. Locations come from OG through System Admin > Migration > Locations, and the seed never writes `location` rows.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| `PIP_DATA_MANAGEMENT_URL`, scope, credentials or a valid `PIP_REQUESTER_ID` missing | `fetchOgLocationsCsv` returns `not-configured`. The run is `FAILED` (`not-configured`) and audited, and the page shows "PIP data management is not configured in this environment" in the history and in the outcome. The Dry run button is still shown. |
| Token failure, timeout, network error, OG non-2xx | The run is `FAILED` with `token-failure`, `timeout`, `unreachable` or `http-error`. The log has host, stage and status only. AI is not touched. |
| Body is empty, larger than 5 MB, not UTF-8, not a CSV with the expected columns, or has a bad row | `FAILED` (`invalid-payload`). The parse reason gives the data row number and column name only. OG returns 403 if `PIP_REQUESTER_ID` is not one of its system admins, which is `http-error`. |
| **OG returns a header row with no data rows** | A blocking issue (`og-empty`). An empty or truncated OG response must never remove every AI location. |
| An OG location has no references | It has no CSV row, so it is absent from OG for the migration (see the caveat in "OG payload adapter"). |
| Rows for one location carry different provenance location types | The first row's type is used, with a `location-type-rows-disagree` warning. |
| A region or jurisdiction type name has no AI match after the maps | A blocking issue for each unmapped name, listed on the Problems sheet. The admin adds the region or sub-jurisdiction through the existing Add region / Add sub-jurisdiction pages and runs again. The migration never creates taxonomy rows. |
| OG `jurisdiction` differs from the AI parent of a mapped sub-jurisdiction | A warning only; the sub-jurisdiction decides. |
| OG location has no region, no sub-jurisdiction or no reference | Migrated as it is, with empty sets, to match OG. Each gets a warning. This differs from the CSV converter, which excludes them. Skipping them would make OG publications for that court fail to match. |
| Invalid provenance or blank provenance ID | The reference is dropped, with a warning (converter rule). |
| Unknown provenance location type | A blocking issue. |
| A duplicate provenance reference not covered by `REFERENCE_OWNER` | A blocking issue. The fix is to add an owner to `REFERENCE_OWNER` in code. |
| The same OG `locationId` appears more than once with different values | A blocking issue (`og-rows-disagree`). |
| Two OG locations share a name or Welsh name | A blocking issue, because the AI `UNIQUE(name)` / `UNIQUE(welsh_name)` constraints would fail. |
| OG Welsh name blank | The English name is used as the Welsh name, with a warning (see Clarifications). |
| Two OG locations match one AI location, or one OG location matches more than one AI location | A blocking issue (`ambiguous-match`). The rows are shown as "Not matched" in the Notes column. |
| An OG name collides with an AI location being kept (AI only and in use) | A blocking issue. |
| The target ID of an ID change or addition is held by a kept AI-only location or a test location | A blocking issue (`target-id-in-use`). |
| A kept AI-only location holds a provenance reference that OG gives to another location | A blocking issue. |
| An AI-only location is in use (artefact, archived artefact or subscription) | Not removed. The status is `notRemoved` and it is listed with the reason on screen and in Excel. This is not a blocking issue. |
| **E2E and UI-baseline test locations** (names starting `E2E_` or `SMOKE_TEST_LOCATION_`, or matching `^uic[0-9a-z]{8,} `) | Exempt: never matched, changed or removed, and shown as "Skipped (test location)". Without this, a run on AAT or preview would delete courts that running E2E tests are using. There is precedent in the list type reconciliation, which exempts `TEST_` and `E2E_`. |
| Negative AI location ID found | A blocking issue, because the temporary IDs in step 5 rely on positive IDs. |
| Orphan subscriptions or artefacts (pointing at no location) | A warning with counts. They are not touched. |
| A run is already in progress | The P2002 error on the partial unique index re-renders the page with the error summary "A location migration run is already in progress. Wait for it to finish." It is audited as rejected. |
| A run is stuck `IN_PROGRESS` (pod crash) | Before the next run is created, `IN_PROGRESS` rows older than 15 minutes are set to `FAILED` with `interrupted`. |
| OG or AI changed between the dry run and Start migration | The rebuilt `planHash` differs, so the run is `FAILED` (`plan-changed`) with nothing written, and the admin is asked to do a new dry run. |
| The confirm page is opened with a missing, invalid, old or blocked `dryRunId` | Redirect to `/migration-locations`. POST checks again (`stale-dry-run`). |
| The transaction fails at any step | Prisma rolls back the whole thing, so AI is unchanged. The run is `FAILED` (`transaction-failed`). The log has the run ID and Prisma error code only. |
| Running again | Once AI matches OG, every location matches in pass 1 with no changed fields. Added, changed, ID changed and removed are all 0, and Start migration would write nothing. Not removed is still listed, because those locations are still in use; this is reporting, not a change. The Employment Tribunal addition and dropped references give the same result every time, so they cause no difference on later runs. |
| The download `runId` is not a UUID or the file is missing | 404 page. |
| Welsh locale | Every page and redirect keeps `?lng=cy`. |

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | How it is verified |
|---|---|---|
| Only System Admins can see and use Migration > Locations | `requireRole([SYSTEM_ADMIN])` on every GET and POST, including download. The tile is on `/migration`, which is already restricted to System Admins. | Controller unit tests check the middleware array. The E2E journey opens the tile as a system admin. The existing `requireRole` tests cover rejection. |
| A dry run produces the colour-coded Excel and writes nothing | `runDryRun` never opens the write transaction. Its only writes are its own run row and the audit entry. The workbook fills follow the spec. | Service test: no `location`, `artefact` or `subscription` write mocks are called. Workbook test: exceljs reads the buffer back and checks each fill, Status text, sheet names and dependent rows. |
| AI locations, regions, sub-jurisdictions and references match OG | `applyMigrationPlan` writes every added, changed and ID-changed location through `writeLocation` and deletes removable ones. | Unit tests for the plan and apply. After a migration, the following dry run shows 0 changes (the idempotency test). Manual check on AAT. |
| After an ID change, no artefact, archived artefact, subscription or metadata record is left at the old ID | Two-phase remap of the three string columns. FK cascade for the metadata, region, sub-jurisdiction and reference tables. Removal is blocked while archived artefacts exist. | Apply test: a chain (1→300, 300→5) and a swap (1↔2) give the right final values for all three tables. Manual SQL check after the AAT run (below). |
| A location in use is never deleted | The in-use check covers artefact, artefact_archive and subscription, and in-use locations get status `notRemoved`. The lock stops a new dependent appearing during the transaction. | Plan test and apply test: `deleteMany` IDs never include a location in use. |
| Deploys and local seeding do not undo the migration | All location statements are removed from the generated SQL and from the local seed. | `generate-seed-sql.test.ts` checks there are no location tables in the SQL. `seed-data.test.ts` checks that no location upsert happens. |
| Running again makes no further changes | Matching in pass 1, normalisation that always gives the same result, and set comparison that ignores order. | Plan test: feed the post-migration AI state back in → every count 0 and the same hash on repeat. |
| Run history is shown and the audit log is updated | `location_migration_run` and the history table; the controller writes `logAction` for every outcome. | Controller tests check the `logAction` arguments for completed, failed and rejected runs. Template test for the history table and tags. |
| WCAG 2.2 AA and Welsh on every page | GOV.UK macros only, tag text next to tag colour, a caption on the history table, visually hidden context on download links, no disabled buttons, error summary on conflict, and `en`/`cy` key parity. | Template tests with Cheerio, including Welsh rendering and key parity. Axe and Welsh check in the E2E journey. |

**Manual SQL check after the AAT migration** (added to the PR description):

- `SELECT count(*) FROM artefact a WHERE a.location_id ~ '^\d+$' AND NOT EXISTS (SELECT 1 FROM location l WHERE l.location_id::text = a.location_id)`, and the same for `artefact_archive` and for `subscription` with `search_type = 'LOCATION_ID'`.
- The count of each must not be higher than it was before the run.

## 5. Test Scenarios

All unit tests use Vitest, follow AAA, and mock `@hmcts/postgres-prisma`, except the tests for pure functions. Template tests use `@hmcts/test-support`.

**pip-api-client: `og-locations-client.test.ts`**
1. Returns `not-configured` when the URL, scope, credentials or requester ID are missing, when the URL is invalid, when the host is not a `pip-data-management` host, or when the requester ID is not a UUID.
2. Returns `token-failure`, `timeout`, `network-error`, `http-status` or `invalid-body` (including a body over the size limit) for each failure.
3. Returns `ok` with the CSV text, and sends `GET <base>/locations/download/csv` with a Bearer token and `x-requester-id`.
4. Never logs the response body, the token or the requester ID.

**location: `og-location-rules.test.ts`, plus the existing converter tests**
5. Region and sub-jurisdiction maps, the Employment Tribunal addition, the `REFERENCE_OWNER` rules, invalid provenance dropped, unknown type throws, duplicate reference detection, disagreement detection.
6. The existing `og-reference-data-converter.test.ts` and `convert-og-reference-data.test.ts` still pass unchanged after the extraction.

**location: `location-write.test.ts`, upload-repository tests**
7. `writeLocation` upserts and replaces the region, sub-jurisdiction and reference sets using the given `tx`.
8. `upsertLocations` behaves as before, delegating per location inside its own transaction.

**location-migration: parser and normaliser**
9. A valid CSV is parsed one record per row, with headers matched whatever their case, order or byte order mark, and quoted commas and line breaks kept. An empty body, a missing column, a short row, an unterminated quote, a non-integer `P&I ID` or a blank `COURT DESC` each return `invalid` with the row and column but no value.
10. Rows for the same location that agree are merged, keeping every reference; rows that disagree give a blocking issue. Differing location types use the first row's with a warning.
10a. Real database (`apply-migration.db.test.ts`): a CSV with two rows for one location writes both references to `location_reference`.
11. Unmapped region or sub-jurisdiction names give blocking issues. An OG jurisdiction mismatch gives a warning. A blank Welsh name falls back to the English name with a warning.

**location-migration: matcher and plan**
12. Pass 1 matches by ID plus name. Pass 2 matches by name and by reference (ID changed). Pass 3 matches by ID only (changed, with a warning).
13. Ambiguous matches in both directions give blocking issues.
14. Added, removed, not removed (artefact, archived artefact and subscription each block on their own), and test locations skipped.
15. Name collision with a kept location, target ID in use, a reference held by a kept location, OG empty, and a negative AI ID all give blocking issues.
16. Counts and dependents are right. Feeding the post-migration state back in gives all-zero changes and a stable `planHash`.

**location-migration: workbook**
17. Three sheets. Fills for each status, changed-cell amber, ID cells blue, whole-row green and red. Status text is present, and the dependent records rows are right.

**location-migration: apply**
18. The order of operations: lock → rebuild and hash check → delete removable → park names → negative IDs → final IDs → string remaps → reference delete → `writeLocation`.
19. A chain (1→300, 300→5) and a swap (1↔2) give the right updates. `subscription` is filtered by `searchType: "LOCATION_ID"`. `NoMatch` IDs are untouched.
20. A hash mismatch gives `plan-changed`, and blocking issues give `blocked`, with no writes. An error thrown in the transaction propagates, so the run is marked `FAILED`.

**location-migration: runs and service**
21. Stale `IN_PROGRESS` rows are marked failed. P2002 gives `already-running`. The history query does not select `excel_file`.
22. Dry run: completed path (row updated with counts, hash and Excel). Each OG failure kind gives `FAILED` with the right reason. No location writes.
23. Migration: rejects a dry run that is not the latest, has failed, or has blocking issues (`stale-dry-run`). Completed path. Transaction failure gives `FAILED` (`transaction-failed`).

**Seeding**
24. `generate-seed-sql.test.ts`: the SQL has no location table statements. Taxonomy and list type SQL is unchanged.
25. `seed-data.test.ts` and `seed.test.ts`: no `location`, `locationRegion`, `locationSubJurisdiction`, `locationReference` or `locationMetadata` calls. The taxonomy and list types are still seeded, on an empty database and on an existing one.

**Pages: `index.test.ts`, `index.njk.test.ts`**
26. `migration`: the Locations tile renders in `en` and `cy` with the `lngParam` link.
27. `migration-locations` GET: the view model shows the summary, the latest outcome, history and not removed. The Start migration link appears only for a usable dry run.
28. `migration-locations` POST:
    - redirects after both completed and failed dry runs, keeping `?lng=cy`
    - `logAction` is called with the right action and details
    - `shouldLog: false` is set
    - "Already in progress" re-renders with the error summary and is audited as rejected
29. `migration-locations-confirm` GET: redirects for a missing, invalid or unusable `dryRunId`, and renders the counts for a usable one. POST runs the migration, audits it and redirects.
30. `migration-locations-download`: 404 for an invalid or missing run, and the xlsx headers and body for a valid one.
31. Templates: table caption, tag text, visually hidden download context, warning text, error summary, Welsh rendering, and `en`/`cy` key parity for each page.

**E2E (one journey):** `e2e-tests/tests/system-admin/migration-locations.spec.ts`
32. `system admin can open the Migration > Locations screen @nightly`:
    - sign in as a system admin
    - go from Dashboard → Migration → Locations tile
    - check the heading, summary panel and run history section
    - switch to Welsh and check the Welsh heading
    - run Axe on the Locations page
    - go to the confirm page with an invalid `dryRunId` and check it redirects back
    - use the keyboard to reach the Dry run button

    The test **does not press Dry run or Start migration.** Preview and AAT have real PIP credentials, so the result would depend on OG, and Start migration changes shared data. Run behaviour is covered by tests 9–23 and by the manual AAT check.

## 6. CLARIFICATIONS NEEDED

### Answered by the user (2026-12-03)
- **Test locations** (`E2E_`, `SMOKE_TEST_LOCATION_`, `uic…`): they stay in AI CaTH. The migration never matches, changes or removes them, and lists them as "Skipped (test location)".
- **Archived artefacts block removal**, along with artefacts and subscriptions.
- **Blank OG Welsh name:** the English name is used, with a warning.
- **UI-baseline local mode** is fixed in this PR: local mode creates its own fixture courts, as the AAT path does with `createRunLocations`.

- **SJP location ID 9:** OG also uses location 9 for SJP, so the hardcoded links stay correct after the migration.
- **`locationType`:** add a `location_type` column to AI's `location` table (values `VENUE`, `NATIONAL` and so on). It is migrated and compared (see "Location type column").
- **Excel language:** English only, like the MI report.
- **OG count on the summary panel** comes from the latest run.

No open questions remain.
