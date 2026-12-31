# Technical Plan: #2041 Only run Prisma Studio in preview

## 1. Technical Approach

### Strategy
Turn Studio off by default and turn it on only in preview, using three layers that each stand on their own:

1. **Process.** `start.sh` starts Studio only when `ENABLE_PRISMA_STUDIO=true`.
2. **HTTP.** `health-server.mjs` proxies to Studio only when the same flag is `true`. Otherwise it returns 404 for every path except the two health paths.
3. **Network.** No `ingressHost` is set for postgres except in `values.preview.template.yaml`, so the chart renders no Ingress outside preview.

The flag is set in one place only: `cath-postgres.nodejs.environment` in `helm/cath-service/values.preview.template.yaml`.

### What I checked in the code
| Ticket reference | Current state |
|---|---|
| `start.sh:120` Studio launch | Correct. Line 120 is `prisma studio ... --port 5556 --browser none &`, then `STUDIO_PID=$!` (121) and `wait $HEALTH_PID $STUDIO_PID` (123). |
| `health-server.mjs` line 17 `proxy.web` | Correct. The proxy is created unconditionally at line 4. The 502 handler is at lines 7-10. The listen log on line 22 says it forwards to Studio. |
| `apps/postgres/helm/values.yaml:12` `ingressHost` | Correct. The comment on line 4 also says the pod "hosts Prisma Studio". |
| `values.template.yaml:87` | Correct (`cath-postgres` block at lines 83-87). The comment on line 83 says "Postgres Prisma Studio service configuration". |
| `values.preview.template.yaml:198` postgres host | Has drifted slightly. Line 198 is `nodejs:` and the host is on line 200. The block already has an `environment:` map (`POSTGRES_DATABASE`, line 201-202), so the flag can go there. |
| `apps/postgres/helm/values.yaml.test.ts` | Exists. It parses `values.yaml` and the preview template with `yaml.parse` and `readFileSync`, and asserts replicas, HPA and keyVaults. It does not assert anything about ingress. |
| Jenkinsfile | **There is none.** Templates are rendered by `.github/workflows/job.helm-deploy.yml` through `hmcts/cnp-githubactions-library/helm-deploy` (envsubst). `preview` gets `values.preview.template.yaml`. `aat`, `demo`, `ithc` and `perftest` get `values.template.yaml`. |
| Env var plumbing | `Dockerfile` `postgres` stage (lines 120-130) sets only `NODE_ENV=production` and runs `CMD ["sh", "./start.sh"]`. The only helm `environment:` blocks for this pod are `apps/postgres/helm/values.yaml` (`POSTGRES_DATABASE`) and the preview block. `ENABLE_PRISMA_STUDIO` does not appear anywhere in the repo today. |
| Base chart, empty `ingressHost` | `hmcts.ingress.v3.tpl` in the library chart renders the Ingress only `if or .ingressHost .registerAdditionalDns.enabled`. The base `nodejs` values set no `ingressHost`, and `registerAdditionalDns.enabled: false`. I checked this against the public `nodejs` 3.2.0. The pinned 3.3.2 is in `hmctsprod` ACR and needs `az acr login`, so confirm it during the render task. |
| `health-server.mjs` tests | **None.** `apps/postgres` has no tsconfig, and its `vitest.config.ts` only configures coverage, so vitest's default include picks up `*.test.ts` next to the file. |

### What keeps the pod alive today
`start.sh` backgrounds both processes and ends with `wait $HEALTH_PID $STUDIO_PID`. POSIX `wait` with several PIDs waits for **all** of them, so the container already stays up while the health server runs, even if Studio dies. With Studio off, `wait $HEALTH_PID` alone keeps the pod alive on the health server. That process is the one the probes depend on, so it is the right process to wait on. No new keep-alive mechanism is needed.

### Readiness and liveness
The probes use the chart defaults (`/health/readiness`, `/health/liveness`, and startup on `/health/liveness`) against `applicationPort: 5555`. They go straight to the pod via the Service, not through the Ingress. Removing the Ingress and turning off the proxy does not affect them. The health branch in `health-server.mjs` is not changed and is checked before the flag.

### Overlap with PR #2233 (`feature/1899-sonar-maintainability`)
That PR changes only `start.sh` lines 12-24 (the secret-loading loop). It adds `*) ;;` to the `case` and merges the nested `if`. This ticket changes only lines 118-123 (the Studio launch and the `wait`). The hunks are about 95 lines apart, so git should merge them cleanly in either order. Whichever PR merges second should rebase and re-run `sh -n apps/postgres/start.sh`. Neither PR touches `health-server.mjs` or the helm files.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

### `apps/postgres/start.sh` (lines 118-123 only)
```sh
echo "Migrations completed successfully"

STUDIO_PID=""
if [ "${ENABLE_PRISMA_STUDIO:-}" = "true" ]; then
  echo "Starting Prisma Studio on port 5556..."
  ../../node_modules/.bin/prisma studio --config=./prisma.config.ts --port 5556 --browser none &
  STUDIO_PID=$!
else
  echo "Prisma Studio disabled (ENABLE_PRISMA_STUDIO is not true)"
fi

# The health server is the process the probes depend on, so the container lives as long as it does
wait $HEALTH_PID $STUDIO_PID
```
`$STUDIO_PID` stays unquoted on purpose: when it is empty, it expands to nothing. Leave the lines 27-30 comment about the old pod's Studio holding DDL locks as it is. It still applies to preview.

### `apps/postgres/health-server.mjs`
- Read `const isStudioEnabled = process.env.ENABLE_PRISMA_STUDIO === "true";` at module top. The match is exact, so `"TRUE"` or `"1"` count as off. That is the safe default.
- Create the `http-proxy` server and its `error` handler only when `isStudioEnabled`.
- Request handler: health paths return 200 `OK`, as now. If Studio is enabled, proxy the request. Otherwise return `404` `text/plain` `Not Found`.
- Make the listen log depend on the flag (forwarding to Studio, or health only).
- Do not export anything. The test drives the module through mocks (section 5).

### `apps/postgres/helm/values.yaml`
- Delete line 12 (`ingressHost`).
- Update the line 3-6 comment: the pod runs the migration and seed runner. It hosts Studio in preview only.

### `apps/postgres/helm/Chart.yaml`
- Change `description` to "Migration and seed runner for CATH (Prisma Studio in preview only)".

### `helm/cath-service/values.template.yaml`
- Delete line 87 (`ingressHost`). Keep `image`.
- Change the line 83 comment to "Postgres migration runner. No ingress: Prisma Studio runs in preview only (#2041)".

### `helm/cath-service/values.preview.template.yaml`
- Keep `ingressHost` (line 200).
- Add `ENABLE_PRISMA_STUDIO: "true"` under the existing `environment:` (after `POSTGRES_DATABASE`). Quote it, because Kubernetes env values must be strings. Helm merges maps, so `POSTGRES_DATABASE` keeps its override.

### `apps/postgres/README.md`
- Update the `start.sh` and `health-server.mjs` rows in the Layout table: Studio and the proxy only run when `ENABLE_PRISMA_STUDIO=true`, which is set in preview only.
- Add a line under Deployment: outside preview there is no postgres ingress. Use `kubectl port-forward` with a read-only role for ad-hoc access.

### Out of scope in this repo
- `apps/postgres/package.json` `start` and `studio` scripts are for local use only (the image runs `start.sh`). Leave them.
- The cnp-flux-config prod patch (`apps/cath/cath-postgres/prod.yaml`). This is a post-release task.

## 3. Error Handling & Edge Cases

- **Both ingress removals must land together.** If only the umbrella line 87 were removed, pipeline releases would inherit the subchart's `cath-postgres.{env}` host. That host is the one Flux owns, and traefik would load balance across both releases (see the `values.template.yaml` header comment). Remove both in the same PR. The tests in section 5 guard both files.
- **Flag unset, empty or not exactly `true`.** Studio stays off and the health server returns 404. Fail closed.
- **Preview before Studio is up.** The health server starts before migrations, so non-health paths return 502 "Prisma Studio unavailable" until Studio listens. This is unchanged.
- **Studio crashes in preview.** `wait` still holds the container on the health server, and requests return 502. This is unchanged.
- **Health server crashes.** `wait` returns once Studio (if any) also exits. Liveness fails first and Kubernetes restarts the pod. This is unchanged.
- **Stale DNS.** `job.helm-deploy.yml` "Register DNS" only creates and updates A records for current ingress hosts. It never deletes them. After deploy, `cath-cath-service-{env}-postgres.{env}.platform.hmcts.net` keeps an A record pointing at traefik with no matching rule, so traefik returns 404. That is harmless, but the record should be cleaned up (see Clarifications).
- **Smoke test.** `job.smoke-test.yml` line 51 loops over `web api postgres` for diagnostics only, and skips a missing key (`// empty` then `continue`). No postgres health check fails. `get-deployment-urls.sh` simply omits releases with no ingress.
- **Flux envs (aat, demo, perftest, prod).** Studio-off takes effect when Flux rolls out the new image. The Ingress goes when Flux picks up the new chart version. Until both happen, the 404 in the new image is the backstop.

## 4. Acceptance Criteria Mapping

| AC | How it is met | Verified by |
|---|---|---|
| Studio does not start, and no postgres ingress host is rendered, for aat, demo, ithc, perftest and prod | The flag is absent outside preview, so `start.sh` skips Studio. `ingressHost` is removed from the subchart values (Flux: aat/demo/perftest/prod) and the umbrella template (pipeline: aat/demo/ithc/perftest). | YAML unit tests, `helm template` render (Scenario 3). The prod Flux patch is covered post-release. |
| Preview still serves Studio on its postgres host | Preview keeps `ingressHost` and sets `ENABLE_PRISMA_STUDIO: "true"`. | YAML unit test for the preview block. Preview render. Manual check on this PR's preview URL (Scenario 2). |
| `values.yaml.test.ts` asserts `nodejs.ingressHost` is unset | New test cases in `apps/postgres/helm/values.yaml.test.ts`. | `yarn test` |
| A test for `health-server.mjs` asserts `/` returns 404 when Studio is disabled | New `apps/postgres/health-server.test.ts`. | `yarn test` |
| After deploy, `https://cath-postgres.aat.platform.hmcts.net/` no longer serves Studio | That host is the **Flux** `cath-postgres` release, not the pipeline release (which is `cath-cath-service-aat-postgres...`). Flux must pick up the new image and chart. | Post-release check (Scenario 4). |

## 5. Test Scenarios

There is no E2E test. This is a deploy and infra change with no user journey in the web app.

### Scenario 1: non-preview pod (Studio off), unit level
`apps/postgres/health-server.test.ts`:
- `vi.mock("node:http")`, with `createServer` capturing the request handler and returning `{ listen: vi.fn() }`. Also `vi.mock("http-proxy")`, with `createProxyServer` returning `{ on: vi.fn(), web: vi.fn() }`.
- In each test: `vi.resetModules()`, `vi.stubEnv("ENABLE_PRISMA_STUDIO", ...)`, then `await import("./health-server.mjs")`. Call the captured handler with a fake `req` (`{ url }`) and a `res` that has `writeHead` and `end` spies. `vi.unstubAllEnvs()` in `afterEach`.
- This avoids binding port 5555. That matters because 5555 is Prisma Studio's default port, so a developer running `yarn db:studio` would otherwise break the test. It also avoids exporting anything just to test it.
- Cases (AAA):
  - should return 404 for `/` when ENABLE_PRISMA_STUDIO is unset (asserts `web` is not called and `createProxyServer` is not called)
  - should return 404 for `/` when ENABLE_PRISMA_STUDIO is `"false"`
  - should return 200 for `/health/liveness` and `/health/readiness` when Studio is disabled
  - should return 200 for both health paths when Studio is enabled
  - should proxy `/` to Studio when ENABLE_PRISMA_STUDIO is `"true"`
  - should return 502 when the proxy errors (invoke the captured `on("error")` callback)

`apps/postgres/helm/values.yaml.test.ts` (new `describe("postgres ingress and Prisma Studio")`):
- should not set `nodejs.ingressHost` in the subchart values
- should not set `cath-postgres.nodejs.ingressHost` in `helm/cath-service/values.template.yaml`
- should not set `ENABLE_PRISMA_STUDIO` in the subchart values or `values.template.yaml`
- Update the line 12 comment ("hosts Prisma Studio") to match.

### Scenario 2: preview pod (Studio on)
- Unit: should set the preview postgres `ingressHost` and `ENABLE_PRISMA_STUDIO: "true"` (the preview `environment` also still has `POSTGRES_DATABASE`).
- Manual: on this PR's preview deploy, `https://<release>-postgres.preview.platform.hmcts.net/` serves Studio, and `/health/readiness` returns 200.

### Scenario 3: rendered manifests per environment
After `az acr login --name hmctsprod`, run `helm dependency update apps/postgres/helm` and `helm dependency update helm/cath-service`. Then:
- Flux view: `helm template cath-postgres apps/postgres/helm --set global.environment=<env>` for aat, demo, perftest and prod. Expect no `kind: Ingress` and no `ENABLE_PRISMA_STUDIO`.
- Pipeline view: for aat, demo, ithc and perftest, envsubst `values.template.yaml` with dummy `TEAM_NAME=cath`, `*_IMAGE=test` and `ENABLE_TEST_SUPPORT`. Then `helm template cath-service-<env> helm/cath-service -f <rendered> --set global.environment=<env>`. Expect no postgres Ingress (web and api ingresses still present), and no `ENABLE_PRISMA_STUDIO` on the postgres Deployment.
- Preview: render `values.preview.template.yaml` with `global.environment=aat`. Expect a postgres Ingress for `<release>-postgres.preview.platform.hmcts.net`, and `ENABLE_PRISMA_STUDIO=true` on the postgres container.
- Check that the 3.3.2 library chart still guards the Ingress on `ingressHost` (`helm show` or untar the pulled dependency).

### Scenario 4: post-release on aat (Flux)
- `https://cath-postgres.aat.platform.hmcts.net/` no longer serves Studio (404 from the pod or from traefik, or no route).
- The postgres pod logs show "Prisma Studio disabled", and the pod is Ready.
- Repeat for demo and perftest.

## 6. CLARIFICATIONS NEEDED

1. **Does anyone rely on Studio in aat, demo or perftest for data fixes?** Ask the CaTH team and testers before merging. If they do, agree the replacement (`kubectl port-forward` with a read-only role) and who provisions that role. The ticket names the alternative but not its owner.
2. **Flux overlays for aat, demo and perftest.** Only prod's `cath-postgres` overlay is known to set `ingressHost`. Confirm that no other cnp-flux-config overlay sets `ingressHost` or `ENABLE_PRISMA_STUDIO` for `cath-postgres`. If one does, it would override this fix.
3. **Flux chart pickup.** Confirm the `cath-postgres` HelmRelease's chart version constraint accepts the published `0.1.0-t<timestamp>.g<sha>` versions. If it does not, bump `version` in `apps/postgres/helm/Chart.yaml` so the Ingress removal reaches the Flux envs.
4. **Stale DNS records.** The A records `cath-cath-service-{aat,demo,ithc,perftest}-postgres.<env>.platform.hmcts.net` (pipeline), and any Flux `cath-postgres.<env>` records held in azure-private-dns, will outlive the ingress. Should they be deleted as part of the release, or left?
5. **Pinned chart version.** I confirmed the ingress guard against the public `nodejs` 3.2.0 chart only. Someone with `hmctsprod` ACR access needs to confirm 3.3.2 behaves the same (Scenario 3).
6. **cnp-flux-config follow-up.** Who raises the PR to delete `apps/cath/cath-postgres/prod.yaml` once this is released? It is tracked as a post-release task and is not done in this repo.
