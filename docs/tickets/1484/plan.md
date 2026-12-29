# #1484: System Admin Migration > Publications - Plan

## 0. Ticket owner decisions (2026-12-01)

1. **Scope: one branch.** The core (1484a), the individual publication (1484b) and the summary panel (1484c) are all implemented on `feat/1484-migration-publications`. The suggested split in section 7 is not taken.
2. **Check for new data is kept**, as the ticket describes, diverging from #1483. The button fetches the OG CaTH metadata through the PIP client (interactive limits), applies the selected filters, and compares each artefact with AI CaTH: not yet in AI CaTH, newer in OG CaTH, already in AI CaTH (by ID or the same publication under another ID), or cannot be mapped. It shows the counts in the summary's **New data available** row. It reads no files, writes no run and no publication data, and is audited as `Migrate publications check for new data`. This replaces the "latest dry run" approach in decision 9 and clarification 1.
3. **Hard constraint: base-branch (#1483) behaviour is not changed.** Publications code lives in new files (`libs/migration/src/publications/*`, `libs/migration/src/locales/publications/*`). The shared `run/*` files are reused as they are, not generalised (see "Deviations" below). Edits to existing files are purely additive.

### Deviations from this plan forced by the constraint

| Plan | Done instead | Why |
|---|---|---|
| Generalise `run/failure-threshold.ts` per record type | Reused `isThresholdExceeded` as is, passing artefact counts in its `processedUsers`/`failedUsers` fields. The rule (10% after 100, or 500) is the same | No change to the Users file or its tests |
| Parameterise `run-audit.ts`, `failure-sections.ts`, `failure-csv.ts`, `run-queries.ts` | `run-lifecycle`, `run-queries`, `failure-sections` and `logRunFinished` are reused unchanged. The CSV (`failure-csv.ts` is Users-shaped) is written in `publications/run-report.ts`. `source_summary` is read and written by `publications/run-summary-queries.ts`, because `RUN_SELECT` does not select it. `run-audit.ts` only gains a `PUBLICATIONS` entry in its area-to-action map | Users code and exports are unchanged |
| Add publication labels to `locales/{en,cy}.ts` | New `locales/publications/{en,cy}.ts`, which spread the shared locale and override `scopes`, `recordTypes`, `failureReasons`, `skipReasons`, `csvHeadings` | The Users locale test asserts `skipReasons` equals the Users skip codes |
| `uploadBlob` gains an optional `contentMd5`; `getBlobProperties` returns `contentMd5` | New `uploadBlobWithMd5` and `getBlobChecksum` in `libs/azure-blob` | Existing functions and their tests are untouched |
| Test-support `migration-runs.ts` also deletes fixture artefacts | New route `DELETE /test-support/migration-publications` | Existing route unchanged |
| E2E serial with `migration-users.spec.ts` | Both specs run in a new `migration` Playwright project (`workers: 1`). `migration-users.spec.ts` itself is unchanged | Config only |

### Other implementation notes

- A CRC-32 failure is its own reason, `FILE_CHECKSUM_MISMATCH`, rather than `FILE_SIZE_MISMATCH`, so the admin can tell the two apart. `yauzl` does not check CRC-32, so `zip-file-bundle.ts` computes it with `node:zlib`'s `crc32`.
- Every artefact counts as one `ARTEFACT`, and every manifest file (payload, PDF, Excel, additional PDF) as one `FILE`. When an artefact is not migrated, its files are skipped with `ARTEFACT_NOT_MIGRATED` (or the artefact's own skip reason), and only one failure row is written, on the artefact.
- `payloadSize` is treated as kilobytes (OG CaTH's unit, clarification 2 still to confirm).
- An individual publication is selected by ID alone: the source system and expired filters do not apply to it.
- The AI CaTH "publication files" count is shown as "Not tracked". AI CaTH does not record its generated PDF and Excel files, and listing the `publications` container on every page load would not scale.

## 1. Technical Approach

### What already exists

| Piece | Where | State |
|---|---|---|
| Migration hub (`/migration`) and the connection check | `apps/web/src/pages/(system-admin)/migration/`, `migration-connection-check/` | On master. `requireRole([USER_ROLES.SYSTEM_ADMIN])`, en/cy, `req.auditMetadata` |
| PIP client: client credentials, the host and scope map, URL validation | `libs/pip-api-client` (`connection-check.ts`, `pip-apis.ts`) | On master. Env vars are `AZURE_TENANT_ID`, `PIP_API_CLIENT_ID`/`_SECRET` and `PIP_DATA_MANAGEMENT_SCOPE`. These are **not** the `cath-service-api-client-*` names from the #1482 write-up |
| Token helpers | `@hmcts/third-party-user` (`requestAccessToken`, `sendOutboundRequest`, `discardBody`) | On master |
| Generic run framework: `migration_run`, `migration_run_tally`, `migration_run_skip`, `migration_failure`, the global `active_lock`, heartbeat, `recoverStaleRuns`, the SIGTERM stop, failure sections, CSV and run audit | `libs/migration/src/run/*`, `libs/postgres-prisma/prisma/schema/migration.prisma`, `apps/web/src/server.ts` | **Only on `origin/feat/1483-migration-users`**. It is keyed by `area` so that #1484 can reuse it (1483 plan, decision 1) |
| Token cache, `client-credentials.ts`, and the source pattern (`createXSource()` choosing `http` or `fixture`) | `libs/pip-api-client/src/token-cache.ts`, `libs/migration/src/users/source-*.ts` | Only on the #1483 branch |
| AI CaTH artefact store | `artefact`, `artefact_search` (`base.prisma`). Payload blob in container `artefact`, named `<artefactId>` with no extension. Generated files in container `publications`: `<artefactId>.pdf` and `<artefactId>.xlsx` | On master |

**Dependency ordering: #1483 must merge first.** This ticket adds area `PUBLICATIONS` to `libs/migration` and reuses its run tables, lifecycle, CSV, audit and page patterns. #1485 (Sync Status) needs migrated artefacts to keep their OG `artefactId`, and this plan guarantees that.

### Source contract: PIP Data Management `/migration-support` (verified in `hmcts/pip-data-management` master)

This is `MigrationSupportController`, added in PR #959 on 2026-11-27 and #960 on 2026-11-30. It is `@IsAdmin`, so the token needs `APPROLE_api.request.admin`, and it is gated by `ENABLE_MIGRATION_SUPPORT_API`, which defaults to `true`.

- **`GET /migration-support/publication?lastReceivedDateFrom=&lastReceivedDateTo=`** (ISO dates, inclusive, both optional, and 400 if From is after To). It returns one **unpaged** JSON array ordered by `lastReceivedDate, artefactId`. Each item is the artefact with these fields unwrapped: `artefactId`, `provenance`, `sourceArtefactId`, `type`, `sensitivity`, `language`, `displayFrom`, `displayTo`, `listType` (enum name), `locationId`, `contentDate`, `isFlatFile`, `payload` (blob URL), `lastReceivedDate`, `supersededCount` and `payloadSize`. It also has `searchData[]` (`caseNumber`, `caseName`).
- **`GET /migration-support/publication/files?<same filter>`** streams `application/zip` containing:
  - `artefact/<blobName>`: the JSON payload or the flat file
  - `publications/<artefactId>.pdf`, `<artefactId>_cy.pdf` (the additional PDF) and `<artefactId>.xlsx` where OG expects them
  - `manifest.json`, **written last**, in the form `[{ artefactId, files: [{ fileName, fileType: JSON|FLAT_FILE|PDF|ADDITIONAL_PDF|EXCEL, status: FOUND|NOT_FOUND|ERROR, size, path }] }]`
- **Gaps against the ticket. All of these are clarifications:**
  - The only filter is `lastReceivedDate`. There's no filter on content or display date, provenance or artefact ID, and no "expired" flag.
  - There's no paging, no count endpoint and no manifest-only call. Sizes are known only after the zip has been downloaded.
  - There's **no hash**. The only integrity data is the manifest `size` and the zip's per-entry CRC-32.
  - `Sensitivity` includes `INTERNAL`, and `ArtefactType` includes `JUDGEMENTS_AND_OUTCOMES` and `GENERAL_PUBLICATION`, which AI CaTH doesn't model. `Language` uses `BI_LINGUAL`, whereas AI CaTH uses `BILINGUAL`.
  - Not yet confirmed as deployed to SDS staging. It was merged on the day this plan was written.

This is consistent with #1482: everything comes through HTTPS SDS endpoints with a client-credentials bearer token. There's no Postgres or Blob connection to PIP.

### Architecture decisions

1. **Extend `libs/migration` with `publications/`**, mirroring `users/`, and add `data-management.ts` to `libs/pip-api-client`. Pages go in `apps/web/src/pages/(system-admin)/migration-publications*`. Business logic stays out of the controllers.
2. **The source sits behind an interface that mirrors the contract**, so unit tests, local dev and E2E can use a fixture, as in 1483:
   ```ts
   interface PublicationSource {
     fetchPublications(filter: LastReceivedFilter): Promise<SourcePublication[]>;
     fetchPublicationFiles(day: string): Promise<FileBundle>; // from = to = day
   }
   interface FileBundle {
     manifest: SourcePublicationFiles[];
     readEntry(path: string): Promise<Buffer>; // CRC-32 checked
     dispose(): Promise<void>;
   }
   ```
   - The `http` adapter streams the zip to a temp file (`os.tmpdir()/migration-<runId>-<day>.zip`) and opens it with **`yauzl`**, which gives random access. That means `manifest.json` (the last entry) is read first, and `yauzl` validates each entry's CRC-32. `dispose()` deletes the temp file. This needs a new pinned dependency, `yauzl`, with `yazl` as a devDependency to build test zips.
   - The `fixture` adapter returns in-memory buffers. It is selected only when `MIGRATION_PUBLICATION_SOURCE=fixture`, with the same production guard as `MIGRATION_USER_SOURCE`.
3. **Selection happens in CaTH, files are fetched one day at a time.**
   - Each run makes one metadata call. It uses no date filter, because the content and display filters can't be pushed to OG.
   - The run then filters in CaTH (pure functions): scope, source systems, expired, and individual ID.
   - It groups the selected artefacts by `lastReceivedDate` day (UTC) and calls `/publication/files` once per day that has at least one selected artefact. Entries for artefacts that weren't selected are ignored.
   - Doing it by day bounds temp disk and memory to the largest single day. It also gives natural batches for heartbeats, tallies and the stop check, and puts the manifest in hand before any file is used.
   - The cost: a source-system or individual run still downloads the whole of each day it touches. Clarification 3 asks PIP for `artefactId` and `provenance` filters.
4. **Background execution: reuse the #1483 runner model unchanged.** The run executes in-process on the web pod that accepted the POST. The lock, state and heartbeat are in Postgres.
   - `acquireRun` inserts `migration_run` with `active_lock='MIGRATION'`. It's unique, so there's one migration of **any** area across all HPA pods (1483 decision 13).
   - The controller fires `runPublicationMigration(runId)` without awaiting it and redirects (PRG), so the page never waits.
   - There's a 30 s heartbeat. `recoverStaleRuns()` runs on every GET and before every start. `stopActiveMigrationRuns()` runs on SIGTERM.
   - This is safe on autoscaled pods: the lock is a DB constraint, not in-memory. A pod that dies leaves a stale heartbeat, and the run is then marked `INTERRUPTED`. Re-running is idempotent and skips everything already migrated, so restarts are cheap at day granularity.
   - **Why not `apps/crons`:** it has no PIP secrets, needs a Flux HelmRelease in another repo plus a queue-polling script, and #1483 has already rejected it for now. `runPublicationMigration(runId)` has no Express dependency, so a crons picker for `QUEUED` runs stays a pure addition if AAT shows web-pod runs are too long. Measure that in the AAT phase.
   - **The extra risk compared with Users:** this run moves gigabytes and may last hours, so deploys and scale-downs will interrupt it more often. It also needs ephemeral disk on the web pod (clarification 9). Mitigations: the day batches, idempotent resume, and a measurement in AAT before PROD.
5. **The order per artefact means there are no orphan DB records.** For each selected artefact in a day bundle:
   1. **Map** (pure): list type by **name**, location, type, sensitivity, language, dates and flat-file flag. If mapping fails, nothing is uploaded and a failure is recorded.
   2. **Check the manifest:** the payload entry must be `FOUND`. Otherwise the artefact fails with `FILE_MISSING` or `FILE_ERROR`.
   3. **Read and verify each file locally:** `yauzl` checks the CRC-32. The buffer length must equal the manifest `size` (otherwise `FILE_SIZE_MISMATCH`). A JSON payload must parse, and it must pass `validateListTypeJson` when AI CaTH has a schema for that list type (otherwise `INVALID_PAYLOAD`).
   4. **Upload** (migration only): the payload goes to `artefact/<artefactId>`. The PDF goes to `publications/<artefactId>.pdf` and the Excel to `publications/<artefactId>.xlsx`. Each is uploaded with `blobContentMD5`, the MD5 computed locally. Then **read back** with `getBlobProperties`, which must return the same `size` and `contentMd5`, retrying the upload once (otherwise `FILE_VERIFY_FAILED`). A SHA-256 of each file is also computed and stored in the failure detail and the run log, so it can be compared once PIP adds hashes (clarification 4).
   5. **DB write** in one interactive transaction: upsert the `artefact` row and replace its `artefact_search` rows from `searchData`.
   6. If step 4 or 5 fails for a **new** artefact, delete the blobs it uploaded (best effort, logged).

   **No notifications, no third-party push and no `ingestion_log`.** Migration writes directly through `libs/migration` queries. It does not call `createArtefact` or `processPublication`, because they supersede by key, delete derived files, increment `supersededCount` and send notifications.
6. **Generated files are copied, not regenerated (default, clarification 6).** OG's PDF and Excel are copied under AI CaTH's names. That's what the ticket asks for ("artefact and publication files from blob storage"), and it avoids running puppeteer in bulk on web pods. `ADDITIONAL_PDF` (`_cy.pdf`) has no slot in AI CaTH, which stores one PDF per artefact. It is skipped with the reason `ADDITIONAL_PDF_NOT_SUPPORTED`.
7. **Idempotency comes from natural keys:**
   - **Same `artefactId` already in AI CaTH:**
     - If the OG `lastReceivedDate` is not newer, skip (`ALREADY_IN_AI_CATH`).
     - If it is newer, **update**: re-copy the files, update the row, replace `artefact_search`, and delete `<artefactId>.xlsx` if OG no longer has it. This counts as migrated, with skip reason none.
   - **A different `artefactId` with the same supersede key** (`location_id`, `list_type_id`, `content_date`, `language`, `provenance`, as in `createArtefact`): skip with `SAME_PUBLICATION_IN_AI_CATH`. AI CaTH's own copy wins (clarification 7).
   - New artefacts keep the **OG `artefactId`**, so links, #1485 and re-runs all match. `last_received_date` and `superseded_count` are copied from OG, not set to `now()`.
8. **Mapping is pure and data-driven** (`publications/mapping.ts`, with const tables at the top):

   | OG CaTH | AI CaTH | Otherwise |
   |---|---|---|
   | `listType` (enum name) | `list_types.id` looked up by `name` with `deleted_at IS NULL`. Hidden list types are included. **Never a numeric ID** | Fail `LIST_TYPE_NOT_FOUND` (detail: the name) |
   | `locationId` | Same value if `location.location_id` exists (IDs are the same in both systems, 1483 decision 12) | `NoMatch…` or an unknown ID: fail `LOCATION_NOT_FOUND` (ticket: "reported as failures", clarification 8) |
   | `type` `LIST` / `LCSU` | Same | `JUDGEMENTS_AND_OUTCOMES`, `GENERAL_PUBLICATION`: fail `UNMAPPED_TYPE` |
   | `sensitivity` `PUBLIC` / `PRIVATE` / `CLASSIFIED` | Same | `INTERNAL`: fail `UNMAPPED_SENSITIVITY` |
   | `language` `ENGLISH` / `WELSH` / `BI_LINGUAL` | `ENGLISH` / `WELSH` / `BILINGUAL` | Fail `UNMAPPED_LANGUAGE` |
   | `provenance` | Same string (AI CaTH's column is free text, and the labels come from `PROVENANCE_LABELS`) | |
   | `contentDate`, `displayFrom`, `displayTo` (`yyyy-MM-dd'T'HH:mm:ss'Z'`) | Parsed as UTC. `contentDate` becomes its Europe/London calendar date (`@db.Date`) | Missing or invalid, or `displayFrom` after `displayTo`: fail `INVALID_DATES` |
   | `isFlatFile`, `sourceArtefactId` | Same. For a flat file with no extension in `sourceArtefactId`, it becomes `<sourceArtefactId><ext of OG blob name>`, because AI CaTH derives the content type from that extension (`file-retrieval.ts`) | |
   | `searchData[]` | `artefact_search` rows | |
   | `payloadSize`, `payload` URL | Not stored | |

9. **The summary doesn't call PIP on page load.** As in 1483 decision 6:
   - OG counts come from the latest all-publications run that has source totals, shown with "as at".
   - AI CaTH counts are live: `artefact` total, flat files (`is_flat_file`), and a breakdown by `provenance`.
   - **New data available** shows the result of the latest **Check for new data** (ticket owner decision 2, section 0), kept in the admin's session. ~~It was going to show the would-migrate counts of the latest finished all-publications dry run (1483 decision 10).~~
10. **Audit:** the request writes the start entry through `auditLogMiddleware`, with action `Migrate publications` or `Migrate publications dry run` and the options text. The runner writes `Migrate publications run finished` with the counts through `logRunFinished` (generic in `run-audit.ts`). There are no payloads, tokens or case names in the audit log.

### Run lifecycle

```mermaid
sequenceDiagram
  participant A as Admin
  participant W as Web pod (any of N)
  participant DB as Postgres
  participant S as PIP Data Mgmt (SDS)
  participant B as AI CaTH Blob
  A->>W: POST /migration-publications-confirm
  W->>DB: recoverStaleRuns(); INSERT migration_run (active_lock)
  W-->>A: 302 /migration-publications-run/:runId
  W->>S: GET /migration-support/publication (metadata, once)
  W->>W: filter + map (pure), group by lastReceivedDate day
  loop each day with selected artefacts
    W->>S: GET /migration-support/publication/files?from=day&to=day (zip to tmp)
    W->>W: read manifest, CRC + size check, JSON validate
    W->>B: upload with MD5, read back size + MD5 (MIGRATE only)
    W->>DB: tx: artefact upsert + artefact_search (MIGRATE only)
    W->>DB: tallies, skips, failures, heartbeat
  end
  W->>DB: final status, active_lock = NULL, audit "run finished"
```

## 2. Implementation Details

TEMPLATE SOURCE: write fresh

### File structure

```
libs/pip-api-client/src/
├── data-management.ts (+ .test.ts)   # getMigrationPublications(filter, mode), downloadMigrationPublicationFiles(day, destPath)
│                                     # PIP_DATA_MANAGEMENT_URL + PIP_DATA_MANAGEMENT_SCOPE, cached token, 429/5xx backoff,
│                                     # interactive vs background limits (as account-management.ts)
└── index.ts                          # + exports

libs/azure-blob/src/blob-client.ts    # uploadBlob: optional contentMd5; getBlobProperties: also return contentMd5

libs/migration/src/
├── locales/en.ts, cy.ts              # + publication record types, skip and failure reasons, scope labels
├── run/failure-threshold.ts          # generalise: thresholds per area/record type (USER, ARTEFACT)
├── run/run-audit.ts                  # area-neutral logRunFinished (if not already)
└── publications/
    ├── source.ts                     # PublicationSource, FileBundle, contract types, SourceUnavailableError
    ├── source-factory.ts             # createPublicationSource(): http | fixture | undefined
    ├── http-source.ts                # adapts pip-api-client; zip spool + yauzl FileBundle
    ├── fixture-source.ts             # deterministic E2E data incl. failures (see Test Scenarios)
    ├── options-validation.ts         # scope, dates, source systems, includeExpired, artefactId
    ├── selection.ts                  # filterPublications, groupByLastReceivedDay, findPublication (pure)
    ├── mapping.ts                    # mapPublication (pure) + tables
    ├── file-verification.ts          # verifyEntry (size/CRC), md5/sha256, readBack compare
    ├── reference-data.ts             # location ID set, list type name→id (non-deleted), list types with schemas
    ├── target-queries.ts             # findExistingByIds, findBySupersedeKeys, writeMigratedArtefact (tx), deleteUploaded
    ├── publication-migration.ts      # runPublicationMigration(runId): MIGRATE / DRY_RUN
    ├── preview.ts                    # previewPublicationMigration(options): counts, payload size, individual detail
    ├── summary.ts                    # getPublicationMigrationSummary()
    ├── run-report.ts                 # findRecentPublicationRuns, toPublicationRunView, describe options, CSV
    └── session.ts                    # migrationPublications.pendingOptions

libs/postgres-prisma/prisma/schema/migration.prisma   # + source_summary Json? on migration_run
libs/postgres-prisma/prisma/schema/base.prisma        # + @@index([locationId, listTypeId, contentDate]) on Artefact

apps/web/src/pages/(system-admin)/
├── migration/                         # + "Publications" tile (en, cy, tests)
├── migration-publications/            # summary, options form, run history
├── migration-publications-confirm/    # counts/size, individual preview, Confirm/Cancel
└── migration-publications-run/[runId]/
    ├── index.ts index.njk en.ts cy.ts (+ tests)   # run detail, skip reasons, failures accordion
    └── failures.ts (+ test)                        # CSV download

libs/system-admin-pages/src/audit-log/logger.ts      # + MIGRATE_PUBLICATIONS, _DRY_RUN, _RUN_FINISHED
libs/test-support/src/routes/test-support/migration-runs.ts  # + delete fixture artefacts, search rows and blobs
apps/web/helm/values.yaml, values.dev.yaml, .env.example     # PIP_DATA_MANAGEMENT_URL, MIGRATION_PUBLICATION_SOURCE
helm/cath-service/values.preview.template.yaml               # MIGRATION_PUBLICATION_SOURCE=fixture
e2e-tests/tests/system-admin/migration-publications.spec.ts
```

Page-specific en/cy files sit next to each controller. Shared status and reason labels come from `@hmcts/migration`. Welsh uses `[WELSH TRANSLATION REQUIRED: '...']` where no translation exists.

### Database changes

These go in one migration through `yarn db:migrate:dev`, named `add_publication_migration`.

- **No new tables.** Runs, tallies, skip reasons and failures reuse #1483's singular snake_case tables `migration_run`, `migration_run_tally`, `migration_run_skip` and `migration_failure`, with:
  - `area = 'PUBLICATIONS'`
  - `record_type` `ARTEFACT` and `FILE`
  - `migration_failure.source_id` set to the OG `artefactId`. For a file failure, it's the file name, with `parent_source_id` set to the `artefactId`
- `migration_run.source_summary Json?` (`@map("source_summary")`) holds the OG totals per run: artefacts, flat files, files and bytes from the manifests, and a count per provenance. It feeds the summary panel's OG column and breakdown. It's nullable, so it doesn't affect Users.
- `artefact`: `@@index([locationId, listTypeId, contentDate])` for the batched supersede-key lookup. The existing `createArtefact` lookup benefits too.
- `options` is `Json`, parsed by `publications/options-validation.ts`: `{ scope, dateFrom, dateTo, sourceSystems[], includeExpired, artefactId }`.

### Pages and routes

Every handler is `[requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`. A `runId` that isn't a UUID returns 404.

| URL | Method | Purpose |
|---|---|---|
| `/migration` | GET | Existing. Add the tile "Publications" |
| `/migration-publications` | GET | `recoverStaleRuns()`. Shows the summary panel, the options form (disabled with an inset while any migration is active, or when the source isn't configured), and the 20 most recent `PUBLICATIONS` runs |
| `/migration-publications` | POST | Validate. `action=dryRun` acquires the lock, starts a `DRY_RUN` and redirects to the run page. `action=start` stores the options in the session and redirects to the confirm page |
| `/migration-publications-confirm` | GET | Options come from the session (otherwise redirect back). Fetches the metadata (interactive limits) and shows the number of artefacts, JSON payloads, flat files and the total payload size (from `payloadSize`), plus the "generated PDF and Excel files are counted during the run" text (clarification 2). For an individual publication, it shows a summary list (ID, list type, location, provenance, sensitivity, language, content and display dates, expired tag) and the expected files table |
| `/migration-publications-confirm` | POST | `confirm`: acquire the lock, start `MIGRATE` and redirect to the run page. `cancel`: back to the publications page |
| `/migration-publications-run/:runId` | GET | Options, status tag, and an artefacts and files tally table (migrated, skipped, failed, plus total bytes copied). Then "Why records were skipped", and the failures accordion by reason (reusing `findFailureSections`) with a CSV link per reason. A Refresh link while the run is in progress (no meta refresh) |
| `/migration-publications-run/:runId/failures` | GET | `text/csv` with every failure, or one reason with `?reason=`. Columns: artefact ID, record type, file name, reason and detail. Uses `escapeFormulae` |

**Options form:**
- A radios fieldset, "Which publications do you want to migrate?":
  - **All publications**
  - **Publications between dates**, which reveals two `govukDateInput`s (`dateFrom`, `dateTo`). The hint reads: "Includes publications whose content date, or any part of whose display period, falls between these dates."
  - **Individual publication**, which reveals `govukInput` "OG CaTH artefact ID"
- Checkboxes, "Source systems (optional)": SNL, COMMON_PLATFORM, CP_CATH, PDDA, MANUAL_UPLOAD, and "Other source systems". Leaving them all unticked means all systems. They are ignored for an individual publication.
- One checkbox: "Include expired publications" (display-to date in the past).
- Buttons: **Dry run** first, so Enter takes the safe action, then **Start migration** (`govuk-button--warning`).

The individual preview is on the confirm page, not inline (1483 decision 11), so no third submit button hijacks Enter.

**Summary panel** (`govukSummaryList` and a `govukTable` with numeric columns): OG and AI CaTH counts for artefacts, publication files and flat files; a table by source system; New data available; and the last run (time, admin, status).

**Status tags:** Completed `--green`, In progress `--blue`, Failed `--red`, Completed with errors `--orange`. A separate grey "Dry run" tag shows the type. Every tag has a text label.

### Validation (server-side, `novalidate`, `govukErrorSummary` and inline messages)

- Scope required: "Select which publications you want to migrate".
- Dates: `parseDate` from `@hmcts/web-core`, as in 1483.
  - Both are required: "Enter the from date" / "Enter the to date".
  - Partial date: "The from date must include a month".
  - Real date: "The from date must be a real date".
  - From after To: "The from date must be the same as or before the to date".
  - Future dates are allowed, because display periods run into the future.
- Artefact ID: required, "Enter an artefact ID". It must be a UUID: "Enter an artefact ID in the correct format, like 1b2c3d4e-…".
- Source systems: only values from the allowed list are accepted. Anything else is ignored and logged.
- Re-render with `data: req.body`.

### Configuration

| Variable | Kind | Value |
|---|---|---|
| `PIP_DATA_MANAGEMENT_URL` | New, plain env | `https://pip-data-management.{{ if ne env prod }}<pip env>.{{ end }}platform.hmcts.net`, the same template as `PIP_ACCOUNT_MANAGEMENT_URL`. The PROD host is to be confirmed (clarification 10). Locally it's `http://localhost:8090` |
| `PIP_DATA_MANAGEMENT_SCOPE`, `PIP_API_CLIENT_ID`/`_SECRET`, `AZURE_TENANT_ID` | Existing Key Vault | Unchanged |
| `MIGRATION_PUBLICATION_SOURCE` | New, plain env | `http` or `fixture`. Unset means not configured |

### API endpoints

There are no new public API endpoints. The only change is to the test-support cleanup route (non-production only).

## 3. Error Handling & Edge Cases

| Scenario | Behaviour |
|---|---|
| Source not configured | Inset text "Migration of publications from OG CaTH is not configured in this environment" and no form. POSTs return the same page |
| OG unreachable on the confirm page or the individual lookup | Error summary "OG CaTH could not be reached. Try again later." `console.error` logs the host and status only |
| OG unreachable mid-run (timeout, or 5xx or 429 after 3 tries with backoff and `Retry-After`) | `FAILED` / `SOURCE_UNAVAILABLE`. Days already done stay done. Re-running is safe |
| 401/403 (for example, no `api.request.admin` role) | `FAILED` / `SOURCE_UNAUTHORISED`. Not retried |
| The files endpoint returns 400 or a corrupt zip (bad central directory, or no `manifest.json`) | Every selected artefact that day fails with `FILE_ERROR` and the run carries on. If every day fails, it's `SOURCE_UNAVAILABLE` |
| CRC-32 mismatch, or size not equal to the manifest | That artefact fails with `FILE_SIZE_MISMATCH` (detail: expected and actual bytes). Nothing is uploaded or written |
| Payload `NOT_FOUND` or `ERROR` in the manifest | The artefact fails with `FILE_MISSING` or `FILE_ERROR`. There's no DB write |
| PDF or Excel `NOT_FOUND` | The file fails with `FILE_MISSING`. The artefact still migrates and the run ends `COMPLETED_WITH_ERRORS` (clarification 6) |
| `ADDITIONAL_PDF` | File skipped with `ADDITIONAL_PDF_NOT_SUPPORTED` |
| Read-back size or MD5 differs after upload | Retry once, then `FILE_VERIFY_FAILED`. A new artefact's uploaded blobs are deleted. There's no DB write |
| DB transaction fails after the upload | `WRITE_FAILED`. Uploaded blobs for a new artefact are deleted. An update keeps its prior row, and its blobs are re-copied on the next run |
| JSON payload invalid or fails the AI CaTH schema | `INVALID_PAYLOAD` (detail: the first schema error path, never values) |
| Unmapped list type, location (including `NoMatch`), type, sensitivity, language or dates | The failure reason is in the mapping table. Nothing is uploaded |
| Same artefact ID, OG not newer / OG newer | Skip `ALREADY_IN_AI_CATH` / update |
| Same supersede key, different ID | Skip `SAME_PUBLICATION_IN_AI_CATH` |
| An artefact appears in the metadata but not in its day's manifest (OG changed it between calls) | Fail `FILE_MISSING` with the detail "not in manifest". A later run picks it up |
| An artefact is in the manifest but wasn't selected | Ignored. It is not counted |
| Failure threshold | Generalised `isThresholdExceeded` for `ARTEFACT`: more than 10% once 100 have been processed, or 500 in total, gives `FAILED` / `THRESHOLD_EXCEEDED`. Dry runs never stop on it. File failures don't count towards it |
| A Users or another Publications run is already active | `P2002` gives the "A migration is already in progress, started by … at …" banner, and the form is disabled |
| Pod killed or SIGTERM | Stale heartbeat gives `INTERRUPTED` (as in 1483). SIGTERM finishes the current artefact, then stops. The temp zip is removed by `dispose()` in `finally`. A killed pod loses its tmp anyway |
| Temp disk full (`ENOSPC`) | That day fails with `FILE_ERROR` (detail "temp storage"), and the run stops `FAILED` / `UNEXPECTED_ERROR` |
| Empty selection | The confirm page shows 0, and Confirm is allowed. The run completes with zero tallies |
| Individual artefact not found, or excluded (an unmapped type, say) | Field error "No publication found in OG CaTH with that artefact ID". An excluded one is still previewed, with its mapping errors listed |
| Session lost before confirm | Redirect to `/migration-publications` |
| Hidden list type | Migrated. No notifications are sent in any case |
| CSV injection | `escapeFormulae: true` |
| Personal data | `searchData` case names are written only to `artefact_search`. They are never written to failures, CSV, logs or audit |

## 4. Acceptance Criteria Mapping

| AC | How it's met | Verification |
|---|---|---|
| Only System Admins can see and use the Migration > Publications tile | The tile is on `/migration` (system admin only), and every new handler has the `requireRole([SYSTEM_ADMIN])` array | Controller tests assert the middleware arrays. E2E journey B: an internal admin is redirected |
| A dry run validates and reports without writing data | `DRY_RUN` runs metadata, mapping, the day bundles, the manifest, size and CRC checks and JSON validation. It skips the upload and `writeMigratedArtefact`. Only run, tally, skip and failure rows are written | Unit test: no `uploadBlob` or `artefact`/`artefact_search` writes in a dry run. E2E A: the AI CaTH counts are unchanged after the dry run, and the CSV of failures downloads |
| All, date range, source system, date range with source system, and individual all work | `selection.ts` filters plus one runner | Table-driven unit tests per scope against the fixture with exact tallies. E2E A (source-system run, then all) and B (individual) |
| DB records and blob files, including flat files, are migrated together and every file is checked against the original | Per-artefact order: verify, then upload and read back, then the DB transaction. Flat files go to `artefact/<id>` with `sourceArtefactId` carrying the extension | Unit: a size mismatch, CRC failure, read-back mismatch or DB failure each leaves no `artefact` row. E2E A: the migrated flat file and JSON list open from the public summary page |
| Re-running creates no duplicates | OG `artefactId` kept, the `lastReceivedDate` comparison, and the supersede-key skip | Unit: second-run behaviour. E2E A: a second "all" run reports 0 migrated |
| Run history and failures are shown, and the audit log is updated | History table, run page, accordion, CSV, and start and finish audit entries | Template tests (every tag, sections, empty state). CSV unit test. E2E A: the Audit Log Viewer shows the entries |
| WCAG 2.2 AA, GOV.UK error summary | GOV.UK macros, fieldsets and legends, linked error summary, text tags, no auto refresh, Dry run as the default button | Axe (`wcag22aa`) on each page in E2E. Template tests for the error summary `href`s |

## 5. Test Scenarios

There's one scenario per journey. Each maps to tasks marked `[P#]`. Unit tests are in `libs/*`, controller and `.njk.test.ts` tests (`createTestEnvironment`/`render`, Cheerio, en/cy parity) are in `apps/web`, and E2E is in `e2e-tests/tests/system-admin/migration-publications.spec.ts`.

| # | Journey | Unit | Template | E2E |
|---|---|---|---|---|
| P1 | A System Admin reaches Migration > Publications, and other roles can't | `requireRole` arrays | `/migration` shows 3 tiles with en/cy | B |
| P2 | Dry run all publications: counts, failures, nothing written | Runner `DRY_RUN` makes no writes. Tallies and skips | Run page with the Dry run tag | A |
| P3 | Migrate by source system through confirm, then all publications | Selection filters, lock, `MIGRATE`, final status, audit | Confirm counts and size. History tags | A |
| P4 | Migrate by date range, and date range with source system, including validation errors | `options-validation`, the content and display overlap rule, inclusive boundaries | Error summary links, conditional reveals | A (validation errors) |
| P5 | Migrate an individual publication: not found, preview, migrate | UUID validation, `findPublication`, preview view model | Confirm summary list and expected files | B |
| P6 | Expired publications excluded by default, included when ticked | `filterPublications` on `displayTo` | Checkbox state kept | A (expired fixture absent from the first run) |
| P7 | Files verified before the DB write, so no orphan records | Size, CRC, read-back and MD5 mismatch, DB failure leading to blob cleanup, flat-file extension | | A (flat file opens) |
| P8 | Re-run creates no duplicates, and OG newer gives an update | Existing ID, newer date, supersede key | | A (second run 0 migrated) |
| P9 | Summary panel and New data available | `getPublicationMigrationSummary`: OG from `source_summary`, AI live, breakdown, dry run out of date | Summary list and breakdown table | A |
| P10 | Run history, failure details, CSV and audit | CSV columns and en/cy, `escapeFormulae`, failure sections | Accordion sections, per-reason CSV link | A |
| P11 | Mapping failures: list type, location/NoMatch, type, sensitivity INTERNAL, language, dates, invalid payload, missing blob (not in the AC) | `mapPublication` table tests | Reason labels en/cy | A (fixture includes each) |
| P12 | OG unreachable, unauthorised, or a corrupt zip (not in the AC) | `data-management.ts` retry and backoff, `http-source` corrupt zip and missing manifest | "Could not be reached", "not configured" | |
| P13 | Another migration active, or the pod stops mid-run (not in the AC) | Lock `P2002` across areas, SIGTERM stop, `dispose()` in `finally`, `ENOSPC` | Banner and disabled form, Interrupted tag | |
| P14 | Failure threshold stops the run (not in the AC) | Generalised `isThresholdExceeded` boundaries for `ARTEFACT` | Failed tag "Stopped: too many failures" | |
| P15 | Welsh and accessibility | Locale parity | Welsh render of each template | Axe and `?lng=cy` inline in A and B |

**E2E: two tests, serial, because of the global lock.** They must also run serially with `migration-users.spec.ts`, so they go in the same Playwright project or group.
- **A** "system admin dry runs and migrates publications without duplicates @nightly":
  - Validation: submit with no scope, then From after To.
  - Welsh check and axe.
  - Dry run all and poll until Completed with errors. Check the counts, the failure sections and both CSVs.
  - Start a migration for MANUAL_UPLOAD only, confirm, poll, and check the counts.
  - Start all, confirm, poll, and open a migrated flat file and a JSON list from the public site.
  - Run all again and check 0 migrated.
  - Audit Log Viewer.
- **B** "system admin migrates an individual publication @nightly": an unknown ID gives an error. Enter a fixture ID, check the preview, confirm and poll. Welsh and axe on confirm. An internal admin is redirected.
- Cleanup goes through the test-support route in `afterAll` and `global-teardown.ts`.

## 6. Risks

- **The contract is new and unproven.** It was merged on 2026-11-30 and isn't verified on SDS staging. The `api.request.admin` role on PIP frontend's client is assumed.
- **The metadata response is unpaged.** The confirm page and the individual lookup fetch every OG artefact inside a request. Measure it in AAT. The fallback is to ask PIP for paging, an `artefactId` filter and a count.
- **Volume.** Bytes are moved through a web pod, a full run may take hours, and deploys interrupt it. Measure in AAT, then decide on the crons fallback.
- **Integrity is size and CRC only** until PIP adds hashes. That's weaker than "checked against the hash of the original".
- **Dry runs are expensive.** A dry run downloads the files too, to validate payloads and blobs. A manifest-only endpoint would make it cheap.

## 7. CLARIFICATIONS NEEDED

**Scope (challenge).** This ticket is too large for one PR. It covers a new source client with zip handling, a mapping pipeline, file verification, four selection modes, a dry run, a confirm page, a summary panel, run history and failures. That's roughly the size of #1483, plus file transfer. Suggested split, each depending on #1483 being merged:
- **#1484a, Publications core:** the data-management client, the day-bundle source and fixture, mapping, verification, the runner (all, date range, source systems, expired), dry run, confirm, run page, failures CSV, audit, and history. This covers every AC except individual.
- **#1484b, Individual publication:** artefact ID search, preview and single migration (also used to fix #1485 mismatches). It's cheap once PIP adds an `artefactId` filter (clarification 3).
- **#1484c, Summary panel:** OG compared with AI counts, the breakdown by source system, New data available, and `source_summary`. Not in the AC. It can follow.
- **A PIP (SDS) ticket** for the contract gaps in clarifications 2 to 4.

**Blocking: SDS / PIP Data Management**
1. **Resolved (section 0, decision 2): the button is kept.** ~~**Check for new data:** #1483 removed it in favour of "New data available from the latest all-users dry run" (1483 decision 10). Should Publications align? **Default: yes.** There's no Check button, and the ticket's button is dropped.~~
2. **Counts and sizes before a run:** there's no manifest-only or count endpoint, so the confirm page can't show total file count or size without downloading every zip. Can PIP add `GET /migration-support/publication/files/manifest` (same filters, with sizes)? Until then, the confirm page shows artefacts and payload size only (`payloadSize`: confirm its unit, KB or bytes).
3. **Filters:** can `/publication` and `/publication/files` accept `artefactId` (individual) and `provenance` (source system)? Without them, an individual or source-system run downloads whole days. Should content and display date filters stay CaTH-side? **Default: yes.**
4. **Hash:** can the manifest include `sha256` per file (calculated from the stored blob), so CaTH can verify against the original rather than relying on size plus CRC?
5. **Deployment and auth:** is `/migration-support/publication*` deployed on staging, and with `ENABLE_MIGRATION_SUPPORT_API=true` in PROD? Does PIP frontend's client token (`pip-frontend-id`) carry `api.request.admin` for data management?
6. **Generated files:** copy OG's PDF and Excel (default), or regenerate with AI CaTH's generators? And what should happen to `ADDITIONAL_PDF` (`_cy.pdf`), which AI CaTH has no slot for? **Default: skipped and counted.** If a PDF is missing in OG, should the artefact still migrate? **Default: yes, with a file failure.**
7. **Dual running:** does AI CaTH already receive live publications for the same courts? If so, an AI CaTH artefact with the same supersede key wins. **Default: skip with `SAME_PUBLICATION_IN_AI_CATH`.** Confirm.
8. **Locations:** should `NoMatch<id>` artefacts fail (default, per the ticket), or migrate as `NoMatch` like AI CaTH ingestion does?
9. **Mapping gaps:** should `Sensitivity.INTERNAL`, `JUDGEMENTS_AND_OUTCOMES` and `GENERAL_PUBLICATION` be failed (default) or mapped? Are OG `listType` enum names identical to AI CaTH `list_types.name` for every list type? Any renames go in one table in `mapping.ts`.
10. **Dates:** are OG `contentDate`, `displayFrom` and `displayTo` stored in UTC? The `'Z'` is a literal in the `@JsonFormat`. **Default: UTC, with `contentDate` taken as the Europe/London date.** Is the PROD `pip-data-management` host also without an environment segment?
11. **Expired:** does OG's archiving job remove expired artefacts and their blobs, so that "include expired" covers only those not yet archived?

**Non-blocking: CaTH / Platform**
12. **Web pod ephemeral storage:** is there enough temp disk for the largest single day's zip? Is the root filesystem writable, or do we need an `emptyDir` mount? Measure in AAT.
13. **Date range meaning:** the plan matches content date in range **or** a display period that overlaps the range. Confirm.
14. **Run duration:** if AAT shows a full run takes longer than about an hour on a web pod, is it acceptable to add the `apps/crons` `QUEUED`-run picker as a follow-up?

### Added after code review (2026-12-01)

Each item below has a code mitigation in place; the owner or SDS needs to confirm or overrule it. Item IDs are from `review.md`.

**Blocking: SDS / PIP Data Management**

15. **(H9) Date filter semantics.** Runs group artefacts by UTC last-received day and call `/publication/files` with `from = to = day`. If PIP reads the dates in Europe/London time, or treats `to` as exclusive midnight, artefacts go missing from their day's manifest. **Mitigation:** an artefact that maps but is not in its day's manifest is retried with one download of `day-1 .. day+1` before it fails `FILE_MISSING` ("not in the manifest for D-1 to D+1"). The retry logs a warning with the count. Confirm the semantics with SDS. If they are not UTC-inclusive, change the grouping so each day costs one download, not two.
16. **(H9) `payloadSize` unit.** This is assumed to be kilobytes. All conversions go through `OG_PAYLOAD_SIZE_UNIT_BYTES` (`libs/migration/src/publications/selection.ts`). Confirm the unit with SDS.
17. **(H2) Welsh additional PDF (`_cy.pdf`).** This is not migrated. AI CaTH stores one PDF per artefact. Adding `<id>_cy.pdf` would orphan the file, because the artefact delete and supersede paths (`libs/publication`) only delete `<id>.pdf`. Each such file is counted as a file skip, with the explicit reason "Welsh PDF (_cy.pdf) not migrated: AI CaTH has nowhere to keep a second PDF for a publication", on the run page and in the tallies. The confirm page says so too. Migrating it needs a change to publication core, which is outside this ticket. Owner decision needed.
18. **(H2) A manifest file with no `size`.** It is still copied, because its CRC-32 is checked. It is counted separately as "Files checked by CRC-32 only, as OG CaTH gave no size for them" on the run page (`source_summary.checksumOnlyFiles`), so it is never silent. Confirm whether such files should fail instead. A one-line change in `file-verification.ts` would do it.
19. **(H6) Unpaged metadata in requests.** OG's catalogue is now fetched once per admin action: Start migration (POST) and Check for new data (POST). The result is cached in the session (`pendingConfirmation`, `newDataCheck`). Confirm page GETs, reloads and the Welsh toggle never call PIP. There is still one 20 s interactive fetch per action. A timeout shows "OG CaTH took too long to answer…", separately from "could not be reached". A count endpoint and an `artefactId` filter from PIP (clarification 3) would remove the full fetch.

**Owner sign-off: features reduced by the contract (H5)**

20. **Confirm page:** it counts artefacts, JSON payloads, flat files and the payload size. Generated PDF, Excel and Welsh PDF files are not counted before the run. The page now says so ("These figures come from OG CaTH's list of publications…").
21. **Individual preview:** it lists only the payload file. The page now says that any PDF, Excel or Welsh PDF is found when the run downloads the day.
22. **Summary:** the AI CaTH "Publication files" cell stays "Not tracked", with the hint "AI CaTH does not keep a count of its PDF and Excel files, so its publication files are not tracked."
23. **Check for new data:** it counts artefacts, not files, and compares with AI CaTH now, not with the last run. The summary row now says "…before their files are checked", with a hint underneath stating exactly that.
24. **(H4)** OG "Publication files" figures now come only from a finished run with scope ALL, no source-system filter and `includeExpired: true`. The hint says so. Until such a run exists, the cell shows "Not counted yet".

**Owner sign-off: behaviour changes in Publications code**

25. **(S1) Failure threshold.** Artefacts that fail for OG data reasons (`INVALID_ARTEFACT_ID`, `LIST_TYPE_NOT_FOUND`, `LOCATION_NOT_FOUND`, `UNMAPPED_*`, `INVALID_DATES`) no longer count towards the 10%/500 threshold. File, payload, storage and write failures still count. Without this, a real all-publications run could stop on expected data quality alone. The rule itself (`run/failure-threshold.ts`) is unchanged.
26. **(H3) Update path.** AI CaTH has no column naming an artefact's blob (it reads `artefact/<id>`, `publications/<id>.pdf|.xlsx`), so "versioned blob names" would need a change to publication core. Instead, an update follows these steps:
    1. Stage the new files under `migration-staging/<runId>/…` in the same container and verify them (MD5 read-back). This step writes nothing AI CaTH reads.
    2. Snapshot AI CaTH's row, and download its current files into memory.
    3. Commit the row, holding back two fields: the more restrictive of the old and new sensitivity, and AI CaTH's old `last_received_date`.
    4. Overwrite the live blobs from the verified bytes.
    5. Write the final sensitivity and `last_received_date`.
    6. Delete the staged copies, then any generated file OG CaTH no longer lists.

    A failure before step 3 deletes only the staged copies. If the payload cannot replace the live one in step 4, the old blob and the old row are put back. A generated file that cannot be read, staged or replaced is kept as it was and reported as a file failure. Because the old `last_received_date` is held back until step 5, any part-finished update is retried on the next run. Staged blobs left behind by a killed pod sit under the `migration-staging/` prefix, and nothing serves them. A clean-up job could follow.
27. **(H7) Download caps.** These are configurable, with the defaults shown in `apps/web/.env.example`: zip 4096 MB, entry 256 MB, total uncompressed 8192 MB, 100,000 entries, and 1024 MB of free temp space kept in reserve. Before each download, the run checks free space with `statfs`, and caps the download at whichever is smaller: free space minus the reserve, or the zip cap.
    - A day over a cap fails with `FILE_LIMIT_EXCEEDED` and the run carries on.
    - Too little temp space fails with `TEMP_STORAGE_LOW` and stops the run.
    - The partial zip is always removed.
28. **(H7) Pod ephemeral storage.** The `hmcts/nodejs` 3.2.0 chart renders only `configMap` volumes, and has no `ephemeral-storage` request or limit. So an `emptyDir` with a `sizeLimit` cannot be added through `apps/web/helm/values.yaml`, and helm is unchanged. Also, `statfs` reports the node's disk, not the pod's limit, so the zip cap is what keeps a pod under its limit. **Platform needs to:** confirm the web pod's ephemeral-storage limit, set `MIGRATION_PUBLICATION_MAX_ZIP_MB` below it, or upgrade the chart to one that supports `emptyDir`.
29. **(H8) Playwright.** `migration-users.spec.ts` stays in the `chromium` project, exactly as on the base branch. `chromium` only gains a `testIgnore` for the publications spec, and restates `smoke/**` because a project-level `testIgnore` replaces the top-level one. The publications spec runs in a new `migration-publications` project with `dependencies: ["chromium"]`, `workers: 1` and `fullyParallel: false`. **Caveat:** Playwright skips a dependent project when any test in its dependency fails, so a failing chromium test skips the publications spec on that run. Confirm this is acceptable.
30. **(H1) E2E tagging.** Both migration specs keep `@nightly`, the convention `migration-users.spec.ts` uses. So `yarn test:e2e` on PR CI does not run them. They still need a nightly or preview run before merge. They have not been run locally, because local SSO fails with AADSTS50011.
31. **(S12)** The `artefact(location_id, list_type_id, content_date)` index is created without `CONCURRENTLY`. That is fine at today's size. Review it before PROD volumes.
