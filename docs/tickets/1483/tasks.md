# #1483: Implementation Tasks

The source contract is `GET /migration-support/account` (plan.md section 1), and the decisions are in plan.md section 7. Build and test everything against the fixture source first, then prove it in AAT in Phase 6. `[S#]` refers to the test scenarios in `plan.md` section 5.

## Implementation Tasks

### Phase 0: Decisions
- [x] Clarifications resolved 2026-11-30 (plan.md section 7)
- [ ] Confirm that `GET /migration-support/account` is deployed to pip-account-management in AAT
  - Not done: needs access to AAT (pip-account-management.staging.platform.hmcts.net) over the VPN with a token; only the local OpenAPI spec on port 6969 was checked, and it matches plan.md section 1

### Phase 1: Schema and lib skeleton
- [x] Add `libs/postgres-prisma/prisma/schema/migration.prisma` (`migration_run` with the global `active_lock`, `migration_run_tally`, `migration_failure` with no email column), then run `yarn db:migrate:dev` (migration `add_migration_run`) and `yarn db:generate`
- [x] Create `libs/migration` (`package.json` with `"test": "vitest run"`, `tsconfig.json`, `src/index.ts`). Add the path to the root `tsconfig.json` and the dependency to `apps/web/package.json`
- [x] Add the shared locales `libs/migration/src/locales/{en,cy}.ts`: status, Dry run, mode and scope labels, failure and stop reasons, CSV headings, already-running and unreachable messages. Add a key-parity test [S14]

### Phase 2: Generic run framework (reusable by #1484/#1485)
- [x] `run/run-queries.ts`: create a run with `active_area`, heartbeat, tally increment, finish, find recent and by ID, list failures with paging, plus unit tests [S3, S10]
- [x] `run/run-lifecycle.ts`: `acquireRun` (global `active_lock`; P2002 means a migration of any area is already running), `recoverStaleRuns` (conditional `updateMany`), `deriveFinalStatus`, a stop registry, `stopActiveMigrationRuns()`, plus unit tests [S10, S11]
- [x] `run/failure-threshold.ts` with boundary unit tests (99/100 users, 10%, 500 total, dry run exempt) [S12]
- [x] `run/failure-csv.ts` (papaparse, `escapeFormulae`, en/cy headings and reasons; columns are OG user ID, record type, search type and value, and reason, with no email or name) with unit tests [S8]
- [x] `run/run-audit.ts`: start `entityInfo` text and completion `logAction` from the run's actor fields. Add `AuditLogAction` values (`MIGRATE_USERS`, `MIGRATE_USERS_DRY_RUN`, `MIGRATE_USERS_RUN_FINISHED`; `CHECK_USERS_MIGRATION` was added and removed in Phase 6c) in `libs/system-admin-pages/src/audit-log/logger.ts`. Add unit tests [S8, S11]
- [x] Wire `stopActiveMigrationRuns()` into the SIGTERM/SIGINT handlers in `apps/web/src/server.ts`, and update `server.test.ts` [S11]

### Phase 3: Users pipeline (against the fixture source)
- [x] `users/source.ts` (`UserSource.fetchUsers(filter)`, `UserWithSubscriptions` contract types, `SourceUnavailableError`) and `users/fixture-source.ts`: deterministic E2E-prefixed users in the contract's shape. Include a missing-location subscription, a `LIST_TYPE` subscription, an `API_COURTEL` subscription, a third-party user, a super admin, an SSO admin, two users with the same email, and a spread of `lastSignedInDate`s including a null. The fixture applies the date filter the same way OG CaTH does [S2, S13]
- [x] `users/source-selection.ts`: `countSource` and `findSourceUser` (case-insensitive email, user ID, none, several), with unit tests [S5, S6]
- [x] `users/source-factory.ts` with the `MIGRATION_USER_SOURCE` and production guard, plus unit tests (http, fixture, refused in production, not configured, and http with any of the URL, scope, client ID, secret or tenant missing) [S9]
- [x] `users/options-validation.ts`: scope, last-signed-in date range (`lastSignedInFrom`/`lastSignedInTo`, `parseDate` from web-core: required, partial, unreal, future, From after To, output `yyyy-mm-dd`) and individual query (email via `validateEmail`, or UUID). Add unit tests [S4, S5]
- [x] `users/reference-data.ts`: location ID set and list type name-to-ID map (non-deleted), with unit tests [S13]
- [x] `users/mapping.ts`: the plan.md section 2 tables (super admin fails, third party skipped, SSO admin migrated, `LIST_TYPE` fails, `API_COURTEL` skipped, hidden list types included, OG CaTH's `createdDate` and `lastVerifiedDate` carried over), `mapUser` and `mapSubscription`, with table-driven unit tests [S13]
- [x] `users/target-queries.ts`: find by provenance IDs and IDs, `writeMigratedUser` interactive transaction (user, then `createMany` with `skipDuplicates`, then list type union upsert), and P2002 race retry. Add unit tests [S7, S13]
- [x] `users/user-migration.ts`: `runUserMigration(runId)` with one `fetchUsers` call, batches of 100, batch tallies, heartbeat, threshold, stop signal, `SourceUnavailableError` leading to `FAILED`, and `DRY_RUN` skipping writes. Add unit tests for each outcome [S2, S3, S7, S9, S11, S12]
- [x] ~~`users/new-data-check.ts` (`CHECK` mode) with unit tests [S6]~~ Removed 2026-11-30 (Phase 6c)
- [x] `users/summary.ts`: live AI CaTH counts, OG counts from the latest all-users run, last migrate run and who ran it, with unit tests [S6]. The new-data figure now comes from the latest all-users dry run (Phase 6c)
- [x] `users/session.ts`: express-session augmentation for `migrationUsers.pendingOptions`

### Phase 4: Pages (apps/web)
- [x] `/migration`: add the "Users (including subscriptions)" tile to en/cy. Update `index.test.ts` and `index.njk.test.ts` (2 tiles, `lngParam`, key parity) [S1, S14]
- [x] `/migration-users` controller (GET: recover stale runs, then summary, form and history; POST: `dryRun`/`start`, validation, PRG, already-running banner, not-configured state), en/cy and `index.test.ts` [S1, S2, S3, S4, S9, S10]
- [x] `/migration-users` template: summary panel, radios with conditional date inputs and search, Dry run first then Start migration, history table with tags for all statuses plus Dry run, latest-run notification banner, and the date range labelled "Users who last signed in between dates" with its hint. Add `index.njk.test.ts` covering errors, conditional reveals, tags, disabled-while-active, not configured and Welsh [S3, S4, S6, S10, S11, S12, S14]
- [x] ~~`/migration-users-check` POST controller and `index.test.ts` [S6]~~ Removed 2026-11-30 (Phase 6c)
- [x] `/migration-users-confirm` controller and template: session guard, `fetchUsers` plus `countSource`, individual preview through `findSourceUser` (summary list and subscriptions table), not found, ambiguous email, unreachable, Confirm/Cancel. Add en/cy, `index.test.ts` and `index.njk.test.ts` [S3, S5, S9, S14]
- [x] `/migration-users-run/[runId]`: run detail, tallies, paginated failures, CSV link, Refresh link, 404 on a bad ID. Add en/cy, `index.test.ts` and `index.njk.test.ts` [S2, S8, S11, S12, S14]
- [x] `/migration-users-run/[runId]/failures` CSV download and `failures.test.ts` [S8]
- [x] Set `req.auditMetadata` on every start POST (dry run, migrate; check removed in Phase 6c). Assert it in the controller tests [S8]

### Phase 5: E2E (removed 2026-12-07)
The migration is an admin-only task, so it has no E2E tests. The spec, its test-support cleanup route, the global-teardown hook and the `MIGRATION_USER_SOURCE=fixture` settings for E2E and preview were removed. The items below record what was there.

- [x] Add a test-support route `libs/test-support/src/routes/test-support/migration-runs.ts` (delete fixture-created users, subscriptions and runs) and hook it into `afterAll` and `global-teardown.ts`
- [x] Set `MIGRATION_USER_SOURCE=fixture` for local E2E and in `helm/cath-service/values.preview.template.yaml`
- [x] `e2e-tests/tests/system-admin/migration-users.spec.ts`, serial, journey A: validation errors, Welsh, axe, dry run counts and failure, CSV, ~~check for new data~~ New data available from the dry run and out of date after the migration (Phase 6c), migrate all, re-run with no duplicates, audit log viewer [S2, S3, S4, S6, S7, S8, S13, S14]
- [x] Same spec, journey B: individual user not found, preview, migrate, axe and Welsh on the confirm page, internal admin redirected [S1, S5, S14]

### Phase 6: Real source
- [x] `libs/pip-api-client/src/token-cache.ts` (refresh 60 s before expiry) with unit tests [S9]
- [x] Add `PIP_ACCOUNT_MANAGEMENT_URL` (templated with the aat→staging, perftest→test mapping) and `MIGRATION_USER_SOURCE=http` to the `environment` in `apps/web/helm/values.yaml` and `values.dev.yaml`. In `apps/web/.env.example`, add `PIP_ACCOUNT_MANAGEMENT_URL=http://localhost:6969` and `MIGRATION_USER_SOURCE`, with a note that local runs use the `cath-aat` Key Vault credentials and scope (plan.md Configuration)
- [x] `libs/pip-api-client/src/account-management.ts`: `getMigrationUsers({ lastSignedInDateFrom, lastSignedInDateTo })` calling `GET {PIP_ACCOUNT_MANAGEMENT_URL}/migration-support/account`, with the token scope read from `PIP_ACCOUNT_MANAGEMENT_SCOPE` directly (not through the host allowlist), with 429/5xx backoff, a longer timeout, and logging of status and counts only. Add mocked-fetch unit tests (200, 400, 401/403, 5xx, timeout) [S9]
- [x] `libs/migration/src/users/http-source.ts` adapter, with unit tests [S9, S13]
- [ ] Set `MIGRATION_USER_SOURCE=http` for AAT in Flux. In AAT, run a dry run of all users against real OG CaTH data, review the failure CSV against the mapping tables, and adjust the mappings
  - Not done: Flux is a different repo, and the AAT dry run needs a deployed AAT build and real OG CaTH data. The in-repo default `MIGRATION_USER_SOURCE: 'http'` is already in apps/web/helm/values.yaml
- [ ] In AAT, measure the response time and size of an all-users fetch. If the confirm page is too slow, raise paging and filters with PIP, and fall back to counts from the latest dry run (plan.md Risks)
  - Not done: needs the endpoint deployed to AAT and a run against real OG CaTH data. `getMigrationUsers` logs status and user/subscription counts per fetch, to help with this
- [x] PROD: confirm the pip-account-management PROD host matches the templated `PIP_ACCOUNT_MANAGEMENT_URL`. Keep PIP frontend's credentials (Decision 5). Enable once any #1482 PROD approval (T19) has landed
  - PROD host is `https://pip-account-management.platform.hmcts.net` (no `.prod`), and the template now drops the segment for prod. Any #1482 T19 PROD approval is outside this ticket

### Phase 6b: Skip reasons
- [x] Record a reason for every skipped user and subscription (`THIRD_PARTY`, `ALREADY_IN_AI_CATH`, `NON_EMAIL_CHANNEL`, `DUPLICATE_IN_OG_CATH`, `USER_NOT_MIGRATED`) in MIGRATE and DRY_RUN (and CHECK, until Phase 6c), store them in `migration_run_skip` (migration `20261130143629_add_migration_run_skip`) alongside the tally increment, and show a "Why records were skipped" table on `/migration-users-run/:runId`. Unit tests check the reason counts add up to the skipped tallies in every mode and scenario; template, controller, run-queries and E2E (Journey A) tests cover the table

### Phase 6c: Remove Check for new data
- [x] Check for new data removed; New data available comes from the latest all-users dry run (decided 2026-11-30, plan.md Decisions 10 and 15). Deleted the `/migration-users-check` page, the check form and its en/cy keys, `users/new-data-check.ts`, `RUN_MODE.CHECK` and its runner branch, and the `CHECK_USERS_MIGRATION` audit action. `users/summary.ts` takes the would-migrate USER and SUBSCRIPTION tallies from the latest finished (`COMPLETED` or `COMPLETED_WITH_ERRORS`) all-users dry run, and shows "Run a dry run of all users to see what would be migrated" when there is none or a migration has started since. Unit, controller, template and E2E (Journey A) tests updated [S6]

### Phase 6d: Failures by reason
- [x] Failures shown in an accordion per reason, each paged and downloadable (decided 2026-11-30, plan.md Decision 17). `run/run-queries.ts` has `countFailuresByReason` (`groupBy` on `reason`, counting `detail`) and `findFailuresPageByReason`, replacing `findFailuresPage`; `findAllFailures` takes an optional reason. `run/failure-sections.ts` orders the sections (unknown codes last), expands the requested reason at its clamped page and works out `hasDetail` from the whole reason. Index `(run_id, reason, created_at)` added (migration `20261130151904_add_migration_failure_reason_index`). The run page shows a `govukAccordion` (`rememberExpanded: false`) with no Reason column, a Detail column only when the reason has a detail, per-section pagination and a per-section CSV link; `failures?reason=<CODE>` downloads one reason, and 404s for a reason not in the run. Unit, controller, template and E2E (Journey A) tests updated [S8]

### Phase 7: Finish
- [x] Run `yarn lint:fix`, `yarn test` and the E2E specs. Check that coverage on `libs/migration` business logic is above 80%
