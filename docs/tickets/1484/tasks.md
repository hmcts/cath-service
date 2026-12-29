# #1484: Implementation Tasks

`[P#]` refers to the test scenarios in `plan.md` section 5. **Prerequisite:** #1483 (`feat/1483-migration-users`) must be merged first, because this ticket reuses `libs/migration/run/*`, the `migration_*` tables, the token cache and the SIGTERM stop. Build against the fixture source first, then prove it in AAT.

## Implementation Tasks

### Phase 0: Decisions and contract
- [x] Agree the ticket split (1484a core, 1484b individual, 1484c summary, plus a PIP contract ticket) with the ticket owner — owner decision: all in one branch (plan section 0)
- [ ] Raise or resolve clarifications 1 to 11 with SDS/PIP. They are blocking for verification (4), the confirm page sizes (2) and individual or source-system efficiency (3)
- [ ] Confirm `/migration-support/publication` and `/publication/files` are deployed on staging, and that PIP frontend's token has `api.request.admin` (clarification 5). Record the evidence in `plan.md`

### Phase 1: Schema and shared changes
- [x] `migration.prisma`: add `sourceSummary Json? @map("source_summary")` to `MigrationRun`. In `base.prisma`, add `@@index([locationId, listTypeId, contentDate])` to `Artefact`. Then run `yarn db:migrate:dev` (`add_publication_migration`) and `yarn db:generate` — migration `20261201105539_add_publication_migration`
- [x] `libs/azure-blob`: add an optional `contentMd5` to `uploadBlob` and return `contentMd5` from `getBlobProperties`, with unit tests [P7] — **deviation:** new `uploadBlobWithMd5` and `getBlobChecksum` instead of changing `uploadBlob`/`getBlobProperties` (base-branch constraint)
- [x] `libs/migration/run/failure-threshold.ts`: generalise it to take the record type (`USER`, `ARTEFACT`) and keep the Users behaviour. Add boundary tests [P14] — **deviation:** not generalised. `isThresholdExceeded` reused as is with artefact counts (same rule); threshold tests are in `publication-migration.test.ts`
- [x] Check that `run-audit.ts`, `failure-sections.ts`, `failure-csv.ts` and `run-queries.ts` are area-neutral, and parameterise them where they're Users-specific, with tests [P10] — **deviation:** not parameterised. Reused `run-lifecycle`, `run-queries`, `failure-sections`, `logRunFinished` unchanged; `run-audit.ts` gained only a `PUBLICATIONS` entry in its action map; the publications CSV is in `publications/run-report.ts`; `source_summary` queries are in `publications/run-summary-queries.ts`
- [x] Add `AuditLogAction.MIGRATE_PUBLICATIONS`, `MIGRATE_PUBLICATIONS_DRY_RUN` and `MIGRATE_PUBLICATIONS_RUN_FINISHED` [P10] — plus `MIGRATE_PUBLICATIONS_CHECK_NEW_DATA` for decision 2
- [x] Shared locales in `libs/migration/src/locales/{en,cy}.ts`: record types `ARTEFACT`/`FILE`, scope labels, and the skip and failure reasons from plan sections 1 and 3. Add a parity test [P15] — **deviation:** new `locales/publications/{en,cy}.ts` (spreading the shared locale), so the Users locale test is untouched; parity test in `locales/publications/locales.test.ts`

### Phase 2: PIP Data Management client
- [x] `libs/pip-api-client/src/data-management.ts`, with `getMigrationPublications(filter, mode)`:
  - `PIP_DATA_MANAGEMENT_URL` and `_SCOPE`, using the cached token
  - interactive and background limits
  - 429 `Retry-After` and 5xx backoff (3 tries)
  - 401/403 reported as unauthorised
  - logs status only
- [x] Also in `data-management.ts`: `downloadMigrationPublicationFiles(day, destPath)`, which streams the zip to a file with a timeout and the same retry, and exports `isMigrationPublicationsSourceConfigured()`. Add unit tests with mocked `fetch` [P12]

### Phase 3: Publications pipeline (fixture first)
- [x] `publications/source.ts`: `PublicationSource`, `FileBundle`, the contract types and `SourceUnavailableError`
- [x] `publications/fixture-source.ts`: deterministic data across several days, covering [P2, P6, P7, P11]: — 15 artefacts over 3 days (CRC failure added)
  - a JSON list, a flat file with and without an extension, Welsh and bilingual items
  - an expired item, several provenances, `NoMatch` and unknown locations, an unknown list type
  - `INTERNAL` sensitivity, a `GENERAL_PUBLICATION`, invalid JSON
  - a payload `NOT_FOUND`, a missing PDF, an `ADDITIONAL_PDF` and a size mismatch
- [x] `publications/http-source.ts`: zip spool to `os.tmpdir()`, then `yauzl` reading the manifest first, CRC-checked `readEntry`, and `dispose()`. Add the pinned `yauzl` dependency and `yazl` as a devDependency. Unit tests: valid zip, missing manifest, corrupt zip, CRC error, temp file removed on error [P7, P12] — zip reading is in `zip-file-bundle.ts`; CRC-32 computed with `node:zlib` because yauzl does not check it
- [x] `publications/source-factory.ts`: `MIGRATION_PUBLICATION_SOURCE` plus the production guard, with tests [P12]
- [x] `publications/options-validation.ts`, with tests [P4, P5]:
  - scope, dates (`parseDate`), and source systems from the allowed list
  - `includeExpired`
  - artefact ID as a UUID
- [x] `publications/selection.ts`: `filterPublications` (the content/display overlap rule, source systems including "Other", expired), `groupByLastReceivedDay` (UTC) and `findPublication`, with table-driven tests [P3, P4, P5, P6]
- [x] `publications/reference-data.ts`: location IDs, the non-deleted list type name-to-ID map, and the list types with schemas, with tests [P11]
- [x] `publications/mapping.ts`: `mapPublication` with the plan section 1 tables (list type by **name**, location, type, sensitivity, `BI_LINGUAL`→`BILINGUAL`, dates in UTC and the Europe/London content date, flat-file `sourceArtefactId` extension), with table-driven tests [P11]
- [x] `publications/file-verification.ts`: size against the manifest, MD5 and SHA-256, the read-back comparison, and JSON plus `validateListTypeJson` validation, with tests [P7, P11] — CRC failure reported as `FILE_CHECKSUM_MISMATCH`; upload and read-back in `blob-copy.ts`
- [x] `publications/target-queries.ts`, with tests [P7, P8]: — `findSupersedeKeyHolders`; blob deletion is in `blob-copy.ts`
  - `findExistingByIds` and `findBySupersedeKeys`, batched per day
  - `writeMigratedArtefact` (tx: artefact upsert keeping the OG ID, `lastReceivedDate` and `supersededCount`, then replace `artefact_search`)
  - `deleteUploadedBlobs`
- [x] `publications/publication-migration.ts`: `runPublicationMigration(runId)`, covering [P2, P3, P7, P8, P12, P13, P14]: — per-artefact order in `artefact-processing.ts`, tallies in `publication-tally.ts`
  - metadata, then filter and map, then day bundles, then verify, then upload and read back, then the transaction
  - `DRY_RUN` makes no uploads or writes
  - tallies, skips, failures and heartbeat per day
  - the stop signal and threshold, with `dispose()` in `finally`
  - `source_summary` for all-publications runs
  - final status and the finish audit
  - no notifications and no third-party push
- [x] Tests for `publication-migration.ts`: idempotent second run, OG newer leads to an update, a DB failure cleans up the blobs
- [x] `publications/preview.ts`: counts, payload size, and the individual detail with expected files, with tests [P3, P5]
- [x] `publications/summary.ts`: OG figures from the latest run's `source_summary` (the metadata call is unfiltered, so every run's summary covers all of OG CaTH), AI counts and breakdown live, with tests [P9]. New data available comes from the **Check for new data** button (ticket owner decision 2), not from a dry run
- [x] **Check for new data** (ticket owner decision 2): `checkForNewPublications(options)` in `publications/preview.ts` fetches the OG metadata (interactive), applies the selected filters, plans each artefact against AI CaTH (not yet in AI CaTH, newer in OG CaTH, already there, cannot be mapped) and returns the counts. No file is read, no run row is written; the request is audited [P9]
- [x] `publications/run-report.ts`: recent runs, the run view, the options description and the failure CSV (artefact ID, record type, file name, reason, detail, `escapeFormulae`), with tests [P10]
- [x] `publications/session.ts`, and the exports from `libs/migration/src/index.ts`

### Phase 4: Pages (apps/web)
- [x] `/migration`: add the "Publications" tile (en/cy), and update `index.test.ts` and `index.njk.test.ts` [P1]
- [x] `migration-publications/`: controller (GET: recover, summary, form, history; POST: validate, then dry run or confirm), `index.njk` (summary list, breakdown table, radios with conditional reveals, checkboxes, Dry run before Start migration, history table with tags, banners), en/cy, plus `index.test.ts` and `index.njk.test.ts` (error summary, not configured, active-run banner, every tag, Welsh, parity) [P1, P3, P4, P6, P9, P13, P15]
- [x] `migration-publications-confirm/`, plus tests (no session leads to a redirect, unreachable shows an error, the not-found field error, the lock is taken by another area) [P3, P5, P12, P13]:
  - controller: GET shows the counts and size and the individual preview; POST confirms or cancels
  - template, en/cy
- [x] `migration-publications-run/[runId]/`, plus tests (UUID 404, sections, empty state, Welsh) [P2, P10, P11, P13, P14]:
  - run detail: tallies including bytes, skip reasons, failure accordion, Refresh link
  - `failures.ts` CSV (all, or per reason, with a 404 for a reason not in the run)
- [x] Every handler is `[requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`, and controller tests assert the arrays [P1]

### Phase 5: Config, E2E and cleanup
- [x] Helm (`apps/web/helm/values.yaml`, `values.dev.yaml`): `PIP_DATA_MANAGEMENT_URL` (templated, with the PROD host per clarification 10) and `MIGRATION_PUBLICATION_SOURCE=http`. Preview: `fixture`. Add both to `.env.example`
- [ ] Check web pod temp storage: whether the root filesystem is writable, its size, and whether an `emptyDir` is needed (clarification 12) [P13] — code caps added (clarification 27); the chart cannot mount an `emptyDir`, so Platform must confirm the limit (clarification 28)
- [x] Test-support `migration-runs.ts`: also delete the fixture artefacts, their `artefact_search` rows and blobs, and the `PUBLICATIONS` runs. Add tests — **deviation:** new route `migration-publications.ts` (+ test, + teardown and util); `migration-runs.ts` unchanged
- [x] `e2e-tests/tests/system-admin/migration-publications.spec.ts`: journeys A and B (plan section 5), serial with `migration-users.spec.ts`, with axe and Welsh inline [P1–P11, P15] — serial through a new `migration` Playwright project (`workers: 1`); `migration-users.spec.ts` unchanged
- [x] Update the tile list in `system-admin-dashboard.spec.ts` and the migration hub if any spec asserts it [P1] — the dashboard spec counts dashboard tiles (unchanged); the hub tile count is only asserted in the hub's unit/template tests, extended
- [ ] Run `yarn lint:fix`, `yarn test` and the E2E suite, and keep coverage on `libs/migration/publications` above 80% — lint, `yarn test` and coverage (99%) done; **E2E not yet run**: locally, SSO sign-in fails with AADSTS50011 (`https://localhost:8080/sso/return` is not a registered redirect URI), so the spec needs a preview/CI run

### Phase 6: AAT verification
- [ ] Dry run all publications in AAT against SDS staging. Record the metadata response size and time, the largest day's zip size, the temp disk used, and the total duration
- [ ] Migrate one individual publication and one source system in AAT. Check that a flat file and a JSON list render and download from AI CaTH, and that the PDF and Excel are served
- [ ] Re-run and confirm 0 migrated. Check the Audit Log Viewer entries
- [ ] Decide on the crons fallback (clarification 14), and record the outcome in `plan.md`
