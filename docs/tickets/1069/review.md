# Code Review: Issue #1069

## Summary

The change is one local commit, `38fa0a9` on branch `cath-ithc-overlay`, in a clone of hmcts/cnp-flux-config (`/tmp/cnp-flux-config-1069`). It has 26 files: 25 new and 1 changed. Nothing changes in cath-service apart from the ticket docs. All paths below are relative to the cnp-flux-config repo unless they say otherwise.

What the commit adds:

- `apps/cath/ithc/{base,00,01}/kustomization.yaml`, the environment overlay
- `apps/cath/cath-web/ithc.yaml` and `apps/cath/cath-api/ithc.yaml`, which set `ENABLE_TEST_SUPPORT: "true"`
- `apps/cath/identity/ithc.yaml` and `apps/cath/serviceaccount/ithc.yaml`, which point at `cath-ithc-mi` in `managed-identities-ithc-rg`, DCD-CNP-QA. The client ID is still a placeholder.
- 18 cron schedule patches, `apps/cath/<cron>/ithc/{00,01}.yaml`
- One new line in `clusters/ithc/base/kustomization.yaml:59`, `../../../apps/cath/base/kustomize.yaml`

I compared every file with its perftest counterpart and found no config defects. Apart from the expected `perftest` → `ithc` path changes, the only differences are the identity resourceID and the placeholder client ID. Both ithc overlays build. The repo's own CI dry-run (`tests/dry-run-kustomize.sh`) passes for `ithc 00` and `ithc 01`, and the changed files pass yamllint.

The open items are not code gaps. They are prerequisites (#1067 apply, the real MI client ID) and checks that can only happen after merge (Flux Ready, namespace on the cluster, ingress health). The checklist rules require these to be raised as CRITICAL and HIGH below.

**Not applicable to this change (no UI or TypeScript):** accessibility, TypeScript type safety, performance (database or mobile), GOV.UK Design System, Welsh language.

### Verification performed

| Check | Result |
|---|---|
| `diff` of each ithc file against its perftest counterpart | 18 cron files, `cath-web/ithc.yaml` and `cath-api/ithc.yaml` are byte-identical to perftest. `ithc/{base,00,01}` differ only in `perftest`→`ithc` path segments. `identity/ithc.yaml` differs only in the RG/MI name in `resourceID` and in `clientID`. `serviceaccount/ithc.yaml` differs only in the client-id annotation. |
| `git show HEAD \| grep -i 'perftest\|demo\|aat'` | No leftover environment strings |
| `kubectl kustomize --load-restrictor LoadRestrictionsNone apps/cath/ithc/00` and `/01` | Both exit 0, 660 lines each: 13 HelmRelease, Namespace, 2 ServiceAccount, 2 Role, 2 RoleBinding, 2 Secret (SOPS), Provider, Alert, AzureIdentity, AzureIdentityBinding, ResourceGroup, UserAssignedIdentity, FederatedIdentityCredential. The kind counts match `perftest/00`. |
| Build diff `perftest/00` against `ithc/00` | Only the SA client-id, the AzureIdentity clientID/resourceID, and the SOPS ciphertext and metadata on `dockerhub-creds` and `slack-token` (`vault_url` changes from `dcdcftappstestkv` to `dcdcftappsithckv`) |
| Build diff `ithc/00` against `ithc/01` | Only the 9 cron `schedule` values |
| `kubectl kustomize … clusters/ithc/00` and `/01` | Both exit 0 and emit Flux `Kustomization` `cath` |
| `tests/dry-run-kustomize.sh ithc 00` / `ithc 01` (flux, kustomize, yq, kubeconform from `/tmp/flux-tools/bin`) | Both exit 0. `894 resources … Valid: 894, Invalid: 0, Errors: 0` on each |
| Rendered output after Flux substitution (`/tmp/ithc/{00,01}/`) | `Kustomization-cath`: `path: ./apps/cath/ithc/00` (and `/01`). cath-web/cath-api: `global.environment: ithc`, `CLUSTER_NAME: cft-ithc-0X-aks`, `ENABLE_TEST_SUPPORT: "true"`. FIC `cath-ithc-00-fic` issuer `…/cc24080e-…/` and `cath-ithc-01-fic` issuer `…/04b594f3-…/`, both matching `apps/flux-system/ithc/{00,01}/kustomize.yaml`. Owner `cath-ithc-mi`, subject `system:serviceaccount:cath:cath`. |
| `yamllint -c .yamllint.yaml` on the 26 changed files | Pass |

### Cluster-level dependencies checked

- **Substitution:** `apps/flux-system/ithc/00/kustomize.yaml` and `/01` set `ENVIRONMENT: "ithc"`, `WI_ENVIRONMENT: "ithc"`, `KEYVAULT_ENVIRONMENT: "ithc"`, `CLUSTER` and `ISSUER_URL`. They have the same shape as perftest. `apps/base/kustomize.yaml` turns these into `global.environment`, `WI_CLUSTER` and `CLUSTER_NAME`. Nothing is missing.
- **ASO:** `clusters/ithc/base/kustomization.yaml:52` includes `azureserviceoperator-system`. `apps/azureserviceoperator-system/ithc/base/aso-controller-settings.yaml:6` decodes to subscription `7a4e3bd5-ae3a-4d0c-b441-2188fee3ff1c` (DCD-CNP-QA), which is where `cath-ithc-mi` lives. FIC creation therefore targets the right subscription. The plan's Error Handling table says ASO runs in DCD-CFTAPPS-ITHC, and that is wrong (see Suggestions).
- **Namespace:** created by the overlay through `apps/base/namespace.yaml:4` (`name: ${NAMESPACE}`, which becomes `cath`). No cluster-level entry is needed.
- **Things perftest clusters have and ithc does not:** `perftest-java-defaults-patch.yaml` (Java only, and cath is Node) and Dynatrace. Neither matters for cath.
- **Other teams' ithc identities:** all 19 other `apps/*/identity/ithc.yaml` resourceIDs use `7a4e3bd5-…` and `managed-identities-ithc-rg`. That is consistent with this commit.
- **Shared `apps/cath/base/kustomize.yaml`:** builds `./apps/cath/${ENVIRONMENT}/${CLUSTER}` and needs nothing else per environment. `apps/cath/automation` needs no ithc entry, because there is no per-environment image policy (plan Decision 1).

### What the placeholder client ID does if merged

`00000000-0000-0000-0000-000000000000` is the only placeholder. It appears exactly twice in the source (`apps/cath/identity/ithc.yaml:8` and `apps/cath/serviceaccount/ithc.yaml:8`) and twice in the rendered output. Nothing in CI catches it: kubeconform accepts any string, and the dry-run passes.

If merged as it is, it **fails closed but noisily**:
- The SA carries a client ID that maps to no Entra principal, so workload-identity token exchange fails, and so does the aad-pod-identity AzureIdentity.
- The Key Vault CSI mount fails, and web, api and postgres pods stay in `ContainerCreating`.
- Helm times out, retries 3 times (`apps/base/kustomize.yaml` remediation), then uninstalls, and the HelmReleases end `Ready=False`. Expect alert noise in `cath-builds`.
- No other identity is used and no secret is exposed.
- The Flux `cath` Kustomization itself still reports Ready, because it applies objects without health-checking HelmReleases. A green Kustomization therefore does not prove the deploy worked.
- The ASO `FederatedIdentityCredential` does not depend on the client ID. If `cath-ithc-mi` already exists, the FICs are created correctly even with the placeholder.

## 🚨 CRITICAL Issues

Each of these comes from an unmet acceptance criterion. **None is a code defect.** Config in this PR cannot close them.

1. **AC "#1067 closed and ITHC infrastructure applied in DCD-CNP-QA" has no evidence.**
   - **Type:** prerequisite, outside this repo.
   - **Impact:** `cath-ithc-mi` and the `cath-ithc` vault do not exist yet. Merging now would land the overlay on both clusters with nothing to authenticate against.
   - **Action:** finish #1067 (PlatOps delete `cathsaithc`, hmcts/cath-service#2209 applied after the freeze ends on 2027-01-04), then #2210, then seed the 30 secrets. Keep the flux PR in draft until all are done.

2. **AC "Flux reconciles without error and all 13 HelmReleases report `Ready` on both `cft-ithc-00` and `cft-ithc-01`" has no evidence.**
   - **Type:** post-merge verification.
   - **Evidence so far:** a clean local and CI-equivalent build (`tests/dry-run-kustomize.sh` passes on both clusters). That shows Flux can build the overlay. It does not show the releases are Ready.
   - **Action:** after merge, run `kubectl -n cath get hr` on both clusters. Do not treat a Ready `cath` Kustomization as proof (see the placeholder section above).

3. **AC "Web and API ingress resolve and return a healthy response" has no evidence.**
   - **Type:** post-merge verification. Name resolution also depends on #1083/#1117/#1118 (DNS).
   - **Action:** check health through port-forward first. Check the external hosts once DNS lands.

## ⚠️ HIGH PRIORITY Issues

1. **AC "Per-environment patches added" is partial: the identity patches still carry a placeholder client ID.** `apps/cath/identity/ithc.yaml:8` and `apps/cath/serviceaccount/ithc.yaml:8` are `00000000-0000-0000-0000-000000000000`.
   - **Type:** prerequisite-dependent value, not a code defect. The real value does not exist until the #1067 apply creates `cath-ithc-mi`. The commit message says plainly that the PR must not merge with the placeholder.
   - **Impact if merged:** fails closed (see the placeholder section). Every pod fails its Key Vault mount and Helm uninstalls the releases.
   - **Action:** once the apply is done, run `az identity show -g managed-identities-ithc-rg -n cath-ithc-mi --subscription DCD-CNP-QA --query clientId -o tsv` and put the value in both files. Then grep the repo to confirm no `00000000-0000-0000-0000-000000000000` is left under `apps/cath`, and rebuild.

2. **AC "The `cath` namespace exists in the target cluster" is partial.**
   - **Done in config:** the overlay renders `Namespace cath` (`apps/cath/ithc/base/kustomization.yaml:5` → `apps/cath/base` → `apps/base/namespace.yaml:4`). The dry-run output contains `Namespace-cath.yml` for both clusters.
   - **Type:** post-merge step. The namespace exists on the clusters only after merge and reconcile.
   - **Action:** run `kubectl get ns cath` on `cft-ithc-00-aks` and `cft-ithc-01-aks` after merge.

## 💡 SUGGESTIONS

1. **Correct the CODEOWNERS note in the plan and the PR description.** `CODEOWNERS:205-206` (`apps/**/kustomization.yaml` and `apps/**/kustomize.yaml` → `@hmcts/platform-operations`) come after `CODEOWNERS:143` (`apps/cath/ @hmcts/pip-admins`), and in CODEOWNERS the last matching line wins. So:
   - the three `apps/cath/ithc/*/kustomization.yaml` files need **platform-operations**, not pip-admins
   - `clusters/ithc/base/kustomization.yaml` also needs platform-operations (`CODEOWNERS:9`)
   - the other 22 files need pip-admins

   The outcome is the same (both teams must approve), but the plan's wording is inaccurate.
2. **Correct the plan's ASO subscription.** The plan's Error Handling table says the ithc FIC is created "in the ithc cluster's ASO subscription (DCD-CFTAPPS-ITHC)". ithc's `aso-controller-settings.yaml:6` targets DCD-CNP-QA (`7a4e3bd5-…`), the same as perftest. So the FIC is created on `cath-ithc-mi` in QA, which is what you want. Fix the doc so nobody chases a cross-subscription problem that does not exist.
3. **Make the placeholder harder to merge by accident.** CI cannot catch it. Options:
   - open the PR as a draft
   - add a "Replace placeholder client ID in identity/ithc.yaml and serviceaccount/ithc.yaml" checkbox to the PR description
   - add a `do-not-merge` label

   tasks.md already says to keep it in draft. Make sure that actually happens when the PR is opened.
4. **Post-merge verification should look at HelmReleases, not the Kustomization.** The `cath` Kustomization does not wait on HelmRelease health. Add an explicit `kubectl -n cath get hr` and `kubectl -n cath get events --field-selector reason=FailedMount` to the PR description, as tasks.md Tests 7 and 8 already plan.
5. **Record in the PR description that ithc's `ACTIVE_CRON_CLUSTER` is on 01** (`apps/flux-system/ithc/01/kustomize.yaml`), while perftest and demo have it on 00. On ithc 00, `global.activeCronCluster` is dropped from the rendered HelmRelease, as it is on perftest 01. The plan says this has no effect because the cron charts set `disableActiveClusterCheck`. A one-line note saves a reviewer from asking.

## ✅ Positive Feedback

- The overlay is a faithful copy of perftest. Every difference from perftest is intended, and the build diffs confirm it.
- The correct values are used throughout: subscription `7a4e3bd5-ae3a-4d0c-b441-2188fee3ff1c` (DCD-CNP-QA), resource group `managed-identities-ithc-rg`, identity `cath-ithc-mi`. They match every other team's ithc identity in the repo.
- No `CRIME_IDAM_BASE_URL` was copied from aat. No per-environment image policy was added, per Decision 1. No stray `cath-postgres` patch was added.
- All 18 cron files are present and referenced: 9 in `apps/cath/ithc/00/kustomization.yaml:8-16` and 9 in `apps/cath/ithc/01/kustomization.yaml:8-16`. The schedules alternate between clusters correctly.
- No new secrets were added. The only Secrets in the output are the existing SOPS-encrypted `dockerhub-creds` and `slack-token` from `apps/base/{docker-registry,slack-provider}/ithc`, encrypted against `dcdcftappsithckv`. Nothing unencrypted was introduced.
- The commit message explains the placeholder and says plainly not to merge it.
- The new cluster line sits in the same place as in perftest, and the cluster builds still pass.

**Recorded, not flagged:** `ENABLE_TEST_SUPPORT: "true"` on an ITHC (pen-test) environment was an explicit user decision (plan Decision 3). Pen testers will see the test-support endpoints. The ITHC scope owner may want to know that.

## Test Coverage Assessment

No changed workspaces, so coverage is not applicable. No `libs/*` or `apps/*` workspace in cath-service changed, and `yarn test:coverage` was not run.

Config verification stood in for tests:
- `kubectl kustomize` builds of `apps/cath/ithc/00`, `/01`, `clusters/ithc/00` and `/01`
- the repo's CI script `tests/dry-run-kustomize.sh ithc 00|01` (kubeconform: 894/894 valid on each)
- yamllint on the changed files

The cnp-flux-config CI (`static_tests`, `schema` legs) has not run, because the branch is not pushed.

## Acceptance Criteria Verification

- [ ] #1067 closed and ITHC infrastructure applied in DCD-CNP-QA. No evidence: this is a prerequisite outside this repo.
- [x] `apps/cath/ithc/` overlay created with `base/`, `00/` and `01/` kustomizations. See `apps/cath/ithc/base/kustomization.yaml:1`, `apps/cath/ithc/00/kustomization.yaml:5`, `apps/cath/ithc/01/kustomization.yaml:5`.
- [x] `clusters/ithc/base/kustomization.yaml` includes `../../../apps/cath/base/kustomize.yaml`, as demo, perftest and aat do. See `clusters/ithc/base/kustomization.yaml:59`.
- [x] `base/kustomization.yaml` references all 13 shared HelmReleases (`cath-web`, `cath-api`, `cath-crons`, `cath-postgres` and the nine cron components), the nonprod RBAC roles, and ITHC's `slack-provider` and `docker-registry` bases. See `apps/cath/ithc/base/kustomization.yaml:8-20` (13 HelmReleases), `:6-7` (RBAC) and `:21-22` (slack-provider and docker-registry ithc).
- [~] Per-environment patches added: `cath-web/ithc.yaml`, `cath-api/ithc.yaml`, `identity/ithc.yaml`, `serviceaccount/ithc.yaml`. All four exist and are wired in at `apps/cath/ithc/base/kustomization.yaml:24-27`. However, `apps/cath/identity/ithc.yaml:8` and `apps/cath/serviceaccount/ithc.yaml:8` still have the placeholder client ID. That depends on a prerequisite; it is not a code gap.
- [x] Cron schedules added for both clusters: `apps/cath/<cron>/ithc/00.yaml` and `01.yaml` for each of the nine cron components (18 files). See `apps/cath/ithc/00/kustomization.yaml:8-16` and `apps/cath/ithc/01/kustomization.yaml:8-16`. All 18 files exist and are byte-identical to perftest.
- [x] `ENABLE_TEST_SUPPORT` is `true` for ITHC. See `apps/cath/cath-web/ithc.yaml:10` and `apps/cath/cath-api/ithc.yaml:10`.
- [~] The `cath` namespace exists in the target cluster. It is rendered through `apps/cath/ithc/base/kustomization.yaml:5` → `apps/base/namespace.yaml:4`. It exists on the clusters only after merge and reconcile (post-merge step).
- [ ] Flux reconciles without error and all 13 HelmReleases report `Ready` on both `cft-ithc-00` and `cft-ithc-01`. No evidence: post-merge. A local dry-run passing does not prove the releases are Ready.
- [ ] Web and API ingress resolve and return a healthy response. No evidence: post-merge and DNS-dependent (#1083).

## Next Steps

- [ ] Complete #1067 (cathsaithc deletion, #2209 apply after 2027-01-04), #2210 (Redis Data Owner) and the 30-secret seed into `cath-ithc`
- [ ] Replace the placeholder client ID in `apps/cath/identity/ithc.yaml:8` and `apps/cath/serviceaccount/ithc.yaml:8` with the real `cath-ithc-mi` client ID, then rebuild both overlays
- [ ] Push the branch and open the PR **as a draft**. Name both CODEOWNERS teams correctly (Suggestion 1). Note the dependency order, the known `managed-redis-url` cron Job mount failure, the `ENABLE_TEST_SUPPORT` decision and DNS (#1083).
- [ ] Get cnp-flux-config CI green (`static_tests`, `schema` ithc/00 and ithc/01)
- [ ] Fix the ASO subscription statement in `plan.md` (Suggestion 2)
- [ ] Post-merge on both clusters: `kubectl get ns cath`, `kubectl -n cath get hr` (13 Ready), FIC/UAI Ready, no `FailedMount` events, health via port-forward, then ingress once DNS exists
- [ ] Re-run this review once the post-merge evidence exists

## Overall Assessment

**NEEDS CHANGES**

The config itself is correct and ready for review. I found no genuine config defects. Every file matches perftest apart from the intended ithc values, and both clusters pass the repo's own dry-run and kubeconform checks.

The assessment is NEEDS CHANGES for two reasons:
- Three acceptance criteria are unmet. They are a prerequisite (#1067) and post-merge checks (HelmReleases Ready, ingress healthy).
- Two are partial: the placeholder client ID, which depends on the prerequisite, and the namespace existing on the cluster, which is post-merge.

The one thing that must change in this diff before merge is the placeholder client ID, and it can only be filled in after the #1067 apply.
