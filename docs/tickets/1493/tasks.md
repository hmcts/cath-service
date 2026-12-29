# #1493 Tasks

## Implementation Tasks

### Prerequisites
- [x] Branch `vibe-1493` from `origin/feat/1483-migration-users` (clarification 11 resolved)
- [ ] Rebase onto `origin/feat/1483-migration-users` whenever it moves, and onto `master` once PR #1784 merges
- [ ] Open the PR as a draft against `feat/1483-migration-users`, then retarget it to `master` after #1784 merges
- [x] Clarifications 7, 9 and 10 resolved (secrets on this job's release only; failures recorded, watermark moves; updates and deletes out of scope)
- [x] Agree the schedule hour (clarification 8): 03:00 UTC, decided 2026-12-08
- [ ] Agree which environments beyond aat get the job, and when prod is switched on
- [ ] Ask SDS for written confirmation of the sign-in assumption (clarification 1). This doesn't block the work. If they say no, change `buildScheduledOptions` to always return `ALL`

### Schema
- [x] `migration.prisma`: add `triggerType` (`trigger_type`, `VARCHAR(20)`, default `MANUAL`) and `@@index([area, mode, status, startedAt])` to `MigrationRun`, and make the four `startedBy*` fields optional
- [x] `audit-log.prisma`: make `userId`, `userEmail`, `userRole` and `userProvenance` optional
- [x] Generate two new migrations of our own with `yarn db:migrate:dev` (`<ts>_add_migration_run_trigger_type`, `<ts>_make_audit_log_actor_nullable`), without editing #1483's `20261130*` migrations, then run `yarn db:generate`

### Audit log: nullable actor (master code)
- [x] `libs/system-admin-pages/src/audit-log/logger.ts`: add `AuditLogAction.MIGRATE_USERS_SCHEDULED_RUN_STARTED`, and make the `AuditLogData` actor fields `string | null`
- [x] `repository.ts` (`AuditLogCreateData`) and `service.ts` (`FormattedAuditLog`): actor fields `string | null`, with a `service.test.ts` case that maps null through (S9a)
- [x] `audit-log-list/index.njk`, `en.ts`, `cy.ts`: show `scheduledJobLabel` ("Scheduled job" / "[WELSH TRANSLATION REQUIRED: 'Scheduled job']") when `userEmail` is null
- [x] `audit-log-detail/index.njk`, `en.ts`, `cy.ts`: show `scheduledJobLabel` for the email row and leave the other actor rows empty when null
- [x] Template tests for both audit log pages: a null-actor entry shows "Scheduled job" (and the Welsh in cy), never "null"; an entry with an actor is unchanged; locale key parity (S9a)
- [x] Check that `libs/test-support` `audit-logs.ts` and `migration-runs.ts` still compile and pass against the nullable types

### libs/migration: run layer
- [x] `run-lifecycle.ts`: add `RUN_TRIGGER` (`MANUAL`, `SCHEDULED`), let `NewRun` carry an optional `triggerType`, and allow a null actor for scheduled runs
- [x] `run-queries.ts`: write `triggerType` in `createRun`, add it to `RUN_SELECT`, make `startedBy*` nullable in `MigrationRunRecord` and the active-run select, and add `findLastSuccessfulRunStart(area)`
- [x] `run-queries.test.ts`: assert the exact `where`, `orderBy` and null handling of `findLastSuccessfulRunStart` (S3)
- [x] `run-audit.ts`: add `Trigger: Scheduled` to the finish details for scheduled runs, pass null actor fields through, and add the non-fatal `logScheduledRunStarted`
- [x] `run-audit.test.ts`: test the scheduled start and finish entries with null actor fields, and that an audit failure is swallowed (S9)

### libs/migration: scheduled run
- [x] Move `toLondonIsoDate` into `users/london-date.ts` and use it from `options-validation.ts` and `scheduled-window.ts`
- [x] `users/scheduled-window.ts`: `buildScheduledOptions(watermark, now)` with `WATERMARK_OVERLAP_DAYS = 1`, as a pure function
- [x] `users/scheduled-window.test.ts`: test the overlap and the London date across GMT/BST (S2)
- [x] `users/scheduled-migration.ts`: `runScheduledUserMigration(now)` (watermark, `no-watermark` result when null, window, `acquireRun` with `SCHEDULED` and a null actor, start audit, await `runUserMigration`, read back the result)
- [x] `scheduled-migration.test.ts`: no watermark returns `no-watermark`, with no row and no source call (S1)
- [x] `scheduled-migration.test.ts`: new user and new subscription migrated, and a re-run creates nothing (S4)
- [x] `scheduled-migration.test.ts`: a failed run leaves the watermark on the earlier successful run (S5)
- [x] `scheduled-migration.test.ts`: threshold stop reported as `FAILED`/`THRESHOLD_EXCEEDED` (S6)
- [x] `scheduled-migration.test.ts`: lock held returns `already-running`, with no row and no source call (S10)
- [x] Export `runScheduledUserMigration` and `ScheduledRunResult` from `libs/migration/src/index.ts`

### Run history (Scheduled source)
- [x] `run-report.ts`: `toUserRunView` exposes `isScheduled` and `startedByText` (from `triggerType`, not the null email), with a `run-report.test.ts` case
- [x] `summary.ts`: make `startedByEmail` nullable on `wouldMigrate` and `lastMigration`, and carry `triggerType`
- [x] `locales/en.ts` and `cy.ts`: add `triggers.SCHEDULED` ("Scheduled", with the Welsh wording to be confirmed by the Welsh translation team), and keep `locales.test.ts` key parity passing
- [x] `apps/web/src/pages/(system-admin)/migration-users/index.njk` and `migration-users-run/[runId]/index.njk` / `index.ts`: show `startedByText`
- [x] `migration-users/index.ts`: the "already running" banner and the "last migration" summary show "Scheduled" for scheduled runs, with `index.test.ts` cases (S8)
- [x] Template tests for both pages: Scheduled vs email, English and Welsh (S8)

### apps/crons
- [x] Add `"@hmcts/migration": "workspace:*"` to `apps/crons/package.json` and run `yarn install`
- [x] `apps/crons/src/migrate-users-scheduled.ts`: thin default export with the SIGTERM hookup to `stopActiveMigrationRuns` and PII-free result logging. Warn on `COMPLETED_WITH_ERRORS`, throw on `FAILED` and `no-watermark`, and call `prisma.$disconnect()` in `finally`
- [x] `apps/crons/src/migrate-users-scheduled.test.ts`: test every result kind, the exit behaviour, disconnect, SIGTERM add/remove, and that no PII is logged (S7)
- [x] `apps/crons/helm/values.yaml`: no change. PIP secrets and env go on the Flux release only (decision 7)
- [x] `apps/crons/helm/values.yaml.test.ts`: assert the shared chart mounts no PIP secrets or `PIP_ACCOUNT_MANAGEMENT_URL`, and that `SCRIPT_NAME` is still `example` (S11)

### Quality
- [ ] `yarn lint:fix`, `yarn test`, and a crons Docker build to check that `dist/migrate-users-scheduled.js` is present

### Deployment (separate `hmcts/cnp-flux-config` PR, after a crons image containing the script is promoted)
- [x] Draft `docs/tickets/1493/flux-config.md`: the `cath-crons-migrate-users-scheduled` HelmRelease, `SCRIPT_NAME`, `00`/`01` odd/even-day schedules at 03:00 UTC (clarification 8), the full `keyVaults` list plus the four PIP secrets, `MIGRATION_USER_SOURCE` and `PIP_ACCOUNT_MANAGEMENT_URL` on this release only (decision 7), and the off switch (remove from the kustomization, or `suspend: true`)
- [ ] Raise the Flux PR, listing the HelmRelease in the aat kustomization only to begin with
- [ ] Make sure a manual "All users" migration has completed on aat before the first scheduled run
- [ ] Raise a separate infrastructure ticket for a Log Analytics scheduled query rule and action group that alert on `FAILED` scheduled runs (clarification 2)
- [ ] Manual aat check (S12): confirm the no-watermark refusal, run the manual "All users" migration, trigger the job and confirm a Scheduled run with counts plus a "Scheduled job" audit entry, re-trigger and confirm no duplicates, then set `job.suspend: true` and confirm no further Jobs
