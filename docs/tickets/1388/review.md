# Code Review: Issue #1388

## Summary

The change has two parts.

1. **Shutdown handling.** A shared tracker in `libs/web-core/src/shutdown/` records un-awaited background work. Eight call sites across web, blob-ingestion, publication and system-admin-pages register with it. One `registerGracefulShutdown(server)` replaces the copied SIGTERM/SIGINT handlers in both `server.ts` files. On SIGTERM it waits 10s, then gives HTTP close and the task drain one shared 90s deadline, then always exits 0.
2. **Helm values.** Both apps get `terminationGracePeriodSeconds: 120`, realistic CPU and memory, a CPU-only 70% HPA target, and min/max replicas of 2/4 (web) and 3/6 (api) in base values. Preview turns autoscaling off.

The shutdown code is correct and well tested. I traced the races the brief asked about (SIGTERM during the delay, an already-aborted signal, `server.close` never calling back, tasks registering tasks, leaked listeners and timers, and `unhandledRejection` in api) and found no defects. Call-site coverage is complete: a repo-wide search found no other un-awaited `processPublication`, third-party push or deletion, or blob deletion in server code.

The problem is in the Helm values. Base values now set `autoscaling.minReplicas` to 2 or 3 but leave the Deployment's `replicas` at the chart default of 1. The chart always renders `spec.replicas` (see below), so every later `helm upgrade` either resets the Deployment to 1 pod or fails on a field-ownership conflict. Which one happens depends on the Helm apply mode. Either outcome works against what this ticket is for. This is the one code change I'd ask for. The other open items are post-deploy steps that are manual by design.

Tests pass in all eight changed workspaces, and every workspace is above 80% statement coverage.

## 🚨 CRITICAL Issues

### 1. `minReplicas` is above the chart-rendered `replicas: 1`, so each Helm upgrade resets the Deployment to 1 pod or fails

- **Where:**
  - `apps/web/helm/values.yaml:32-34` and `apps/api/helm/values.yaml:17-19` set `minReplicas` to 2 and 3.
  - `replicas` isn't set in either file, so it stays at the chart default `replicas: 1` (`nodejs-3.2.0/values.yaml:2`).
  - The library chart renders it every time: `_deployment.tpl:11` has `replicas: {{ $languageValues.replicas }}`, with no `if not autoscaling.enabled` guard. I confirmed this by extracting `nodejs-3.2.0.tgz`.
- **Mechanism (confirmed from the chart and the deploy action):** after the first deploy, the HPA scales the Deployment to 2 or 3 through the `/scale` subresource. From then on, `kube-controller-manager` owns `.spec.replicas` and its live value is always different from 1. Every later upgrade applies `replicas: 1` again.
  - **Helm 4 with server-side apply** (`hmcts/cnp-githubactions-library/helm-deploy/action.yaml:125-127` pins `v4.3.1` and runs `helm upgrade --install --atomic` with no `--force-conflicts`, `:315-318`): the apply conflicts with `kube-controller-manager` on `.spec.replicas`. This is the same failure the new preview comment describes (`helm/cath-service/values.preview.template.yaml:34-35`). Before this change it only happened when load had pushed the HPA above 1. With min 2/3 it happens on **every** upgrade of the long-lived pipeline releases (`cath-service-aat` from `workflow.main.yml:60-75`, plus demo, perftest and ithc). "Deploy to AAT" gates smoke tests and Promote, so this could block promotion to PROD.
  - **Helm 3, or Helm 4 client-side apply** (the likely mode for Flux's helm-controller, and for any release first installed under Helm 3): the three-way merge patches live `replicas` back to the manifest value. The Kubernetes HPA documentation warns about exactly this when `spec.replicas` is left in the manifest. Each upgrade then drops PROD to 1 web and 1 api pod per cluster until the HPA's next sync (about 15s), plus pod start time. The extra pods are terminated mid-burst. They drain gracefully now, but a deep render queue is still cut at 90s. That is the availability gap this ticket is meant to close.
- **Uncertain:** which of the two modes each release uses. It depends on how each release was first installed, and on the helm-controller version Flux runs, which I couldn't check from this repo. Both modes are harmful. Neither has been observed yet, because the change isn't deployed.
- **Fix:**
  - Set `replicas` equal to `minReplicas`: `replicas: 2` in `apps/web/helm/values.yaml` and `replicas: 3` in `apps/api/helm/values.yaml`.
  - Add `replicas: 1` next to `autoscaling.enabled: false` under both `cath-web.nodejs` and `cath-api.nodejs` in `helm/cath-service/values.preview.template.yaml`.
  - Assert `replicas === autoscaling.minReplicas` in `apps/web/helm/values.yaml.test.ts:108-113` and `apps/api/helm/values.yaml.test.ts:27-32`, and `replicas === 1` in the preview test at `apps/web/helm/values.yaml.test.ts:121`.

  An upgrade then re-applies the value the HPA already holds at rest, so there's no conflict and no drop below the minimum. A reset or conflict can still happen if the HPA has scaled above min at deploy time, but that's the existing rare case, not every deploy. (`_hpa.tpl` falls back to `replicas` for `minReplicas`, so you could drop the explicit `minReplicas` if you want one source.) Update the plan's statement "Leave `replicas` at the chart default of 1" to match.

### 2. AC3 not met: `kubectl -n cath get hpa` on `cft-prod-00-aks` / `cft-prod-01-aks` not yet recorded (post-deploy step)

- **Post-deploy, not missing code.** The values reach PROD only after Main's Promote stage publishes the chart and Flux reconciles the #1098 HelmReleases (task 12). There's nothing to verify in the repo.
- Do it after fixing item 1. Otherwise the recorded output may show 1 replica right after a reconcile.

## ⚠️ HIGH PRIORITY Issues

### 1. AC2 partially met: PROD values agreed, but not yet recorded on the issue (manual step)

- **Done:** the values were agreed on 3 Dec 2026 (plan §6.1) and are encoded and tested. See `apps/web/helm/values.yaml:24-39` and `apps/api/helm/values.yaml:9-24`, tested by `apps/web/helm/values.yaml.test.ts:94-113` and `apps/api/helm/values.yaml.test.ts:13-32`.
- **Missing:** the issue comment recording them (task 11). This is manual by design and waits for the user to approve the text. If item CRITICAL-1 adds `replicas: 2` / `replicas: 3`, include that in the comment.

## 💡 SUGGESTIONS

1. **Pipeline releases now run several pods under E2E as well, not just Flux.**
   - `values.template.yaml` (aat, ithc, perftest, demo pipeline releases, with `ENABLE_TEST_SUPPORT=true` except on demo) inherits min 2/3 with autoscaling on. Preview's second reason for being single-pod (pod-local E2E state) applies equally to `cath-service-aat`, which runs the full E2E suite on every master merge (`workflow.main.yml:89-102`).
   - Nothing on master depends on this today. But #1492's in-memory `MIGRATION_REVERSE_TARGET=fixture` will break there as well as in preview. `libs/test-support/src/routes/test-support/mock-courtel.ts:23-24` (`requestCount` for `failCount`, and `seenRequests` for 201 vs 200) becomes per-pod with 3 api pods. Decide this before #1492 lands.
2. **PDB with 3 api pods.** The chart default `pdb.maxUnavailable: 50%` rounds up, so a node drain can evict 2 of 3 api pods at once and leave one to absorb a 10:30 burst. Consider `pdb.maxUnavailable: 1` for api.
3. **A second Ctrl+C during local dev is ignored for up to 90s** (`libs/web-core/src/shutdown/graceful-shutdown.ts:19-22`). Before this change, a second Ctrl+C exited as soon as `server.close` called back. Consider `process.exit(0)` when the repeated signal is SIGINT. SIGTERM should keep the guard.
4. **Call-site tests only assert `expect.any(Promise)`.** Examples: `libs/api/src/blob-ingestion/repository/service.test.ts:258`, `libs/publication/src/processing/service.test.ts:698-699`, `apps/web/src/pages/(admin)/manual-upload-summary/index.test.ts:699`. They don't prove that the tracked promise is the caller's `.catch`-wrapped one. One test that rejects `processPublication` and asserts the tracked promise resolves would pin this down, for example `await expect(vi.mocked(trackBackgroundTask).mock.calls[0][0]).resolves.toBeUndefined()`.
5. **Missing shutdown scenario test:** a task registered *during* the 10s SIGTERM delay, from a request still in flight, is drained before exit. The code handles this, because the drain starts only after `closeServer`, but no test pins it down (`graceful-shutdown.test.ts`).
6. **Real-timer wait in a test:** `libs/legacy-third-party-fulfilment/src/service.test.ts:479` waits a real 10ms to prove the push hasn't settled. It works, but it's timing-based. Checking `isSettled` after `vi.waitFor(...)` plus a microtask flush would be deterministic.
7. **Liveness during drain (uncertain).** After `server.close()`, `/health/liveness` stops answering for up to 90s, and the chart's liveness probe fails after 3 × 15s. I believe kubelet doesn't restart a container in a terminating pod, but I couldn't confirm that for the cluster's Kubernetes version. Add "pod isn't killed before the drain log appears" to the manual AAT check (task 10).
8. **Pre-existing, for awareness:** `apps/ui-baseline/cath/seed.ts:182` awaits `processPublication` and exits. The third-party pushes tracked inside it are never drained in that process. This is unchanged by this PR, and probably irrelevant if seeding skips pushes.
9. **Type check in this worktree:** running `tsc --noEmit` in `apps/web` and `apps/api` reports TS6305/TS7006 errors in `libs/third-party-user` and `libs/third-party-subscription-fulfilment`. These come from stale `dist/` in `libs/location` and `libs/postgres-prisma`, not from this change. `libs/web-core`, `libs/api` and `libs/publication` type-check cleanly. Re-run the type check after `yarn build` to confirm task 9.

## ✅ Positive Feedback

- **Tracking inside `processPublication`.** The plan caught something the ticket missed: tracking only the outer promise would have let the drain finish while both third-party pushes were still retrying. Those pushes are tracked inside it (`libs/publication/src/processing/service.ts:932-956`), and the drain loop re-checks for tasks registered by running tasks (`background-tasks.ts:27-29`). Registration happens synchronously before `return result`, so there's no window where the parent has settled before the child is in the map.
- **One deadline for HTTP close and drain** (`graceful-shutdown.ts:31-37`). A stuck keep-alive connection can't silently use up the task budget, and `closeAllConnections()` runs only on timeout.
- **Fake-timer friendly.** Using `setTimeout` plus an `AbortController` instead of `AbortSignal.timeout` keeps the deadline under fake timers. `clearTimeout(deadlineTimer)` means no timer outlives a clean drain.
- **The helper catches rejections** (`background-tasks.ts:12-15`), so a future caller that forgets `.catch` can't trigger api's `unhandledRejection` → `exit(1)` (`apps/api/src/server.ts:37-40`) mid-drain. Existing caller log messages are unchanged.
- **No sensitive data in logs.** Descriptions carry only an operation name and an artefactId, which is what an operator needs to resubmit from the blob explorer. The timeout log at `graceful-shutdown.ts:41` gives the count and those descriptions.
- **Module state is isolated in tests.** Both test files use `vi.resetModules()` and a fresh dynamic import per test, so `pendingTasks` and `isShuttingDown` don't leak between tests. Signal handlers are captured in a map rather than registered on the real `process`, so no listeners leak. The old `server.test.ts` cases that registered real listeners on every import are gone.
- **`writePushLog` is awaited instead of tracked** (`libs/legacy-third-party-fulfilment/src/service.ts:131`). That keeps the lib free of a `web-core` dependency. The test changes also removed two `setTimeout(10)` waits.
- **Helm keys match chart 3.2.0:**
  - `terminationGracePeriodSeconds` → `_podtemplate.tpl:41`
  - `cpuRequests`/`cpuLimits`/`memoryRequests`/`memoryLimits` → `_container.tpl:53-57`
  - `autoscaling.minReplicas`/`maxReplicas`/`cpu.averageUtilization`/`memory.enabled` → `_hpa.tpl`
  - Map merging keeps `autoscaling.enabled` and `cpu.enabled` true. The preview `autoscaling.enabled: false` skips the HPA entirely.
- **Guard tests for helm values** in all three apps, including the postgres single-replica pin.
- **Conventions:** module ordering, no exports added just for tests (`drainBackgroundTasks` and `countBackgroundTasks` are used by `graceful-shutdown.ts` and kept out of `index.ts`), a functional style, and comments that explain why. Biome is clean on every changed file.

## Test Coverage Assessment

- **Unit tests:**
  - **Strong.** `background-tasks.test.ts` (7 tests) and `graceful-shutdown.test.ts` (6 tests) cover every scenario in plan §5.1–5.2, and `src/shutdown` has 100% statement and branch coverage. Each call site's existing test asserts the tracking description. Helm values have guard tests in web, api and postgres.
  - **Gaps:** suggestions 4 and 5.
- **E2E tests:** none added, which is justified. A SIGTERM drain can't be observed from Playwright, and the user journeys are unchanged. The manual AAT rollout check (task 10) is the integration test and is still to do.
- **Accessibility tests:** not applicable. There are no user-facing changes.
- **Statement coverage per changed workspace** (`yarn turbo test --continue --filter=… -- --coverage`; all 8 tasks passed):
  - `@hmcts/web-core` (libs/web-core): 94.1%
  - `@hmcts/blob-ingestion` (libs/api): 99.41%
  - `@hmcts/publication` (libs/publication): 97.77%
  - `@hmcts/system-admin-pages` (libs/system-admin-pages): 94.24%
  - `@hmcts/legacy-third-party-fulfilment` (libs/legacy-third-party-fulfilment): 100%
  - `@hmcts/web` (apps/web): 95.76%
  - `@hmcts/api` (apps/api): 96.61%
  - `@hmcts/postgres` (apps/postgres): 94.28%

## Acceptance Criteria Verification

- [x] **web and api wait for in-flight publication processing on SIGTERM, up to a timeout, and `terminationGracePeriodSeconds` covers that timeout.**
  - Tracking: `libs/web-core/src/shutdown/background-tasks.ts:6-32`.
  - Shutdown: `libs/web-core/src/shutdown/graceful-shutdown.ts:13-48`, with a 10s delay and a 90s deadline.
  - Wiring: `apps/web/src/server.ts:56` and `apps/api/src/server.ts:42`.
  - Call sites:
    - `libs/api/src/blob-ingestion/repository/service.ts:189`
    - `apps/web/src/pages/(admin)/manual-upload-summary/index.ts:157`
    - `apps/web/src/pages/(admin)/non-strategic-upload-summary/index.ts:190`
    - `apps/web/src/pages/(admin)/remove-list-confirmation/index.ts:147,156`
    - `libs/publication/src/processing/service.ts:949,956`
    - `libs/publication/src/repository/queries.ts:191`
    - `libs/system-admin-pages/src/delete-court/service.ts:103`
  - Grace period: 120s ≥ 10s + 90s, set at `apps/web/helm/values.yaml:24` and `apps/api/helm/values.yaml:9`.
  - Verification: the manual AAT rollout check (task 10) is still to do after deploy.
- [~] **PROD min/max replicas and targets agreed and recorded here.** Agreed (plan §6.1) and encoded at `apps/web/helm/values.yaml:27-39` and `apps/api/helm/values.yaml:12-24`. Missing: the issue comment (task 11, a manual step after the user approves the text).
- [ ] **`kubectl -n cath get hpa` on `cft-prod-00-aks` and `cft-prod-01-aks` shows the agreed values for `cath-web` and `cath-api`.** No evidence yet. This is a post-deploy step: Promote, then Flux reconciling the #1098 HelmReleases (task 12). See CRITICAL-1 first, which affects what that output will show.
- [x] **`cath-postgres` stays at 1 replica, with no HPA.** `apps/postgres/helm/values.yaml:7-9` is unchanged, and `apps/postgres/helm/values.yaml.test.ts:12-15` guards it. PROD `kubectl` confirmation that no `cath-postgres` HPA exists is part of task 12.

**AC status: 2 met / 1 partial / 1 unmet of 4.** The unmet and partial items are post-deploy or manual steps, not missing code.

## Next Steps

- [ ] Address critical issues: set `replicas` equal to `minReplicas` in base values, `replicas: 1` in preview, and add the tests (CRITICAL-1)
- [ ] Fix high priority items: post the agreed-values comment on #1388 once approved (task 11)
- [ ] Consider suggestions, especially 1 (multi-pod pipeline E2E before #1492) and 2 (api PDB)
- [ ] Re-run tests after fixes (`yarn turbo test --filter=@hmcts/web --filter=@hmcts/api`) and the type check after `yarn build`
- [ ] Post-deploy: task 10 (AAT rollout drain check, including that the second master deploy after merge succeeds and keeps 2/3 pods), then task 12 (PROD `kubectl get hpa`)

## Overall Assessment

**NEEDS CHANGES**

- **Code alone (post-deploy criteria set aside): NEEDS CHANGES.** The shutdown implementation and call-site changes would be approved as they are. The one blocking item is the Helm `replicas` value (CRITICAL-1), which is a small change to two values files, the preview template and their tests.


## Fixes applied after review (3 Dec 2026)

- **Critical 1 fixed.**
  - `apps/web/helm/values.yaml` sets `replicas: 2` and `apps/api/helm/values.yaml` sets `replicas: 3`, so each equals its `minReplicas`.
  - `helm/cath-service/values.preview.template.yaml` sets `replicas: 1` for `cath-web` and `cath-api`.
  - Tests: `apps/web/helm/values.yaml.test.ts` and `apps/api/helm/values.yaml.test.ts` assert `replicas === autoscaling.minReplicas`. The preview test asserts `replicas === 1`.
  - Remaining risk: a deploy that runs while the HPA is above its minimum. That was already the case before this change.
- **Suggestions S1–S7 applied:** see the "Review follow-ups" section of tasks.md. S8 is unchanged (pre-existing). S9: the type check was re-run after `yarn build`.
