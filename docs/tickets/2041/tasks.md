## Implementation Tasks

- [ ] Confirm with the CaTH team and testers that nobody relies on Studio in aat, demo or perftest for data fixes. Agree the `kubectl port-forward` with a read-only role alternative, and its owner (Clarification 1)
- [ ] Confirm that no cnp-flux-config overlay other than prod sets `ingressHost` or `ENABLE_PRISMA_STUDIO` for `cath-postgres`, and that the HelmRelease picks up the published chart versions (Clarifications 2 and 3)
- [x] Create a branch from `master` (for example `fix/2041-prisma-studio-preview-only`)
- [x] `apps/postgres/start.sh`: put the Studio launch (lines 119-121) behind `[ "${ENABLE_PRISMA_STUDIO:-}" = "true" ]`, initialise `STUDIO_PID=""`, log when Studio is disabled, and keep `wait $HEALTH_PID $STUDIO_PID`. Do not touch lines 1-30 (PR #2233 overlap)
- [x] Run `sh -n apps/postgres/start.sh`
- [x] `apps/postgres/health-server.mjs`: read the flag once, create the proxy and its error handler only when the flag is on, return 404 for non-health paths when it is off, and make the listen log depend on the flag
- [x] Add `apps/postgres/health-server.test.ts` (Scenario 1). Mock `node:http` and `http-proxy`, use `vi.stubEnv` with a dynamic import, and cover: 404 for `/` when the flag is unset or `"false"`, 200 for health paths with the flag off and on, proxying `/` when the flag is `"true"`, and 502 on a proxy error
- [x] `apps/postgres/helm/values.yaml`: remove `ingressHost` (line 12) and update the replicas comment (lines 3-6)
- [x] `apps/postgres/helm/Chart.yaml`: update `description`
- [x] `helm/cath-service/values.template.yaml`: remove `cath-postgres.nodejs.ingressHost` (line 87) and update the line 83 comment
- [x] `helm/cath-service/values.preview.template.yaml`: add `ENABLE_PRISMA_STUDIO: "true"` under `cath-postgres.nodejs.environment`, and keep `ingressHost`
- [x] `apps/postgres/helm/values.yaml.test.ts`: assert that `ingressHost` is unset in the subchart values and in `values.template.yaml`, that `ENABLE_PRISMA_STUDIO` is absent from both, and that preview sets both `ingressHost` and `ENABLE_PRISMA_STUDIO: "true"` (Scenarios 1 and 2). Update the "hosts Prisma Studio" comment
- [x] `apps/postgres/README.md`: update the `start.sh` and `health-server.mjs` rows, and add the port-forward note under Deployment
- [x] Run `yarn test` (`@hmcts/postgres` at minimum) and `yarn lint:fix` from the root
- [x] After `az acr login --name hmctsprod`, run `helm dependency update` and `helm template` for the Flux view (aat, demo, perftest, prod), the pipeline view (aat, demo, ithc, perftest) and preview. Confirm there is no postgres Ingress and no flag outside preview, that preview has both, and that `nodejs` 3.3.2 still guards the Ingress on `ingressHost` (Scenario 3)
- [ ] Open the PR, noting the possible rebase with PR #2233 on `start.sh`. Whichever merges second re-runs `sh -n` and the `@hmcts/postgres` tests
- [ ] On this PR's preview deploy, check that `https://<release>-postgres.preview.platform.hmcts.net/` serves Studio and that `/health/readiness` returns 200 (Scenario 2)

## Post-release Tasks

- [ ] Check that `https://cath-postgres.aat.platform.hmcts.net/` no longer serves Studio, that the pod logs "Prisma Studio disabled" and that the pod is Ready. Repeat for demo and perftest (Scenario 4)
- [ ] Raise a cnp-flux-config PR to delete the now-redundant `apps/cath/cath-postgres/prod.yaml` `ingressHost: ""` patch (outside this repo)
- [ ] Agree whether to delete the stale postgres A records in the private DNS zones (Clarification 4)
