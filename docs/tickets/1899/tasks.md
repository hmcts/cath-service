## Implementation Tasks

### Before starting
- [x] Resolve the CLARIFICATIONS NEEDED in `plan.md` (see Decisions in `plan.md`)
- [ ] Record the ui-baseline decision (exclude) on both #1898 and #1899

### PR 0: ui-baseline decision
- [x] Add `apps/ui-baseline/**` to `sonar.exclusions` and `sonar.test.exclusions` in `sonar-project.properties`
- [ ] After merge, confirm the ui-baseline issue count on master is 0

### PR 1: small high-severity fixes
- [x] `libs/system-admin-pages/src/jurisdiction-management/service.ts`: remove `await` before `validateJurisdictionFields` at lines 48 and 64
- [x] `apps/postgres/start.sh`: add a `*) ;;` default to the `case` at line 13, and merge the nested `if` at line 17 into one POSIX condition
- [x] Run `sh -n` and `shellcheck -s sh` on `start.sh`, then check the secret-loading loop in a temp directory (regular file, symlink, sub-directory, `..data`)
- [x] `libs/list-types/crown-daily-list/src/excel/excel-generator.ts`: add a full-row-order assertion to `excel-generator.test.ts` if missing, then extract private row builders to fix `S2004`. Keep the current column mapping (`sittingAt` from `sitting.time`, `hearingTime` from `timeMarkingNote`)
- [x] Run `yarn test` and `yarn lint`

### PR 2: apps/web assets (`S7761`, `S7768`, `S4144`)
- [x] Add missing tests: custom and default toggle glyphs (`filter-panel`), default search label and no-results message (`search-autocomplete`)
- [x] Replace `getAttribute("data-*")` with `dataset.*` in `filter-panel.ts:50-51`, `list-type-sensitivity.ts:7`, `search-autocomplete.ts:43, 51, 53, 54`, and check no `=== null` comparisons depend on them
- [x] Replace `insertAdjacentElement("afterend")` with `after()` in `filter-toggle.ts:94`, and `insertBefore` with `before()` in `search-autocomplete.ts:75, 78`
- [x] Remove the duplicate function in `search-autocomplete.ts:198` (`S4144`)
- [ ] Mark `S7785` on `apps/web/src/assets/js/web.ts:32` Accepted (top-level await in browser bundle)

### PR 3 (S3776-A): list-types summary builders
- [x] Add characterisation tests for uncovered branches in the `iac-daily-list`, `cop-daily-cause-list`, `magistrates-public-list`, `magistrates-standard-list` and `crown-advanced-pdda-list` summary builders (separate commit)
- [x] Add `flatMapHearings` to `libs/list-types/common/src/email-summary/`, with unit tests, and export it from `index.ts`
- [x] Move the identical civil/family/civil-and-family `extractCaseSummary` into `@hmcts/daily-cause-list-common` and re-export it from the three packages
- [x] Refactor the `cop`, `iac`, `et-list-common`, `magistrates-public` and `magistrates-standard` builders to use `flatMapHearings`, keeping field order and labels identical
- [x] Refactor `crown-advanced-pdda-list` `extractCaseSummary` locally (shared fixture-case collector)
- [x] Confirm all existing summary-builder tests pass unchanged

### PR 4 (S3776-B1): daily-cause-list and ET renderers/excel
- [x] Add characterisation tests for `et-daily-list` renderer, `et-fortnightly-list` renderer and the uncovered `daily-cause-list-common` renderer/excel branches (separate commit)
- [x] Refactor `daily-cause-list-common/src/rendering/renderer.ts:116, 158` and `excel/excel-generator.ts:134`
- [x] Refactor `cop-daily-cause-list/src/rendering/renderer.ts:15`, `et-daily-list/src/rendering/renderer.ts:13`, `et-fortnightly-list/src/rendering/renderer.ts:48`
- [x] Run the template tests for the affected list types

### PR 5 (S3776-B2): crown and magistrates renderers/excel
- [x] Add characterisation tests for the `crown-advanced-pdda-list` renderer, `crown-firm-list` renderer, `magistrates-public-list` renderer and `magistrates-standard-list` renderer (separate commit)
- [x] Refactor `crown-advanced-pdda-list/src/rendering/renderer.ts:10` and `crown-firm-list/src/rendering/renderer.ts:101`
- [x] Refactor `magistrates-public-list` `excel-generator.ts:23` and `renderer.ts:98`
- [x] Refactor `magistrates-standard-list` `excel-generator.ts:22` and `renderer.ts:54, 89`

### PR 6 (S3776-C): system-admin-pages
- [x] Add characterisation tests for `csv-parser.ts`, for the uncovered `extractEntityInfo` branches (exact `details` string and order), and for multi-row error order in the reference-data validation (separate commit)
- [x] Refactor `reference-data-upload/validation/validation.ts:7` into per-field validators called per row
- [x] Refactor `reference-data-upload/parsers/csv-parser.ts:23`
- [x] Refactor `audit-log/middleware.ts:239` into per-layer extractors (Map order kept) and `:184`

### PR 7 (S3776-D): verified subscription pages
- [x] Add characterisation tests for every POST `action` and `confirm` path in `subscription-confirmation-preview`, including P2002 handling (separate commit)
- [x] Add characterisation tests for the uncovered `pending-subscriptions` and `location-name-search` branches
- [x] Refactor `subscription-confirmation-preview/index.ts:101` into per-action private handlers, keeping case subscription creation sequential
- [x] Refactor `pending-subscriptions/index.ts:87` and `location-name-search/index.ts:18`
- [ ] Run the E2E subscription journeys

### PR 8 (S3776-E): admin and system-admin pages
- [x] Add characterisation tests for `non-strategic-upload-summary` and `non-strategic-upload` uncovered branches, English only (separate commit)
- [x] Refactor `non-strategic-upload/index.ts:130`, `non-strategic-upload-summary/index.ts:70`, `audit-log-viewer/index.ts:13`
- [ ] Run the E2E non-strategic upload and audit log journeys

### PR 9 (S3776-F and G): public-pages and backend libs
- [x] Create `libs/public-pages/src/validation.test.ts` covering every `validateForm` error branch and its order, plus valid input (separate commit)
- [x] Refactor `validateForm` into per-field validators and fix `S1871` at line 72
- [x] Add characterisation tests for `s3-upload-service.ts`, `notification-service.ts:783` and the uncovered branches in `publication/processing/service.ts:630, 807` (separate commit)
- [x] Refactor `publication/processing/service.ts:630, 807`, `notification-service.ts:783`, `api/blob-ingestion/validation.ts:19`, `migration/reverse-users/planning.ts:29`, `writer.ts:31` (keep writes sequential), `pdda-html-upload/s3/s3-upload-service.ts:5`, `test-support/routes/test-support/list-types.ts:36`
- [ ] Confirm no high-severity maintainability issues remain outside ui-baseline

### PR 10: issues that can hide bugs (`S2486`, `S6551`, `S5869`)
- [x] For each of the 12 `S2486` catches, log the error without sensitive data, or switch to `catch {` and Accept it. Keep status codes and fallback responses unchanged
- [x] Add tests for each changed catch: same response, and the log contains no token, applicant data or raw filename
- [x] Fix the 8 `S6551` stringifications (e.g. `provenance-handlers.ts:209`), with tests
- [x] Fix the 2 `S5869` duplicate character-class entries (e.g. `publication/processing/service.ts:713`), with regex input tests

### PR 11: `S7763` re-exports
- [x] Convert the 65 `export { ... }` re-exports to `export { ... } from` (`export type` for types), keeping local imports where the symbol is also used

### PR 12: mechanical rules
- [x] `S6594` (libs/auth, non-global regex only), `S3863` (2, apps/web), `S6582` (9), `S6606` (5, after confirming no falsy non-null values)

### PR 13: remaining small rules
- [x] Fix `S7778`, `S7776` (membership-only arrays; leave ordered arrays such as `STEP_ORDER`), `S7780`, `S4165`, `S6564`, `S6644`, `S7755`, `S7770`, `S4138`, `S4323`, `S6353`, `S6660`, `S7744`, `S7754`, `S7786`, `S7747`, `css:S1874`
- [x] Refactor `startPublicationProcessing` in `libs/api/src/blob-ingestion/repository/service.ts` to take one options object (`S107`), update both callers (lines 53, 90) and `service.test.ts` assertions
- [ ] Mark Accepted with reasons: `S7787` side-effect imports, intentional `S6571`, `S7785` Node entry points that cannot use top-level await

### PR 14: `S3358` in apps/web
- [x] Replace the 17 nested ternaries in `apps/web` with `if`/early returns or lookup maps, adding branch tests where uncovered

### PR 15: `S3358` in libs and `S4624`
- [x] Replace the 10 nested ternaries in libs (migration, magistrates-adult-court-list, web-core, test-support, publication, excel-generation, admin-pages)
- [x] Extract the 9 nested template literals (`S4624`) into named variables

### PR 16: `S5976` parameterised tests
- [x] Record the test count per package before the change
- [x] Convert the 51 groups to `it.each` with descriptive `$name`/`%s` titles, split by package if large
- [x] Confirm test count and coverage are unchanged

### PR 17: `S5906` and other test rules
- [x] Replace the 39 non-specific assertions (`toHaveLength`, `toBeNull`, etc.) in `apps/web`, `location`, `magistrates-standard-list`, `web-core`, `list-types/common`
- [x] Fix `S1607` (`pending-subscriptions/index.controller.test.ts:356`) and `S8782` (`govuk-notify/src/notify-client.test.ts:235`)

### Coordination and close-out
- [x] Leave `S7503`, `S7781`, `S9072`, `S7758` and `S7773` to #1898 (not picked up here)
- [x] Re-check that `S9382` still has 0 open issues on master (closed by SonarCloud, not the team)
- [ ] Re-run the Sonar maintainability query and fix or Accept, with a reason, every remaining open issue
- [ ] Confirm the Maintainability rating on master is A
- [ ] Confirm `yarn test`, `yarn lint` and the E2E suite pass on master
