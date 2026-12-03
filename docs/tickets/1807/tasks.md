# #1807: Tasks

> **Plan change (2026-12-02):** PR A no longer removes the location seed. Seeded locations stay
> as they are. Clearing them and loading OG's locations moves to a separate location-migration
> ticket. PR A now only adds the OG export converter
> (`libs/location/reference-data/convert-og-reference-data.ts`), which that ticket will use.
> The seed removal, the CSV loader, ui-baseline, E2E and ops runbook sections below are superseded.

## Implementation Tasks

### PR A: locations (branch from `master`, ships first and independently)

- [x] Commit no reference data CSV: they are shared within the team and `libs/location/reference-data/*.csv` is git-ignored. CSVs (AAT, DEMO, PERFTEST) are generated with the converter, keeping test courts 999 and 9999. Commit the converter as `libs/location/reference-data/convert-og-reference-data.ts`, taking input and output paths as arguments
- [x] Converter: add the `Employment Tribunal` sub-jurisdiction to courts whose name contains "Employment Tribunal" (e.g. DEMO 310), and list each one in the conversion report as a deliberate deviation from OG. Regenerate the three CSVs. The guard test checks that at least one location in DEMO and PERFTEST has `Employment Tribunal`
- [x] ~~Guard test for committed CSVs~~ dropped: no CSV is committed
- [x] `libs/location/src/location-data.ts`: remove `locations` and `SeedLocation`, and add `locationMetadata` (SJP, location 9)
- [x] `apps/postgres/prisma/generate-seed-sql.ts`: remove the location realign, location, reference, region-junction and sub-jurisdiction-junction SQL. Make the metadata insert conditional on the location existing. Update `generate-seed-sql.test.ts`: no location statements, conditional metadata, FK order (test scenario 2)
- [x] `libs/location/src/seed-data.ts`: drop the location upserts and `locationCount` from `shouldSeed`. Metadata is upserted only when the location exists. Update `seed-data.test.ts`
- [x] `libs/system-admin-pages/src/reference-data-upload/services/csv-load-service.ts`: add `loadReferenceDataCsv(buffer)` (parse, validate, upsert). Export it from `index.ts`. Unit tests cover success, parse errors, validation errors with nothing written, and idempotent re-run (test scenario 1)
- [x] `upload-repository.ts`: set an explicit `$transaction` timeout. Test that it is passed. Manually check a 365-row upload (test scenario 3)
- [x] `scripts/seed-locations.mts`: takes the CSV path as an argument, calls `loadReferenceDataCsv`, then the SJP metadata seed. On failure, exit 1 and print the reset hint. Add root `db:seed:locations` (not part of `dev:up`, because no CSV is committed). `.mts` because the root package is CommonJS and `@hmcts/location` uses top-level await.
- [x] ui-baseline: move the 27 courts to `apps/ui-baseline/fixtures/fixture-locations.ts`. Switch `cath/journeys/steps.ts`, `cath/run.ts`, `pip/journeys/steps.ts`, `pip/seed.ts` and `fixtures/generate.ts` to it, and update the `generate.test.ts` and `pip/seed.test.ts` mocks. In `cath/seed.ts`, copy the fixture courts at fresh IDs in local mode too (`createRunLocations`), and put local sign-in records on the run's courts. Update the `publications.json` `$comment` and `ARCHITECTURE.md` (test scenario 4)
- [x] Run `yarn test` and the E2E suite against a fresh database seeded via `generate-seed-sql.ts` only (like nightly). Confirm `account-home.spec.ts` (locationId=9) and the reference-data specs pass. Fix anything that relied on IDs 1-27
- [x] Update CLAUDE.md "List Type Implementation" item 7: locations come from team-shared (not committed) reference data CSVs, loaded with `yarn db:seed:locations <csv>` or the reference data upload, not `location-data.ts` (approved)
- [x] Manual check: fresh local database, run `db:seed` then `db:seed:locations`. Verify 290 locations, no `seedref_*` rows and the SJP caution on `/summary-of-publications?locationId=9`. Error paths: run before `db:seed`, and run on a legacy database (test scenario 1)
- [x] `yarn lint:fix`, then open PR A with the ops runbook (per environment: deploy, clear 1-27 and the data on them, upload CSV, redeploy for SJP metadata). PR not opened (not requested); runbook is in `docs/tickets/1807/ops-runbook.md`
- [ ] After merge: run the ops step on AAT, DEMO and PERFTEST

### PR B: migration (on `feat/1484-migration-publications`, after PR A merges and #1811 is rebased)

- [ ] Rebase `feat/1484-migration-publications` on master (picks up PR A)
- [ ] Schema: add `MigrationRecordNote` to `libs/postgres-prisma/prisma/schema/migration.prisma`, then run `yarn db:migrate:dev` and commit the migration. Add insert and query functions in `libs/migration/src/run/run-queries.ts`, with tests
- [ ] `mapping.ts`: exclusion reasons and constants (test location IDs, NoMatch prefix, test provenances, excluded list types, no-page JSON list types, OG locations without reference data 4-8, 10, 12); `LIST_TYPE_RENAMES`; `GENERAL_PUBLICATION` to `LIST`; `excluded` result kind with exclusion checks before failures. INVALID_PAYLOAD keeps counting towards the threshold (not in `DATA_FAILURE_REASONS`). `mapping.test.ts` gets one test per reason, the rename resolution, and the check ordering (test scenario 5)
- [ ] `payload-transforms.ts`: the 6.5 transforms (COP, IAC, mags public and standard caseUrn, mags standard DOB, mags standard multi-line `organisationName` collapsed to one line, SJP press version, SJP public forename and postcode, mags public adult sessions), the 6.4 renames (FTT tax and LR `venue/platform`, the 7 regional SSCS `fta/respondent`, CoA Civil `hearingList`, London Admin root), and the 6.4 time and date whitespace trims (field names read from each AI schema). `payload-transforms.test.ts` has one `it` per transform. Each transformed fixture passes the real AI validator. Also test no-op on an already-correct shape, no input mutation, and an unexpected shape left unchanged (test scenario 5)
- [ ] `file-verification.ts`: `validatePayload` handles string errors (`schema: <path> <rule>`) and takes parsed JSON; add `toVerified(buffer)`. Tests: IAC and FTT tax string errors name the path and rule; a sentinel payload value never appears in the detail; the no-schema string counts as valid (test scenario 5)
- [ ] `artefact-processing.ts`: handle `excluded` with a NOT_MIGRATED note; parse, transform, re-serialise only if changed, validate, and use the transformed `Verified` for upload and read-back in `migrateNew` and `migrateUpdate`; TRANSFORMED note in dry run and migration; OG `NOT_FOUND` PDF and Excel become the `NOT_IN_OG_CATH` file skip. Tests: uploaded bytes and md5 equal the transformed buffer, a read-back mismatch gives FILE_VERIFY_FAILED, update-path staging and restore, an untransformed payload stays byte-identical (test scenario 6)
- [ ] `publication-tally.ts` and `publication-migration.ts`: carry notes through `ArtefactOutcome` and `PublicationResult` and persist them with the failures. Test that the threshold ignores exclusions and still counts INVALID_PAYLOAD (test scenario 6)
- [ ] Run page `apps/web/src/pages/(system-admin)/migration-publications-run/[runId]/`: "Not migrated" (by reason, with artefact IDs) and "Changed during migration" sections, with CSV downloads (`failure-csv.ts` and `failures.ts`). `en.ts`/`cy.ts` and `libs/migration/src/locales/publications/{en,cy}.ts` labels with a key-parity test. Controller tests and `index.njk.test.ts` cover sections present and absent, in English and Welsh (test scenario 5)
- [ ] Rendering tests with transformed fixtures: mags public adult (non-empty list), FTT tax (venue/platform column), SJP public (initial and 2 postcode characters only), COP (test scenario 7)
- [ ] New-upload strictness: test that manual upload and blob-ingestion validation still reject an OG-shaped FTT tax payload. Run `libs/list-types/common` `guard.test.ts` and the list type validator tests unchanged (test scenario 8)
- [ ] `fixture-source.ts` and `e2e-tests/tests/system-admin/migration-publications.spec.ts`: move off locations 1 and 2 onto E2E-seeded IDs. Add a test-court, a rename and a transformed artefact. Assert the Not migrated and Changed sections, Welsh, and axe. Update the counts. Update the `libs/test-support` cleanup if fixture IDs change (test scenario 5)
- [ ] `yarn lint:fix`, `yarn test`, `yarn test:e2e:all` (migration spec)
- [ ] Staging verification on AAT: dry run of All publications, every source system, expired included. Confirm 0 failures, that every excluded ID is listed with its reason, the transform notes for the 16 artefacts in analysis 3.1 and 3.2, and court identity for IDs 2, 3, 21, 23 and 24 against OG
- [ ] Raise a follow-up for the PROD re-analysis and PROD CSV (no PR C needed: every decision is exclude, skip or map)
