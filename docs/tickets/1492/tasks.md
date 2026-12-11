# #1492: Implementation Tasks

The plan is in `plan.md`. `[S#]` refers to the test scenarios in `plan.md` section 5. Three tags mark dependencies:
- `[PIP]` marks a task that needs something from the PIP team. The PIP behaviour itself is now answered from the code (plan.md section 8, Resolved).
- `[AAT]` marks a task that needs AAT access.

Everything unmarked can be built and tested now against the fixture target. Do Phase 1 first, as its own commits, with no behaviour change. The branch is stacked on PR #1784.

## Implementation Tasks

### Phase 0: Gates
- [x] Decide how PI_AAD (media) users are created: ask PIP to change its CTSC-admin rule (plan.md Decision U15, 2026-12-01)
- [x] ~~[PIP] Raise the PIP change: let the migration's OAuth client create `PI_AAD` verified users without a CTSC admin `x-requester-id`~~
  - Superseded by plan Decision U16: existing PIP endpoints aren't changed. Raised instead as the migration-only upsert, hmcts/pip-account-management#652 (the PIP team notes item 1).
- [x] ~~[PIP] hmcts/pip-account-management#652 merged and deployed to AAT with `ENABLE_MIGRATION_SUPPORT_API` on~~
  - Closed 2026-12-03: #652 is closed, and CaTH no longer uses it (plan Decision U17).
- [x] Agree the PIP change for media creates: `SYSTEM_ADMIN` may be the `x-requester-id` of a `PI_AAD` verified create (hmcts/pip-account-management#653, `AccountAuthorisationService.userCanCreateAccount`) (plan Decision U17, 2026-12-03)
- [ ] [PIP] #653 merged and deployed
  - Not done: a PIP team change. Until then a `PI_AAD` create with a `SYSTEM_ADMIN` requester is a 403, and a run that creates a media user stops `SOURCE_UNAUTHORISED` (a CTSC admin requester works today).
- [ ] [AAT] Confirm that #1482's spike covers network access from the cluster to `POST /account/add/pi`, `PUT /account/provenance/{p}/{id}`, `POST /subscription` and `PUT /subscription/configure-list-types/{userId}`. The app role is the same `@IsAdmin` role as the #1483 read
  - Not done: needs AAT access.

### Phase 1: Refactor #1483's shared pieces (no behaviour change; #1483 tests pass with their assertions unchanged)
- [x] Move `users/batch-tally.ts` and `RECORD_TYPE` to `run/batch-tally.ts`, and widen `SkipReason` to `string` [S14]
- [x] Move `SourceUnavailableError` to `run/pip-unavailable-error.ts` as `PipUnavailableError`, and update the imports [S14]
- [x] Extract `run/run-executor.ts` `executeRun(runId, pipeline)` and `run-lifecycle.ts` `startRun`. The executor takes over the heartbeat, the lost lock, source totals, batch tallies and failures, the threshold, the stop, a `stopReason` returned by a batch, the yield, the finish and logging. Make `users/user-migration.ts` a `RunPipeline`, and port its runner tests to the executor [S11, S12, S14]
  - Deviation: `startRun` lives in `run/run-executor.ts`, not `run-lifecycle.ts`, so the #1483 test's `acquireRun` mock still intercepts it. #1483's runner tests are unchanged and still drive the executor through `runUserMigration`; `run/run-executor.test.ts` adds generic executor tests.
- [x] Add `run/migration-area.ts` (`MigrationArea`, `runPagePath`) and `users/area.ts` (`USERS_AREA`). Extract `run/run-report.ts` (generic run view, skip rows, failure sections report, failure CSV, recent runs) and remove `users/run-report.ts`. Rename `FailureRow.ogUserId` to `userId`, with the heading taken from the area [S7, S14]
  - Deviation: `FailureRow.ogUserId` is not renamed, because #1483's template and CSV tests assert on that key and the user's rule allows only import and mock changes to them. The heading comes from the area (`labels().userIdHeading`). Rename it once #1784 merges.
- [x] Extract `run/run-views.ts` (history row, count lines, latest-run banner, active run text and cross-area link, failure section view) from the #1483 controllers. Add `areaInProgress` to the locales and use it in `alreadyRunning` (the #1483 text is unchanged) [S10, S14]
- [x] Extract `run/run-summary.ts` `findLatestDryRunTotals(area)`, and make `users/summary.ts` use it [S6, S14]
- [x] Extract `run/date-range-validation.ts` `validateDateRange`, and make `users/options-validation.ts` use it [S4, S14]
- [x] Add `libs/migration/src/config.ts` (`moduleRoot`, `testSupportRoutes`), the `./config` export and the build step that copies `src/views`. Register `moduleRoot` in `apps/web/src/app.ts` `modulePaths` [S14]
  - Deviation: the macros live in `src/templates/views/migration/` and `moduleRoot` is `src/templates`, because `configureGovuk` registers `<moduleRoot>/locales` as global translations and would merge the shared migration labels into every page's locals. Built with `cp -r src/templates dist/`.
- [x] Move the history table, run status, tallies, skip reasons, failures accordion and date input into macros in `libs/migration/src/views/migration/`. Move the shared run page and history labels to `libs/migration/src/locales/{en,cy}.ts`. Switch the `migration-users` and `migration-users-run/[runId]` templates and controllers to them, with the same markup [S7, S14]
- [x] Add `libs/migration/src/views` to the template test environments of the #1483 pages, and run `yarn test` and `yarn lint:fix`. Every #1483 unit and template test passes with its assertions unchanged [S14]

### Phase 2: PIP API client writes
- [x] Extract `pip-api-client/src/account-management-request.ts`: base URL, scope, cached token, timeout, retry (429, 5xx, timeouts, 3 attempts, backoff of at least 1 s, `Retry-After`) and path-template logging, with no IDs or bodies. Move `getMigrationUsers` onto it, with its tests unchanged [S9, S14]
  - Since the U17 rework: `PUT`, request headers (`x-requester-id`, never logged) and `RETRY_POLICY` (`REPEATABLE` by default; `CREATE` retries only a 429). `getMigrationUsers` is unchanged.
- [x] ~~`CAN_CREATE_MEDIA_USERS` / `MEDIA_USER_CREATE_PENDING_PIP` skip~~
  - Removed by U16 and not brought back by U17: media users are created through the running admin as requester.
- [x] ~~[PIP] When PIP ships the change: set `CAN_CREATE_MEDIA_USERS = true`~~
  - Closed by U16: media users are created through the upsert, and the constant is gone.
- [x] ~~**Rework onto `POST /migration-support/account` (plan Decision U16, 2026-12-02)**~~ [S2, S3, S5, S8, S9, S11, S12, S13, S15]
  - Superseded by the U17 rework below: #652 is closed, and `upsertMigrationUsers`, `migration-users-upsert.ts` and their tests are removed. The record of what it did:
  - `pip-api-client/src/migration-users-upsert.ts` `upsertMigrationUsers(users, { dryRun })`: 1 to 100 users, no requester header, dates as whole UTC seconds, every failure retried, the response checked as one result per user in request order. `account-writes.ts` and its tests removed
  - `OgCathTarget` is now `readAll` and `upsertUsers`; the http target maps 401/403 to `SOURCE_UNAUTHORISED`, 404 and unavailable to `SOURCE_UNAVAILABLE`, and 400 or a bad body to `UNEXPECTED_ERROR`
  - planning still diffs against the read, and builds one upsert entry per user with only what OG CaTH lacks; a new user keeps AI CaTH's ID, names and dates; email is checked for every user, because PIP validates it for matched users too
  - one upsert call per AI CaTH page of up to 100 users, paced; the dry run sends the same call with `dryRun=true`; PIP's result is counted over the plan (`CREATED`/`UPDATED` migrated, `UNCHANGED` skipped `ALREADY_IN_OG_CATH`, `REJECTED` failed `REJECTED_BY_OG_CATH` with PIP's errors)
  - `CAN_CREATE_MEDIA_USERS`, `MEDIA_USER_CREATE_PENDING_PIP`, `OG_USER_NOT_FOUND`, the `SIGN_IN_DATE` record type and the index's post-write updates removed, with their labels and tests
  - `OG_ACCOUNT_NOT_VERIFIED` kept (plan Decision P14): the upsert doesn't check the matched account's role
  - ~~`list-types/renamed-list-types.ts`~~: removed 2026-12-03 (Decision U19). The differing list type names are being fixed at source, so the migration doesn't rename them
  - the fixture target rewritten to mirror `MigrationSupportWriteService`, with a duplicated identity in its seed for PIP's rejection
  - the E2E journey seeds a new media user (created, with AI CaTH's ID and a renamed list type) and the duplicated user (rejected in the dry run and the migration); the `E2E-REJECT` subscription is gone. Type-checked and linted, not run (ports in use)

- [x] **Rework onto PIP's existing endpoints (plan Decisions U17 and U18, 2026-12-03)** [S2, S3, S5, S8, S9, S11, S13, S15, S18]
  - `pip-api-client/src/account-writes.ts`: `createPiUser` (one user, no `userId` or dates, `x-requester-id` only when given, `CREATED_ACCOUNTS[0]` or `ERRORED_ACCOUNTS[*].errorMessages` only, 404 with a requester → `requester-not-found`, never retried after an uncertain outcome), `updatePiUserLastSignedIn` (whole UTC seconds, encoded path, no requester), `createPipSubscription` and `configurePipListTypes` (the user's own OG ID as requester, retried), with unit tests on mocked `fetch` (`.invalid` host)
  - `upsertMigrationUsers`, `migration-users-upsert.ts`, `MAX_MIGRATION_UPSERT_USERS` and their tests removed, with the outcome mapping, the batches of 100 and the `dryRun` POST
  - `OgCathTarget` is `readAll` plus `createUser`, `updateLastSignedIn`, `createSubscription` and `configureListTypes`; the http target passes per-user outcomes through and throws `PipUnavailableError` for the rest
  - `og-cath-index.ts` keeps every OG row per identity (`findOgUsers`)
  - `planning.ts`: a missing user gets an `add/pi` body; a matched one is never created again, and gets only later sign-in and verified dates, its missing subscriptions and the list-type union (only when something is new) against its OG ID. Email is checked for new users only. Two OG rows fail `OG_ACCOUNT_DUPLICATED` (plan P18); a match with no OG ID fails `WRITE_FAILED`
  - `writer.ts` `writeUser`: per user, `add/pi` → `PUT provenance` → `POST subscription` × n → `PUT configure-list-types`, each call paced (≤ 10 a second); `ERRORED_ACCOUNTS` → `REJECTED_BY_OG_CATH`; a 404 mid-user → `WRITE_FAILED` "OG CaTH account not found" (plan P19); the dry run makes no call
  - `reverse-migration.ts`: one user at a time, the stop signal and lock checked between users; a stop part-way tallies the users already written, not the one in flight (`toStopReason`, now exported, and the new `run/run-stopped-error.ts`)
  - **The requester check** (`requester.ts`, plan section 2): the run's admin from `migration_run.startedByUserId` → their AI CaTH SSO provenance ID (`findAdminIdentity`) → `(SSO, that ID)` in the OG index with role `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC` or `INTERNAL_SUPER_ADMIN_CTSC`. Only when the selection plans a `PI_AAD` create (`findMediaSelectionPage`); otherwise the run stops `REQUESTER_NOT_OG_ADMIN` before any write, a dry run included. New stop reason with en/cy text (Welsh placeholder). Tests: found (each role), not found, found with a non-admin role, gone from AI CaTH, no `PI_AAD` create (an existing media user included), a media user added after the check
  - `OG_ACCOUNT_NOT_VERIFIED` removed with its reason, labels and tests: every OG CaTH admin is SSO (plan P14)
  - The fixture target rewritten to mirror the existing endpoints: generated IDs and dates now, always `created`/`rejected` with the validators' messages (existing provenance ID, `ProvenanceValidator`, email missing, too long or badly formed, `SYSTEM_ADMIN`), #653's requester rule (403 for another role, `requester-not-found` for an unknown one, PIP's 404 with no header), `PUT /account/provenance` limited to the two date keys, `POST /subscription` replacing a same-key match and needing a verified requester, `configure-list-types` replacing the set and needing requester = path user. `addFixtureOgCathAdmin` holds the running admin's OG account; the legacy PI_AAD admin seed is gone
  - Test support: `POST /test-support/migration-fixture-target` seeds the signed-in admin (from the session, through their AI CaTH SSO provenance ID) as an SSO `SYSTEM_ADMIN`; the production guard is unchanged
  - E2E journey updated (below). Type-checked and linted, not run (ports in use)
- [ ] [PIP] #653 merged and deployed (repeated from Phase 0, as it gates the media creates in AAT)

### Phase 3: Reverse users pipeline (against the fixture target)
- [x] `reverse-users/og-cath-target.ts` (the interface and types) and `fixture-target.ts`, an in-memory seeded fake that copies PIP's rules, each with a comment citing its PIP source (rules below, rebuilt by the U17 rework with #653's requester rule):
  - Create: generated IDs, all three dates set to now, always 201, with `ERRORED_ACCOUNTS` for an existing provenance ID, `SYSTEM_ADMIN`, a provenance and role mismatch, or a missing email or one over 254 characters. No email uniqueness check. 404 for a PI_AAD create with no requester.
  - Last sign-in PUT: 400 for any other key or a bad instant, 404 for an unknown user.
  - Subscription: 403 unless the requester is `VERIFIED`, same-key replacement with a new ID, 400 for `E2E-REJECT…`.
  - List types: 403 unless the requester is `VERIFIED` and equals the path `userId`, full replace.
  - Reset and inspect functions.
  - Unit tests for each rule [S5, S8, S15]
- [x] `target-factory.ts` (`MIGRATION_REVERSE_TARGET` http, fixture, unset or empty; production guard) and `http-target.ts`, with unit tests (each credential missing, the empty string prod renders, fixture refused in production) [S9, S15]
- [x] `test-support-routes/test-support/migration-fixture-target.ts`: GET state and DELETE reset, 404 unless the target is fixture. Mount it in `apps/web/src/app.ts` inside the test-support guard, and add a unit test [S15]
- [x] `options-validation.ts` (`ALL` / `DATE_RANGE` with `changedFrom`/`changedTo` through `validateDateRange`) and `toSelectionWindow` (London-inclusive boundaries), with unit tests [S4]
- [x] `dry-run-gate.ts`: `DRY_RUN_MAX_AGE_MS = 60 * 60 * 1000` and `checkDryRunGate(options, now)`, returning `ready` with the dry run, or `blocked` with `NO_MATCHING_DRY_RUN` / `MIGRATION_SINCE` / `DRY_RUN_TOO_OLD`, checked in that order. Unit tests:
  - ready for a matching `COMPLETED` dry run, and for `COMPLETED_WITH_ERRORS`
  - mismatched options (scope, and each date)
  - an in-progress, and a failed, matching dry run
  - 61 minutes old (blocked), and 59 and exactly 60 minutes (ready)
  - a `REVERSE_USERS` `MIGRATE` started since (blocked), and a forward `USERS` run since (not blocked)
  - `DRY_RUN_MAX_AGE_MS` is one hour

  [S17]
- [x] `run-queries.ts`: `findLatestRun` with mode, status set and an exact `options` jsonb match, plus `hasRunStartedSince(area, mode, since)`, with unit tests [S3, S17]
- [x] `ai-cath-source.ts`: `countSelection`, `findSelectionPage` (`OR` on `created_date`, `last_signed_in_date` and subscription `date_added`; keyset by `userId`; subscriptions and list types included) and `findUserForWrite`, with unit tests [S4, S13]
- [x] `reference-data.ts`: `locationNameById`, and `listTypeNameById` including soft-deleted rows, with unit tests [S13]
- [x] `og-cath-list-types.ts`: `OG_CATH_LIST_TYPES` from the pip-data-models `ListType` enum, at the version pip-account-management pins (`2.3.63`, `build.gradle:195`; the local clone is at `2.3.59`, so check it out at `2.3.63` first). Exclude constants with `isDeprecated = true`. Add a header comment naming the file and version, and a unit test that a known current name is in it and a deprecated one (`CIC_DAILY_HEARING_LIST`) isn't [S13]
  - Read from tag `2.3.63` with `git show` (the clone stays on `master`/2.3.59): 82 current and 23 deprecated constants. `TRAFFIC_VIRTUAL_COURTS_LIST`, the plan's example of an AI-only name, is in 2.3.63; the real AI-only names are `CROWN_ADVANCED_PDDA_LIST` (OG: `CROWN_ADVANCE_PDDA_LIST`) and `INTERIM_APPLICATIONS_DAILY_CAUSE_LIST` (OG: `INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST`).
- [x] `mapping.ts`: the plan.md section 2 tables, with table-driven unit tests [S13]:
  - all three admin roles skipped `ADMIN_ACCOUNT` (SSO included); any other non-VERIFIED role is `USER_INVALID`
  - SSO or unknown provenance is `UNMAPPED_PROVENANCE`
  - blank provenance ID, or email missing or over 254, is `USER_INVALID`
  - the create body has no `userId` and no dates
  - `CASE_ID` is unmapped
  - list types by name, filtered through `OG_CATH_LIST_TYPES`
  - languages
- [x] `og-cath-index.ts`: index by provenance and provenance ID only (exact match), holding the OG `userId`, `roles`, `lastSignedInDate`, `lastVerifiedDate`, subscription keys `(searchType, searchValue)` and list types. Unit tests [S3, S5]
  - The post-write updates were removed in the U16 rework and stay removed: AI CaTH's provenance ID is unique, so no identity is written twice in a run. Since U17 the index keeps every OG row per identity.
- [x] `planning.ts` `planReverseUser`: missing, differs or unchanged, with unit tests for each outcome [S3, S5, S13]:
  - differs means only a later `lastSignedInDate` or `lastVerifiedDate` (one-minute tolerance) or list types or languages OG lacks
  - names, email and role are never compared
  - ~~`OG_ACCOUNT_NOT_VERIFIED` for a non-VERIFIED OG match~~ (removed 2026-12-03; `OG_ACCOUNT_DUPLICATED` for two OG rows instead)
  - a same-email different-provenance-ID user is created
  - the list types sent are the union
  - a new user gets a sign-in step only when AI has a date
- [x] `writer.ts` per-user writes (built as `applyWritePlan`, replaced by `writePlans` in the U16 rework, rebuilt as `writeUser` in the U17 rework), with unit tests [S3, S8, S9, S11]:
  - order: create, then last sign-in, then subscriptions, then `configure-list-types`
  - `CREATED_ACCOUNTS[0]` used for every later call
  - the stop check before each call, and at most 10 a second
  - outcome mapping:
    - `rejected` → `REJECTED_BY_OG_CATH`, with `errorMessages` as the detail for `ERRORED_ACCOUNTS`
    - `not-found` → `WRITE_FAILED` "OG CaTH account not found" (was `OG_USER_NOT_FOUND`), what was written kept
    - 401/403, an uncertain create and `unavailable` → stop
- [x] `reverse-migration.ts`: `startReverseUserMigration` and the `RunPipeline`. That's one `readAll`, keyset batches, a re-read before write, `NO_LONGER_IN_AI_CATH`, a dry run that never calls the writer, and a partial batch tallied on stop. Add runner tests with exact tallies for a dry run, a migration, a re-run with nothing written, and each stop reason [S2, S3, S5, S8, S9, S11, S12, S13]
- [x] `area.ts` (`REVERSE_USERS_AREA`), `summary.ts` (`findLatestDryRunTotals`, last reverse migration, active run) and `session.ts`, with unit tests (a forward migration doesn't invalidate the figure) [S6, S7]
- [x] Add `reverseUsers` locale content to `libs/migration/src/locales/{en,cy}.ts`, with a key-parity test [S16]. It covers:
  - the scopes
  - the failure reasons, with `OG_ACCOUNT_DUPLICATED`, no `EMAIL_CONFLICT` and (since 2026-12-03) no `OG_ACCOUNT_NOT_VERIFIED`
  - the `REQUESTER_NOT_OG_ADMIN` stop reason
  - the skip reasons, with `ADMIN_ACCOUNT` "Admin account (created by OG CaTH at sign-in)"
  - the ID heading and the source total
- [x] Add `MIGRATE_REVERSE_USERS`, `_DRY_RUN` and `_RUN_FINISHED` to `AuditLogAction`, and `REVERSE_USERS` to `COMPLETION_ACTION_BY_AREA`. The `MIGRATE` start entry carries the gating dry run ID. Add unit tests [S7]
- [x] Export the reverse-users API from `libs/migration/src/index.ts`. Update the `migration.prisma` header comment and confirm `yarn db:migrate:dev` generates nothing
  - Confirmed with `prisma migrate diff --from-config-datasource --to-schema` ("No difference detected") instead of running `migrate dev`.

### Phase 4: Pages (apps/web)
- [x] `/migration`: add the third tile in en/cy, and update `index.test.ts` and `index.njk.test.ts` (3 tiles, `lngParam`, parity) [S1, S16]
- [x] `/migration-reverse-users`: controller (GET recovers stale runs, then the summary, form, history and banner; POST `dryRun`/`start`, validation, PRG, already running, not configured, audit metadata), en/cy, `index.test.ts` [S1, S2, S4, S6, S9, S10]
- [x] `/migration-reverse-users` template using the shared macros (warning text, summary list full width, two-thirds form, Dry run first), plus `index.njk.test.ts` (error summary hrefs, inline date errors, conditional reveal, summary texts, not configured and active-run insets, history tags, Welsh, parity) [S4, S6, S10, S16]
- [x] `/migration-reverse-users-confirm` controller: session options, live counts, and `checkDryRunGate` on **both** GET and POST with `now` injected. On POST, a blocked gate re-renders with no `startRun` and no audit. Also confirm and cancel, and already running. `index.test.ts` covers each blocked reason on GET and POST, a gate that passes on GET and expires before POST, and a passing gate that starts the run [S1, S3, S10, S17]
- [x] `/migration-reverse-users-confirm` template: the warning text, the selection list, and the gating dry run's figure when ready. When blocked, the reason text and the "Go back and run a dry run" link with `lng`, and no Confirm button. Also en/cy, and `index.njk.test.ts` (each blocked state, the ready state, Welsh, parity) [S3, S16, S17]
- [x] `/migration-reverse-users-run/[runId]`: controller (404 for another area or a non-UUID ID, reason and page parameters), template from the shared macros ("AI CaTH user ID", "Selected in AI CaTH"), en/cy, `index.test.ts` and `index.njk.test.ts` (sections, Detail column both ways, pagination, skip table, Dry run tag, Welsh) [S1, S2, S7, S11, S12, S16]
- [x] `/migration-reverse-users-run/[runId]/failures`: CSV route and `failures.test.ts` (all and per reason, 404 for a reason with no failures, en/cy headings, filename) [S7]

### Phase 5: Configuration (writes on in non-prod only)
- [x] `apps/web/helm/values.yaml`: add ``MIGRATION_REVERSE_TARGET: '{{ if ne .Values.global.environment `prod` }}http{{ end }}'`` (the same backtick condition as `CATH_API_URL`), with a comment that PROD is enabled only by an agreed config change at cut-over [S15]
- [x] `helm/cath-service/values.preview.template.yaml`: `MIGRATION_REVERSE_TARGET: "fixture"`, with a comment that preview deploys as `global.environment` `aat` (`job.helm-deploy.yml:118`) and would otherwise write to OG CaTH staging [S15]
- [x] `apps/web/helm/values.yaml.test.ts`: assert `values.yaml` holds exactly the non-prod condition, not a plain `http`, and that the preview template sets `fixture` [S15]
- [x] `apps/web/.env.example`: `MIGRATION_REVERSE_TARGET=fixture`, with the warning that `http` locally writes to OG CaTH staging [S15]
  - Also documented as `fixture` in `apps/web/helm/values.dev.yaml`. `helm` is not installed here, so the condition was checked by the values test, not by `helm template`.

### Phase 6: Test support and E2E (removed 2026-12-08)
The migration is an admin-only task, so it has no E2E tests, as #1483 decided. The spec, its `migration-lock` helper, the reverse helpers in `e2e-tests/utils/test-support-api.ts`, the `libs/test-support` seeding options, the `migration-fixture-target` test-support route and the teardown reset were removed when master was merged in. Preview keeps `MIGRATION_REVERSE_TARGET=fixture` so it never writes to OG CaTH staging. The items below record what was there.

- [x] `libs/test-support` changes, with unit tests [S14, S15]:
  - optional `createdDate`/`lastSignedInDate`/`lastVerifiedDate` on `POST /test-support/users`
  - optional `dateAdded`/`caseName`/`caseNumber` on `POST /test-support/subscriptions`
  - an optional `area` on `DELETE /test-support/migration-runs`, which scopes the runs and the user prefix (`E2E_MIGRATION_` or `E2E_REVERSE_`)
  - Added beyond the plan: optional `listTypeNames`/`listLanguage` on `POST /test-support/users` (names looked up in `list_types`), because the journey's changed user needs a list type OG CaTH lacks. Without `area` the cleanup behaves exactly as #1483's.
- [ ] `e2e-tests/utils/test-support-api.ts`: reverse seed helper, fixture target get and reset, area-scoped `deleteMigrationTestData`, and `waitForNoActiveMigration(page)`. Update `migration-users.spec.ts` to pass `area: "USERS"` and wait for the lock, and run it to confirm it still passes [S10, S14]
  - Done: the helpers, the area-scoped cleanup and the lock wait. Not done: running the spec, because ports 8080 and 3001 are in use by the user's dev server (rule 2). Type-checked and linted.
- [x] Add `MIGRATION_REVERSE_TARGET=fixture` to both webServer commands in `e2e-tests/playwright.config.ts` [S15]
- [x] `e2e-tests/tests/system-admin/migration-reverse-users.spec.ts`: the single Journey A in plan.md section 5. Add a fixture reset to `afterAll` and `global-teardown.ts`. The journey covers [S1, S2, S3, S4, S5, S6, S7, S8, S13, S15, S16, S17]:
  - the fixture guard in `beforeAll`
  - the January 2001 seeds, with a new CFT IDAM user, a new media (PI_AAD) user created through the admin requester, a user OG CaTH holds twice (failed in CaTH), a new user with a badly formed email (rejected by OG CaTH), and a changed existing user whose surname differs, which gets its missing subscription and list type with no duplicate user (updated in the U17 rework)
  - the requester check failing, with its message, in one dry run before the admin is seeded into the fixture
  - validation errors, Welsh, and axe on each page, including the blocked confirm page
  - Start blocked before any dry run
  - the dry run, with the fixture unchanged
  - the warning page
  - the migration with exact counts and the rejected user
  - the fixture showing the new users' AI sign-in dates (with OG CaTH's own IDs and created dates), the changed user still one account with its later sign-in date, the list-type union and the added subscription, and its unchanged surname
  - the CSVs
  - the re-run after a fresh dry run, with 0 migrated
  - the all-records dry run and summary
  - the Audit Log Viewer, and the internal admin redirect
  - Written, type-checked (`tsc --ignoreConfig` with bundler resolution: `e2e-tests` has no tsconfig) and linted; not run (rule 2). The To date is unique per E2E session (in 2001, after every seed), so a dry run left by an earlier session cannot satisfy the gate's exact options match.
- [ ] Run `yarn test`, `yarn lint:fix` and `yarn test:e2e:all` for both migration specs locally
  - Not done: `yarn test` and `yarn lint:fix` were run (see the summary); `yarn test:e2e:all` was not, because ports 8080 and 3001 are in use by the user's dev server.

### Phase 7: Prove in AAT (writes are on in AAT once Phase 5 deploys)
- [ ] [AAT] Dry run all records. Check the would-write counts, failure sections, `LIST_TYPE_NOT_IN_OG_CATH` and `OG_ACCOUNT_DUPLICATED` volume, and measure the read time and size. Record the counts to size the first PROD run [S2]
  - Not done: needs AAT access and the #1482 write connectivity.
- [ ] [AAT] Within the hour, migrate a narrow date range containing a test CFT IDAM user. Check that the four write endpoints are reachable and accepted, the time per user, and that `lastSignedInDate` holds AI's value through PIP's own read. Check that the list types arrived, the `REJECTED_BY_OG_CATH` volume, and that the test inbox got no email from the calls [S3, S8]
  - Not done: needs AAT access and the #1482 write connectivity.
- [ ] [AAT] [PIP] After #653 deploys: confirm a missing test PI_AAD user is created with the running system admin as requester, that an admin not in OG CaTH stops the run `REQUESTER_NOT_OG_ADMIN`, and that an existing PI_AAD user's list types are the union, not narrowed [S3, S18]
  - Not done: needs AAT access and the #1482 write connectivity.
- [ ] [AAT] Dry run and re-run the same range. Confirm 0 migrated and no duplicates in OG CaTH, checked through PIP's own subscription read for the test user [S5]
  - Not done: needs AAT access and the #1482 write connectivity.
- [ ] Update plan.md sections 7 and 8 with the outcomes
  - Not done: records the Phase 7 AAT outcomes, which need AAT access.
- [ ] [PIP] Agree the PROD cut-over config change (the helm condition or the Flux prod overlay) with the PIP team, before it's made
  - Not done: needs the PIP team.
