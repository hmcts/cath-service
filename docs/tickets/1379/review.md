# Code Review: Issue #1379

## Summary

This change adds a nightly retention cron for communication banners. Any `user_communication` row with `updated_at` more than 30 days ago is hard-deleted.

- **Lib:** `deleteCommunicationsUpdatedBefore(cutoff)` is added to `management-queries.ts`. The policy lives in a new `retention.ts`, exposed through a `@hmcts/user-communication/retention` subpath export.
- **Crons app:** `apps/crons/src/expired-user-communications.ts` is a thin wrapper, picked up by the existing `SCRIPT_NAME` dynamic import in `apps/crons/src/index.ts:28`.
- **Out of repo:** the schedule is a Flux HelmRelease in `hmcts/cnp-flux-config`. It is drafted in `docs/tickets/1379/flux-helmrelease.md` but not yet raised (Tasks 14 and 15).

The in-repo code is small and correct. It is close to a line-for-line copy of the `clear-audit` / `deleteExpiredAuditLogs` pattern, and lint, typecheck and tests all pass. The only real gap is that nothing schedules the job yet, so in production the banners are not deleted automatically until the Flux PR is merged.

Checks run in the worktree:
- `npx biome check` on all changed files: clean.
- `tsc --noEmit` for `apps/crons` and `libs/user-communication`: clean.
- `npx vitest run --coverage`: passes in both workspaces.
- `dist/expired-user-communications.js` and `libs/user-communication/dist/user-communication/retention.js` are both emitted.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **AC1 is only partly met: nothing schedules the job yet** (`docs/tickets/1379/tasks.md:25-26`)
   - **Problem:** The script exists and can be run with `SCRIPT_NAME=expired-user-communications`. But no CronJob runs it. `apps/crons/helm/values.yaml` still says `SCRIPT_NAME: 'example'`, which is intended, and the `cath-crons-expired-user-communications` HelmRelease is only a draft in `docs/tickets/1379/flux-helmrelease.md`.
   - **Impact:** Until the Flux PR merges, banners are never deleted automatically, so the ticket's outcome ("deletion … is automated") is not delivered in any environment.
   - **Solution:**
     1. Merge this PR, after #1992 and #2005.
     2. Wait for a `cath-crons` image that contains `dist/expired-user-communications.js` to be promoted.
     3. Raise the cnp-flux-config PR from the draft.
     4. Run the Task 15 manual job on stg/aat.

   This is the intended, agreed split with external work, not a code defect. It is listed here because the AC cannot be ticked until that work is done.

## 💡 SUGGESTIONS

1. **The Flux draft's image-policy guidance is conditional, but #918 has already settled it** (`docs/tickets/1379/flux-helmrelease.md:35,49`)
   - The draft uses `{"$imagepolicy": "flux-system:cath-crons"}`. It then says: "If that release has its own `image-repo.yaml` and `image-policy.yaml`, copy them".
   - `docs/tickets/918/flux-config.md:22` confirms that `cath-crons-purge-user-archive` *does* ship its own `image-repo.yaml` and `image-policy.yaml`, registered in `apps/cath/automation/kustomization.yaml`.
   - The draft should state this definitively: add both files for the new release, register them, and use a marker that points at the new policy. Copy whatever name `cath-crons-purge-user-archive.yaml` uses on cnp-flux-config `master`.
   - If the marker points at a policy that doesn't exist, Flux image automation silently stops updating the tag, and the job stays on an old image.

2. **The schedule is described differently across the ticket docs** (`docs/tickets/1379/plan.md:117`, `docs/tickets/1379/tasks.md:25`, `docs/tickets/1379/flux-helmrelease.md:61,67`)
   - Plan and tasks say `schedule: "0 2 * * *"`. The draft uses the #918 odd/even split per cluster (`0 2 1-31/2 * *` / `0 2 2-30/2 * *`).
   - The draft is the better option: it gives one run a day with `disableActiveClusterCheck: true`, and it matches #918.
   - Update Task 14 and the plan so whoever raises the external PR doesn't pick the wrong one. Either way the delete is idempotent, so this is not harmful.

3. **The stg "decision needed" in the draft has already been answered** (`docs/tickets/1379/flux-helmrelease.md:79`)
   - Plan Clarification 4 (`plan.md:166`) was resolved as "check the count before enabling the HelmRelease on stg". Task 15 also verifies on stg/aat. Both mean stg is in scope.
   - #918 left stg out, so the stg overlay layout needs checking against cnp-flux-config (stg may not follow the 00/01 layout).
   - Change the "Decision needed" note into an explicit stg overlay step.

4. **Admins are not told that banners expire** (product, not code)
   - Banners now vanish 30 days after their last edit, but nothing in the #1351 system admin pages says so. An admin who wants a long-running banner has to know to re-save it.
   - Consider a hint on the add/change page or the list page ("Messages are deleted 30 days after they were last updated"). This can be a follow-up ticket; it is not in #1379's ACs.

5. **Optional: align `purge-user-archive.ts` later** (`apps/crons/src/purge-user-archive.ts:9`)
   - That cron still calls a bare `prisma.$disconnect()`. The new cron correctly uses the newer `closeConnections` pattern.
   - No change is needed in this PR. Mentioned only so nobody "fixes" the new cron to match the older one.

## ✅ Positive Feedback

- **Matches the existing cron shape closely.**
  - `retention.ts:6-11` mirrors `deleteExpiredAuditLogs` (`libs/system-admin-pages/src/audit-log/repository.ts:121-125`): same `now = new Date()` injection, same `RETENTION_DAYS × DAY_MS` maths, same `{ cutoff, deleted }` return shape.
  - The cron wrapper and its test are structurally identical to `clear-audit.ts` / `clear-audit.test.ts`.
- **A single set-based `deleteMany` with a strict `lt`** (`management-queries.ts:66-72`). It is idempotent and safe on both clusters or after a missed night, and a row exactly at the cutoff survives, as agreed. The test pins the exact `where` clause (`management-queries.test.ts`), so the filter can't be loosened by accident.
- **The subpath export keeps the batch job lean.** `retention.ts` → `management-queries.ts` imports only `@hmcts/postgres-prisma` and type-only `model.js`. The cron never loads the Express banner middleware or the module-level message cache, which matters because `express` is only a peer dependency of the lib and is not installed in the focused `@hmcts/crons` production image.
- **The tsconfig path follows existing practice.** `tsconfig.json:107` adds a path entry for the subpath, as `@hmcts/account/user-archive` (`tsconfig.json:18`) does.
- **The date maths is UTC-safe.** A fixed millisecond offset from `now` is not affected by BST/GMT changes, and the T4 test proves this across the October 2026 clock change. `updated_at` is `TIMESTAMP(3) NOT NULL` and is always written by Prisma `@updatedAt`, on both create and update, by every writer, including `libs/test-support/src/routes/test-support/user-communications.ts`. So there are no null or unset timestamps to fall through the filter.
- **No sensitive data in logs.** Only the count and the cutoff ISO string are logged. No message text, roles or location ids.
- **Error handling is correct.** Errors propagate to `index.ts`, which exits 1. `closeConnections` runs in `finally` and never throws, and `closeRedisClient` is a no-op when Redis was never opened.
- **Constants are at the top of each file, as the module ordering rules require.** All relative imports use `.js` extensions, the new dependency uses `workspace:*`, nothing is exported only so it can be tested, and there are no needless comments.
- **No index on `updated_at`.** This is the right YAGNI call for a table of tens of rows that is scanned once a day.

## Test Coverage Assessment

**Unit tests:** all AAA, co-located, and they cover every planned scenario, T1 to T7:
- `management-queries.test.ts`: the exact `where` clause and count; the zero-rows case.
- `retention.test.ts`: cutoff = now − 30 days; exact 30×24 h across the BST→GMT change; default `now` checked with fake timers, which is an extra test beyond the plan; a query error propagates.
- `expired-user-communications.test.ts`: on success it logs the count and cutoff and closes connections; on failure it rethrows, writes no info log and still closes connections.

**Statement coverage** (`npx vitest run --coverage`):

| Workspace | Statements | Branches | Notes |
|---|---|---|---|
| `libs/user-communication` | 100% (220/220) | 99.29% | All new files 100% |
| `apps/crons` | 94.8% (73/77) | 84.61% | All new files 100%. The uncovered lines are pre-existing `index.ts:33,50-52` |

Both workspaces are above 80%.

**E2E tests:** none added. This is justified: a scheduled job can't be triggered from Playwright, and none of the existing crons (`clear-audit`, `expired-artefacts`, `purge-user-archive`) have E2E coverage. The Task 15 manual stg/aat run is the end-to-end check, and it is still pending.

**Accessibility:** N/A. There is no UI, template or user-facing content.

## Acceptance Criteria Verification

- [~] **The cron trigger for the communication management process is implemented**
  - Done: the script is at `apps/crons/src/expired-user-communications.ts:6-13`. It is dispatched by the existing `SCRIPT_NAME` entrypoint (`apps/crons/src/index.ts:28`) and is built to `apps/crons/dist/expired-user-communications.js`. A HelmRelease and daily 02:00 UTC schedule are drafted in `docs/tickets/1379/flux-helmrelease.md:17-68`.
  - Missing: the actual trigger, meaning the `cath-crons-expired-user-communications` HelmRelease/CronJob in `hmcts/cnp-flux-config` (Task 14), and the stg/aat manual-run check (Task 15). This is external work.
- [x] **The deletion of communication banners is automated in CaTH**
  - The deletion logic is complete: `libs/user-communication/src/user-communication/retention.ts:3-11` (30-day cutoff) and `management-queries.ts:66-72` (`deleteMany` where `updatedAt < cutoff`). The cron calls it with no manual input (`expired-user-communications.ts:8`).
  - It only runs automatically in an environment once the AC1 schedule exists.

## Next Steps

- [ ] Merge after #1992 and #2005 (this branch is based on `feature/1351-user-communication-management`).
- [ ] Update `flux-helmrelease.md`: add `image-repo.yaml` and `image-policy.yaml` unconditionally and fix the `$imagepolicy` marker (Suggestion 1). Replace the stg "decision needed" note with an explicit overlay step (Suggestion 3).
- [ ] Align the schedule in `plan.md` / `tasks.md` Task 14 with the odd/even per-cluster split (Suggestion 2).
- [ ] After a `cath-crons` image containing the script is promoted, raise the cnp-flux-config PR (Task 14).
- [ ] Before enabling on each environment, run `SELECT count(*) FROM user_communication WHERE updated_at < now() - interval '30 days'`.
- [ ] Run the Task 15 manual job on stg/aat. Check the log line, the `Complete` status, and that the back-dated banner has gone (allow up to 60 s for the `ALL_USERS` cache).
- [ ] Optionally raise a follow-up ticket to tell admins about the 30-day expiry (Suggestion 4).

## Overall Assessment

**NEEDS CHANGES** (advisory)

The verdict comes only from AC1 being partial: the schedule lives in `hmcts/cnp-flux-config` and has not been raised yet. The in-repo code needs no changes. It is correct, follows conventions, fully tested and consistent with the existing retention crons, and on its own it could be approved. The ticket can close once the Flux release is merged and the Task 15 verification passes.
