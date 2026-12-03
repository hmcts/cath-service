# #1807: Technical plan - make a full OG CaTH publications migration succeed

> **Plan change (2026-12-02):** PR A no longer removes the location seed. Seeded locations stay
> as they are. Clearing them and loading OG's locations moves to a separate location-migration
> ticket. PR A now only adds the OG export converter
> (`libs/location/reference-data/convert-og-reference-data.ts`), which that ticket will use.
> The seed removal, the CSV loader, ui-baseline, E2E and ops runbook sections below are superseded.

Evidence: `docs/tickets/1807/analysis.md` on `feat/1484-migration-publications` (artefact IDs, field paths, OG commits).

## 1. Technical Approach

### PR split

| PR | Base | Scope | Depends on |
|---|---|---|---|
| **A: locations** | `master` | 6.1 location seed removal, converter (CSVs shared, not committed), `yarn db:seed:locations`, ui-baseline, tests, ops runbook | nothing. Ships first |
| **B: migration fixes** | `feat/1484-migration-publications` (#1811), rebased on master once A merges | 6.1 exclusions, 6.2-6.9 in `libs/migration` and `libs/list-types/common` | A merged (real OG IDs), DECISIONS |
| C | n/a | Not needed: every decision is exclude, skip or map (see DECISIONS) | n/a |

PR A doesn't touch `libs/migration`. It is safe on master because the service isn't live and the ops step resets the location data. PR B keeps every change inside the migration path. New uploads (manual upload, blob ingestion) keep using the current strict schemas.

### Key decisions

1. **Locations (decided, PR A).** AI CaTH uses OG location IDs. The deploy seed stops writing `location`, `location_reference`, `location_region` and `location_sub_jurisdiction`. Locations come only from reference data CSVs converted from OG exports. None is committed: they are shared within the team, loaded locally with `yarn db:seed:locations <csv>` and uploaded on environments through System Admin > Reference data upload. Regions, jurisdictions, sub-jurisdictions and list types are still seeded, because the upload resolves them by name.
2. **SJP caution message.** This is the only `location_metadata` the seed writes, and it belongs to location 9. OG uses ID 9 for SJP in every environment. Keep it as a `locationMetadata` entry in `location-data.ts`. Make it a conditional insert that does nothing until location 9 exists (`INSERT ... SELECT ... WHERE EXISTS`, `ON CONFLICT DO NOTHING`). Without this, SJP silently loses its caution message.
3. **Exclusions are skips, not failures.** `mapPublication` gets a third result, `{ kind: "excluded", reason, detail }`. It goes through the existing skip path (`artefactNotMigrated(..., { skipReason })`), so it appears in `migration_run_skip` and doesn't count towards the threshold. Exclusion checks run before any failure check, so a test-court artefact with a bad list type is reported as excluded.
4. **Per-artefact run notes.** Skip counts are aggregates only. The ACs need per-artefact reasons and a record of which transform was applied. Add a `MigrationRecordNote` model (`migration_record_note`: run_id, record_type, source_id, kind `NOT_MIGRATED|TRANSFORMED`, reason, detail). It holds metadata only, never payload values. `migration_failure` and its threshold stay as they are.
5. **Transforms live in the migration only.** Add `libs/migration/src/publications/payload-transforms.ts`, a registry keyed by the AI list type name. Each transform is pure: it returns a new object and a list of the transform IDs it applied. Order: parse, transform, re-serialise **only if a transform applied** (otherwise keep OG's bytes), validate, hash and upload the resulting buffer.
6. **Error detail.** Fix this in `validatePayload` (handle `createJsonValidator`'s `"field: message"` strings) rather than changing the `ValidationResult` type, which every list type package and both upload paths use. This keeps the blast radius small. Ajv messages carry schema text, not payload values.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

### PR A: locations (master)

| File | Change |
|---|---|
| `libs/location/src/location-data.ts` | Remove `locations` and the `SeedLocation` type. Add `locationMetadata: [{ locationId: 9, cautionMessage, welshCautionMessage }]` |
| `apps/postgres/prisma/generate-seed-sql.ts` | Remove the location realign, `generateLocationsSql`, `generateLocationReferencesSql`, `generateLocationRegionsSql` and `generateLocationSubJurisdictionsSql`, plus the `LOCATION_REFERENCE_PROVENANCE` and `DEFAULT_PROVENANCE_LOCATION_TYPE` constants. Metadata becomes `INSERT ... SELECT ... FROM location WHERE location_id = 9 ... ON CONFLICT (location_id) DO NOTHING` |
| `apps/postgres/prisma/generate-seed-sql.test.ts` | Remove the location fixture and its tests. Assert that no `INSERT INTO location`, `location_reference`, `location_region` or `location_sub_jurisdiction` is emitted, and that metadata is conditional |
| `libs/location/src/seed-data.ts` (+ `.test.ts`) | Drop the location upserts and the `locationCount` from `shouldSeed`. Metadata is upserted only if the location exists |
| `libs/location/reference-data/reference-data-{aat,demo,perftest}.csv` (new) | Copied from `temp/cath/referenceData_{AAT,DEMO,PERFTEST}.csv`. AAT 290 rows (from OG STG), DEMO 365, PERFTEST 364 (from OG TEST) |
| `libs/location/reference-data/convert-og-reference-data.ts` (new, see DECISIONS 10 and 12) | `temp/cath/convert.ts`, with input and output paths as arguments, so a PROD CSV can be produced the same way |
| `libs/system-admin-pages/src/reference-data-upload/services/csv-load-service.ts` (new, + test) | `loadReferenceDataCsv(buffer)`: `parseCsv`, then `validateLocationData`, then `upsertLocations`, the same path as the upload summary page. Returns `{ loaded } | { errors }`. Exported from `index.ts` |
| `libs/system-admin-pages/src/reference-data-upload/repository/upload-repository.ts` | Pass `{ timeout }` to `prisma.$transaction`. 365 rows × ~8 queries can exceed the default interactive transaction timeout of 5 s |
| `scripts/seed-locations.ts` (new) | CLI with optional arg `aat|demo|perftest` (default `aat`). Reads the CSV, calls `loadReferenceDataCsv`, then the SJP metadata seed. Exits non-zero and prints the errors on failure |
| `package.json` (root) | `"db:seed:locations": "tsx --env-file-if-exists=.env scripts/seed-locations.ts"`. Add it after `db:seed` in `dev:up` and `dev:up:nodocker` |
| `libs/location/src/reference-data-csv.test.ts` (new) | Guard: each committed CSV passes `parseCsv`, has no in-file duplicate names or provenance keys, and only names sub-jurisdictions and regions that exist in `location-data.ts` |
| `apps/ui-baseline/fixtures/fixture-locations.ts` (new) | The current 27 courts, moved here as ui-baseline-owned fixture data (IDs, names, regions, sub-jurisdictions). `publications.json` already pins location IDs 1, 2, 4, 9, 13, 14, 15, 17, 25 and 27 |
| `apps/ui-baseline/cath/journeys/steps.ts`, `cath/run.ts`, `pip/journeys/steps.ts`, `pip/seed.ts`, `fixtures/generate.ts` (+ `generate.test.ts`, `pip/seed.test.ts` mocks) | Read `fixtureLocations` instead of `locationData.locations` |
| `apps/ui-baseline/cath/seed.ts` | In local mode too, copy the fixture courts under a run-token-prefixed name at fresh IDs (`createRunLocations`), as the hosted run does, so it works against a DB holding OG's locations. Before, it relied on the deploy seed |
| `apps/ui-baseline/fixtures/publications.json` `$comment`, `apps/ui-baseline/ARCHITECTURE.md` line ~183 | Point at `fixture-locations.ts` |
| `CLAUDE.md` "List Type Implementation" item 7 | Say that `location-data.ts` no longer holds locations, and how locations are loaded. Needs the user's approval, because it is a project instruction file |

**Names check (done).** Every `SUB_JURISDICTION_NAME` and `REGION_NAME` in all three CSVs, including "Magistrates Court", "Civil Court", "Northern Ireland", "Royal Courts of Justice Group", "First-Tier Tribunal (Land Registration Tribunal)" and "First-tier Tribunal (Property Chamber) - Residential Property Division", exists in `location-data.ts`. **None are missing.** No CSV uses the seeded sub-jurisdiction "Employment Tribunal" (see DECISIONS). The CSVs have no in-file duplicate names, Welsh names or provenance keys, and no HTML. All provenances (SNL, PDDA, COMMON_PLATFORM, CP_CATH) and types (VENUE, NATIONAL, OWNING_HEARING_LOCATION) are allowed values.

**Dependents of seeded locations 1-27 (checked).**
- E2E seeds its own locations (`e2e-tests/fixtures/test-reference-data.csv`, IDs 9001-9010) and regions and sub-jurisdictions (`e2e-tests/utils/seed-reference-data.ts`, which reads `locationData` without `locations`, so it is unaffected).
- `e2e-tests/tests/verified-user/account-home.spec.ts:63` goes to `/summary-of-publications?locationId=9` but only asserts the URL. Confirm it still passes when location 9 doesn't exist (nightly CI seeds via `generate-seed-sql.ts` only).
- `apps/web/src/pages/(verified)/account-home/index.njk:22` and `(public)/view-option/index.ts:42` hard-code location 9. That still works, because OG's 9 is SJP.
- The migration fixture on #1811 (`libs/migration/src/publications/fixture-source.ts`) uses locations `"1"` and `"2"`. That is handled in PR B.
- No other non-test code references IDs 1-27.

**Ops runbook (in the PR A description), per environment (AAT, DEMO, PERFTEST):**
1. Deploy PR A.
2. Clear the old seeded data: `DELETE FROM location WHERE location_id BETWEEN 1 AND 27;`. This cascades to references, regions, sub-jurisdictions and metadata, and removes the `seedref_*` SNL rows. Also delete artefacts and location subscriptions on those IDs, or reset the database. Otherwise existing test data appears on the reassigned courts.
3. Upload `reference-data-<env>.csv` through System Admin > Reference data upload.
4. Redeploy, or run the seed job, so the SJP caution metadata is inserted now that location 9 exists.

### PR B: migration (on `feat/1484-migration-publications`)

| File | Change |
|---|---|
| `libs/migration/src/publications/mapping.ts` | Add `PUBLICATION_EXCLUSION_REASON` (`NO_MATCH_LOCATION`, `TEST_LOCATION`, `TEST_PROVENANCE`, `DEPRECATED_LIST_TYPE`, `LIST_TYPE_NOT_VIEWABLE`, `OG_LOCATION_NOT_IN_REFERENCE_DATA` for IDs 4-8, 10 and 12). Add constants `TEST_LOCATION_IDS` (996, 999, 5555), `NO_MATCH_PREFIX`, `TEST_PROVENANCES`, `EXCLUDED_LIST_TYPES` (CROWN_DAILY_LIST, CROWN_FIRM_LIST, SSCS_DAILY_LIST), `NO_PAGE_LIST_TYPES` (JSON only; flat files still migrate), and `LIST_TYPE_RENAMES` (CROWN_ADVANCE_PDDA_LIST to CROWN_ADVANCED_PDDA_LIST, INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST to INTERIM_APPLICATIONS_DAILY_CAUSE_LIST). Add `GENERAL_PUBLICATION: "LIST"` to `TYPE_MAP`. `MappingResult` gains `excluded`. `listTypeName` stores the AI name |
| `libs/migration/src/publications/payload-transforms.ts` (new, + test) | Registry `Record<aiListTypeName, PayloadTransform[]>`. 6.5: COP `courtRoomName ""`; IAC `sessionChannel []`; mags public and standard `caseUrn ""`; mags standard DOB `dd/mm/yyyy` to ISO; mags standard multi-line `organisationName` collapsed to one line (line breaks to single spaces); SJP press drop `document.version`; SJP public forename initial and postcode first 2 characters; mags public adult `sessions[]`/`blocks[]`/`cases[]` wrapped. 6.4 renames: `venue/platform` to `venuePlatform` (FTT tax, FTT LR); `fta/respondent` to `respondent` (the 7 regional SSCS lists); root `hearingList` to `dailyHearings` (Court of Appeal Civil); root `londonAdministrativeCourt` to `mainHearings`. 6.4 trims: leading `\s*` on time fields and leading and trailing on date fields, for the list types named in 6.4. The field names are taken from each AI schema's time and date patterns |
| `libs/migration/src/publications/file-verification.ts` | `validatePayload` takes a parsed object and handles string errors (`schema: <path> <rule>`). Add `toVerified(buffer)` to hash transformed bytes. Treat a `NO_SCHEMA_MESSAGE` string error as valid too |
| `libs/migration/src/publications/artefact-processing.ts` | Handle `plan.kind === "excluded"` by calling `notMigrated({ skipReason })` and writing a NOT_MIGRATED note. Add a parse, transform and validate step, and replace `payload` with the transformed `Verified` so `uploadVerified` and `isReadBackMatch` use the transformed bytes. Write a TRANSFORMED note (transform IDs) in dry run and real run alike. Generated PDF or Excel files that are `NOT_FOUND` in OG become a file skip `NOT_IN_OG_CATH`, not a `FILE_MISSING` failure |
| `libs/migration/src/publications/publication-tally.ts`, `run/run-queries.ts` | Carry notes in `ArtefactOutcome` and `PublicationResult`. Insert them in a batch with the failures |
| `libs/postgres-prisma/prisma/schema/migration.prisma` + new migration under `apps/postgres/prisma/migrations/` | `MigrationRecordNote` (`@@map("migration_record_note")`, `@@index([runId, kind, reason])`) |
| `libs/migration/src/publications/mapping.ts` `DATA_FAILURE_REASONS` | No change: INVALID_PAYLOAD keeps counting towards the threshold (DECISIONS 4) |
| `libs/migration/src/run/failure-csv.ts`, run page `apps/web/src/pages/(system-admin)/migration-publications-run/[runId]/` (`index.ts`, `index.njk`, `failures.ts`, `en.ts`, `cy.ts`) | Add a "Not migrated" accordion section, grouped by reason, with artefact IDs, and a "Changed during migration" section with artefact ID and transform. Both get CSV downloads in the same format as failures |
| `libs/migration/src/locales/publications/{en,cy}.ts` | Labels for the new skip, exclusion and transform reasons (Welsh text marked `[WELSH TRANSLATION REQUIRED]` where not supplied) |
| `libs/migration/src/publications/fixture-source.ts`, `e2e-tests/tests/system-admin/migration-publications.spec.ts` | Move the fixture off locations 1 and 2 (they no longer exist in CI) onto E2E-seeded IDs (9001, 9002). Add one test-court, one rename and one transformed artefact. Update the expected counts: `NoMatch999` becomes excluded, not failed |

Nothing changes in `libs/list-types/*/src/schemas/*.json` or `list-type-validator.ts`. `PACKAGE_ALIASES` needs no change, because renames happen before the lookup.

## 3. Error Handling & Edge Cases

- **`db:seed:locations` before `db:seed`.** Validation reports the missing sub-jurisdictions and regions. Nothing is written, and the script exits 1.
- **`db:seed:locations` on a database that still has the old 27 seeded locations.** You get name-clash errors (for example, "Leeds Combined Court Centre" exists at 6 but the CSV has it at 267). The script prints "reset with `yarn db:drop && yarn db:migrate && yarn db:seed`". Re-running on a CSV-loaded database is idempotent (upsert by ID).
- **Fresh environment before the CSV upload.** It has no locations, so search, summary pages and the SJP link show their not-found states. The SJP metadata insert is a no-op until location 9 exists.
- **AAT CSV contains OG test courts** 999 ("AA - E2E TEST COURT") and 9999 ("Test Court - please ignore"). The migration must exclude by OG ID, not rely on a location being missing.
- **OG location 10 (Sutton SSCS)** was dropped by the conversion because it has no valid reference, but artefact `9785dfcb` (SJP_PUBLIC) sits on it. It would be `LOCATION_NOT_FOUND`, which breaks AC 1 unless it is excluded (see DECISIONS).
- **Transforms:** they never mutate the input, and they are no-ops when the target field already has the new shape. A payload whose structure isn't what the transform expects (for example, `sessions` that is neither an array nor an object) is left alone and fails validation with a path and rule. Re-serialising only when something changed keeps untouched payloads byte-identical to OG, so the existing CRC and size verification still holds. Transformed buffers have no manifest size, so record them as size-checked against the bytes produced.
- **Rules kept strict, so these are reported, not transformed:** the no-markup rules (Rolls Building, SJP press beyond `document.version`), mags adult missing `sessions`, and an empty UT IAC statutory root.
- **GENERAL_PUBLICATION mapped to LIST** can share a supersede key with an OG LIST publication (same location, list type, date, language and provenance). The later one is then skipped as `SAME_PUBLICATION_IN_AI_CATH`, which is reported, not failed.
- **SJP public search rows** come from OG `searchData`. Check that they hold no party names, because the transform only changes the payload.
- **Error detail** must never include payload values. Ajv `pattern` and `enum` messages contain schema text only. Test this with a payload that contains a sentinel value.
- **Update path:** when an existing AI artefact is re-migrated, staging uploads, read-back and restore all use the transformed buffer.

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | Verified by |
|---|---|---|
| Clean dry run | Exclusions become skips, plus renames, GENERAL_PUBLICATION mapping, transforms, and missing OG files as skips | Staging dry run on AAT after PR A's ops step and PR B: 0 failures, and the not-migrated section lists every excluded ID with its reason |
| Correct courts | AI IDs are OG IDs, from OG's own reference data | Unit test: AAT CSV rows 2, 3, 21, 23 and 24 carry OG's court names. Staging: compare each would-migrate artefact's AI location name with OG's, normalising apostrophes |
| Locations survive deploys | Seed SQL emits no location statements | `generate-seed-sql.test.ts`. Run the seed SQL twice on a CSV-loaded local database and confirm the location rows are unchanged |
| Local setup | `yarn db:seed:locations` | `csv-load-service.test.ts`, plus a manual run on a fresh database |
| Excluded locations | `NO_MATCH_LOCATION`, `TEST_LOCATION` | `mapping.test.ts`, run page test, E2E fixture |
| List type renames | `LIST_TYPE_RENAMES` | `mapping.test.ts`: `listTypeName` and `listTypeId` resolve to the AI names |
| Agreed decisions applied | Constants and reasons per DECISIONS | `mapping.test.ts`, `publication-tally` tests |
| Transforms | `payload-transforms.ts` | One `it` per transform and per rename or trim. Each transformed fixture passes the real AI validator (no mocks) |
| Verification of transformed files | Transformed `Verified` is uploaded and read back. TRANSFORMED notes | `artefact-processing.test.ts`: the uploaded buffer and md5 equal the transformed bytes, a read-back mismatch gives FILE_VERIFY_FAILED, and a note is written |
| SJP public data | SJP public transform | Transform test, plus a render test of the transformed fixture showing only the initial and 2 postcode characters |
| Rendering | Transforms produce the AI shape | Renderer or template tests with transformed fixtures for mags public adult (non-empty list), FTT tax (venue/platform column) and COP |
| Error detail | String errors handled | `file-verification.test.ts` with an IAC (string-error) payload: the detail names the path and rule |
| New uploads | No schema or validator changes | Existing `list-type-validator` and `guard.test.ts` pass. Add a test that manual-upload validation still rejects an OG-shaped FTT tax payload |
| OG-side files | Per-file `NOT_IN_OG_CATH` skip and `ADDITIONAL_PDF_NOT_SUPPORTED`, per the agreed decision | `artefact-processing.test.ts`, run page file section |

## 5. Test Scenarios

1. **Developer sets up a fresh local database.** `db:migrate`, `db:seed`, then `db:seed:locations`. The database ends up with 290 OG locations, no `seedref_*` references and the SJP caution on 9. Error paths: run before `db:seed`, so validation errors appear and nothing is written; run on a database with legacy seeded locations, so you get the name-clash message; run twice, so nothing changes.
2. **Environment is deployed after the CSV upload.** The generated seed SQL has no location statements, re-applying it leaves uploaded locations unchanged, and the SJP metadata is inserted only when location 9 exists.
3. **System admin uploads an environment CSV.** A guard test checks that all three committed CSVs parse, have no duplicates and only use seeded names. Error path: a CSV naming an unknown region is rejected (covered by the existing upload tests). Large-file path: 365 rows complete within the transaction timeout.
4. **ui-baseline runs locally and in an environment.** Fixture courts come from `fixture-locations.ts`. Local and hosted runs both copy them at fresh IDs.
5. **System admin dry runs all OG publications.** Fixture-source and unit coverage: test court, NoMatch, test provenance, deprecated list type, no-page JSON list type (and a flat file of the same type migrates), rename, GENERAL_PUBLICATION, each transform, still-invalid payload (no-markup) with path and rule, payload not JSON, and missing OG Excel or PDF. The run page shows Not migrated, Changed during migration and Failures in English and Welsh, with CSVs. One E2E journey (the existing nightly migration spec, extended) with an axe check.
6. **System admin runs a real migration with transformed payloads.** New and update paths upload, read back and record the transformed bytes. Read-back mismatch path. INVALID_PAYLOAD still counts towards the threshold, and exclusions don't.
7. **Public user views migrated lists.** Template or renderer tests on transformed fixtures: mags public adult, FTT tax, SJP public, COP.
8. **Court user uploads a new list.** OG-shaped payloads are still rejected by manual upload and blob ingestion validation. The guard test passes.

## DECISIONS (confirmed by the user, 2 December 2026)

PR B is built with these decisions. They are no longer open.

1. **CROWN_DAILY_LIST, CROWN_FIRM_LIST, SSCS_DAILY_LIST:** exclude and report as `DEPRECATED_LIST_TYPE`.
2. **GENERAL_PUBLICATION:** map to `LIST`.
3. **List types with no schema and no page** (BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST, PCOL, MENTAL_HEALTH, TRAFFIC_VIRTUAL, CIRCUIT_COMMERCIAL, HIGH_COURT_CIVIL, HIGH_COURT_FAMILY): exclude JSON payloads as `LIST_TYPE_NOT_VIEWABLE`; still migrate flat files.
4. **Failure threshold:** keep counting INVALID_PAYLOAD towards the 10% threshold. Do not add it to `DATA_FAILURE_REASONS`. Exclusions still don't count, because they go through the skip path.
5. **Missing OG PDF and Excel files:** migrate without them, reported per file as `NOT_IN_OG_CATH`. Not a failure.
6. **Welsh additional PDFs:** keep skipping them as `ADDITIONAL_PDF_NOT_SUPPORTED`.
7. **Test provenances `RandomProvenance` and `EMULATOR`:** exclude as `TEST_PROVENANCE`.
8. **OG locations with no reference** (SSCS IDs 4-8, 10, 12): exclude publications on these as `OG_LOCATION_NOT_IN_REFERENCE_DATA`.
9. **Test courts 999 and 9999:** keep them in the committed CSVs. The migration still excludes publications on test courts (996, 999, 5555) by ID.
10. **Converter:** commit it as `libs/location/reference-data/convert-og-reference-data.ts`, taking input and output paths as arguments. Raw OG exports stay out of the repo.
11. **Ops step:** targeted SQL. Delete locations 1-27 and the artefacts, subscriptions and configs on them, then upload the CSV. No database reset.
12. **Employment Tribunal:** in scope. The converter adds the `Employment Tribunal` sub-jurisdiction to courts whose name contains "Employment Tribunal" (e.g. DEMO 310, Manchester Employment Tribunal). This is a deliberate deviation from OG data, and the conversion report lists each court it applies to. Regenerate the CSVs with it.
13. **Mags standard multi-line `organisationName`:** add a transform that collapses line breaks into single spaces, recorded against the artefact like the other transforms.
14. **CLAUDE.md:** in scope. Update the seeding section (List Type Implementation item 7) to say that locations come from the committed reference data CSVs, not `location-data.ts`.
15. **PROD:** this analysis covers OG staging only. Re-run it against OG PROD and produce a PROD CSV before a PROD migration. Not in this ticket.
