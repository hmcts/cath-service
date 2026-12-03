# #1388 Tasks

## Implementation Tasks

- [x] 1. Create `libs/web-core/src/shutdown/background-tasks.ts`, containing `trackBackgroundTask(task, description)` and `drainBackgroundTasks(signal)`. Use a module-level Map, log rejections, and loop the drain until the Map is empty or the signal aborts. Export only `trackBackgroundTask` from `libs/web-core/src/index.ts`.
- [x] 2. Write `libs/web-core/src/shutdown/background-tasks.test.ts`. Cover: resolved task removed; rejected task removed and logged with no unhandled rejection; drain waits for a task that registers another task; drain returns pending descriptions on abort.
- [x] 3. Create `libs/web-core/src/shutdown/graceful-shutdown.ts`, containing `registerGracefulShutdown(server)`:
  - 10s delay on SIGTERM only;
  - one 90s deadline over `server.close` and the drain;
  - `closeAllConnections()` and pending descriptions logged on timeout;
  - `exit(0)` in both cases (drained or timed out). The timeout is reported only in the log;
  - `isShuttingDown` guard against a second signal.

  Export it from `libs/web-core/src/index.ts`, and add the export to `libs/web-core/src/index.test.ts`.
- [x] 4. Write `libs/web-core/src/shutdown/graceful-shutdown.test.ts` with fake timers, a stub server and a spied `process.exit`. Cover:
  - SIGTERM waits for a pending task, then `exit(0)`;
  - the timeout logs pending tasks, then `exit(0)`;
  - SIGINT has no delay;
  - a second signal is ignored;
  - a `server.close` callback error is still drained;
  - a `server.close` that never calls back still exits at the deadline.
- [x] 5. Switch every un-awaited background call to `trackBackgroundTask`, keep each existing `.catch`, and update the co-located tests to assert tracking:
  - [x] `libs/api/src/blob-ingestion/repository/service.ts:166`. Rename `fireAndForgetPublication` to `startPublicationProcessing`, and add `@hmcts/web-core` to `libs/api/package.json`.
  - [x] `apps/web/src/pages/(admin)/manual-upload-summary/index.ts:135`, and update the comment
  - [x] `apps/web/src/pages/(admin)/non-strategic-upload-summary/index.ts:168`, and update the comment
  - [x] `apps/web/src/pages/(admin)/remove-list-confirmation/index.ts:132` and `:148`
  - [x] `libs/publication/src/processing/service.ts:931` and `:951` (the third-party pushes inside `processPublication`)
  - [x] `libs/system-admin-pages/src/delete-court/service.ts:95`
  - [x] `libs/publication/src/repository/queries.ts:187` (`deleteArtefactBlobs`, drop `void`)
  - [x] `libs/legacy-third-party-fulfilment/src/service.ts:131`. Await `writePushLog` instead of tracking it, and add a test that a failed insert is logged and doesn't fail the push.
- [x] 6. Replace the SIGTERM/SIGINT handlers in `apps/web/src/server.ts` and `apps/api/src/server.ts` with `registerGracefulShutdown(server)`. Update `apps/web/src/server.test.ts` and `apps/api/src/server.test.ts` to assert it is called with the server, and remove the tests that expect an immediate `exit(0)`.
- [x] 7. Update the base helm values:
  - `apps/web/helm/values.yaml`: `terminationGracePeriodSeconds: 120`, CPU 250m/1000m, memory 512Mi/1Gi, `autoscaling.minReplicas: 2`, `maxReplicas: 4`, `autoscaling.cpu.averageUtilization: 70`, `autoscaling.memory.enabled: false`.
  - `apps/api/helm/values.yaml`: the same keys, with CPU 500m/1500m, memory 768Mi/1536Mi and replicas 3/6.

  Add a comment linking the grace period to `graceful-shutdown.ts`.
  - `helm/cath-service/values.preview.template.yaml`: `autoscaling.enabled: false` under both `cath-web.nodejs` and `cath-api.nodejs`, with a comment giving the reason (Helm 4 `.spec.replicas` conflict, E2E fixtures held in process memory).
- [x] 8. Add the helm values tests:
  - extend `apps/web/helm/values.yaml.test.ts`;
  - create `apps/api/helm/values.yaml.test.ts`. Both check grace ≥ 120, memory scaling off, CPU target 70, min/max replicas, limits above requests, and CPU request not the chart default.
  - create `apps/postgres/helm/values.yaml.test.ts` (`replicas: 1`, `autoscaling.enabled: false`).
  - in `apps/web/helm/values.yaml.test.ts`, assert that the preview template disables autoscaling for `cath-web` and `cath-api`.
- [x] 9. Run `yarn lint:fix`, `yarn test` and the type check from the repo root, and fix any failures.
- [ ] 10. Manual AAT check after deploy:
  - post a publication, then immediately run `kubectl -n cath rollout restart deploy/cath-api`;
  - confirm the logs show the drain and the PDF and third-party push complete;
  - confirm the old pod isn't restarted by its liveness probe before the drain log appears (`/health/liveness` stops answering after `server.close()`);
  - confirm `terminationGracePeriodSeconds` is 120 on the new pods;
  - confirm `kubectl -n cath get hpa` on `cft-aat-01-aks` shows CPU 70% only, with web 2–4 and api 3–6.
- [ ] 11. Record the agreed PROD values (agreed 3 Dec 2026) as a comment on #1388. Claude drafts it and posts it after the user approves the text.
- [ ] 12. After Flux reconciles, record `kubectl -n cath get hpa` from `cft-prod-00-aks` and `cft-prod-01-aks` on the issue. It should show the agreed values for `cath-web`/`cath-api`, and no HPA for `cath-postgres`, which stays at 1 replica.

## Review follow-ups (3 Dec 2026)

- [x] `replicas` equals `minReplicas` in base values (web 2, api 3), and `replicas: 1` in preview, with tests (review critical 1)
- [x] Pipeline `cath-service-<env>` releases (`helm/cath-service/values.template.yaml`) run one pod with autoscaling off, like preview, with tests (S1)
- [x] api `pdb.maxUnavailable: 1`, with test (S2)
- [x] A second SIGINT exits immediately, and a second SIGTERM is still ignored, with tests (S3)
- [x] Call-site tests prove the tracked promise is the error-handled one: blob-ingestion, manual upload, OAuth fulfilment (S4)
- [x] Shutdown test for a task registered during the 10s SIGTERM delay (S5)
- [x] Legacy push-log test flushes with `setImmediate` instead of a real 10ms wait (S6)
- [x] Liveness check added to the manual AAT check, task 10 (S7)
