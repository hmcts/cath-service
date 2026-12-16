## Implementation Tasks

### Setup
- [x] Task 1: Branch from `feature/1351-user-communication-management`, which contains #1349, or from `master` once #1992 and #2005 have merged. Confirm that `libs/user-communication` and `user-communication.prisma` are present.
- [x] Task 2: Get a decision on the deletion rule and the retention period (plan Clarifications 1 and 2). If the answer is an admin-set end date rather than 30 days after the last update, revise the plan before continuing.

### Lib: `@hmcts/user-communication`
- [x] Task 3: Add `deleteCommunicationsUpdatedBefore(cutoff)` to `libs/user-communication/src/user-communication/management-queries.ts`. It should run `deleteMany({ where: { updatedAt: { lt: cutoff } } })` and return `count`.
- [x] Task 4: Add tests T1 and T2 to `management-queries.test.ts`: the exact `where` clause is passed and `count` is returned, and the zero-rows case returns `0`.
- [x] Task 5: Create `libs/user-communication/src/user-communication/retention.ts` with `RETENTION_DAYS = 30`, `DAY_MS` and `deleteExpiredCommunications(now = new Date())`, which returns `{ cutoff, deleted }`.
- [x] Task 6: Create `retention.test.ts` with tests T3 (cutoff = now − 30 days, with the result returned), T4 (the cutoff across a BST→GMT change is an exact 30 × 24 h) and T5 (a query error propagates).
- [x] Task 7: Add the `"./retention"` subpath export to `libs/user-communication/package.json` (production `./dist/user-communication/retention.js`, default `./src/user-communication/retention.ts`). Check that it resolves under `tsc` and vitest the same way `@hmcts/account/user-archive` does.

### Crons app
- [x] Task 8: Add `"@hmcts/user-communication": "workspace:*"` to `apps/crons/package.json`, then run `yarn install`.
- [x] Task 9: Create `apps/crons/src/expired-user-communications.ts`. It is a default-export thin wrapper: call `deleteExpiredCommunications()`, log the count and the cutoff ISO with the `[ExpiredUserCommunications]` prefix, and call `closeConnections(LOG_PREFIX)` in `finally`.
- [x] Task 10: Create `apps/crons/src/expired-user-communications.test.ts` with tests T6 (the success path logs the count and cutoff and closes connections) and T7 (on failure it rethrows, writes no info log and still closes connections).
- [x] Task 11: Leave `apps/crons/helm/values.yaml` unchanged, so `SCRIPT_NAME` stays `example`. Confirm that the existing `values.yaml.test.ts` still passes.

### Quality
- [x] Task 12: Run `yarn lint:fix` and `yarn test` from the root. Run the build for `@hmcts/user-communication` and `@hmcts/crons`, and confirm that `dist/expired-user-communications.js` and `dist/user-communication/retention.js` are emitted.
- [x] Task 13: Locally, run `SCRIPT_NAME=expired-user-communications yarn workspace @hmcts/crons dev` against a local database that has one back-dated row and one fresh row. Confirm that only the back-dated row is deleted and that the log line is correct.

### Deployment (out of repo)
- [ ] Task 14: Raise a PR to `hmcts/cnp-flux-config` `apps/cath` that adds the HelmRelease `cath-crons-expired-user-communications`. Copy the purge-user-archive release and add its own `image-repo.yaml` and `image-policy.yaml` (registered in `apps/cath/automation/kustomization.yaml`), set `SCRIPT_NAME=expired-user-communications`, and patch the schedule per cluster as in #918 (`00`: `"0 2 1-31/2 * *"`, `01`: `"0 2 2-30/2 * *"`) for aat, demo, perftest and prod. Merge it only after a `cath-crons` image that contains the script has been promoted. — NOT DONE: external repo (hmcts/cnp-flux-config); HelmRelease drafted in docs/tickets/1379/flux-helmrelease.md
- [ ] Task 15: On stg/aat, check the first-run count (plan Clarification 4). Then trigger a manual job with `kubectl create job --from=cronjob/cath-crons-expired-user-communications manual-1 -n cath`, check the log line and the job status `Complete`, and confirm that a back-dated banner no longer renders. — NOT DONE: needs cluster access and the Flux release from Task 14
