# #1388: PROD: tune cath-web and cath-api autoscaling for production

**State:** OPEN
**Assignees:** josh-uk
**Author:** josh-uk
**Labels:** type:story
**Created:** 2026-11-10T13:45:59Z
**Updated:** 2026-12-02T09:27:47Z

## Description

Part of #1094. Depends on #1098 (PROD Flux overlay).

## User Story

As a developer, I want the PROD autoscaling for `cath-web` and `cath-api` set for production load, so that PROD stays available through pod restarts and node drains and scales once traffic moves from pip-frontend.

## Background

The `nodejs` base chart (v3.2.0) gives `cath-web` and `cath-api` an HPA by default: **min 1, max 3**, scaling on **80% CPU or memory**. Every environment uses this today, as `kubectl -n cath get hpa` on `cft-aat-01-aks` and `cft-demo-00-aks` shows, and PROD will get the same through hmcts/cnp-flux-config#48978.

- `cath-postgres` deliberately disables it (`replicas: 1`, `autoscaling.enabled: false` in `apps/postgres/helm/values.yaml`), because it runs migrations and Prisma Studio
- `cath-crons` uses the `job` chart, which has no HPA

Min 1 means each PROD cluster can drop to one pod per app, so a single pod restart or node drain leaves that cluster without a ready pod.

### Current resource requests

Neither `apps/web/helm/values.yaml` nor `apps/api/helm/values.yaml` sets resources, and the PROD patches from #1098 only set the ingress host and environment, so both apps run on the chart defaults. pip-frontend, the service being replaced, is shown for comparison.

| | `nodejs` chart default | pip-frontend PROD |
|---|---|---|
| `cpuRequests` | **25m** | 300m |
| `memoryRequests` / `memoryLimits` | 512Mi / 512Mi | 1024Mi / 2048Mi |
| `cpuLimits` | 500m | – |
| HPA | CPU 80% and memory 80% | CPU 70%, memory disabled |
| Replicas | min 1, max 3 | `replicas: 2` (max 4 by chart default) |

- An 80% CPU target on a 25m request triggers at 20m, so PROD would sit at max. `cpuRequests` has to go up before the CPU target means anything.
- With memory request equal to the limit, an 80% memory target triggers at about 410Mi, close to the OOM kill. pip-frontend disables memory scaling for this reason.

## Is the app ready to autoscale?

Checked against cath-service master (`d191cc3`, 27 Nov 2026).

**Safe across pods:**
- Sessions are in Redis with a shared `SESSION_SECRET` (`libs/web-core/src/middleware/session-stores/redis-store.ts`)
- OIDC sign-in state is held in the session, so the callback can land on a different pod (`libs/auth/src/config/passport-config.ts`)
- Email rate limiting is a Redis token bucket (`libs/email-rate-limit` uses `libs/redis/src/token-bucket.ts`)
- No module-level caches, no `setInterval` or cron work in web or api, and no local disk writes (multer uses `memoryStorage`)
- No seeding or migrations at startup: the postgres pod does it (`apps/web/src/server.ts:19`), and scheduled work runs in `cath-crons`

**Problem: publication processing is lost when a pod stops.** These start `processPublication` (PDF, Excel and summary generation, subscriber emails, third-party pushes) or third-party deletion pushes without waiting for them:
- `libs/api/src/blob-ingestion/repository/service.ts:156` (`fireAndForgetPublication`, every API ingestion)
- `apps/web/src/pages/(admin)/manual-upload-summary/index.ts:135`
- `apps/web/src/pages/(admin)/non-strategic-upload-summary/index.ts:168`
- `apps/web/src/pages/(admin)/remove-list-confirmation/index.ts:132` and `:146`

On SIGTERM, `apps/web/src/server.ts` and `apps/api/src/server.ts` call `server.close()` and then `process.exit(0)` once HTTP connections drain. That doesn't wait for background work, so in-flight processing is killed, usually within about a second rather than at the 30s grace period. Nothing retries it (`apps/crons` has only an example job), so the artefact is stored but has no PDF, notifications or third-party push. The only recovery is a manual resubmission from the system-admin blob explorer.

This already happens on rollouts and node drains. Autoscaling adds routine scale-downs, usually just after busy periods when processing is in flight. The chart's HPA template (`hmcts/chart-library` `library/templates/v2/_hpa.tpl`) has no `behavior` block, so the scale-down rate can't be slowed from values.

**Also:**
- No `preStop` hook, so a pod can stop accepting connections before the ingress stops routing to it, which gives brief 502s on each scale-down
- PDFs launch a fresh Chromium per render inside the web and api pods (`libs/pdf-generation/src/generator.ts:43`), under the chart default 512Mi memory limit. Allow for this when sizing requests and limits.

## Suggested fix (before enabling PROD autoscaling)

1. **Track background work and drain it on shutdown.** Add a small shared helper (in `libs/web-core` or `libs/publication`) that registers each background promise in a `Set` and removes it when it settles. Use it at the five call sites above instead of a bare `.catch()`. In both `server.ts` SIGTERM handlers, call `server.close()`, then wait for the in-flight set to settle with a timeout of about 90s, then exit. Log how many tasks were still running if the timeout is reached.
2. **Give pods time to drain**, in `apps/web/helm/values.yaml` and `apps/api/helm/values.yaml`:
   ```yaml
   nodejs:
     terminationGracePeriodSeconds: 120
   ```
   plus a `preStop` sleep of 5–10s if the chart exposes one, or the equivalent delay at the start of the SIGTERM handler.
3. **Tests:** unit-test the helper and the shutdown wait, for example that SIGTERM with a pending task waits for it and that the timeout still exits.

Making the work durable, with an outbox table or queue plus retry, would remove the risk completely. That's a larger change and out of scope here.

## Scope

- Fix the shutdown handling described under "Suggested fix" first, so scale-downs don't drop publication processing
- Agree PROD values for `cath-web` and `cath-api`:
  - `autoscaling.minReplicas` (suggest 2)
  - `maxReplicas`, based on expected traffic after cutover (#655)
  - the CPU and memory targets
- Set them in the PROD patches in `hmcts/cnp-flux-config`: `apps/cath/cath-web/prod.yaml` and `apps/cath/cath-api/prod.yaml`
- Check pod CPU and memory requests are realistic, because the HPA scales on a percentage of requests
- Leave `cath-postgres` single-replica with no HPA

## Acceptance Criteria

- [ ] web and api wait for in-flight publication processing on SIGTERM, up to a timeout, and `terminationGracePeriodSeconds` covers that timeout
- [ ] PROD min/max replicas and targets agreed and recorded here
- [ ] `kubectl -n cath get hpa` on `cft-prod-00-aks` and `cft-prod-01-aks` shows the agreed values for `cath-web` and `cath-api`
- [ ] `cath-postgres` stays at 1 replica, with no HPA

## Dependencies

- #1098: PROD Flux overlay (hmcts/cnp-flux-config#48978)


## Comments

### Comment by josh-uk on 2026-11-30T13:05:20Z
## Usage data for sizing (gathered 30 Nov 2026)

Sources: App Insights `cath-appinsights-aat`, `pip-ss-prod-nodejs-appinsights` and `pip-ss-prod-java-appinsights`, plus `kubectl` on `cft-aat-01-aks`. The in-cluster Prometheus isn't readable with a normal cluster-user role (both `services/proxy` and `pods/portforward` are forbidden), so container-level figures that include Chromium are missing.

### CaTH in AAT (last 30 days, Flux `cath-web` / `cath-api`)

| | cath-web | cath-api |
|---|---|---|
| Node process memory (App Insights `Private Bytes`), p95 / p99 / max | 256 / 270 / 305 MiB | 238 / 239 / 300 MiB |
| Idle now (`kubectl top`) | 5m CPU, 193Mi | 1m CPU, 124Mi |
| Pods seen / container restarts | 234 / 0 | 176 / 0 |
| Resources actually deployed | 25m CPU request, 500m CPU limit, 512Mi memory request and limit | same |
| HPA now (`cft-aat-01-aks`) | 1–3, at 20% CPU / 37% memory | 1–3, at 4% CPU / 24% memory |

- `Private Bytes` covers only the Node process. Chromium runs as a separate process, so container memory during a PDF render is higher than these figures.
- No container restarts across 786 pods in 30 days, counting the pipeline's `cath-service-aat-*` pods. 512Mi has not led to out-of-memory kills at AAT load.
- PDF renders already run one at a time per pod (`libs/pdf-generation/src/generator.ts:28`), so each pod has at most one Chromium running.
- The App Insights CPU counters look wrong (`% Processor Time Normalized` sits at about 12.6% when idle and peaks above one core against a 500m limit), so CPU sizing doesn't use them.

**PDF render timeouts:** 582 renders failed in 30 days with `PDF generation failed: Navigation timeout of 30000 ms exceeded`, across 324 separate minutes and up to 9 a minute. All were on pipeline and preview api pods (`cath-service-aat-api`, `cath-service-pr-*-api`) and a few `cath-service-aat-web` pods, during end-to-end test runs, with none on Flux `cath-api`. Renders run one at a time, so a single render taking over 30s points to CPU starvation under the 25m request and 500m limit. These are failed PDFs today, separate from autoscaling.

### pip PROD (last 30 days, what CaTH takes over)

| | |
|---|---|
| pip-frontend page requests per minute (excluding health checks and assets): p50 / p95 / p99 / peak | 74 / 251 / 341 / 605 (peak 10 Nov 10:14) |
| pip-frontend pods | 4 (2 per cluster, `replicas: 2`); 8 at most in any 5-minute window, likely rollout overlap |
| pip-frontend Node process memory, p95 / max | 631 / 880 MiB, with a 1Gi request and 2Gi limit |
| Publications per day (estimated from `POST /subscription/email-recipients/V2`, called once per publication) | about 1,700 |
| Publications per minute: p95 / p99 / peak | 25 / 65 / **236** |

The peaks are batch arrivals at **10:30** (236 on 25 Nov, 234 on 4 Nov, 209 on 9 Nov) and about 95 at 21:46. The highest 10-minute window had 257.

### What this means for sizing

- **cath-web** traffic is light: about 5 requests a second per cluster at peak.
- **cath-api** has bursts that autoscaling can't relieve. Each publication starts a background PDF render, and renders queue one at a time inside the pod that took the request. Pods added mid-burst only take new requests, so the queues already built stay put, and a scale-down loses them (see "Suggested fix" above). **api's minimum replicas sets how far a 10:30 burst spreads.**

### Proposed PROD values (per cluster), to agree

| | cath-web | cath-api |
|---|---|---|
| `cpuRequests` / `cpuLimits` | 250m / 1000m | 500m / 1500m |
| `memoryRequests` / `memoryLimits` | 512Mi / 1Gi | 768Mi / 1536Mi |
| `autoscaling.minReplicas` / `maxReplicas` | 2 / 4 | 3 / 6 |
| CPU target | 70% | 70% |
| Memory target | off | off |

Memory-based scaling is off for both, as pip-frontend has it, because Chromium's memory spikes would trigger it without reflecting real load. Web gets the higher memory limit too because admin uploads render PDFs inside the web pod.

### Still to confirm

- **Container memory including Chromium:** for example `max_over_time(container_memory_working_set_bytes{namespace="cath"}[7d])` in Grafana or Prometheus for `cft-aat-01-aks`. This confirms the memory limits.
- **How long one render takes:** nothing logs it today. It decides whether 3 api pods clear a 236-publication burst in a few minutes or tens of minutes. Either log the render duration in `generatePdfFromHtml`, or run a short burst in perftest.


