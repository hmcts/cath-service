# Tasks: #1839 System Admin: Migration > Locations

## Implementation Tasks

### Shared groundwork
- [x] Export `readJsonBody` from `libs/third-party-user/src/index.ts`
- [x] Move `readClientCredentials` / `toClientCredentialsScope` into `libs/pip-api-client/src/client-credentials.ts` (not exported from the package), with `connection-check.ts` using it
- [x] Add `libs/pip-api-client/src/og-locations-client.ts` (`fetchOgLocations`, reading `PIP_DATA_MANAGEMENT_URL`, host checked with `getPipApiScope`, no body logging) and export it from `index.ts`
- [x] Tests: `og-locations-client.test.ts` (plan scenarios 1–4)
- [x] Add `PIP_DATA_MANAGEMENT_URL` to `apps/web/helm/values.yaml` (env mapping aat→staging, perftest→test, as for B2C) and `values.dev.yaml`; run `values.yaml.test.ts`

### OG rules and location write reuse
- [x] Extract pure rules into `libs/location/src/og-reference-data/og-location-rules.ts`; export them from `@hmcts/location`
- [x] Change `libs/location/reference-data/og-reference-data-converter.ts` to use the extracted rules, keeping its CLI behaviour
- [x] Tests: `og-location-rules.test.ts`; existing converter tests still pass (scenarios 5–6)
- [x] Add `libs/location/src/repository/location-write.ts` (`writeLocation(tx, data)`) and export it
- [x] Change `libs/system-admin-pages/src/reference-data-upload/repository/upload-repository.ts` to resolve names and call `writeLocation` inside its own transaction
- [x] Tests: `location-write.test.ts`, update `upload-repository` tests (scenarios 7–8)

### Database
- [x] Add `libs/postgres-prisma/prisma/schema/location-migration.prisma` (`LocationMigrationRun` → `location_migration_run`)
- [x] `yarn db:migrate:dev --create-only --name add_location_migration_run`; hand-add the partial unique index on `status = 'IN_PROGRESS'`; `yarn db:generate`

- [x] Add `locationType String? @map("location_type") @db.VarChar(50)` to `Location` in `location.prisma`; migration `add_location_type`; `yarn db:generate`
- [x] Add `libs/location/src/location-type.ts` (`LOCATION_TYPES`, `parseLocationType`) and tests
- [x] `writeLocation` writes `locationType`; reference data upload sets it from the first reference's `PROVENANCE_LOCATION_TYPE` (rejecting unrecognised values); tests

### New lib `@hmcts/location-migration`
- [x] Set up the package: `package.json` (ESM, exports, `vitest run`, deps `@hmcts/location`, `@hmcts/pip-api-client`, `@hmcts/postgres-prisma`, `exceljs` 4.4.0), `tsconfig.json`, root `tsconfig.json` path, `apps/web/package.json` dependency
- [x] `og-locations/og-location-parser.ts` + tests (scenario 9)
- [x] `og-locations/og-location-normaliser.ts` + tests (scenarios 10–11)
- [x] `plan/ai-location-queries.ts` (AI locations with sets, taxonomy, dependent counts by `groupBy`) + tests
- [x] `plan/location-matcher.ts` (three passes, ambiguity detection, test location exemption) + tests (scenarios 12–14)
- [x] `plan/migration-plan.ts` (statuses, diffs, in-use check, blocking issues, warnings, counts, `planHash`) + tests (scenarios 14–16)
- [x] `excel/comparison-workbook.ts` (Locations, Dependent records and Problems sheets; fills and Status text) + tests (scenario 17)
- [x] `apply/apply-migration.ts` (lock, rebuild and hash check, delete, park names, two-phase ID change, string remaps, reference delete, `writeLocation`; 60 s timeout) + tests (scenarios 18–20)
- [x] `run/run-queries.ts` (create with P2002 handling, mark stale, complete, fail, list without `excel_file`, get Excel, get latest) + tests (scenario 21)
- [x] `location-migration-service.ts` (`runDryRun`, `runMigration`) + tests (scenarios 22–23)
- [x] `src/index.ts` business logic exports

### Audit
- [x] Add `LOCATION_MIGRATION` and `LOCATION_MIGRATION_DRY_RUN` to `AuditLogAction` in `libs/system-admin-pages/src/audit-log/logger.ts`

### Pages (`apps/web/src/pages/(system-admin)/`)
- [x] `migration/en.ts` and `cy.ts`: add the Locations tile; update `index.test.ts` / `index.njk.test.ts` (scenario 26)
- [x] `migration-locations/` (`index.ts`, `index.njk`, `en.ts`, `cy.ts`): summary panel, outcome banner, Dry run form, Start migration link, run history table, Locations not removed; POST runs the dry run, calls `logAction` and redirects
- [x] Tests: `migration-locations/index.test.ts`, `index.njk.test.ts` (scenarios 27–28, 31)
- [x] `migration-locations-confirm/` (`index.ts`, `index.njk`, `en.ts`, `cy.ts`): GET checks the dry run and shows counts; POST runs the migration, calls `logAction` and redirects
- [x] Tests: `migration-locations-confirm/index.test.ts`, `index.njk.test.ts` (scenarios 29, 31)
- [x] `migration-locations-download/index.ts` (UUID check, 404, xlsx headers, `no-store`) + `index.test.ts` (scenario 30)
- [x] Welsh placeholders `[WELSH TRANSLATION REQUIRED: '...']` for every `cy.ts` value; `en`/`cy` key parity tests

### Stop seeding locations
- [x] `apps/postgres/prisma/generate-seed-sql.ts`: remove the location realign and all location, location_reference, location_region, location_sub_jurisdiction and location_metadata SQL; narrow the `data` type
- [x] `apps/postgres/prisma/generate-seed-sql.test.ts`: remove location assertions; check that no location table SQL is emitted (scenario 24)
- [x] `libs/location/src/seed-data.ts`: remove location seeding and `seedLocationMetadata`; `shouldSeed` no longer counts locations; rename to `seedReferenceData` and update `apps/postgres/prisma/seed.ts`
- [x] `libs/location/src/seed-data.test.ts`, `apps/postgres/prisma/seed.test.ts`: update (scenario 25)
- [x] `libs/location/src/location-data.ts`: header comment that `locations` is UI-baseline fixture data and is not seeded
- [x] Update `CLAUDE.md` section 7 and `apps/postgres/README.md` wording
- [x] Check that `e2e-tests/utils/seed-reference-data.ts` and the `apps/ui-baseline` tests that mock `@hmcts/location/location-data` still pass
- [x] UI-baseline local mode (`apps/ui-baseline/cath/seed.ts`, no `--env`): create its own fixture courts before publishing, reusing `createRunLocations` from the AAT path, plus tests

### E2E
- [x] Add `e2e-tests/tests/system-admin/migration-locations.spec.ts`: one `@nightly` journey covering navigation, Welsh, Axe, the invalid `dryRunId` redirect and keyboard; it never presses Dry run or Start migration (scenario 32)

### Finish
- [x] `yarn lint:fix`, `yarn test`, `yarn build` from the root
- [ ] Put the manual AAT check (dry run → review Excel → migrate → SQL orphan checks → second dry run shows 0 changes) in the PR description
