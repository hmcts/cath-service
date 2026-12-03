# #1388: PROD: tune cath-web and cath-api autoscaling for production — Technical Plan

Verified against master `0f7875b3`. The ticket was written against `d191cc3`, and the differences are listed under "Ticket claims re-checked" at the end of section 1.

## 1. Technical Approach

Everything is in this repo; no `hmcts/cnp-flux-config` change is needed.

1. **Shutdown handling.** Stop scale-downs, rollouts and node drains killing background publication work. Track every un-awaited background promise in web and api. On SIGTERM, wait for them to settle before exiting, up to a fixed deadline.
2. **Helm values.** Give the pods a `terminationGracePeriodSeconds` that covers the wait, realistic resources, and the agreed HPA settings, including min and max replicas, all in `apps/{web,api}/helm/values.yaml`.

Why no Flux change: every Flux HelmRelease (`cath-web`/`cath-api` on aat, perftest, demo and prod) takes its chart from `oci://hmctsprod.azurecr.io/helm`, which `job.helm-publish.yml` publishes from this repo. Their values therefore come from this repo's `values.yaml`. Checked on 3 Dec 2026: #1098 (hmcts/cnp-flux-config#48978) merged on 10 Nov 2026. None of the `cath-web` or `cath-api` HelmRelease files in cnp-flux-config (base, `aat`, `demo`, `perftest`, `prod`) set `replicas`, `autoscaling` or resources, so nothing there overrides the base values. The PROD patches only set ingress hosts and environment variables, and they stay as they are.

### Key decisions

**Where the helper lives: `libs/web-core`.**
- Call sites are in `apps/web` pages, `libs/api` (`@hmcts/blob-ingestion`), `libs/publication` (inside `processPublication` and `deleteArtefacts`) and `libs/system-admin-pages` (delete court). Both `server.ts` files also need it.
- `@hmcts/web-core` depends only on `@hmcts/cookie-manager`. `@hmcts/publication`, `@hmcts/system-admin-pages`, `apps/web` and `apps/api` already depend on it. Only `@hmcts/blob-ingestion` needs it added, and that creates no cycle.
- `libs/publication` would not work. `server.ts` would have to import it statically, which pulls in Prisma and every list type before `createApp` runs (`apps/web/src/app.ts:199` defers Prisma deliberately). It also could never be used by `legacy-third-party-fulfilment` or `third-party-subscription-fulfilment`, because `publication` depends on both of them.
- A new zero-dependency lib would also work, but it's more packaging for two small files. YAGNI. `web-core` already holds framework-agnostic runtime helpers (`deploymentHealthCheck`, date utils, sanitisation), and its index has no import-time side effects beyond reading `NODE_ENV`.

**Track inside `processPublication` as well as at its callers.** The ticket missed this, and it matters most. `processPublication` itself starts `pushPublicationToThirdParties(...)` (`libs/publication/src/processing/service.ts:931`) and `sendPublicationToThirdParties(...)` (`:951`) without awaiting them, then returns. If only the outer promise is tracked, the drain sees it settle and exits while both third-party pushes are still running. Those pushes retry with backoff: legacy is 3 attempts with 1s and 2s gaps; OAuth fulfilment is 3 retries from 2s with exponential backoff. So they easily outlive the outer promise.

**Shared shutdown routine, not two copies.** Both `server.ts` files have the same SIGTERM/SIGINT code today. Move it into one `registerGracefulShutdown(server)` in `web-core` so both apps behave the same and it's tested once.

**No `preStop` hook in the chart, so the delay goes in the process.**
- I extracted `nodejs` 3.2.0 (library 2.2.2) from a cached `nodejs-3.2.0.tgz`. `_podtemplate.tpl` renders `terminationGracePeriodSeconds: {{ .terminationGracePeriodSeconds | default 30 }}`, so the setting is supported. `apps/ui-baseline/helm/values.yaml` already uses it (9000).
- `_container.tpl` has no `lifecycle`/`preStop` key, so a preStop sleep can't be set from values.
- On SIGTERM, the handler waits **10s** before calling `server.close()`, so the ingress and endpoints have time to stop routing to the pod. SIGINT (local Ctrl+C) skips the delay.
- Node is PID 1 with exec-form `CMD ["node", "dist/server.js"]` (`Dockerfile:85`, `:102`), so SIGTERM reaches our handler directly.

**Time budget (`terminationGracePeriodSeconds: 120`):**

| Phase | Time |
|---|---|
| Delay before close (SIGTERM only) | 10s |
| `server.close()`, then drain of background tasks, under one deadline | ≤ 90s |
| Headroom before SIGKILL (logging, exit) | ≥ 20s |

The 90s deadline covers HTTP close and task drain together, not one after the other. A keep-alive connection that never closes can't use up the task budget.

**Resources and HPA settings: all in base values (decided 3 Dec 2026).**
- Base `apps/{web,api}/helm/values.yaml` gets:
  - `terminationGracePeriodSeconds: 120`. It's tied to the code's 90s deadline, so it must ship with the code.
  - CPU and memory requests and limits. Chromium runs inside every web and api pod. AAT already has 582 PDF timeouts in 30 days on pipeline and preview pods, which points to CPU starvation at the 25m request.
  - `autoscaling.cpu.averageUtilization: 70` and `autoscaling.memory.enabled: false`. Chromium memory spikes would trigger memory scaling without reflecting real load, in any environment.

  Without these, the CPU target means nothing anywhere: 80% of 25m is 20m.
  - `autoscaling.minReplicas` / `maxReplicas` (web 2/4, api 3/6). These can't be set per environment from `values.yaml`: the chart uses them as they are, without templating. So aat, perftest and demo get them too, and so do the pipeline's `cath-service-<env>` releases. That costs about 1.25 CPU and 2Gi more requested per cluster than at min 1. In return, perftest matches PROD, there's one source of truth, and there's no cross-repo PR to time.
  - Preview is the exception: autoscaling is off there (below), so it runs 1 pod.
- Ordering: a chart change takes effect on Flux as soon as the chart is promoted, even without new pods. Raising the minimum only scales up, so landing ahead of the new image drops no work. The 120s grace period is harmless on the old image.
- Cost: no environment sets `global.devMode` (I checked `.github/` and both pipeline templates), so previews and the pipeline's `cath-service-<env>` releases also pick up the larger requests. **Decided (3 Dec 2026): accept this.** Previews and pipeline releases are where the PDF timeouts happen, so they get the same requests. There's no downward override in preview.

**Preview: autoscaling off for cath-web and cath-api (decided 3 Dec 2026).**
- Preview currently autoscales. The chart default is `autoscaling.enabled: true` (min 1, max 3), and preview sets neither `autoscaling` nor `global.devMode`. The `devMode` route would also turn off the HPA (`_hpa.tpl` checks `global.devMode`), but it changes other chart behaviour as well, so the plan uses the explicit key.
- More than one pod in preview causes two problems:
  1. **Helm 4 `.spec.replicas` conflict.** The chart always renders `replicas: {{ .replicas }}` on the Deployment (`_deployment.tpl:11`), even when the HPA is on. Once the HPA scales it, `kube-controller-manager` owns `.spec.replicas`, and the next preview `helm upgrade` fails on a server-side-apply field conflict. This has been seen on preview deploys.
  2. **Pod-local state used by E2E.** Test fixtures held in process memory break when requests land on different pods. For example, #1492's `MIGRATION_REVERSE_TARGET=fixture` keeps `let users` in `libs/migration/src/reverse-users/fixture-target.ts`, so an E2E write and the following read can hit different pods.
- Preview is a test bed for a single PR, not for load, so one pod is enough. Multi-pod behaviour is still exercised in AAT, perftest and demo through Flux.
- `helm/cath-service/values.preview.template.yaml` gets, under both `cath-web.nodejs` and `cath-api.nodejs`:
  ```yaml
      # One pod per preview: the HPA takes .spec.replicas from Helm (Helm 4 SSA conflict on the next upgrade),
      # and E2E fixtures held in process memory need every request on the same pod
      autoscaling:
        enabled: false
  ```
  `replicas` stays at the chart default of 1.

Values per cluster, from the 30 Nov comment. **Agreed as proposed (3 Dec 2026):**

| | cath-web | cath-api | Where |
|---|---|---|---|
| `cpuRequests` / `cpuLimits` | 250m / 1000m | 500m / 1500m | base values (this repo) |
| `memoryRequests` / `memoryLimits` | 512Mi / 1Gi | 768Mi / 1536Mi | base values (this repo) |
| `terminationGracePeriodSeconds` | 120 | 120 | base values (this repo) |
| `autoscaling.cpu.averageUtilization` | 70 | 70 | base values (this repo) |
| `autoscaling.memory.enabled` | false | false | base values (this repo) |
| `autoscaling.minReplicas` / `maxReplicas` | 2 / 4 | 3 / 6 | base values (this repo) |

Every Flux environment gets these values. Preview turns autoscaling off and runs the chart default `replicas: 1`.

**PDF render duration log and Chromium container memory: skipped (decided 3 Dec 2026).** The proposed values are agreed as they stand. The memory limits are generous given 0 OOM kills across 786 pods in 30 days on AAT. They can be revisited if PROD shows OOM kills or slow drains.

**10:30 burst against the 90s deadline: accept and log (decided 3 Dec 2026).** A deep render queue at SIGTERM can outlast 90s. When it does, the artefactIds still pending are logged for resubmission from the blob explorer. A durable outbox or retry stays out of scope, as the ticket says. The deadline and grace period stay at 90s and 120s.

### Ticket claims re-checked against `0f7875b3`

| Ticket claim | Status on master |
|---|---|
| `libs/api/src/blob-ingestion/repository/service.ts:156` `fireAndForgetPublication` | Correct. It's the definition. The call sites are `:52` (JSON) and `:89` (flat file), and the un-awaited `processPublication` is at `:166`. |
| `manual-upload-summary/index.ts:135` | Correct |
| `non-strategic-upload-summary/index.ts:168` | Correct |
| `remove-list-confirmation/index.ts:132` and `:146` | Moved slightly: `:132` (`sendThirdPartyDeletion`) and **`:148`** (`sendPublicationDeletionToThirdParties`) |
| "the five call sites" | **Incomplete.** Also not awaited: `processPublication`'s own third-party pushes (`libs/publication/src/processing/service.ts:931`, `:951`). These were already there at `d191cc3` (`:910`, `:929`). Also `libs/system-admin-pages/src/delete-court/service.ts:95` (third-party deletion per live artefact), `libs/publication/src/repository/queries.ts:187` (`void deleteArtefactBlobs`), and `libs/legacy-third-party-fulfilment/src/service.ts:131` (`writePushLog`, inside a tracked push). |
| SIGTERM handlers call `server.close()` then `process.exit(0)` | Correct: `apps/web/src/server.ts:55-61`, `apps/api/src/server.ts:40-46`. SIGINT does the same. |
| `apps/web/src/server.ts:19` (no startup seeding) | Correct (comment at `:18-21`) |
| "`apps/crons` has only an example job" | **Stale.** Crons now has `display-from-subscriptions`, `scheduled-list-type-subscriptions`, `expired-artefacts`, `clear-audit`, `close-connections`, `inactive-verification` and `purge-user-archive`. None of them retries lost upload processing, so "nothing retries it" still holds. They `await` their publication-lib work, so they're not affected by this change. |
| `generator.ts:43` Chromium launch per render; `:28` one at a time | Correct: launch at `:43`, queue at `:27-35` |
| Chart HPA has no `behavior` block | Confirmed in library 2.2.2 `_hpa.tpl`. Scale-down uses the Kubernetes default 300s stabilisation window. |
| No `preStop` in the chart | Confirmed: `_container.tpl` has no `lifecycle` |
| `apps/web/helm/values.yaml.test.ts` exists | Yes, it tests keyVaults parity only. **There's no api equivalent**, and no postgres one. |

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No API endpoints, no database schema changes, no user-facing pages, so no Welsh content.

### New files

```
libs/web-core/src/shutdown/
├── background-tasks.ts          # trackBackgroundTask, drainBackgroundTasks
├── background-tasks.test.ts
├── graceful-shutdown.ts         # registerGracefulShutdown
└── graceful-shutdown.test.ts
apps/api/helm/values.yaml.test.ts
apps/postgres/helm/values.yaml.test.ts
```

### `libs/web-core/src/shutdown/background-tasks.ts`

The module-level `Map<Promise<unknown>, string>` is shared process state, the same pattern as `renderQueue` in `generator.ts`. No class.

- `trackBackgroundTask(task: Promise<unknown>, description: string): void`
  - Adds `task` to the map, then attaches `task.then(remove, onRejected)`.
  - `onRejected` logs `[background-task] <description> failed: <message>` and removes the task. This means:
    - a caller that forgot `.catch` can't trigger `apps/api/src/server.ts`'s `unhandledRejection` → `exit(1)`;
    - a rejection is never swallowed silently.
  - Callers keep their own `.catch(...)` so their existing log messages don't change. In practice the helper only ever sees resolved promises.
  - `description` is short and non-sensitive, for example `processPublication artefactId=<uuid>`. It's what an operator needs to resubmit from the blob explorer if the deadline is hit.
- `drainBackgroundTasks(signal: AbortSignal): Promise<string[]>`
  - Loops: while the map is non-empty and the signal hasn't aborted, `await Promise.race([Promise.allSettled([...map.keys()]), aborted(signal)])`.
  - It re-checks after each pass, because tasks can register more tasks (`processPublication` registers its third-party pushes while it runs).
  - Returns the descriptions still pending (empty when fully drained).
  - Exported from the module for `graceful-shutdown.ts` only, **not** from `index.ts`.

### `libs/web-core/src/shutdown/graceful-shutdown.ts`

```ts
const CLOSE_DELAY_MS = 10_000;   // SIGTERM only: lets ingress/endpoints stop routing first (chart has no preStop)
const DRAIN_TIMEOUT_MS = 90_000; // terminationGracePeriodSeconds (120) in apps/{web,api}/helm/values.yaml must cover delay + this

export function registerGracefulShutdown(server: http.Server | https.Server): void
```

- Registers `SIGTERM` and `SIGINT` with `process.on`. A module-level `isShuttingDown` flag makes a second signal log `Shutdown already in progress` and do nothing more.
- Sequence:
  1. Log the signal and `pendingCount`.
  2. If the signal is SIGTERM, wait `CLOSE_DELAY_MS`.
  3. Start the `AbortSignal.timeout(DRAIN_TIMEOUT_MS)` deadline.
  4. Run `closeServer(server)` (a promise wrapper around `server.close(cb)`; it resolves on the callback and logs any callback error instead of rejecting), then `drainBackgroundTasks(signal)`.
  5. Wait for whichever comes first: steps 4 finishing, or the deadline.
- Outcome:
  - **Drained:** log `HTTP server closed and N background tasks finished`, then `process.exit(0)`.
  - **Deadline hit:** call `server.closeAllConnections()`, log `Shutdown timed out after 90s with N background tasks still running` and the pending descriptions with `console.error`, then `process.exit(0)`. **Decided (3 Dec 2026): always exit 0.** A terminating pod shouldn't show up in restart or alert metrics. The timeout is reported only through the log, which carries the count and the artefactIds.
- Private helpers (`closeServer`, `delay`) are not exported.

### `libs/web-core/src/index.ts`

Export `trackBackgroundTask` and `registerGracefulShutdown`.

### Call sites switched to `trackBackgroundTask(<existing promise with its existing .catch>, "<description>")`

| File | Line(s) | Description label |
|---|---|---|
| `libs/api/src/blob-ingestion/repository/service.ts` | `:166` in `fireAndForgetPublication`. Rename it to `startPublicationProcessing`, because it's no longer fire-and-forget. | `processPublication artefactId=…` |
| `apps/web/src/pages/(admin)/manual-upload-summary/index.ts` | `:135` | same |
| `apps/web/src/pages/(admin)/non-strategic-upload-summary/index.ts` | `:168` | same |
| `apps/web/src/pages/(admin)/remove-list-confirmation/index.ts` | `:132`, `:148` | `thirdPartyDeletion …`, `thirdPartyOAuthDeletion …` |
| `libs/publication/src/processing/service.ts` | `:931`, `:951` | `thirdPartyPush …`, `thirdPartyOAuthFulfilment …` |
| `libs/system-admin-pages/src/delete-court/service.ts` | `:95` | `thirdPartyOAuthDeletion …` |
| `libs/publication/src/repository/queries.ts` | `:187`. Drop `void`. | `deleteArtefactBlobs …` |

Also update the comments above the manual and non-strategic call sites. They currently say the work runs "in the background". Add that it's tracked so a pod waits for it on shutdown.

### `libs/legacy-third-party-fulfilment/src/service.ts:131`

Change `writePushLog(...).catch(...)` to `await writePushLog(...).catch(...)`. It's a single insert inside a push that is now tracked. Awaiting it is simpler than tracking it, and this lib doesn't (and shouldn't) depend on `web-core`.

### `libs/api/package.json`

Add `"@hmcts/web-core": "workspace:*"` to `dependencies`. The root `tsconfig.json` already has the `@hmcts/web-core` path.

### `apps/web/src/server.ts`, `apps/api/src/server.ts`

- Replace both `process.on("SIGTERM"…)` / `process.on("SIGINT"…)` blocks with `registerGracefulShutdown(server)`, imported statically from `@hmcts/web-core`.
- `apps/api` keeps its `uncaughtException` / `unhandledRejection` handlers.

### `libs/pdf-generation/src/generator.ts` (recommended)

- Record `queuedAt` in `generatePdfFromHtml`.
- In `renderPdf`, log `console.info("[pdf-generation] PDF render finished", { waitMs, renderMs, success, sizeBytes })`.
- No HTML or artefact content in the log.

### Helm values (this repo)

`apps/web/helm/values.yaml`, under `nodejs:`:

```yaml
  # Pods wait up to 100s on SIGTERM for in-flight publication work (libs/web-core/src/shutdown/graceful-shutdown.ts)
  terminationGracePeriodSeconds: 120
  # Chromium renders PDFs inside this pod (admin uploads); requests sized so the HPA CPU target means something
  cpuRequests: 250m
  cpuLimits: 1000m
  memoryRequests: 512Mi
  memoryLimits: 1Gi
  autoscaling:
    minReplicas: 2
    maxReplicas: 4
    cpu:
      averageUtilization: 70
    # Chromium memory spikes would scale the app without real load, as pip-frontend found
    memory:
      enabled: false
```

`apps/api/helm/values.yaml`: same keys, with `cpuRequests: 500m`, `cpuLimits: 1500m`, `memoryRequests: 768Mi`, `memoryLimits: 1536Mi`, `minReplicas: 3`, `maxReplicas: 6`.

Set `replicas` equal to `minReplicas` (web 2, api 3). The chart renders `replicas` on the Deployment even with the HPA on (`_deployment.tpl:11`). If it were left at 1, every `helm upgrade` would either fail on a Helm 4 server-side-apply `.spec.replicas` conflict with `kube-controller-manager`, or reset the HPA's count to 1. With the two equal, an upgrade while the HPA sits at its minimum is a no-op. The preview template sets `replicas: 1`, because preview has no HPA. If the HPA is above its minimum during a deploy, the conflict or reset can still happen. That was already true at min 1. The proper fix is for `hmcts/chart-library` to omit `replicas` when autoscaling is enabled. (Added after code review, 3 Dec 2026.)

Helm merges maps, so `autoscaling.enabled: true` and `cpu.enabled: true` are kept from the chart defaults.

### Explicitly out of scope

- A durable outbox or retry queue (ticket says out of scope).
- HPA `behavior` (the chart can't render it).
- App Insights flush on exit. The timeout log goes to stdout, and container logs keep it.
- `cath-crons` (job chart, no HPA).
- `cath-postgres` stays as it is.
- `hmcts/cnp-flux-config`: no change (see section 1).

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| Task registered after SIGTERM: a request still in flight during the 10s delay or before `server.close()` completes | Tracked as normal. `drainBackgroundTasks` runs only after `closeServer` resolves, so every request-started task is already registered. Its loop also picks up tasks that tasks start (the `processPublication` pushes). |
| Task registered after the deadline | Not waited for. The process exits, and it is lost, as today. It can only come from a task's own child work during the last instant. |
| Second SIGTERM, or SIGINT during SIGTERM shutdown | `isShuttingDown` guard: log and ignore. Kubernetes sends SIGKILL after the grace period, not a second SIGTERM. |
| Task rejects without its own `.catch` | Helper logs `[background-task] … failed` and removes it. No `unhandledRejection`, so api doesn't `exit(1)` mid-drain. |
| Task never settles (hung HTTP push, hung Chromium) | Deadline fires at 90s. Pending descriptions (artefactIds) are logged, then `closeAllConnections()` and `exit(0)`. Puppeteer's own 30s navigation timeout and the push clients' request timeouts normally settle tasks first. |
| `server.close` callback receives an error (for example `ERR_SERVER_NOT_RUNNING`) | Logged. Treated as closed, and the drain continues. Never rejects into the race. |
| Keep-alive connections hold `server.close()` open | Node 24 (`.nvmrc` 24.22.3) closes idle connections on `close()`. An active connection with a long request is bounded by the shared deadline, which then calls `closeAllConnections()`. Because close and drain share one deadline, a stuck connection can't use up the task budget unnoticed. |
| PDF render queue deep at SIGTERM (10:30 burst) | Renders run one at a time, so a queue longer than ~90s of renders is cut off at the deadline. The log lists the artefactIds to resubmit. This is the accepted residual risk (decided 3 Dec 2026). |
| First preview upgrade after the HPA is turned off | `kube-controller-manager` may still own `.spec.replicas` on existing preview Deployments, so one more upgrade can conflict. If it does, re-run the deploy or delete the PR's release; new previews are unaffected. |
| `uncaughtException` during drain (api) | Existing handler exits 1 immediately. Unchanged. |
| Local dev | nodemon restarts with SIGUSR2 by default, so it's not affected. Ctrl+C (SIGINT) skips the 10s delay and exits as soon as tasks finish. |
| Non-PROD with min 1 replica | The chart PDB `maxUnavailable: 50%` rounds up to 1, so a drain can still evict the only pod. That's acceptable outside PROD. PROD's min 2 and min 3 fix it. |

## 4. Acceptance Criteria Mapping

| AC | How it's satisfied | How it's verified |
|---|---|---|
| web and api wait for in-flight publication processing on SIGTERM, up to a timeout, and `terminationGracePeriodSeconds` covers that timeout | `trackBackgroundTask` at every un-awaited site, including inside `processPublication`. `registerGracefulShutdown` in both `server.ts`. `terminationGracePeriodSeconds: 120` ≥ 10s delay + 90s deadline. | Unit tests (section 5). Helm values tests in `apps/web` and `apps/api`. Manual AAT check: post a publication, then immediately run `kubectl -n cath rollout restart deploy/cath-api`. Logs should show the drain and the PDF should exist. `kubectl -n cath get pod <pod> -o jsonpath='{.spec.terminationGracePeriodSeconds}'` should give 120. |
| PROD min/max replicas and targets agreed and recorded here | Not code. The section 1 table was agreed as proposed on 3 Dec 2026. Claude drafts the issue comment and posts it once the user has approved the text. | Issue comment |
| `kubectl -n cath get hpa` on `cft-prod-00-aks` and `cft-prod-01-aks` shows the agreed values | All from the base values (this repo), which reach PROD when Main's Promote stage publishes the chart. This needs #1098's PROD HelmReleases to exist. | `kubectl` on both PROD clusters after Flux reconciles, pasted into the issue. Not testable in this repo. |
| `cath-postgres` stays at 1 replica with no HPA | No change to `apps/postgres/helm/values.yaml`. Add a guard test. | `apps/postgres/helm/values.yaml.test.ts`, plus `kubectl -n cath get hpa` showing no `cath-postgres` entry on both PROD clusters |

## 5. Test Scenarios

Unit tests follow AAA with Vitest, co-located with the code. There's one scenario per behaviour, and each has a task in `tasks.md`.

1. **Background task tracking** (`background-tasks.test.ts`, task 2)
   - A tracked task is pending until it resolves, then removed.
   - A tracked task that rejects is removed and logged, and causes no unhandled rejection.
   - Drain resolves with `[]` once all tasks settle, including a task that registers another task while running.
   - Drain returns the descriptions still pending when the abort signal fires.
2. **Graceful shutdown** (`graceful-shutdown.test.ts` with fake timers and a stub server, `process.exit` spied; task 4)
   - SIGTERM with a pending task: nothing happens before 10s. Then `server.close` runs, then nothing exits until the task resolves, then `exit(0)`.
   - SIGTERM with a task that never settles: at 10s + 90s, `closeAllConnections` is called, the pending descriptions are logged, and `exit(0)` runs.
   - SIGINT: no 10s delay.
   - Second SIGTERM during shutdown: `server.close` is called once and the duplicate is logged.
   - `server.close` callback with an error: logged, and the drain still completes with `exit(0)`.
   - `server.close` never calls back (stuck connection): the deadline still exits.
3. **Server wiring** (update `apps/web/src/server.test.ts` and `apps/api/src/server.test.ts`; task 6). Replace the current "close server gracefully on SIGTERM/SIGINT" tests, which expect an immediate `exit(0)`, with one test asserting `registerGracefulShutdown` is called with the created server. Mock `@hmcts/web-core` there. Keep the api error-handler tests.
4. **Call sites use the tracker** (update existing tests; task 5). In the existing tests for blob-ingestion `service.ts`, manual and non-strategic upload summary, remove-list-confirmation, delete-court `service.ts` and `processing/service.ts`, assert the background promise is passed to `trackBackgroundTask` with an artefactId description. Existing failure-path tests (rejected `processPublication` still redirects, or still returns CREATED) stay. The page tests' partial `@hmcts/web-core` mocks use `importActual`, so they pick up the real helper unless a spy is added.
5. **`writePushLog` awaited** (legacy fulfilment `service.test.ts`; task 5). A push result is returned only after the log insert settles, and a failed insert is logged without failing the push.
6. **Helm values** (tasks 7 and 8)
   - `apps/web/helm/values.yaml.test.ts` and new `apps/api/helm/values.yaml.test.ts`:
     - `terminationGracePeriodSeconds` ≥ 120 (with a comment linking it to `graceful-shutdown.ts`);
     - `memoryLimits` > `memoryRequests`;
     - `autoscaling.memory.enabled === false`;
     - `autoscaling.cpu.averageUtilization === 70`;
     - `autoscaling.minReplicas` / `maxReplicas` are 2/4 (web) and 3/6 (api);
     - `cpuRequests` is not the chart default `25m`.
   - New `apps/postgres/helm/values.yaml.test.ts`: `replicas === 1` and `autoscaling.enabled === false`.
   - Extend `apps/web/helm/values.yaml.test.ts`, which already parses the preview template, to assert `autoscaling.enabled === false` for both `cath-web.nodejs` and `cath-api.nodejs`.

**No E2E test.** SIGTERM drain can't be observed from Playwright: E2E runs against a deployed environment and can't signal or watch a pod. The user journeys (upload, remove list) don't change. The manual AAT rollout check under AC1 (task 10) covers the integration.

## 6. Decisions (3 Dec 2026)

All the original clarifications have been answered by the user:

1. **PROD values:** agreed as proposed (section 1 table). Claude drafts the issue comment and posts it after the user approves the text.
2. **No cnp-flux-config PR.** Min and max replicas go in base values with everything else, and lower environments run the PROD replica counts too. PROD picks them up from the published chart once #1098's HelmReleases exist.
3. **Resources:** go in base values, and preview takes the cost with no override.
4. **10:30 burst:** keep 90s deadline and 120s grace, accept the residual risk, and log the pending artefactIds.
5. **Render-duration log and Chromium memory query:** both skipped.
6. **Exit code on timeout:** always `exit(0)`, with the timeout reported only in the log.
7. **Preview autoscaling:** off for cath-web and cath-api (raised by the user during planning).

## CLARIFICATIONS NEEDED

None outstanding.

## 7. Changes after code review (3 Dec 2026)

- **Replicas:** `replicas` equals `minReplicas` in base values. See the Helm values section.
- **Pipeline releases:** the `cath-service-<env>` releases (`helm/cath-service/values.template.yaml`: aat, ithc, perftest, demo) run one pod with autoscaling off, like preview.
  - They're E2E targets, so fixtures held in process memory need every request on one pod.
  - The Flux releases (aat, perftest, demo, prod) keep the multi-pod HPA settings.
- **api PDB:** `pdb.maxUnavailable: 1`. The chart default of 50% rounds up to 2 of 3 pods.
- **Repeated SIGINT:** a second SIGINT (Ctrl+C) exits immediately. A second SIGTERM is still ignored, because Kubernetes doesn't send one.
