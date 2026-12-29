# Code Review: Issue #1493

Migration: daily cron job to move new users and subscriptions from OG CaTH to AI CaTH.

Reviewed on 2026-12-04: the uncommitted working tree on `vibe-1493`, stacked on `origin/feat/1483-migration-users`
(`49aa8d6f6`, PR #1784). Only #1493's changes are in scope. I checked each claim against the code, not against the plan or
earlier reports.

## Summary

The code does what the plan describes, and does it cleanly:

- A thin crons entry point, `apps/crons/src/migrate-users-scheduled.ts`.
- A pure window builder, `libs/migration/src/users/scheduled-window.ts`.
- An orchestrator, `libs/migration/src/users/scheduled-migration.ts`, which reuses #1483's `acquireRun`, `runUserMigration`,
  dedupe and threshold without copying any of them.
- A `trigger_type` column and nullable actor columns, added in two new migrations. #1483's `20261130*` migrations are untouched.
- Every reader of the actor columns now handles null.

Checks:

- Biome is clean on every changed path.
- `tsc --noEmit` passes for `libs/migration`, `apps/crons`, `libs/system-admin-pages`, `libs/test-support` and `apps/ui-baseline`.
- All tests pass in the five workspaces this branch touches.
- The only failure anywhere is `apps/ui-baseline/src/app.test.ts`. It gets a stylesheet 404 (`[404,404,404]` instead of
  `[200,200,200]`), which comes from built static assets and has nothing to do with this change.

There are no code defects at CRITICAL level. All three HIGH items are partly met acceptance criteria, and in each case the
missing part is external work that this repo can't do: the Flux PR with the schedule, the alert rule ticket, and the
`job.suspend` check on aat. The suggestions are mostly about operational accuracy. The main one: a SIGTERM that lands during
the PIP fetch can't be honoured within the pod's grace period, and `flux-config.md` says it can.

### Behaviour checked against the code

| Concern | Result |
|---|---|
| Watermark semantics | `findLastSuccessfulRunStart` (`libs/migration/src/run/run-queries.ts:154-166`) takes the `started_at` of the latest run with area USERS, mode MIGRATE and status `COMPLETED` or `COMPLETED_WITH_ERRORS` that is either `SCHEDULED` or `options.scope = ALL`. FAILED runs, dry runs and manual DATE_RANGE or INDIVIDUAL runs never move it. `options` is `Json` (`migration.prisma:7`), so the `path`/`equals` filter is valid for Postgres. Correct |
| Window overlap in Europe/London | `scheduled-window.ts:14` converts the watermark to its London date first, then steps back one calendar day (`subtractCalendarDays`, `:22-26`). So the day the clocks go back (25 hours long) still gets a full day of overlap. `scheduled-window.test.ts:46-56` would fail under a naive 24-hour subtraction: 2026-10-25T23:30Z minus 24h is 25 Oct in BST. BST late-evening (`:22-32`) and GMT (`:34-44`) are both covered. There is no spring-forward test, but calendar subtraction makes it safe |
| No watermark | `scheduled-migration.ts:12-13` returns before any lock, row, audit entry or source call (test `scheduled-migration.test.ts:100-112`). The cron script throws, so the Job exits 1 (`migrate-users-scheduled.ts:20-22`) |
| Exit codes | Through `apps/crons/src/index.ts:50-53`: FAILED and no-watermark throw (exit 1). An unexpected throw propagates (exit 1). `COMPLETED_WITH_ERRORS`, `already-running` and `stopped-before-start` resolve (exit 0). Each one is tested in `migrate-users-scheduled.test.ts:41-158` |
| Lock contention | `acquireRun` turns the P2002 error into `already-running`. `scheduled-migration.ts:27` returns it before the audit entry or the runner, so no row is written and no PIP call is made (test `:246-266`) |
| SIGTERM: before the lock | The signal is checked at `scheduled-migration.ts:16`, so no lock is taken and no row is written (test `:114-127`) |
| SIGTERM: between lock and tracking | The run row exists but `trackRun` hasn't run yet, so `stopActiveMigrationRuns` can't reach it. The signal covers this gap: `user-migration.ts:74` folds `signal.aborted` into `shouldStop`, and the new check at `:90-93` ends the run as INTERRUPTED before the fetch (tests `scheduled-migration.test.ts:129-143`, `user-migration.test.ts:496-515`) |
| SIGTERM: during the fetch | The check after the fetch (`user-migration.ts:98-101`) ends the run as INTERRUPTED and writes nothing (test `user-migration.test.ts:517-535`). The fetch itself can't be aborted. See Suggestion 1 |
| SIGTERM: between batches | `migrateBatch` checks `shouldStop` before each user, and the loop checks again after each batch (`user-migration.ts:129-132`, `:167`). The signal and `stopActiveMigrationRuns` both reach these checks |
| Optional signal and web behaviour | `startUserMigration` (`user-migration.ts:60`) passes no signal, so `signal?.aborted === true` is always false. The only change for web is the new check before the fetch at `:90-93`: a web run that has already lost its lock or been asked to stop now stops before the fetch instead of after it. That is harmless, and slightly better |
| Prisma disconnect | Called in `finally` (`migrate-users-scheduled.ts:26-29`) on every path, including throws. Tested in each case |
| Nullable actor readers | Audit list (`audit-log-list/index.njk:176-179`), audit detail (`audit-log-detail/index.njk:17-29`), the active-run banner (`migration-users/index.ts:117-123`), the last-migration summary (`:153-159`), the run page (`migration-users-run/[runId]/index.ts:40`), `toUserRunView` (`run-report.ts:59-66`) and `logRunFinished` (`run-audit.ts:44-50`). Every reader handles null, and every one has a test asserting that the text "null" is never rendered. The email and user ID filters in `repository.ts` don't match null, so they hide scheduled entries, which is correct. `wouldMigrate.startedByEmail ?? ""` (`migration-users/index.ts:142`) is safe because only an admin can start a dry run |
| Migrations | `20261203154007_add_migration_run_trigger_type` adds `trigger_type` with a constant default (no table rewrite on Postgres 11 and later), drops four NOT NULL constraints, and creates an index on the small `migration_run` table. `20261203154018_make_audit_log_actor_nullable` only drops NOT NULL constraints. Both are safe on existing data and need no backfill. `git status` shows only these two new directories under `apps/postgres/prisma/migrations`, so the `20261130*` migrations are unchanged |
| PIP secrets out of the shared chart | `apps/crons/helm/values.yaml` is unchanged. `values.yaml.test.ts:28-40` asserts that the four PIP secret names and five env or alias names are absent |
| How PIP secrets reach the process env in-cluster | In production, `getPropertiesVolumeSecrets` reads `/mnt/secrets/<vault>/<file>`. It sets `process.env[alias ?? fileName]`, and the alias map is built only from the baked-in `helm/values.yaml` (`node_modules/@hmcts-cft/cloud-native-platform/dist/properties-volume/properties.js`, `buildAliasMap`, `processSecret`). So the PIP secrets only become `PIP_API_CLIENT_ID` and the rest if the CSI driver mounts each file under its alias name (`objectAlias`). `flux-config.md:52-56` says exactly this. I couldn't check the `hmcts/chart-library` template locally, so the S12 check on aat is what proves it |
| `flux-config.md` accuracy | The image policy marker matches the #918 per-release pattern (`:76`). Using `job.suspend` rather than the HelmRelease's `spec.suspend` is correct Flux semantics (`:151-154`). The aliases match `apps/web/helm/values.yaml:118-127` and the four env vars `pip-api-client` reads (`client-credentials.ts:6-8`, `account-management.ts:48,61`). Restating the whole list is right, because Helm replaces lists but merges `environment` maps. `activeDeadlineSeconds: 21600` (`:78`) and the recovery step (`:142-147`) are sound. One sentence is inaccurate: `:137-139` (see Suggestion 1) |

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **AC1 is partly met: the configured schedule doesn't exist yet. EXTERNAL: the Flux PR in `hmcts/cnp-flux-config` and SDS agreement on the hour.**
   - **Done in this repo:** watermark selection (`run-queries.ts:154-166`), the window (`scheduled-window.ts:11-18`), and the orchestration (`scheduled-migration.ts:10-43`). Only records not already in AI CaTH are written; the re-run test (`scheduled-migration.test.ts:164-199`) shows this.
   - **Missing:** the CronJob and its schedule. They live only in the draft `docs/tickets/1493/flux-config.md:30-35`, and the hour there is a placeholder because clarification 8 is still open. Also, "new subscriptions for users migrated earlier" depends on SDS's sign-in assumption (clarification 1). The team treats it as true, but SDS haven't confirmed it in writing.
   - **Impact:** nothing runs until the Flux PR merges. If SDS's assumption turns out to be false, records are missed silently.
   - **Action (external):** agree the hour with SDS, raise the Flux PR (aat only to begin with), and get SDS's written confirmation. If they say no, change `scheduled-window.ts:11-18` to return `{ scope: "ALL", watermark }`.

2. **AC3 is partly met: "failures raise an alert" isn't done. EXTERNAL: an infrastructure ticket for a Log Analytics scheduled query rule and action group.**
   - **Done:** each run appears in run history. The Type cell shows "Scheduled" (`migration-users/index.njk:148`), the run page shows Started by "Scheduled" (`migration-users-run/[runId]/index.ts:40`, `run-report.ts:66`), and counts and failures come from #1483's existing views. A `FAILED` run gives exit 1 and an error-level log line (`migrate-users-scheduled.ts:23-25`, `:50`). `COMPLETED_WITH_ERRORS` gives a warning (`:49`).
   - **Missing:** an alert rule. Clarification 2 agreed that this ticket adds none, so a `FAILED` run is only noticed through the failed Job, the log line or the #1483 banner.
   - **Action (external):** raise the infrastructure ticket now (it's still unticked in `tasks.md`) and link it from the PR, so that the AC is visibly tracked.

3. **AC4 is partly met: the off switch exists only as documentation. EXTERNAL: the Flux PR and the S12 suspend check on aat.**
   - **Done:** the code deliberately has no in-code switch (clarification 4), and `migrate-users-scheduled.ts:5` says so. `flux-config.md:149-156` documents removing the release from the kustomization (permanent) and `job.suspend: true` (pause).
   - **Missing:** there is no HelmRelease to switch off yet. The claim that `hmcts/job` 2.2.0 renders `job.suspend` as the CronJob's `spec.suspend` isn't verified in this repo.
   - **Action (external):** after the Flux PR merges, run S12 step 5 on aat (`flux-config.md:167`): set `job.suspend: true` and confirm that `kubectl -n cath get cronjob cath-crons-migrate-users-scheduled -o jsonpath='{.spec.suspend}'` is `true` and that no new Jobs appear.

## 💡 SUGGESTIONS

1. **A SIGTERM during the PIP fetch isn't honoured within the grace period, and `flux-config.md:137-139` says it is.**
   - `getMigrationUsers` runs in background mode: 120-second timeout, 3 attempts (`libs/pip-api-client/src/account-management.ts:8`). Its `fetch` uses only `AbortSignal.timeout` (`:79`). The job's signal isn't passed in.
   - Kubernetes' default `terminationGracePeriodSeconds` is 30 seconds. If the deadline or an eviction arrives mid-fetch, the pod is SIGKILLed before the check at `user-migration.ts:98`.
   - The run is then left `IN_PROGRESS` holding the global `active_lock` until a `recoverStaleRuns` marks it `FAILED`/`INTERRUPTED`. That happens on the next Migration > Users page load, the next manual start, or the next cron run up to 24 hours later.
   - No data is lost and the watermark doesn't move, so correctness holds.
   - Fix the doc's wording ("…if the runner reaches a stop check within the grace period; a kill during the OG CaTH fetch is recovered as stale on the next page load or run"). Optionally, thread `signal` through `UserSource.fetchUsers` into `fetch` with `AbortSignal.any([signal, AbortSignal.timeout(ms)])`.

2. **`scheduled-migration.ts:40` uses `run.status as RunStatus`.** The project guide prefers type guards to `as`. An unknown status string would be passed on silently, and `migrate-users-scheduled.ts:48-50` would log it at error level without throwing, so the Job would exit 0. A small `isRunStatus` guard, or treating any unknown status as FAILED, makes that case explicit.

3. **The PII test is weak (`apps/crons/src/migrate-users-scheduled.test.ts:160-178`).** None of the mocked results carry an email, so `not.toMatch(/@/)` can only fail if `logResult` makes up an `@` itself. A stronger version would put an email-like value in a field that should never be logged, or assert the exact log lines, which most of the other tests already do.

4. **S5 ("a failed run holds the watermark") is only proved by the shape of the Prisma `where`** (`run-queries.test.ts:237-258`, as the comment at `scheduled-migration.test.ts:201` says). Nothing runs the JSON-path filter against real Postgres. That's acceptable for a unit test, but make sure the S12 check on aat includes a failed run (for example, a scheduled run with a wrong scope secret) followed by a successful one, and look at the `Last signed in from` in the second run's options.

5. **Stacked migration ordering.** `20261203154007` ALTERs `migration_run`, which #1483's `20261130*` migration creates. If #1784's review regenerates its migration with a timestamp later than `20261203154007`, ours runs first and fails on deploy. Re-check the timestamp order every time you rebase onto `feat/1483-migration-users`, and once more onto `master`.

6. **Crons image check.** The Quality task in `tasks.md` is unticked, and it includes "a crons Docker build to check that `dist/migrate-users-scheduled.js` is present". The `Dockerfile:105-115` crons stage copies the whole of `libs/` and `yarn workspaces focus @hmcts/crons --production` pulls in `@hmcts/migration`'s `papaparse`, so the risk is low. Still, `migrate-users-scheduled.test.ts` mocks `@hmcts/migration` completely, so nothing proves that the `production`-condition import resolves. Run `docker build --target crons .` and `node -e "import('./dist/migrate-users-scheduled.js')"` in the image, with `NODE_OPTIONS=--conditions=production`, once before raising the Flux PR.

7. **Audit detail wording.** For a scheduled entry, the **Email** row reads "Scheduled job" and the other actor rows read "Not applicable" (`audit-log-detail/index.njk:17-29`). That works, but a screen reader user hears "Email, Scheduled job". Consider "Not applicable" for the email row too, plus a separate "Started by: Scheduled job" row. Low priority. The current approach matches the plan.

8. **Welsh placeholders.** `triggers.SCHEDULED`, `alreadyRunningScheduled`, `lastMigrationScheduledValue`, `scheduledJobLabel` and `notApplicable` are `[WELSH TRANSLATION REQUIRED: …]`. That follows the repo convention, and the pages are System Admin only. Add the five strings to the Welsh translation request.

9. **`migration-run-trigger` (`migration-users/index.njk:148`)** is a test-hook class, not a GOV.UK class. It mirrors the existing `migration-status-tag` in the same template, so it's consistent. A `data-` attribute would make clearer that it exists for tests and isn't styling.

## ✅ Positive Feedback

- **The SIGTERM gap was found and closed properly.** `stopActiveMigrationRuns` can't see a run before `trackRun`, so the job adds an `AbortSignal` and checks it both before taking the lock and inside the runner (`migrate-users-scheduled.ts:9-14`, `scheduled-migration.ts:16`, `user-migration.ts:74,90-93`). Every stage has a test.
- **The DST bug was avoided on purpose.** Stepping back calendar days on the London date (`scheduled-window.ts:20-26`), with a test that would fail under 24-hour arithmetic, is exactly right for an API that filters on whole days.
- **Strong typing.** `NewRun` is a discriminated union (`run-queries.ts:196-202`), so the type system forbids a MANUAL run with no actor and a SCHEDULED run with one.
- **An XSS fix along the way.** `audit-log-list/index.njk:179` now escapes the email before concatenating it into `html`. Before, it was injected raw. A Cheerio test proves the escaping (`audit-log-list/index.njk.test.ts:151-156`).
- **The audit refactor removes duplication.** `logWithoutFailing` and `toStoredAction` (`run-audit.ts:54-66`) are shared by the start and finish entries.
- **The scheduled-migration test runs the real #1483 runner.** It works over a stateful fake run table and AI CaTH table (`scheduled-migration.test.ts:280-324`), so the idempotency claim (S4) is proved through `runUserMigration`, not asserted against mocks.
- **The log output carries no PII.** It holds only IDs, statuses and counts (`migrate-users-scheduled.ts:32-51`).
- Locale key parity tests were added for both audit log pages, and every new controller and template branch is tested in English and Welsh.

## Test Coverage Assessment

- **Unit tests:** all pass.

  | Workspace | Test files | Tests |
  |---|---|---|
  | `@hmcts/migration` | 22 | 301 |
  | `@hmcts/crons` | 11 | 67 |
  | `@hmcts/system-admin-pages` | 52 | 583 |
  | `@hmcts/postgres-prisma` | 1 | 8 |
  | `@hmcts/web` | 405 | 4439 passed, 3 skipped |

  New files:
  - `scheduled-window.ts`, `scheduled-migration.ts`, `london-date.ts`, `run-audit.ts`: 100% statements.
  - `run-queries.ts`: 100% statements (one uncovered branch at line 40).
  - `migrate-users-scheduled.ts`: 100% statements, 84.61% branches. The uncovered branches are the `?? "unknown"` fallbacks at lines 24 and 43-47.

  The template tests use `@hmcts/test-support` `createTestEnvironment`/`render`, assert on Cheerio structure with column-index constants, cover English and Welsh, and include locale-key parity. Controller and library tests follow AAA.
- **E2E tests:** none added. That's justified: there is no new page or journey, Playwright can't trigger a CronJob, and the only UI changes (the Scheduled label and the null-actor audit rows) are covered by template and controller tests. The manual aat check (S12) stands in for E2E once Flux is in place.
- **Accessibility tests:** no new axe run. The changes are text-only and inside existing GOV.UK tables and summary lists. They use no new interactive elements, and they keep the table header and cell semantics. The existing audit-log and migration-users E2E axe checks still cover these pages.
- **Statement coverage per changed workspace** (from each workspace's `All files` row, `% Stmts` column, run with `yarn turbo test --concurrency=2 --filter=… -- --coverage` and `NODE_OPTIONS=--max-old-space-size=6144`):
  - `@hmcts/migration`: 99.24%
  - `@hmcts/crons`: 95.91%
  - `@hmcts/system-admin-pages`: 94.25%
  - `@hmcts/postgres-prisma`: 100%
  - `@hmcts/web`: 95.76%

  Every workspace is above 80%.

## Acceptance Criteria Verification

- [~] **The job runs on the configured schedule and migrates only users and subscriptions that are new since the last successful run.**
  - **Done:** the watermark (`libs/migration/src/run/run-queries.ts:154-166`), the London-day window with a 1-day overlap (`libs/migration/src/users/scheduled-window.ts:11-18`), the scheduled run (`libs/migration/src/users/scheduled-migration.ts:10-43`), and the crons entry point (`apps/crons/src/migrate-users-scheduled.ts:6-30`). Only new records are written (`scheduled-migration.test.ts:164-199`).
  - **Missing (external):** the CronJob schedule. It's only drafted (`docs/tickets/1493/flux-config.md:30-35`), with the hour still to be agreed, and the Flux PR isn't raised. SDS's written confirmation of the sign-in assumption is still outstanding.
- [x] **Running it again, or after a failed run, creates no duplicates and misses no records.**
  - **No duplicates:** #1483's provenance and subscription-key dedupe is reused. The re-run creates nothing (`scheduled-migration.test.ts:185-198`).
  - **Failed runs:** a failed run doesn't move the watermark (`run-queries.ts:6,159`, asserted in `run-queries.test.ts:237-258`).
  - **Overlap:** the 1-day overlap includes DST (`scheduled-window.ts:14,22-26`, `scheduled-window.test.ts:46-56`).
  - **Interrupted runs:** they end FAILED (`user-migration.ts:90-101`).
  - **Within the agreed decisions:** clarification 1 (the sign-in assumption) and 9 (failed users are recorded and the watermark moves).
- [~] **Each run appears in the Migration > Users run history with its counts and failures, and failures raise an alert.**
  - **Done:** run history marks the run as Scheduled (`apps/web/src/pages/(system-admin)/migration-users/index.njk:148`, `libs/migration/src/users/run-report.ts:59-66`). The run page shows Started by "Scheduled" (`apps/web/src/pages/(system-admin)/migration-users-run/[runId]/index.ts:40`). Audit entries are written: the start (`libs/migration/src/run/run-audit.ts:21-27`) and the finish with `Trigger: Scheduled` (`:31-52`). The banner and summary are handled (`migration-users/index.ts:117-123,153-159`). A failed run exits 1 and logs an error (`apps/crons/src/migrate-users-scheduled.ts:23-25,50`).
  - **Missing (external):** an alert rule. The infrastructure ticket hasn't been raised (clarification 2).
- [~] **The job can be switched off by config without a code change.**
  - **Done:** there is no code switch, by design (`apps/crons/src/migrate-users-scheduled.ts:5`). The Flux off switch, by kustomization removal or `job.suspend: true`, is documented (`docs/tickets/1493/flux-config.md:149-156`).
  - **Missing (external):** the HelmRelease doesn't exist yet (Flux PR not raised), and `job.suspend` is unverified on aat (S12 step 5).

Tally: 1 met, 3 partly met, 0 not met. Every partial gap is external.

## Next Steps

- [ ] Address critical issues (none)
- [ ] Fix high priority items. All three are external:
  - [ ] Agree the schedule hour with SDS.
  - [ ] Raise the `hmcts/cnp-flux-config` PR (aat only).
  - [ ] Raise the alert-rule infrastructure ticket.
  - [ ] Run S12 on aat, including the `job.suspend` check.
  - [ ] Get SDS's written confirmation of the sign-in assumption.
- [ ] Consider suggestions:
  - [ ] Correct `flux-config.md:137-139` (and optionally thread the signal into the fetch).
  - [ ] Replace the `as RunStatus` cast.
  - [ ] Strengthen the PII test.
  - [ ] Check the migration timestamp order on every rebase.
  - [ ] Run the crons Docker image import check.
- [ ] Re-run tests after fixes (`yarn turbo test --concurrency=2 --filter=@hmcts/migration --filter=@hmcts/crons --filter=@hmcts/system-admin-pages --filter=@hmcts/web`)

## Overall Assessment

**NEEDS CHANGES** (advisory)

This verdict comes from the rule that any partly met acceptance criterion needs changes. In-repo, the code is ready to
review as a draft PR against `feat/1483-migration-users`: there are no critical or high-priority code defects, coverage is
above 95% in every changed workspace except `@hmcts/system-admin-pages` (94.25%), and every SIGTERM stage, exit path and
nullable-actor reader is handled and tested. What's left is mostly external: the Flux PR, the alert ticket, SDS's
confirmation and the aat checks. The only in-repo work is the suggestions, chiefly the `flux-config.md` SIGTERM wording and
the crons image import check.

---

## Follow-up fixes (2026-12-07)

1. **Shutdown wording:** `flux-config.md` ("Time limit and catching up") and `plan.md` now say what really happens on a SIGTERM during the OG CaTH fetch. The fetch can't be cancelled and can take up to 6 minutes (3 × 120 s), so the pod is killed after the grace period. The run stays `IN_PROGRESS` until stale-run recovery marks it `INTERRUPTED`: the next page load, manual start or scheduled run, once its heartbeat is 2 minutes old. No data is lost.
2. **`as RunStatus` cast:** removed from `scheduled-migration.ts`. A run whose status isn't COMPLETED, COMPLETED_WITH_ERRORS or FAILED (for example still `IN_PROGRESS` because it couldn't be finished) is reported as `FAILED` / `UNEXPECTED_ERROR`, so the Job exits 1. There's a new test for a run that couldn't be finished.
3. **PII log test:** the test that couldn't fail is removed. Every log line in `migrate-users-scheduled.test.ts` is now asserted in full, so a field added to a log line fails a test.

`@hmcts/migration` and `@hmcts/crons` tests pass, and Biome and `tsc` are clean.
