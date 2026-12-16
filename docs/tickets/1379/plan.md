# Technical Plan: #1379 Cron trigger: auto-delete of communications banner

## 0. Dependencies, read first

The communication banner is not on `master` yet:

| PR | Branch | Adds | State |
|---|---|---|---|
| #1992 | `feature/1349-communication-banner` | `user_communication` table (`libs/postgres-prisma/prisma/schema/user-communication.prisma`), `@hmcts/user-communication` lib, banner display, 60 s per-pod `ALL_USERS` cache | OPEN |
| #2005 | `feature/1351-user-communication-management` (contains #1349) | System admin list/add/change/delete pages, `management-queries.ts` (`deleteCommunication`, etc.), audit actions | OPEN |

**Decision: branch this ticket from `feature/1351-user-communication-management`** (or from `master` once #1992 and #2005 merge) and merge after them. The current branch, `fix/1880-key-vault-secrets-startup`, is unrelated. On `master` today `libs/user-communication/` holds only stale `coverage/` and `node_modules/`.

The deletion rule can't be worked out from the code or the upstream work:

- `user_communication` has no display-from, display-to or expiry column. It has only `created_at` and `updated_at` (#1349 Clarification 4: "no date range for now. A banner shows until its row is deleted").
- The upstream PIP tables (hmcts/pip-account-management #646, #648 PUB-3353 and #649 PUB-3355, all open) have no expiry either. They have only `created_date` and `last_updated_date`, and there's no upstream deletion job.
- The ticket says only that "the deletion of communication banners is automated".

This plan uses a **retention period after the last update**: banners not updated for more than 30 days are deleted (confirmed 2026-12-16, Clarification 1). That rule needs no schema change and no UI change.

## 1. Technical Approach

Add one more script to the existing crons app, in the same thin-wrapper shape as `clear-audit` and `purge-user-archive`:

```
SCRIPT_NAME=expired-user-communications
  → apps/crons/src/index.ts imports ./expired-user-communications.js
  → default(): deleteExpiredCommunications() from @hmcts/user-communication/retention
  → log "[ExpiredUserCommunications] Deleted N user_communication rows last updated before <cutoff ISO>"
  → closeConnections("[ExpiredUserCommunications]") in finally
```

### Architecture decisions

- **The business logic goes in `@hmcts/user-communication`.** That lib owns the `user_communication` table and already has `deleteCommunication(id)` in `management-queries.ts`. The cron script only calls the lib and logs the result. This matches `clear-audit` → `@hmcts/system-admin-pages/audit-log/repository` and `purge-user-archive` → `@hmcts/account/user-archive`.
- **The lib gets a subpath export, `@hmcts/user-communication/retention`.** The lib root `index.ts` also loads the Express banner middleware, the display helpers and the module-level message cache. None of these are needed in a batch job. The subpath pattern already exists in `libs/account/package.json` (`./user-archive`) and `libs/system-admin-pages/package.json` (`./audit-log/repository`).
- **The rule is `updated_at < now − 30 days`, with a fixed duration and a strict `lt`** (confirmed 2026-12-16). It mirrors `deleteExpiredAuditLogs`: `cutoff = now − RETENTION_DAYS × 24h`, then one `deleteMany`. Using `updated_at` rather than `created_at` means an admin who edits a banner (#1351 change page) restarts its clock. That gives admins a way to keep a long-running banner without a new field.
- **The retention period is a constant, not an environment variable.** This follows #352 (`AUDIT_LOG_RETENTION_DAYS`) and #918 (`RETENTION_MONTHS`). A bad env value could wipe every live banner.
- **It's a hard delete, with no archive table and no `audit_log` row.** The admin delete in #1351 is a hard delete, and #352 decided that retention crons don't write to `audit_log`. The run history goes to stdout, App Insights and the CronJob status.
- **No cache invalidation.** A deleted `ALL_USERS` banner can stay visible for up to `USER_COMMUNICATION_CACHE_TTL_MS` (60 s) on each web pod. #1349 and #1351 already accept this for admin deletes. Targeted banners aren't cached.
- **The schedule is set in Flux, not in the repo.** `apps/crons/helm/values.yaml` keeps `SCRIPT_NAME: 'example'` and the placeholder schedule. The umbrella chart runs the crons release every 5 minutes on preview and stg, and `apps/crons/helm/values.yaml.test.ts` already checks that the default stays `example`. The real CronJob is a new HelmRelease in `hmcts/cnp-flux-config` `apps/cath`, raised as a separate PR, as #352 and #918 did.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

There is no UI, no API endpoint and no Prisma schema change. `user_communication.updated_at` already exists (`@updatedAt @map("updated_at")`). The table holds tens of rows, so it doesn't need an index on `updated_at` (YAGNI).

### File structure

```
libs/user-communication/
├── package.json                                          # MODIFY: add "./retention" subpath export
└── src/user-communication/
    ├── management-queries.ts                             # MODIFY: add deleteCommunicationsUpdatedBefore(cutoff)
    ├── management-queries.test.ts                        # MODIFY
    ├── retention.ts                                      # NEW: deleteExpiredCommunications(now = new Date())
    └── retention.test.ts                                 # NEW

apps/crons/
├── package.json                                          # MODIFY: add "@hmcts/user-communication": "workspace:*"
└── src/
    ├── expired-user-communications.ts                    # NEW: thin wrapper (default export)
    └── expired-user-communications.test.ts               # NEW
```

### `libs/user-communication`

`management-queries.ts`: add the query next to `deleteCommunication`:

| Function | Prisma | Returns |
|---|---|---|
| `deleteCommunicationsUpdatedBefore(cutoff: Date)` | `prisma.userCommunication.deleteMany({ where: { updatedAt: { lt: cutoff } } })` | `count` (number) |

`retention.ts`: this file holds the policy. The constants go at the top and the exported function comes next:

- `const RETENTION_DAYS = 30;` and `const DAY_MS = 24 * 60 * 60 * 1000;`
- `export async function deleteExpiredCommunications(now: Date = new Date()): Promise<{ cutoff: Date; deleted: number }>` works out `cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY_MS)`, calls `deleteCommunicationsUpdatedBefore(cutoff)` and returns `{ cutoff, deleted }`. The `{ cutoff, deleted }` shape is the same one `deleteExpiredAuditLogs` returns.
- The `now` parameter is there so tests can pin the clock. Production calls it with no arguments.

`package.json`: add the following to `exports`:

```json
"./retention": {
  "production": "./dist/user-communication/retention.js",
  "default": "./src/user-communication/retention.ts"
}
```

`retention.ts` isn't re-exported from `index.ts`. Its only consumer is the cron. The root `tsconfig.json` path `@hmcts/user-communication` (added by #1349) already resolves the lib. Confirm the subpath resolves under `tsc` and vitest the same way `@hmcts/account/user-archive` does. If the root paths need a wildcard entry, add `"@hmcts/user-communication/*": ["libs/user-communication/src/*"]` only if `@hmcts/account/*` has one.

### `apps/crons`

`expired-user-communications.ts`:

```
const LOG_PREFIX = "[ExpiredUserCommunications]";
export default async function expiredUserCommunications() {
  try → const { cutoff, deleted } = await deleteExpiredCommunications();
        console.info(`${LOG_PREFIX} Deleted ${deleted} user_communication rows last updated before ${cutoff.toISOString()}`)
  finally → await closeConnections(LOG_PREFIX)
}
```

- The log contains the count and cutoff only. It never includes message text, roles or location ids (no sensitive data in logs).
- Errors are rethrown. `index.ts` logs "Cron job failed" and exits 1 after flushing App Insights.
- `closeConnections` is used rather than a bare `prisma.$disconnect()`. It's the newer pattern (`clear-audit`, `expired-artefacts`), and it logs close failures instead of throwing them.

`package.json`: add `"@hmcts/user-communication": "workspace:*"` to `dependencies`, then run `yarn install` so `yarn.lock` and the turbo dependency graph pick it up.

### Helm and Flux

- `apps/crons/helm/values.yaml`: **no change.** The job needs only `DATABASE_URL`, which is already mounted. `SCRIPT_NAME` stays `example`.
- **Out of repo, a separate PR to `hmcts/cnp-flux-config` `apps/cath`:** add a new HelmRelease `cath-crons-expired-user-communications`. Copy the existing `cath-crons-purge-user-archive` HelmRelease and override:
  - `job.environment.SCRIPT_NAME: expired-user-communications`
  - `job.schedule` patched per cluster, as in #918: `"0 2 1-31/2 * *"` on `00` and `"0 2 2-30/2 * *"` on `01`. Both clusters run the job (`disableActiveClusterCheck: true`), so this gives one run a day at 02:00 UTC
  - It inherits `concurrencyPolicy: Forbid` and `activeDeadlineSeconds: 3600` from the chart.
  - Keep whatever active-cluster setting the purge-user-archive release uses. The delete is idempotent, so a run on both the 00 and 01 clusters is harmless.
- **Merge order:** merge the Flux PR only after a `cath-crons` image that contains `dist/expired-user-communications.js` has been promoted. Before that, the job fails with "Cannot find module" (the same note as #918).

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| No rows past the cutoff | `deleteMany` returns `count: 0`. The script logs "Deleted 0 ..." and exits 0. |
| Database unavailable or query error | The error goes up from the lib through the script. `closeConnections` still runs in `finally`. `index.ts` exits 1, and the CronJob shows Failed. Nothing was deleted, or the single `deleteMany` statement was rolled back, so a re-run is safe. |
| Close-connection failure | `closeConnections` logs it and doesn't throw. The delete has already committed, so the job isn't failed. |
| Idempotency and overlapping runs | A single set-based `DELETE ... WHERE updated_at < $cutoff` statement. Running it twice, on two clusters, or after a missed night just deletes whatever is past the cutoff at that moment. `concurrencyPolicy: Forbid` stops overlapping runs. |
| Banner still wanted (active) | A row updated within the last 30 days is never matched (`lt`, so a row exactly at the cutoff survives). Editing a banner resets `updated_at` (Prisma `@updatedAt`). A unit test asserts the exact `where` clause, so the filter can't be loosened by accident. |
| Admin deletes or edits a row during the run | Postgres row locking handles it. An edit commits a new `updated_at`, and the row survives if the edit commits before the delete scans it. Otherwise the row is deleted, as the rule says. No extra handling. |
| Timezone of the cutoff | All values are UTC instants. `updated_at` is a Prisma `DateTime` (`timestamp(3)`, written in UTC), and the cutoff is a fixed `Date` duration from `now`, so BST/GMT changes don't matter. The cron schedule runs in the cluster timezone, which is UTC. |
| Cache | A deleted `ALL_USERS` banner can show for up to 60 s per web pod (accepted in #1349 and #1351). |
| E2E fixtures | E2E banner rows are created during the run (fresh `updated_at`) and deleted by prefix in global teardown. The cron runs only from the Flux release, not the umbrella `example` run, so it never touches in-flight fixtures. |
| First run on stg | It deletes every banner not updated for 30 days, including test or demo rows created by hand. Check the count before you enable it (Clarification 4). |

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | How it is verified |
|---|---|---|
| The cron trigger for the communication management process is implemented | `apps/crons/src/expired-user-communications.ts` runs through the existing `SCRIPT_NAME` entrypoint. A new Flux HelmRelease schedules it daily at 02:00 UTC. | `expired-user-communications.test.ts`. The existing `values.yaml.test.ts` still checks that the chart default is `example`. After the Flux merge, `kubectl -n cath get cronjob cath-crons-expired-user-communications` on aat shows the schedule. |
| The deletion of communication banners is automated in CaTH | `deleteExpiredCommunications()` in `@hmcts/user-communication` hard-deletes rows with `updated_at` older than 30 days. Banners disappear from the pages through the existing read queries and cache TTL. | `retention.test.ts` and `management-queries.test.ts`. On stg, create a banner, back-date its `updated_at`, run `kubectl create job --from=cronjob/cath-crons-expired-user-communications manual-1 -n cath`, then check the log line, that the row is gone and that the banner no longer renders. |

## 5. Test Scenarios

Unit tests only, using Vitest and the AAA pattern, co-located with the source (`.claude/rules/testing.md`). The existing crons (`clear-audit`, `expired-artefacts`, `purge-user-archive`) have no E2E coverage, and a scheduled job can't be triggered from Playwright, so no E2E test is added.

**`libs/user-communication/src/user-communication/management-queries.test.ts`** (mock `@hmcts/postgres-prisma`)
- T1. `deleteCommunicationsUpdatedBefore` calls `prisma.userCommunication.deleteMany` with exactly `{ where: { updatedAt: { lt: cutoff } } }` and returns `count`.
- T2. `deleteCommunicationsUpdatedBefore` returns `0` when `deleteMany` reports no rows.

**`libs/user-communication/src/user-communication/retention.test.ts`** (mock `./management-queries.js`)
- T3. With a fixed `now`, it passes `cutoff = now − 30 days` (an exact ISO instant) and returns `{ cutoff, deleted }`.
- T4. A cutoff across a BST→GMT change (for example, `now = 2026-11-15T02:00:00Z` gives `2026-10-16T02:00:00Z`) is exactly 30 × 24 h earlier, with no clock adjustment.
- T5. A rejected query propagates the error.

**`apps/crons/src/expired-user-communications.test.ts`** (mock `@hmcts/user-communication/retention` and `./close-connections.js`, in the same shape as `clear-audit.test.ts`)
- T6. It calls `deleteExpiredCommunications` once, logs `[ExpiredUserCommunications] Deleted N user_communication rows last updated before <ISO>`, and calls `closeConnections` once with the prefix.
- T7. A deletion failure rejects with the same error, writes no info log, and still calls `closeConnections` once.

## 6. CLARIFICATIONS NEEDED

1. ~~**The deletion rule.**~~ **Resolved 2026-12-16:** delete banners whose `updated_at` is more than 30 days old, so editing a banner restarts its clock. No admin-set end date, no schema change.
2. ~~**The retention period.**~~ **Resolved 2026-12-16:** 30 days.
3. ~~**Schedule.**~~ **Resolved 2026-12-16:** one run a day at 02:00 UTC per environment, using the #918 odd/even-day split across clusters `00` and `01`.
4. ~~**First run on stg.**~~ **Resolved 2026-12-16:** check the count before enabling the HelmRelease on staging, which is the aat overlay in cnp-flux-config (`apps/cath` has no `stg` directory) (`SELECT count(*) FROM user_communication WHERE updated_at < now() - interval '30 days'`).
5. ~~**Sequencing.**~~ **Resolved 2026-12-16:** branch from `feature/1351-user-communication-management` (which builds on #1992) rather than waiting for #1992 and #2005 to merge.

All clarifications resolved.
