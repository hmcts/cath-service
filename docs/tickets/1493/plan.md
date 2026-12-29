# #1493 Technical plan: daily cron job to move new users and subscriptions from OG CaTH to AI CaTH

## 0. What exists and what this ticket depends on

Checked on 2026-12-03 against `master` and the open branches.

| Piece | Where | State |
|---|---|---|
| `apps/crons` runner (`SCRIPT_NAME` dynamic import, `MonitoringService` flush, exit 1 on throw) | `apps/crons/src/index.ts` | **On master** |
| Daily cron pattern: thin script, logic in a lib, `prisma.$disconnect()` in `finally`, throw on failures | `apps/crons/src/purge-user-archive.ts` (#918), `apps/crons/src/inactive-verification.ts` (#351/#896) | **On master** |
| Flux pattern: separate HelmRelease per script, `00`/`01` clusters on odd/even days because `disableActiveClusterCheck: true` | `docs/tickets/918/flux-config.md` | **On master** (docs). The Flux PR is in `hmcts/cnp-flux-config` |
| Chart values test (`SCRIPT_NAME` stays `example`, secrets asserted) | `apps/crons/helm/values.yaml.test.ts` | **On master** |
| `@hmcts/pip-api-client` (connection check only) | `libs/pip-api-client` | **On master**. `getMigrationUsers`, the token cache and client credentials are **only on the #1483 branch** |
| Audit log `logAction` and `AuditLogAction` | `libs/system-admin-pages/src/audit-log/logger.ts` | **On master** |
| Audit log readers: list, detail, filters, `FormattedAuditLog` | `libs/system-admin-pages/src/audit-log/{repository,service}.ts`, `apps/web/src/pages/(system-admin)/audit-log-{list,detail}/` | **On master**. All assume the four actor columns are non-null |
| Cron on/off switch | AI CaTH: `hmcts/cnp-flux-config` `apps/cath/<env>/base/kustomization.yaml`. OG CaTH: `hmcts/sds-flux-config` `apps/pip/<env>/base/kustomization.yaml` (`pip-cron-trigger` releases picked by `TRIGGER_TYPE`) | **No cron in either system has an in-code switch.** A job runs in an environment only if that environment lists its HelmRelease. OG dev and sbox list none |
| `libs/migration`: validation and mapping (`planUser`), duplicate checks (`findExistingUsers`, `findSubscriptionKeys`, `createMany skipDuplicates`), one transaction per user with the user first (`writeMigratedUser`), threshold (`isThresholdExceeded`), global `active_lock`, heartbeat and stale-run recovery, `stopActiveMigrationRuns`, run audit (`logRunFinished`), run history (`findRecentUserRuns`, `toUserRunView`) | `origin/feat/1483-migration-users`, PR #1784 | **Not merged (PR open)** |
| `migration_run`, `migration_run_tally`, `migration_run_skip`, `migration_failure` tables | `libs/postgres-prisma/prisma/schema/migration.prisma` and `apps/postgres/prisma/migrations/20261130*` on the #1483 branch | **Not merged** |
| Migration > Users screen with run history and run page | `apps/web/src/pages/(system-admin)/migration-users*` on the #1483 branch | **Not merged** |
| PIP secrets on the web pod (`app-tenant-id`, `pip-frontend-id`/`-pwd`, `pip-account-management-scope`, `PIP_ACCOUNT_MANAGEMENT_URL`, `MIGRATION_USER_SOURCE`) | `apps/web/helm/values.yaml` on the #1483 branch | **Not merged**. Nothing is mounted on crons |
| #1482 spike | `docs/tickets/1482/` | Closed. The PoC crons script was removed. #1483 then chose PIP frontend's client credentials (its Decision 5), not CaTH's API app registration |
| #1485 Sync Status | | Issue closed. No code on master or on any branch |
| #1492 reverse migration | | Open. No code |
| Alert rules in Terraform | `infrastructure/appinsights.tf` | **None.** Alerting was removed because the CI principal can't read the shared action group |

**Branching decision (2026-12-03):** this ticket is built on `vibe-1493`, branched from `origin/feat/1483-migration-users` (PR #1784, unmerged). Its author confirmed that code is stable. Everything below builds on `libs/migration` and the `migration_run` schema as they are on that branch. Rules for working on the stacked branch:

- Put `trigger_type` and the nullable `migration_run.started_by_*` columns in a **new** Prisma migration of their own. Never edit #1483's `20261130*` migrations, so a regenerated #1483 migration only means renaming ours. The nullable `audit_log` actor columns go in a second migration of our own, because that table is on master.
- Rebase `vibe-1493` onto `origin/feat/1483-migration-users` whenever that branch moves. Once #1784 merges, rebase onto `master`.
- Keep the PR as a **draft based on `feat/1483-migration-users`** so reviewers only see this ticket's diff. Retarget it to `master` after #1784 merges.
- Build the "since last run" window as a pure function, so moving to a full fetch every night (clarification 1) is a one-line change.
- If #1784's review changes `acquireRun`, `runUserMigration`, the threshold or the `migration_run` schema, revisit section 2.

### Source contract facts that shape the design (from the #1483 plan, section 1)

- `GET /migration-support/account` on pip-account-management returns **every user with their subscriptions embedded**, in one unpaged array.
- The only filters are `lastSignedInDateFrom` and `lastSignedInDateTo` (`yyyy-mm-dd`, inclusive). **A user who has never signed in is filtered on their OG created date.**
- The contract has no `createdDate`, no "since" filter and no subscription created date. Subscriptions only carry `lastUpdatedDate`.

So "users created since the last run" and "subscriptions added since the last run" cannot be asked for directly. Section 1.2 explains how the job approximates them. That relies on an assumption about OG CaTH which the team treats as true (clarification 1, resolved). Written confirmation from SDS is still being sought, but it doesn't block the work.

## 1. Technical approach

### 1.1 Shape

- A thin `apps/crons/src/migrate-users-scheduled.ts` (`SCRIPT_NAME=migrate-users-scheduled`) calls `runScheduledUserMigration()` from `@hmcts/migration` and logs the result. It throws on `FAILED` or a missing watermark, so the CronJob exits 1. This is the same shape as `inactive-verification.ts`.
- All logic lives in `libs/migration`. The job does not copy any of #1483's validation, mapping or writing. It calls `acquireRun` and `runUserMigration` (the runner #1483 built to be independent of Express) with options the job works out itself.
- Each scheduled run is an ordinary `migration_run` row (`area = USERS`, `mode = MIGRATE`), with a new `trigger_type = SCHEDULED` column. That puts it in the #1483 run history, with its tallies, skips, failures, CSV and notification banner, and no new screens are needed.

### 1.2 Watermark ("last successful run")

- **No new table.** The watermark is derived from `migration_run`: the `started_at` of the latest run that is
  - `area = USERS`, `mode = MIGRATE`,
  - `status IN (COMPLETED, COMPLETED_WITH_ERRORS)`,
  - and either `trigger_type = SCHEDULED` or `options.scope = ALL`, because a completed manual "All users" migration covers everything before it started too.
- Using `started_at` rather than `finished_at` means a record created while a run was in progress is picked up by the next run.
- A `FAILED` run (threshold, source unavailable or unauthorised, interrupted, unexpected error) does **not** move the watermark, so the next run covers the failed run's window again. This satisfies "nothing is missed if a run fails".
- **The window sent to OG CaTH** is `lastSignedInDateFrom = London date of (watermark - WATERMARK_OVERLAP_DAYS)` and `lastSignedInDateTo = London date of now`, with `WATERMARK_OVERLAP_DAYS = 1`.
  - Dates are whole days and inclusive, so the window always reaches back at least one full day before the watermark.
  - That absorbs clock skew between CaTH and PIP, and sign-in sessions that run past midnight. Records already migrated are skipped as `ALREADY_IN_AI_CATH` and never duplicated.
- **What the window catches:**
  - **New users who have never signed in**, because the contract filters them on their created date.
  - **Users who have signed in since the watermark.** Adding a subscription in OG CaTH needs a signed-in session, so any new subscription, including one for a user migrated earlier, belongs to a user whose `lastSignedInDate` falls in the window. **This assumption is treated as true (clarification 1).** Written confirmation from SDS is still being sought. If it turns out to be false, `buildScheduledOptions` changes to always return `scope = ALL` (section 6).
- **No watermark** (the first run ever, or no qualifying run yet): the job **refuses to run**. It writes no run row and makes no PIP call. It logs a structured error saying a manual "All users" migration must complete first, and exits 1, so the misconfiguration shows as a failed Job (clarification 5). Cut-over therefore always starts with a deliberate manual migration.
- The run row stores `options = { scope: "DATE_RANGE", lastSignedInFrom, lastSignedInTo, watermark }`.
  - This reuses `parseUserMigrationOptions`, `toSourceFilter` and `describeUserMigrationOptions` unchanged. Extra keys are ignored by the parser.
  - The history therefore reads "Users who last signed in between 2 December 2026 and 3 December 2026", shown with Scheduled as the source.

### 1.3 Idempotency and ordering

Both already exist in #1483 and are reused as they are:

- A user matches on `user_provenance_id` (`@unique`). An existing user is brought in line with OG CaTH (decision 10): first name, surname and role are updated (email is not), missing subscriptions are added, subscriptions no longer in OG CaTH are removed, and list type preferences are replaced, or removed if OG CaTH has none.
- Subscriptions are de-duplicated by `subscriptionKey` and by `createMany({ skipDuplicates: true })`.
- `writeMigratedUser` runs one transaction per user and creates the user before their subscriptions. A user that fails is never half-written, and their subscriptions are counted as skipped (`USER_NOT_MIGRATED`).

### 1.4 Failure threshold

Reuse `isThresholdExceeded` (#1483 Decision 2) with its values unchanged (clarification 3):

- The run stops once failed users exceed 10% of processed users (after at least 100 have been processed), or once 500 users have failed.
- Subscription failures don't count towards the threshold.
- The run then ends `FAILED`/`THRESHOLD_EXCEEDED`, and the watermark does not move.
- Daily windows will usually hold fewer than 100 users, so in practice only the 500-user cap applies. That is accepted.

### 1.5 Enable/disable

There is **no in-code switch** (clarification 4). On/off is handled in Flux, as for every other cron job in AI CaTH and OG CaTH (section 0):

- **On:** the job runs in an environment only if that environment's `kustomization.yaml` lists the `cath-crons-migrate-users-scheduled` HelmRelease. aat, demo, perftest and prod all list it (hmcts/cnp-flux-config#49689).
- **Off permanently** (after cut-over, or for the reverse migration #1492): remove the HelmRelease from that environment's list. Flux prunes the CronJob.
- **Paused temporarily:** set `job.suspend: true` in the HelmRelease values, which the `hmcts/job` chart renders as the CronJob's `spec.suspend`. Flux's own `spec.suspend` on the HelmRelease only stops reconciliation and leaves the CronJob running, so it is not an off switch.
- Each of these is a Flux config change, with no code change.

### 1.6 Concurrency

- Kubernetes `concurrencyPolicy: Forbid` stops overlaps within one cluster.
- The `00`/`01` odd/even-day schedules (the #918 pattern) avoid running in both clusters on the same day.
- Whatever happens at the Kubernetes level, the global `active_lock` (#1483 Decision 13) lets only one migration of any area run at a time, across every pod and both clusters.
- If the lock is held (a manual run, a #1484 publications run, or the other cluster), the job logs `Scheduled user migration skipped: a migration is already in progress (runId=…)` and exits 0. It creates no run row, and the watermark doesn't move, so the next day covers the gap.
- `acquireRun` calls `recoverStaleRuns` first, so a lock left behind by a dead pod is released before the job tries to take it.

### 1.7 Visibility

- **Run history:** the row shows "Scheduled" in the Started by column, and on the run page, instead of an email. This comes from `trigger_type`, not from the (null) email.
- **No actor for scheduled runs** (clarification 6). There is no system identity. Scheduled runs leave the actor columns null, in both `migration_run` (`started_by_user_id`, `started_by_email`, `started_by_role`, `started_by_provenance`) and `audit_log` (`user_id`, `user_email`, `user_role`, `user_provenance`). Those columns become nullable (section 2.4). Every reader must handle null (section 2.7).
- **Audit log:**
  - A start entry, `MIGRATE_USERS_SCHEDULED_RUN_STARTED`, whose details come from `describeRunStartForAudit` plus `Trigger: Scheduled`.
  - The existing completion entry from `logRunFinished`, with `Trigger: Scheduled` added.
  - Both have null actor fields. The audit log list and detail pages show a localised "Scheduled job" label in their place.
- **Application Insights:**
  - `runUserMigration` already writes a structured, PII-free `console.info`/`console.error` line (`Migrate users run finished: runId=… status=… users=… subscriptions=…`).
  - The cron script adds `Scheduled user migration finished: …`.
    - On `FAILED`, or when there is no watermark, it logs at error level and throws. The crons runner logs `Cron job failed: …` and exits 1, which records a failed Job.
    - On `COMPLETED_WITH_ERRORS`, it logs a structured warning and exits 0. The failures are visible in run history (clarification 2).
- **Alert (clarification 2):**
  - This ticket adds **no App Insights alert rule**. `infrastructure/appinsights.tf` records that the CI principal can't read the shared action group, and #1483 Decision 3 also chose "no App Insights alert rule".
  - Failures surface through the failed Kubernetes Job, the structured error log and the #1483 notification banner on `/migration-users` (latest run Failed or Completed with errors).
  - A separate infrastructure ticket covers a Log Analytics scheduled query rule on the error line, alerting on `FAILED` only.

## 2. Implementation details

TEMPLATE SOURCE: n/a

### 2.1 File structure

```
libs/migration/src/
├── run/
│   ├── run-lifecycle.ts            # + RUN_TRIGGER; NewRun carries triggerType; RunActor fields nullable for scheduled runs
│   ├── run-queries.ts              # + triggerType in createRun and RUN_SELECT; + findLastSuccessfulRunStart(area); startedBy* nullable
│   └── run-audit.ts                # + "Trigger: Scheduled" in start and finish details; + scheduled start entry; null actor passed through
├── users/
│   ├── scheduled-window.ts         # NEW buildScheduledOptions(watermark, now) -> UserMigrationOptions & { watermark }
│   ├── scheduled-window.test.ts    # NEW
│   ├── scheduled-migration.ts      # NEW runScheduledUserMigration(now?)
│   ├── scheduled-migration.test.ts # NEW
│   ├── run-report.ts               # toUserRunView: + isScheduled / startedByText; startedByEmail nullable
│   └── summary.ts                  # wouldMigrate / lastMigration startedByEmail nullable
├── locales/en.ts, cy.ts            # + triggers.SCHEDULED ("Scheduled")
└── index.ts                        # + export runScheduledUserMigration, type ScheduledRunResult

libs/system-admin-pages/src/audit-log/
├── logger.ts                       # + AuditLogAction.MIGRATE_USERS_SCHEDULED_RUN_STARTED; AuditLogData actor fields string | null
├── repository.ts                   # AuditLogCreateData actor fields string | null
└── service.ts                      # FormattedAuditLog actor fields string | null

libs/postgres-prisma/prisma/schema/migration.prisma               # + trigger_type; started_by_* nullable
libs/postgres-prisma/prisma/schema/audit-log.prisma                # user_id, user_email, user_role, user_provenance nullable
apps/postgres/prisma/migrations/<ts>_add_migration_run_trigger_type/migration.sql
apps/postgres/prisma/migrations/<ts>_make_audit_log_actor_nullable/migration.sql

apps/web/src/pages/(system-admin)/audit-log-list/index.njk, en.ts, cy.ts (+ .njk.test.ts)    # "Scheduled job" when userEmail is null
apps/web/src/pages/(system-admin)/audit-log-detail/index.njk, en.ts, cy.ts (+ .njk.test.ts)  # "Scheduled job" for null actor rows
apps/web/src/pages/(system-admin)/migration-users/index.ts (+ test)                           # banner and summary lines when startedByEmail is null

apps/crons/src/migrate-users-scheduled.ts         # NEW thin entry (default export)
apps/crons/src/migrate-users-scheduled.test.ts    # NEW
apps/crons/package.json                           # + "@hmcts/migration": "workspace:*"
apps/crons/helm/values.yaml                       # + env and PIP secrets
apps/crons/helm/values.yaml.test.ts               # + assertions

apps/web/src/pages/(system-admin)/migration-users/index.njk (+ .njk.test.ts)            # Started by shows "Scheduled"
apps/web/src/pages/(system-admin)/migration-users-run/[runId]/index.njk (+ .njk.test.ts)

docs/tickets/1493/flux-config.md                  # NEW draft of the cnp-flux-config HelmRelease (separate PR)
```

### 2.2 Components

**`scheduled-window.ts`**

- `buildScheduledOptions(watermark: Date, now: Date)` returns `{ scope: "DATE_RANGE", lastSignedInFrom, lastSignedInTo, watermark: watermark.toISOString() }`. `lastSignedInFrom` is the Europe/London date of `watermark - 1 day`, and `lastSignedInTo` is the Europe/London date of `now`.
- A null watermark never reaches it. `runScheduledUserMigration` handles that first.
- If SDS ever says the sign-in assumption doesn't hold, this function changes to always return `{ scope: "ALL", watermark }`. That is the one-line change.
- It reuses `toLondonIsoDate` from `options-validation.ts`. That function is currently module-private, so it moves to a small shared `users/london-date.ts` used by both modules.
- The module is pure and has no I/O.

**`scheduled-migration.ts`**

```ts
export async function runScheduledUserMigration(now = new Date()): Promise<ScheduledRunResult> {
  // 1. watermark = await findLastSuccessfulRunStart(USER_MIGRATION_AREA)
  //    null -> { kind: "no-watermark" }                // no row, no PIP call
  // 2. options = buildScheduledOptions(watermark, now)
  // 3. acquireRun({ area, mode: MIGRATE, options, recordTypes, actor: null, triggerType: SCHEDULED })
  //    already-running -> { kind: "already-running", activeRunId }
  // 4. logScheduledRunStarted(runId, options)       // audit, non-fatal, null actor
  // 5. await runUserMigration(runId)                // existing runner; never throws, finishes the row
  // 6. run = await findRunById(runId) -> { kind: "finished", runId, status, failureReason, tallies }
}

export type ScheduledRunResult =
  | { kind: "no-watermark" }
  | { kind: "already-running"; activeRunId?: string }
  | { kind: "finished"; runId: string; status: RunStatus; failureReason?: string; tallies: Record<string, TallyCounts> };
```

- `runUserMigration` is already exported from `user-migration.ts` but not from the lib's `index.ts`. It stays internal, and only `runScheduledUserMigration` is exported.
- The function reads the final state back from the row rather than changing `runUserMigration`'s return type, which keeps the #1483 runner untouched.

**`apps/crons/src/migrate-users-scheduled.ts`**

```ts
export default async function migrateUsersScheduled(): Promise<void> {
  const stop = () => void stopActiveMigrationRuns();
  process.once("SIGTERM", stop);
  try {
    const result = await runScheduledUserMigration();
    logResult(result); // PII-free: kind, runId, status, reason, counts. Warning level for COMPLETED_WITH_ERRORS
    if (result.kind === "no-watermark") {
      throw new Error("Scheduled user migration refused: a manual All users migration must complete first");
    }
    if (result.kind === "finished" && result.status === RUN_STATUS.FAILED) {
      throw new Error(`Scheduled user migration failed: ${result.failureReason}`);
    }
  } finally {
    process.off("SIGTERM", stop);
    await prisma.$disconnect();
  }
}
```

- On SIGTERM (a pod eviction), the runner finishes its current user, marks the run `INTERRUPTED` and releases the lock (the existing #1483 behaviour). The exception is a SIGTERM during the OG CaTH fetch, which can't be cancelled: the pod is killed after the grace period, and stale-run recovery marks the run `INTERRUPTED` later (`flux-config.md`, "Time limit and catching up").

### 2.3 API endpoints

None.

### 2.4 Database schema changes

```prisma
// libs/postgres-prisma/prisma/schema/migration.prisma, model MigrationRun
  // MANUAL: started by a System Admin on Migration > Users. SCHEDULED: the daily crons job (#1493)
  triggerType         String  @default("MANUAL") @map("trigger_type") @db.VarChar(20)
  // Null for SCHEDULED runs, which have no person behind them
  startedByUserId     String? @map("started_by_user_id") @db.VarChar(255)
  startedByEmail      String? @map("started_by_email") @db.VarChar(255)
  startedByRole       String? @map("started_by_role") @db.VarChar(50)
  startedByProvenance String? @map("started_by_provenance") @db.VarChar(50)

  @@index([area, mode, status, startedAt])   // findLastSuccessfulRunStart

// model AuditLog (on master)
  // Null for entries written by scheduled jobs (#1493)
  userId         String? @map("user_id")
  userEmail      String? @map("user_email")
  userRole       String? @map("user_role")
  userProvenance String? @map("user_provenance")
```

- Two new migrations of our own, generated with `yarn db:migrate:dev`:
  - `<ts>_add_migration_run_trigger_type`: `trigger_type` plus `DROP NOT NULL` on the four `started_by_*` columns.
  - `<ts>_make_audit_log_actor_nullable`: `DROP NOT NULL` on the four `audit_log` actor columns.
- #1483's `20261130*` migrations are never edited.
- Existing rows default to `MANUAL` and keep their actor values. Both changes only relax constraints, so no backfill is needed. The existing `user_email` and `user_id` indexes are unaffected.
- `findLastSuccessfulRunStart`:

```ts
prisma.migrationRun.findFirst({
  where: {
    area, mode: "MIGRATE", status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] },
    OR: [{ triggerType: "SCHEDULED" }, { options: { path: ["scope"], equals: "ALL" } }]
  },
  orderBy: { startedAt: "desc" },
  select: { startedAt: true }
});
```

### 2.5 Helm (`apps/crons/helm/values.yaml`)

- **No PIP secrets or env in the shared crons chart** (decision 7). They are mounted only on this job's Flux HelmRelease (section 2.6), so no other crons release gets OG CaTH credentials, as #1482 preferred.
- `SCRIPT_NAME` stays `example`, and the umbrella chart is untouched, so preview and pipeline runs never migrate.
- `values.yaml.test.ts` asserts that the shared chart does **not** mount `pip-frontend-id`, `pip-frontend-pwd`, `pip-account-management-scope` or `PIP_ACCOUNT_MANAGEMENT_URL`, so they can't creep back into every crons release.

### 2.6 Flux (`hmcts/cnp-flux-config`, separate PR, drafted in `docs/tickets/1493/flux-config.md`)

- Add `apps/cath/cath-crons-migrate-users-scheduled/`, following `docs/tickets/918/flux-config.md`:
  - the base HelmRelease (chart and image `cath-crons`, `releaseNameOverride`, `SCRIPT_NAME: migrate-users-scheduled`);
  - per-env `00.yaml`/`01.yaml` files with odd/even-day schedules at 03:00 UTC (clarification 8);
  - in the base HelmRelease's `values.job`: `MIGRATION_USER_SOURCE: 'http'`, `PIP_ACCOUNT_MANAGEMENT_URL` (the same template as `apps/web/helm/values.yaml` on the #1483 branch), and the **full** `keyVaults.cath.secrets` list. Helm replaces lists rather than merging them, so the release restates every chart secret (Postgres, App Insights and so on) plus the four PIP ones: `app-tenant-id` as `AZURE_TENANT_ID`, `pip-frontend-id` as `PIP_API_CLIENT_ID`, `pip-frontend-pwd` as `PIP_API_CLIENT_SECRET`, `pip-account-management-scope` as `PIP_ACCOUNT_MANAGEMENT_SCOPE` (decision 7). Any secret later added to the chart must also be added here.
- List the HelmRelease in `apps/cath/<env>/base/kustomization.yaml` for aat, demo, perftest and prod. Prod runs once the Flux PR merges, so that merge waits for cut-over planning.
- Document the off switch in `flux-config.md`: remove the HelmRelease from an environment's kustomization to stop it permanently, or set `job.suspend: true` in its values to pause it.
- Before the first scheduled run in an environment, a manual "All users" migration must have completed there, or the job refuses to run (section 1.2).
- **Merge order:** #1784, then this PR, then the promoted crons image containing `dist/migrate-users-scheduled.js`, then the Flux PR.

### 2.7 Nullable actor: readers to update

Making the actor columns nullable widens this PR beyond `libs/migration`. Every reader of those columns, checked in the worktree:

| Reader | Change |
|---|---|
| `libs/system-admin-pages/src/audit-log/logger.ts` (`AuditLogData`), `repository.ts` (`AuditLogCreateData`), `service.ts` (`FormattedAuditLog`) | Actor fields become `string \| null`. The writers that already exist (`middleware.ts`, `blob-explorer-download.ts`, `jurisdiction-management/service.ts`, third-party status page) keep passing strings and are unchanged |
| `repository.ts` email filter (`userEmail: { contains, mode: "insensitive" }`) and `userId` filter | No change. Postgres `ILIKE` and equality never match null, so filtering by email or user ID hides scheduled entries, which is correct |
| `apps/web/src/pages/(system-admin)/audit-log-list/index.njk` (~line 177) | It builds HTML with `"…" + log.userEmail + "…"`, so a null would render the text "null". Show `scheduledJobLabel` when `userEmail` is null |
| `apps/web/src/pages/(system-admin)/audit-log-detail/index.njk` (lines 17-29) | User ID, email, role and provenance rows. Show `scheduledJobLabel` for the email row and leave the others empty when null |
| `audit-log-list` and `audit-log-detail` `en.ts`/`cy.ts` | Add `scheduledJobLabel`: "Scheduled job" / "[WELSH TRANSLATION REQUIRED: 'Scheduled job']" |
| `libs/migration/src/run/run-queries.ts` (`RUN_SELECT`, `createRun`, active-run select, `MigrationRunRecord.startedByEmail`), `run-audit.ts` (`RunForAudit`), `users/run-report.ts`, `users/summary.ts` | `startedBy*` become `string \| null`. `run-audit.ts` passes the null actor straight to `logAction` |
| `apps/web/src/pages/(system-admin)/migration-users/index.ts` (the "already running" banner, line ~100, and the "last migration" summary, line ~141) | Both interpolate `startedByEmail`. When `triggerType` is SCHEDULED, pass the localised "Scheduled" text instead |
| `apps/web/src/pages/(system-admin)/migration-users-run/[runId]/index.ts` (line 40, Started by) | Use `startedByText` from `toUserRunView` |
| `libs/test-support/src/routes/test-support/audit-logs.ts`, `migration-runs.ts` | No behaviour change. They still write or filter on real emails. Check that they compile against the nullable types |

## 3. Error handling and edge cases

| Scenario | Behaviour |
|---|---|
| Switched off | Not applicable in code. The CronJob doesn't exist in that environment (not in its kustomization) or is suspended, so nothing runs |
| No watermark (first enable, or no completed "All users" or scheduled run yet) | `no-watermark`: logs a structured error saying a manual "All users" migration must complete first, and exits 1. No run row, no audit entry, no PIP call (clarification 5) |
| Source not configured (missing URL, scope or credentials) | `createUserSource()` returns undefined, and the runner ends the run `FAILED`/`SOURCE_UNAVAILABLE`. The run row and audit entry are written, the job exits 1, and the watermark doesn't move |
| OG CaTH unreachable, times out or returns 5xx/429 | `getMigrationUsers` retries 3 times in background mode, then the run ends `FAILED`/`SOURCE_UNAVAILABLE`. Exit 1. The next run covers the same window |
| 401/403 from OG CaTH or the token endpoint | `FAILED`/`SOURCE_UNAUTHORISED`, exit 1. Token failures map to `unavailable`/`token-failure`, so they show as `SOURCE_UNAVAILABLE` |
| Unexpected body or 4xx | `FAILED`/`UNEXPECTED_ERROR`, exit 1 |
| Individual user or subscription failures below the threshold | Recorded in `migration_failure`. The run ends `COMPLETED_WITH_ERRORS`, the watermark moves, and the job logs a structured warning and exits 0. The failures show in run history and the #1483 banner. Failed users are **not** retried automatically unless they sign in again; the admin uses "Individual user" on Migration > Users (clarification 9) |
| Threshold exceeded | `FAILED`/`THRESHOLD_EXCEEDED`. Users already written stay written. The watermark doesn't move, so the next run re-covers the window and skips the users already written |
| Partial run (pod evicted, SIGTERM) | The runner stops after the current user and ends the run `FAILED`/`INTERRUPTED`. The watermark doesn't move |
| Pod killed with no SIGTERM handling (OOM, node loss) | The heartbeat stops, and the next `acquireRun` (the next cron run or a manual start) recovers the run as `INTERRUPTED` and writes its finish audit entry. The watermark doesn't move |
| A migration is already running (manual, #1484, or the other cluster) | `already-running`: logs a warning, exits 0. No row is written. The next day's window covers the gap |
| Two scheduled runs at once | Prevented by `concurrencyPolicy: Forbid`, the odd/even schedules and `active_lock`. Only one can insert the lock row |
| Clock skew between CaTH, Postgres and PIP | The window works in whole London days, reaches back 1 day before the watermark, and includes today. Skew of less than a day can't drop records |
| Long sign-in session spanning the run | The 1-day overlap covers sessions up to about 24 hours long. Longer ones rely on the clarification 1 assumption |
| New subscription for a user migrated earlier | The user is in the window because they signed in. They match on `user_provenance_id`, the missing subscription is added, and any no longer in OG CaTH is removed. Counted as user skipped `ALREADY_IN_AI_CATH` and subscription migrated |
| Subscription whose user failed or is a third-party user | Counted as skipped (`USER_NOT_MIGRATED` / third-party skip). The user is created before their subscriptions, so no orphan subscriptions |
| User updated in OG CaTH (email, role, name) | **Synced, except email.** Name and role are updated, subscriptions deleted in OG CaTH are removed from AI CaTH, and list type preferences are replaced. Only users in the window (signed in since the watermark) are touched (decision 10) |
| User created in AI CaTH and reverse-migrated to OG CaTH (#1492), then picked up here | Matches on `user_provenance_id` and is skipped. No duplicate |
| Job suspended or removed for weeks, then re-enabled | The watermark is the last successful run, so the window covers the whole gap in one run. The release sets `activeDeadlineSeconds: 21600` (6 hours, not the chart's 3600) so a catch-up can finish. If runs keep ending `INTERRUPTED`, a manual "All users" migration resets the watermark (`flux-config.md`, "Time limit and catching up") |
| Audit write fails | Logged. It does not stop the run (existing `logRunFinished` behaviour). The start entry is handled the same way |
| Scheduled audit entry shown in the audit log | Actor columns are null. The list and detail pages show "Scheduled job" (en and cy), never the text "null". Filtering by email or user ID doesn't return it |
| `findRunById` returns null after the run (row deleted) | Returns `finished` with status `FAILED`, and the job exits 1 |
| Scheduled run is the active or latest run on Migration > Users | The "already running" banner and the "last migration" summary show "Scheduled" instead of an email |
| Very large window (full fetch) | The existing unpaged fetch has a 120-second timeout and 3 retries. If OG CaTH's full set outgrows that, both #1483 and this job are affected. Tracked under the #1482 rate-limit question |

## 4. Acceptance criteria mapping

| AC | How it's met | How it's verified |
|---|---|---|
| Runs on the configured schedule and migrates only users and subscriptions new since the last successful run | Flux CronJob with odd/even-day schedules. `findLastSuccessfulRunStart` and `buildScheduledOptions` restrict the fetch to the window, and dedupe means only records not yet in AI CaTH are written | Unit tests for the window and the watermark query (S2, S3). After the Flux PR, `kubectl -n cath get cronjob` on aat, then `kubectl create job --from=cronjob/…`, and check the new run in the history (S12) |
| Running again, or after a failed run, creates no duplicates and misses no records | Failed runs don't move the watermark, there's a 1-day overlap, and #1483's provenance and subscription-key dedupe applies | S4 (re-run creates nothing), S5 (watermark held after a failed run), S6 (threshold) |
| Each run appears in Migration > Users run history with counts and failures, and failures raise an alert | An ordinary `migration_run` row with `trigger_type = SCHEDULED`. Started by shows "Scheduled". On `FAILED`, exit 1 (a failed Job) and a structured error log. `COMPLETED_WITH_ERRORS` exits 0 with a warning log. The #1483 banner shows both. **"Failures raise an alert" is only partly met:** there is no App Insights alert rule until the separate infrastructure ticket lands (clarification 2) | S8 (template tests, en and cy), S9 (audit), S7 (exit code and log) |
| Can be switched off by config without a code change | Flux only, like every other cron in AI CaTH and OG CaTH: list or remove the HelmRelease in the environment's kustomization, or set `job.suspend: true` in the release values | Reviewed in the Flux PR. S12 (suspend on aat and confirm no run) |

## 5. Test scenarios

One scenario per behaviour. Unit tests use Vitest and AAA. `libs/migration` tests mock `@hmcts/postgres-prisma` and the source as #1483's tests do. Template tests use `@hmcts/test-support`.

| # | Scenario | Level |
|---|---|---|
| S1 | **No watermark.** With no qualifying run, `runScheduledUserMigration` returns `no-watermark`, creates no row and never calls the source | Unit, `scheduled-migration.test.ts` |
| S2 | **Window built from the watermark.** A watermark gives From = London date of (watermark - 1 day) and To = London date of now. BST and GMT boundaries (a watermark at 23:30 UTC in summer is the next London day). The watermark ISO is stored | Unit, `scheduled-window.test.ts` |
| S3 | **The watermark picks the right run.** The latest MIGRATE run that is COMPLETED or COMPLETED_WITH_ERRORS and is SCHEDULED or scope ALL. It ignores FAILED runs, dry runs, and manual DATE_RANGE or INDIVIDUAL runs (asserts the exact Prisma `where`) | Unit, `run-queries.test.ts` |
| S4 | **A scheduled run migrates new records and a re-run is idempotent.** Against the fixture source, a new user and a new subscription for an already-migrated user are created in order. A second run over the same window creates nothing, and the tallies show them as skipped `ALREADY_IN_AI_CATH` | Unit, `scheduled-migration.test.ts` with the runner and target queries mocked as in `user-migration.test.ts` |
| S5 | **A failed run holds the watermark.** A run ending `FAILED` (source unavailable) is followed by a run whose window starts from the earlier successful run's watermark | Unit, `scheduled-migration.test.ts` |
| S6 | **Threshold stop.** Enough user failures give `FAILED`/`THRESHOLD_EXCEEDED`, the result is reported, and the watermark doesn't move | Unit (reuses `isThresholdExceeded`, asserts the result kind and status) |
| S7 | **Cron script outcomes.** `COMPLETED` exits cleanly. `COMPLETED_WITH_ERRORS` resolves and logs a warning. `FAILED` and `no-watermark` throw. `already-running` resolves. Prisma always disconnects. The SIGTERM handler calls `stopActiveMigrationRuns` and is removed afterwards. Log lines hold no email or name | Unit, `apps/crons/src/migrate-users-scheduled.test.ts` |
| S8 | **Run history shows Scheduled.** The Started by cell on `/migration-users` and on the run page shows "Scheduled" for `trigger_type = SCHEDULED` (null email) and the email for MANUAL, in English and Welsh, with locale key parity. The "already running" banner and the "last migration" summary do the same | Template, `index.njk.test.ts` for both pages, `run-report.test.ts` for `toUserRunView`, and `migration-users/index.test.ts` for the banner and summary |
| S9 | **Audit entries.** The scheduled start entry and the finish entry are written with null actor fields and `Trigger: Scheduled`. An audit failure does not fail the run | Unit, `run-audit.test.ts` and `scheduled-migration.test.ts` |
| S9a | **Audit log shows null-actor entries.** On the list and detail pages, an entry with null actor fields shows "Scheduled job" (and the Welsh placeholder in cy), never "null". An entry with an actor renders as before. Locale key parity | Template, `audit-log-list/index.njk.test.ts` and `audit-log-detail/index.njk.test.ts`. Unit, `service.test.ts` maps null fields through |
| S10 | **Lock held.** When another migration holds `active_lock`, the result is `already-running` with its run ID. No row is created and no source call is made | Unit, `scheduled-migration.test.ts` |
| S11 | **Chart values.** The shared chart mounts no PIP secrets or `PIP_ACCOUNT_MANAGEMENT_URL`, and `SCRIPT_NAME` is still `example`. The PIP secrets on the Flux release are checked in S12 | Unit, `apps/crons/helm/values.yaml.test.ts` |
| S12 | **Deployed journey on aat.** Before any manual "All users" migration, trigger the CronJob and confirm it fails with the "manual migration first" error and writes no run. Run a manual "All users" migration. Trigger the CronJob and confirm a Scheduled run appears in Migration > Users with counts, and a "Scheduled job" entry appears in the audit log. Trigger it again and confirm nothing is migrated twice. Set `suspend: true` and confirm no further Jobs are created | Manual, after the Flux merge |

**E2E (Playwright): not warranted.** As in #918, there is no new page or journey, and Playwright can't trigger a CronJob. The only UI change (the Scheduled source in history) is covered by template tests (S8). The #1483 E2E journey stays as it is.

## 6. Risks

- **The incremental window rests on an SDS-side assumption** (every new subscription implies a `lastSignedInDate` in the window, and never-signed-in users are filtered on their created date). The team treats it as true, and written confirmation from SDS is still being sought. If it doesn't hold, records are silently missed, and nothing fails, which breaks the AC. The fallback is to always send `scope = ALL`: a one-line change in `buildScheduledOptions`, at the cost of a full fetch every day.
- **Nullable actor columns widen the PR beyond `libs/migration`.** They change master's `audit_log` schema, its types and the audit log pages (section 2.7). Reviewers of audit code need to be on the PR. Any future reader that assumes a non-null `user_email` (an export, a join to `user`) has to handle null.
- **"New data available" on Migration > Users** (#1483 Decision 10) is hidden once any migration starts after the latest dry run. With a daily scheduled migration it will nearly always say "Run a dry run of all users". That is expected, but the team should know.
- **`COMPLETED_WITH_ERRORS` exits 0**, so persistently failing OG CaTH records (such as `LIST_TYPE` subscriptions) don't fail the Job every day. The flip side is that those failures are only visible in run history, the #1483 banner and the warning log, until the alert ticket lands. Someone has to look.
- **No alert rule yet.** Until the separate infrastructure ticket lands, a `FAILED` run is only noticed through the failed Job, the error log or the banner (clarification 2).

## CLARIFICATIONS NEEDED

1. ~~**SDS contract semantics:**~~ Resolved 2026-12-03: the sign-in assumption is treated as true. Written SDS confirmation is being sought but doesn't block the work. The fallback is `ALL` every night (section 6).
2. ~~**Alerting:**~~ Resolved 2026-12-03: no alert rule in this ticket. Rely on the failed Job, the error log and the #1483 banner. Exit 1 on `FAILED` only. A separate infrastructure ticket covers the alert rule.
3. ~~**Failure threshold:**~~ Resolved 2026-12-03: reuse #1483's values unchanged.
4. ~~**Flag mechanism:**~~ Resolved 2026-12-03: no in-code flag. On/off is handled in Flux (kustomization listing, or `job.suspend: true` in the release values), matching every AI CaTH and OG CaTH cron.
5. ~~**First run with no watermark:**~~ Resolved 2026-12-03: refuse to run and exit 1 until a manual "All users" migration has completed.
6. ~~**Audit and history actor:**~~ Resolved 2026-12-03: no fixed actor. The `audit_log` and `migration_run` actor columns become nullable, and scheduled runs leave them null (sections 2.4 and 2.7).
7. ~~**Secrets scope:**~~ Resolved 2026-12-03: mount the PIP secrets on this job's Flux HelmRelease only, restating the full `keyVaults` list there. See sections 2.5 and 2.6.
8. ~~**Schedule:**~~ Resolved 2026-12-08: 03:00 UTC (02:00 is taken by `purge-user-archive`), on the #918 odd/even-day split across the `00`/`01` clusters (`0 3 1-31/2 * *` / `0 3 2-30/2 * *`). Configured for aat, demo, perftest and prod; when prod is switched on is decided by merging the Flux PR.
9. ~~**Failed records between runs:**~~ Resolved 2026-12-03: a `COMPLETED_WITH_ERRORS` run moves the watermark. Recording failures is enough: each failure is stored in `migration_failure` (OG CaTH source ID, reason, detail) and shown on the run page, the run shows "Completed with errors" in run history, and the structured warning log carries the failure count. Admins re-migrate failed users with #1483's "Individual user" scope. Nothing prompts anyone to look until the infrastructure alert ticket lands (decision 2).
10. ~~**Updates and deletes:**~~ Resolved 2026-12-03 as out of scope; superseded 2026-12-08. Master's #1483 runner now updates existing users (name and role, not email), removes subscriptions no longer in OG CaTH and replaces list type preferences, so the scheduled job does the same every day for users in its window. Agreed to keep this rather than diverge from the manual migration.
11. ~~**Dependency timing:**~~ Resolved 2026-12-03: branch from `feat/1483-migration-users` now. See section 0.
