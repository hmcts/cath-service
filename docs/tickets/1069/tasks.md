# Tasks: #1069 — ITHC Flux overlay

## Implementation Tasks

### Prerequisites (must all be done before the overlay PR merges)

- [ ] #1067: PlatOps delete the leftover `cathsaithc` storage account in DCD-CNP-DEV
- [ ] #1067: hmcts/cath-service#2209 merged after the deploy freeze ends (2027-01-04), and the ithc Terraform apply succeeds
- [ ] Get the `cath-ithc-mi` client ID: `az identity show -g managed-identities-ithc-rg -n cath-ithc-mi --subscription DCD-CNP-QA --query clientId -o tsv`
- [ ] hmcts/cath-service#2210 merged and applied (`cath-ithc-mi` is Data Owner on `cath-managed-redis-ithc`)
- [ ] Seed the 30 secrets from `cath-perftest` into `cath-ithc` (list in `docs/tickets/1067/plan.md` section 2, including the 5 renamed `*-ithc-*` ones). Check them with `az keyvault secret list --vault-name cath-ithc --subscription DCD-CNP-QA --query "[].name"`
- [x] Before merge: confirm workload identity federation for `cath-ithc-mi` works the same way as for `cath-perftest-mi` (plan, Decision 5). Checked 2026-12-29: `cath-perftest-mi` has `cath-perftest-00-fic` and `cath-perftest-01-fic` (subject `system:serviceaccount:cath:cath`, one issuer per cluster), the same names and layout the ithc overlay renders (`cath-ithc-00-fic`, `cath-ithc-01-fic`)
- [ ] After merge: confirm `cath-ithc-00-fic` and `cath-ithc-01-fic` exist on `cath-ithc-mi` (`az identity federated-credential list -g managed-identities-ithc-rg --identity-name cath-ithc-mi --subscription DCD-CNP-QA`)
- [x] Decide on the AC: no `ithc-image-policy.yaml` (same as other environments), both clusters, `ENABLE_TEST_SUPPORT` on. Issue wording updated.

### cnp-flux-config PR (can be drafted now, stays in draft until the prerequisites are done)

- [x] Branch from master in hmcts/cnp-flux-config
- [x] Add `  - ../../../apps/cath/base/kustomize.yaml` to `clusters/ithc/base/kustomization.yaml`
- [x] Create `apps/cath/ithc/base/kustomization.yaml` from `perftest/base`, replacing `perftest` with `ithc` (slack-provider, docker-registry and the 4 patch paths)
- [x] Create `apps/cath/ithc/00/kustomization.yaml` and `apps/cath/ithc/01/kustomization.yaml` from perftest (9 cron patch paths each)
- [x] Create `apps/cath/cath-web/ithc.yaml` with `ENABLE_TEST_SUPPORT: "true"` and no other overrides
- [x] Create `apps/cath/cath-api/ithc.yaml` with `ENABLE_TEST_SUPPORT: "true"`
- [x] Create `apps/cath/identity/ithc.yaml`: resourceID `/subscriptions/7a4e3bd5-ae3a-4d0c-b441-2188fee3ff1c/resourcegroups/managed-identities-ithc-rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/cath-ithc-mi`, with the clientID as a placeholder until the apply
- [x] Create `apps/cath/serviceaccount/ithc.yaml` with `azure.workload.identity/client-id` set to the same placeholder
- [x] Copy the 18 cron schedule files: `apps/cath/<cron>/perftest/{00,01}.yaml` to `apps/cath/<cron>/ithc/{00,01}.yaml` for all 9 cron components
- [x] Build locally: `kubectl kustomize --load-restrictor LoadRestrictionsNone apps/cath/ithc/00` and `…/01`. Each must have 13 HelmReleases and Namespace `cath` (Test 1)
- [x] Diff against perftest: the only differences are identity, SA annotation and SOPS vault (Test 2)
- [x] Build cluster: `kubectl kustomize --load-restrictor LoadRestrictionsNone clusters/ithc/00` and `…/01` contain Kustomization `cath` (Test 3)
- [x] Open the PR as a draft. In the description, note the dependency order, the known `managed-redis-url` cron mount failure, and that DNS is #1083. It needs review from `@hmcts/platform-operations` (`clusters/` and the three `apps/cath/ithc/*/kustomization.yaml` files) and `@hmcts/pip-admins` (the rest of `apps/cath/`). Opened as hmcts/cnp-flux-config#49973.
- [ ] When the prerequisites are done, replace the placeholder client ID in both files with the real value and rebuild
- [ ] CI green: `static_tests` and the `schema` legs `ithc/00` and `ithc/01` (Test 4)
- [ ] Mark ready, get approvals, merge

### Post-merge verification (both `cft-ithc-00-aks` and `cft-ithc-01-aks`)

- [ ] Kustomization Ready: `kubectl -n flux-system get kustomization cath` shows `Ready=True` at the merge revision (Test 5)
- [ ] Namespace and identity: `cath` namespace exists, SA annotation carries the client ID, and FIC and UserAssignedIdentity are `Ready` (Test 6)
- [ ] HelmReleases Ready: all 13 in `kubectl -n cath get hr` show `Ready=True` (Test 7)
- [ ] Pods healthy: web, api and postgres pods are Running and Ready, with no CSI `FailedMount` events (Test 8)
- [ ] ENABLE_TEST_SUPPORT: `true` on the `cath-web` and `cath-api` deployments (Test 9)
- [ ] Health via port-forward: `/health/readiness` and `/health/liveness` return 200 on `svc/cath-web` and `svc/cath-api` (Test 10)
- [ ] Redis via MI: no Redis auth errors in web or api logs (Test 12)
- [ ] Ingress: three plain hosts listed by `kubectl -n cath get ingress`. External resolution and a 200 response only after #1083/#1117/#1118 (Test 11)
- [ ] Tell #1082 the namespace exists so the deploy workflow can be wired in. Close #1069 once all the ACs that do not depend on DNS are met.
