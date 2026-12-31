# Code Review: #2041 Only run Prisma Studio in preview

## Summary

The change switches Prisma Studio off by default and turns it on only in preview, using three independent layers:

1. **Process.** `apps/postgres/start.sh:121-128` starts Studio only when `ENABLE_PRISMA_STUDIO` is exactly `true`.
2. **HTTP.** `apps/postgres/health-server.mjs:5-18` creates the proxy only when the flag is exactly `true`. Otherwise every non-health path gets a 404.
3. **Network.** `ingressHost` is removed from `apps/postgres/helm/values.yaml` (Flux releases) and from `helm/cath-service/values.template.yaml:83-86` (pipeline releases). It stays only in `helm/cath-service/values.preview.template.yaml:200`, and the flag is set only at line 203.

I found no remaining way to start Studio or reach it outside preview from this repo. The code is correct and clean, and I am not asking for any code changes. The verdict below is NEEDS CHANGES only because the review rules require it for a partial criterion. The one partial criterion (AC5) can only be checked after deploy.

Accessibility and GOV.UK Design System checks do not apply. No pages, templates, styles or user-facing content changed.

### What I verified myself

- **Helm renders.** The nodejs 3.3.2 chart pulled from `hmctsprod`, so I re-ran the renders in a scratch copy under `/tmp`, with a fresh `helm dependency update` and the repo untouched:
  - Flux view, `helm template cath-postgres apps/postgres/helm` for aat, demo, perftest and prod: 0 `kind: Ingress`, 0 `ENABLE_PRISMA_STUDIO`.
  - Pipeline view, envsubst'd `values.template.yaml` for aat, demo, ithc and perftest: only the `-web` and `-api` hosts render. There is no postgres host and no flag.
  - Preview, envsubst'd `values.preview.template.yaml`: the `pr-2041-cath-service-postgres.preview.platform.hmcts.net` host renders. `ENABLE_PRISMA_STUDIO: "true"` appears only in `charts/cath-postgres/.../deployment.yaml`, and `POSTGRES_DATABASE` is kept. This render needs `--set global.tags.teamName=cath`, because `templates/blobstorage.yaml:26` fails without it. That failure is pre-existing and unrelated.
- **Library chart guard.** In nodejs 3.3.2, `charts/library/templates/v2/_ingress.tpl:7` renders an Ingress only when `ingressHost` is set or `registerAdditionalDns.enabled` is true. The base `values.yaml` has `registerAdditionalDns.enabled: false`. So with no host set, no Ingress renders. This confirms Clarification 5 in the plan.
- **Shell.** `sh -n` and `dash -n` both pass. Under both `/bin/sh` and `dash` with `set -e`, `wait $H $S` with an empty `S` returns 0. The quoted form `wait $H ""` fails: dash says "Illegal number" with exit code 2, and sh says "not a pid" with exit code 1. That would crash-loop the container under `set -e`, so the comment at `start.sh:131` is load-bearing.
- **Lines 1-30 of `start.sh` are unchanged.** `git diff -U0` shows a single hunk, `@@ -119,3 +118,0 @@` / `@@ -122,0 +120,12 @@`. There is no conflict with PR #2233.
- **Biome.** `health-server.mjs`, `health-server.test.ts` and `values.yaml.test.ts` are clean.
- **Tests.** All 5 files and 52 tests in `apps/postgres` pass.

A note for whoever re-renders locally: the gitignored `helm/cath-service/charts/cath-postgres-0.1.0.tgz` in this working tree is from September. It still contains `ingressHost: cath-postgres.{{ .Values.global.environment }}...`. A pipeline-view `helm template` run without `helm dependency update` will wrongly show a postgres Ingress. This is local state only and does not affect CI.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **AC5 is partial because it can only be checked after deploy. No code change is needed.**
   - **What is missing:** confirming that `https://cath-postgres.aat.platform.hmcts.net/` no longer serves Studio. That host belongs to the Flux `cath-postgres` release, so it changes only when Flux rolls out the new image and the new chart.
   - **Two dependencies outside this repo can block it:**
     - A cnp-flux-config overlay for aat, demo or perftest that sets `ingressHost` or `ENABLE_PRISMA_STUDIO`. This is plan Clarification 2. If an overlay sets only `ingressHost`, the 404 at `health-server.mjs:15-18` still stops Studio from being served.
     - The HelmRelease chart constraint. `apps/postgres/helm/Chart.yaml` keeps `version: 0.1.0`, and `.github/workflows/job.helm-publish.yml:64` publishes it as the prerelease `0.1.0-t<ts>.g<sha>`. A semver constraint such as `0.1.x` or `^0.1.0` excludes prereleases, so the Ingress removal would never reach the Flux envs. Only the image-level 404 would apply. This is plan Clarification 3.
   - **Recommendation:** keep the post-release task (Scenario 4). Before merging, confirm the Flux chart constraint. If it does not accept prereleases, bump `version` in `apps/postgres/helm/Chart.yaml`.

## 💡 SUGGESTIONS

1. **The `wait` comment is wrong when Studio is on** (`apps/postgres/start.sh:130`). "The container lives as long as it does" is true only when Studio is off. POSIX `wait` with several PIDs waits for all of them, so in preview the container stays up while either process runs. A dead health server with a live Studio relies on the liveness probe to restart the pod. This behaviour is unchanged from master. Suggested wording: "The container lives until the health server (and Studio, when enabled) exit; the probes depend on the health server."
2. **The startup log still says "proxy"** (`apps/postgres/start.sh:32`). "Starting health proxy on port 5555..." is no longer accurate outside preview. Line 32 is outside the protected 1-30 range, so changing it to "Starting health server on port 5555..." would not conflict with PR #2233. This is optional.
3. **The README access guidance can't be acted on as written** (`apps/postgres/README.md:36`). It says to "use `kubectl port-forward` with a read-only role". The issues:
   - A port-forward to the cath-postgres pod reaches only the health server on 5555, because nothing else listens outside preview.
   - The database is an Azure Flexible Server, not a pod, so a port-forward needs a relay pod or a direct private-network connection.
   - The read-only role does not exist yet. Plan Clarification 1 leaves its owner open.
   - Either say what to forward to, or write "access arrangements to be agreed (see #2041)" until the role and path exist.
4. **The ingress tests could cover the library chart's second trigger** (`apps/postgres/helm/values.yaml.test.ts:54-70`). The library chart also renders an Ingress when `registerAdditionalDns.enabled` is true (`_ingress.tpl:7`). An extra assertion that it is not enabled in `nodejs` and `pipelineNodejs` would close that route too. It costs one line per file.
5. **The coverage command in the task brief does not work for this workspace.** `@hmcts/postgres` has no `test:coverage` script, so `yarn turbo run test:coverage --filter=@hmcts/postgres` fails with "Could not find task `test:coverage`". The root uses `turbo test -- --coverage` (`package.json:15`). Either add a `test:coverage` script to `apps/postgres/package.json` or use the root form in docs and briefs. This is not a defect in this change.
6. **Pre-existing follow-up, not in scope: signal handling.** `Dockerfile` runs `CMD ["sh", "./start.sh"]`, so `sh` is PID 1 and installs no SIGTERM trap. On termination the pod waits out the grace period and is then SIGKILLed. The change does not affect this. It may be worth a separate ticket, for example `trap 'kill $HEALTH_PID $STUDIO_PID 2>/dev/null' TERM INT` or `tini`, because it adds to rollout time.

## ✅ Positive Feedback

- **Defence in depth.** Any single layer would be enough on its own: the process gate, the HTTP 404, or the ingress removal. A stray Flux overlay that sets only `ingressHost` still gets a 404.
- **Fails closed.** Both the shell (`start.sh:122`) and Node (`health-server.mjs:5`) accept only an exact `"true"`. The tests prove that `"TRUE"`, `"1"`, `""` and `"false"` all leave Studio off (`health-server.test.ts:51`).
- **The 502 error handler is kept** and moved into `createStudioProxy()` (`health-server.mjs:26-36`). Its "why" comment is kept too. When Studio is off, `http-proxy` never creates a server.
- **Health endpoints are untouched** and are checked before the flag (`health-server.mjs:10-12`). The tests cover both endpoints in both modes.
- **Both ingress removals land together,** with a test that guards each file (`values.yaml.test.ts:55-70`). This avoids the trap where pipeline releases inherit the Flux-owned host.
- **The tests check real behaviour without binding ports.**
  - `node:http` and `http-proxy` are mocked through `vi.hoisted`.
  - `vi.resetModules()` runs in `beforeEach` (`health-server.test.ts:22`), so each test re-imports the module and the env flag read at the top of the module is honoured.
  - `vi.unstubAllEnvs()` runs in `afterEach`.
  - Nothing is exported only for testing.
  - `health-server.mjs` has 100% statement coverage.
- **`values.yaml.test.ts` reads the right files and keys:**
  - `nodejs` comes from `apps/postgres/helm/values.yaml`.
  - `pipelineNodejs` comes from `helm/cath-service/values.template.yaml["cath-postgres"].nodejs` (line 10).
  - `previewNodejs` comes from the preview template.
  - `toBeUndefined()` would also catch an `ingressHost: ""` regression, which is stricter than needed.
- **Comments explain why,** for example `start.sh:131` on leaving the PID unquoted, and `values.yaml.test.ts:63` on the inherit trap. Module ordering follows CLAUDE.md: constants first, then the hoisted helper function at the bottom.
- **Scope is kept tight.** Lines 1-30 of `start.sh` are untouched, and the local-only `package.json` scripts are left alone, as the plan says.

## Test Coverage Assessment

| Workspace | Statements | Status |
|---|---|---|
| `@hmcts/postgres` (`apps/postgres`) | **97.22%** (70/72), from the "Coverage summary" block | OK (≥ 80%) |

- `health-server.mjs`: 100% (18/18 statements), taken from the json-summary reporter. The text reporter hides fully covered files.
- The requested `yarn turbo run test:coverage --filter=@hmcts/postgres` fails because the task is missing (Suggestion 5). I ran the figures with `npx vitest run --coverage` in `apps/postgres` instead. This is the same vitest config that `turbo test -- --coverage` would use.
- `start.sh` and the YAML values have no line coverage. Shell coverage is out of scope. The YAML is covered by assertions in `values.yaml.test.ts`, and I checked the rendered output with `helm template` as described above.

## Acceptance Criteria Verification

- [x] **Studio does not start, and no postgres ingress host is rendered, for aat, demo, ithc, perftest and prod.**
  - Studio is gated at `apps/postgres/start.sh:121-128`, and the 404 is at `apps/postgres/health-server.mjs:13-18`.
  - `ingressHost` is removed from `apps/postgres/helm/values.yaml` (lines 10-14, where `applicationPort`, `aadIdentityName` and `image` are now adjacent) and from `helm/cath-service/values.template.yaml:84-86`.
  - The flag is absent from both, as asserted at `apps/postgres/helm/values.yaml.test.ts:72-80`.
  - I confirmed this by rendering the Flux view (aat, demo, perftest, prod) and the pipeline view (aat, demo, ithc, perftest).
  - Outside this repo: the cnp-flux-config overlays for aat, demo and perftest still need to be checked (a human task). The existing prod overlay `ingressHost: ""` is compatible.
- [x] **Preview still serves Studio on its postgres host.**
  - `helm/cath-service/values.preview.template.yaml:200` (host) and `:203` (flag), asserted at `apps/postgres/helm/values.yaml.test.ts:82-92`.
  - I confirmed this with a preview render.
  - Still to do after deploy: check on this PR's preview environment that Studio actually loads (a human task).
- [x] **`apps/postgres/helm/values.yaml.test.ts` asserts `nodejs.ingressHost` is unset.** See `apps/postgres/helm/values.yaml.test.ts:55-61`. The pipeline template is also covered at lines 64-70.
- [x] **A test for `health-server.mjs` asserts `/` returns 404 when Studio is disabled.** See `apps/postgres/health-server.test.ts:35-49` (unset) and `:51-63` (`false`, `TRUE`, `1`, empty).
- [~] **After deploy, `https://cath-postgres.aat.platform.hmcts.net/` no longer serves Studio.**
  - The code that delivers it is in place: `apps/postgres/health-server.mjs:15-18`, `apps/postgres/start.sh:121-128`, and the `ingressHost` removal in `apps/postgres/helm/values.yaml`.
  - **This can only be checked after deploy,** and it depends on Flux picking up the new image and chart. It also depends on cnp-flux-config (see High Priority 1). It cannot be met before merge.

**Tally:** 4 met, 1 partial (post-deploy only), 0 not met.

## Next Steps

- [ ] (Before merge, outside this repo) Confirm that no cnp-flux-config overlay for aat, demo or perftest sets `ingressHost` or `ENABLE_PRISMA_STUDIO` for `cath-postgres`.
- [ ] (Before merge, outside this repo) Confirm that the `cath-postgres` HelmRelease chart constraint accepts `0.1.0-t<ts>.g<sha>` prereleases. If it does not, bump `apps/postgres/helm/Chart.yaml` `version`.
- [ ] (Before merge, human) Confirm that nobody relies on Studio in aat, demo or perftest, and agree the replacement access path. Then correct `apps/postgres/README.md:36` (Suggestion 3).
- [ ] (Optional) Apply Suggestions 1, 2 and 4. They are small comment, log and test tweaks.
- [ ] Open the PR and note the possible rebase with PR #2233. Whichever PR merges second re-runs `sh -n apps/postgres/start.sh` and the `@hmcts/postgres` tests.
- [ ] (Human, after preview deploy) Check that `https://<release>-postgres.preview.platform.hmcts.net/` serves Studio and that `/health/readiness` returns 200.
- [ ] (Post-release) AC5 on aat, then demo and perftest. Check the pod log line "Prisma Studio disabled" and that the pod is Ready. Raise the cnp-flux-config PR to remove `apps/cath/cath-postgres/prod.yaml`. Decide what to do about the stale postgres A records.

## Overall Assessment

**NEEDS CHANGES**

This is required by the review rules because AC5 is partial (`[~]`). That criterion can only be checked after deploy, and no code changes are requested. All criteria that can be checked in this repo are met. My own renders confirm the helm output, the shell is correct under POSIX `sh` and `dash`, and coverage is 97.22%. The change can merge once the two cnp-flux-config checks in Next Steps are confirmed. AC5 then closes with the post-release check.
