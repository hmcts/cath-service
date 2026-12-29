# Plan: #1069 — ITHC: set up the ITHC environment in Flux

## 1. Technical Approach

The change is one PR to **hmcts/cnp-flux-config**. Nothing changes in cath-service.

The ticket was written before demo and perftest were finished, and parts of it are now out of date. The plan follows the repo as it is on master (shallow clone at `/tmp/cnp-flux-config`, HEAD `b6b50c1`), not the ticket's description:

- There are **13 HelmReleases** per environment, not four: `cath-web`, `cath-api`, `cath-crons`, `cath-postgres`, plus nine cron releases (`cath-clear-audit-cron`, `cath-expired-artefacts-cron`, `cath-crons-display-from-subscriptions`, `cath-crons-scheduled-list-type-subscriptions`, `cath-no-match-artefacts-cron`, `cath-refresh-views-cron`, `cath-crons-purge-user-archive`, `cath-inactive-verification-cron`, `cath-media-reporting-cron`).
- The nine cron releases each have per-environment, per-cluster schedule patches (`<cron>/<env>/00.yaml` and `01.yaml`). The `00` and `01` files run on alternating days, so each cron fires about once a day across the two clusters.
- **No environment has a per-environment image policy.** demo, perftest and aat all use the single `image-policy.yaml` per component, which gets its `^prod-[a-f0-9]+-(?P<ts>[0-9]+)` filter from `apps/flux-system/automation/prod-image-policy.yaml`. The ticket's `ithc-image-policy.yaml` AC has been dropped (Decision 1).
- `global.environment` is **not** set by the overlay. `apps/base/kustomize.yaml` patches every HelmRelease with `global.environment: ${KEYVAULT_ENVIRONMENT}`, and `apps/flux-system/ithc/{00,01}/kustomize.yaml` already sets `KEYVAULT_ENVIRONMENT: "ithc"`. The ithc hostnames, `BASE_URL` and the `cath-ithc` vault mount all follow from that.
- The `cath` namespace is created by the overlay itself. `apps/cath/base` pulls in `apps/base/namespace.yaml` (`name: ${NAMESPACE}`, substituted to `cath` by `apps/cath/base/kustomize.yaml`). There is no separate namespace step.
- ithc is not wired into the cluster yet. `clusters/{aat,demo,perftest,prod,preview}/base/kustomization.yaml` each list `../../../apps/cath/base/kustomize.yaml`, but `clusters/ithc/base/kustomization.yaml` does not. That one line is what makes Flux on the ithc clusters build `./apps/cath/${ENVIRONMENT}/${CLUSTER}`. The same Flux Kustomization (`apps/cath/base/kustomize.yaml`) is used everywhere, so no ithc-specific Kustomization object is needed.

The overlay copies **perftest** almost exactly. perftest is the closest match: it also lives in DCD-CNP-QA, also has `ENABLE_TEST_SUPPORT: "true"`, and has no Crime IDAM override. demo is the same apart from `ENABLE_TEST_SUPPORT: "false"` and a chart `interval: 2m` on cath-web. aat adds `CRIME_IDAM_BASE_URL`, which ithc must not copy.

### Clusters

Both ithc clusters exist and run Flux. `clusters/ithc/00` and `clusters/ithc/01` are present, with OIDC issuers in `apps/flux-system/ithc/{00,01}/kustomize.yaml` and traefik IPs `10.11.207.250` (00) and `10.11.223.250` (01). demo and perftest put cath on **both** clusters through Flux, and the change to `clusters/ithc/base` applies to both anyway. **Recommendation: overlay both `00` and `01`, as demo and perftest do.**

The GitHub deploy (`job.helm-deploy.yml`) targets one cluster, `cft-ithc-${cluster-suffix}` with a default of `00`, and must keep to one ("or two traefiks claim the same host"). That is separate from Flux. Note that ithc's `ACTIVE_CRON_CLUSTER: "true"` is on **01**, while demo and perftest have it on 00. It has no effect on cath: the crons chart sets `disableActiveClusterCheck: true`, and the 00/01 schedule split handles it.

### How the image tag is set

There are two deploys into the `cath` namespace, and they set images differently:

1. **Flux (this ticket)** owns the plain-named releases `cath-web`, `cath-api`, `cath-postgres`, `cath-crons` and the nine crons, and the plain hosts `cath-web.ithc…`, `cath-api.ithc…` and `cath.ithc…`. Their image comes from the shared base files (for example `cath-web/cath-web.yaml`: `image: …/cath-web:prod-a7a8356-20261216142620 # {"$imagepolicy": "flux-system:cath-web"}`). Flux image automation, which runs only on `ptl-intsvc` (`apps/flux-system/ptl-intsvc/base` includes `../../automation` and `image-update-automation.yaml`), rewrites those markers in git on master to the newest `prod-<sha>-<ts>` tag. Because the base file is shared, **ithc runs the same `prod-*` image as aat, demo, perftest and prod**. The overlay does not pin anything per environment.
2. **GitHub Actions (#1082)** deploys the umbrella chart as release `cath-service-ithc` (`change-id: ithc`) into namespace `cath` on `cft-ithc-00`. It uses the promoted `aat-<short-sha>` tag (`job.resolve-promoted-images.yml`) and release-scoped hosts (`cath-cath-service-ithc-web.ithc.platform.hmcts.net`). It also helm-installs into `cath`, so it needs the namespace this overlay creates.

### Dependency order (from #1067)

#1067 apply (PR hmcts/cath-service#2209, after PlatOps deletes `cathsaithc` and the freeze ends on 2027-01-04) → hmcts/cath-service#2210 (Redis Data Owner for `cath-ithc-mi`) → seed the 30 secrets into `cath-ithc` → **this overlay merges** → Flux reconciles → #1082 wires the deploy workflow.

The overlay PR can be drafted and reviewed now. It must not merge until the steps before it are done: the identity client ID only exists after the apply, and a missing secret stops pods starting.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No database, API, page, Welsh, TypeScript or E2E changes. No cath-service changes.

### Files in hmcts/cnp-flux-config (25 new, 1 modified)

**Modified (1)**

| File | Change | Modelled on |
|---|---|---|
| `clusters/ithc/base/kustomization.yaml` | Add `  - ../../../apps/cath/base/kustomize.yaml` to `resources` (between `pcs` and `enforcement`, the same position as in perftest and demo). CODEOWNERS uses the last matching line, so `clusters/` and the three `apps/cath/ithc/*/kustomization.yaml` files need `@hmcts/platform-operations` (CODEOWNERS:205), and the other `apps/cath/` files need `@hmcts/pip-admins`. Both teams must approve. | `clusters/perftest/base/kustomization.yaml:58` |

**Environment overlay (3 new)**

| File | Content | Copied from |
|---|---|---|
| `apps/cath/ithc/base/kustomization.yaml` | Identical to perftest, with `perftest` replaced by `ithc` in six places: `../../../base/slack-provider/ithc`, `../../../base/docker-registry/ithc`, and patches `identity/ithc.yaml`, `serviceaccount/ithc.yaml`, `cath-web/ithc.yaml`, `cath-api/ithc.yaml`. Keeps `../../base`, `rbac/nonprod-role.yaml`, `rbac/db-query-job-role.yaml` and all 13 HelmRelease resources. Both `apps/base/slack-provider/ithc` and `apps/base/docker-registry/ithc` already exist. | `apps/cath/perftest/base/kustomization.yaml` |
| `apps/cath/ithc/00/kustomization.yaml` | `resources: [../base]` plus the nine `../../<cron>/ithc/00.yaml` patches | `apps/cath/perftest/00/kustomization.yaml` |
| `apps/cath/ithc/01/kustomization.yaml` | The same, with `/ithc/01.yaml` | `apps/cath/perftest/01/kustomization.yaml` |

**Per-environment patches (4 new)**

| File | Key values | Copied from |
|---|---|---|
| `apps/cath/cath-web/ithc.yaml` | HelmRelease `cath-web`, `values.nodejs.environment.ENABLE_TEST_SUPPORT: "true"`. Nothing else. No `CRIME_IDAM_BASE_URL` (that is aat only). No host overrides (the chart templates them from `global.environment`). | `cath-web/perftest.yaml` |
| `apps/cath/cath-api/ithc.yaml` | HelmRelease `cath-api`, `ENABLE_TEST_SUPPORT: "true"` | `cath-api/perftest.yaml` |
| `apps/cath/identity/ithc.yaml` | AzureIdentity `cath`. `resourceID: "/subscriptions/7a4e3bd5-ae3a-4d0c-b441-2188fee3ff1c/resourcegroups/managed-identities-ithc-rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/cath-ithc-mi"`. `clientID: "<cath-ithc-mi client ID>"`. Subscription and RG match perftest (also QA) and other teams' ithc identities (`apps/ccd/identity/ithc.yaml` and others). | `identity/perftest.yaml` |
| `apps/cath/serviceaccount/ithc.yaml` | ServiceAccount `${NAMESPACE}`, annotation `azure.workload.identity/client-id: "<cath-ithc-mi client ID>"`, `automountServiceAccountToken: false` | `serviceaccount/perftest.yaml` |

The client ID does not exist until the #1067 apply creates `cath-ithc-mi`. To get it:

```bash
az identity show -g managed-identities-ithc-rg -n cath-ithc-mi --subscription DCD-CNP-QA --query clientId -o tsv
```

The same value goes in both `identity/ithc.yaml` and `serviceaccount/ithc.yaml`. Draft the PR with an obvious placeholder (for example `REPLACE-AFTER-1067-APPLY`), keep it in draft, and do not merge it with the placeholder still there.

**Cron schedules (18 new)**

Each file is a byte-for-byte copy of the perftest file. demo, perftest and aat are identical, so these are proven values. Only `00` and `01` differ.

| Component | `ithc/00.yaml` schedule | `ithc/01.yaml` schedule |
|---|---|---|
| `cath-clear-audit-cron` | `0 1 1-31/2 * *` | `0 1 2-30/2 * *` |
| `cath-expired-artefacts-cron` | `0 1 1-31/2 * *` | `0 1 2-30/2 * *` |
| `cath-crons-display-from-subscriptions` | `0 1 1-31/2 * *` | `0 1 2-30/2 * *` |
| `cath-crons-scheduled-list-type-subscriptions` | `30 10 1-31/2 * *` | `30 10 2-30/2 * *` |
| `cath-no-match-artefacts-cron` | `0 8 * * 0,2,4,6` | `0 8 * * 1,3,5` |
| `cath-refresh-views-cron` | `0 8 * * 0,2,4,6` | `0 8 * * 1,3,5` |
| `cath-crons-purge-user-archive` | `0 2 1-31/2 * *` | `0 2 2-30/2 * *` |
| `cath-inactive-verification-cron` | `1 8 1-31/2 * *` | `1 8 2-30/2 * *` |
| `cath-media-reporting-cron` | `0 0 * JAN,MAR,MAY,JUL,SEP,NOV MON` | `0 0 * FEB,APR,JUN,AUG,OCT,DEC MON` |

Path pattern: `apps/cath/<component>/ithc/00.yaml` and `apps/cath/<component>/ithc/01.yaml`, copied from `apps/cath/<component>/perftest/{00,01}.yaml`.

### Deliberately not added

- **`ithc-image-policy.yaml`**: demo and perftest have none (see section 1). Adding one would also need a second image marker in an ithc patch and an entry in `apps/cath/automation/kustomization.yaml`. That is only worth doing if ithc has to be pinned to a different image from the other environments, and nobody has asked for that.
- **`cath-postgres/ithc.yaml`**: perftest and demo have none. Only prod clears the Prisma Studio ingress.
- **`cath-crons` patch**: no environment patches it.
- **Crime / Common Platform identity**: no Flux file references `cath-cp-<env>-mi` or Crime federation. That identity is Terraform-only (`infrastructure/tf-crime-connection-mi.tf`) and gated by `crime_federation_enabled = false` for ithc. Nothing to leave out of Flux.
- **`apps/cath/base/kustomize.yaml` and `apps/cath/automation/`**: shared and environment-agnostic, so they are unchanged.

### Local build check (done while planning)

`kubectl kustomize` (v1.32.2 / Kustomize v5.5.0) needs `--load-restrictor LoadRestrictionsNone`, because the overlays reference sibling files. Flux builds with that setting too.

- `kubectl kustomize --load-restrictor LoadRestrictionsNone /tmp/cnp-flux-config/apps/cath/perftest/00` builds cleanly. It produces 13 HelmRelease, Namespace `cath`, 2 ServiceAccount, 2 Role, 2 RoleBinding, 2 Secret (`dockerhub-creds`, `slack-token`, both SOPS), Provider, Alert, AzureIdentity, AzureIdentityBinding, and the ASO `ResourceGroup`, `UserAssignedIdentity` and `FederatedIdentityCredential`.
- The overlay above was built in a scratch copy (`/tmp/flux-ithc-sim`, not the clone). `ithc/00` and `ithc/01` both build with 13 HelmReleases. Diffed against perftest/00, the only changes are the identity resourceID and clientID, the SA annotation, and the SOPS key vault (`dcdcftappsithckv` instead of `dcdcftappstestkv`) on the slack and docker secrets.
- `clusters/ithc/00` with the extra line also builds, and emits the `cath` Flux Kustomization.

## 3. Error Handling & Edge Cases

| Case | What happens | Mitigation |
|---|---|---|
| **MI client ID missing or placeholder merged** | Workload identity and aad-pod-identity cannot get tokens, the CSI key vault mount fails, and every pod sits in `ContainerCreating`. Helm waits, times out, retries 3 times, then uninstalls (`upgrade.remediation.strategy: uninstall`), and the HelmRelease ends `Ready=False`. | Keep the PR in draft until the ID is filled from `az identity show …`. A reviewer checks that both files carry the same GUID. |
| **Secret missing from `cath-ithc`** | The CSI mount fails for any pod that lists it, and you see the same `ContainerCreating`, timeout and remediation cycle. Web mounts 29 secrets and api a similar set. One missing secret blocks the pod. | Seed all 30 secrets (#1067 plan, section 2) **before** merging. Check with `az keyvault secret list --vault-name cath-ithc --subscription DCD-CNP-QA --query "[].name"` against that list. If Flux has already exhausted its retries, recover after seeding with `flux reconcile helmrelease <name> -n cath --force` (or suspend and resume). |
| **Crons mount `managed-redis-url`** | No vault has this secret (known, out of scope). The 13 HelmReleases still go `Ready`, because the chart only creates CronJob objects and Helm does not wait on Jobs. The cron **Job pods** fail their CSI mount when they fire, as in demo and perftest today. | No action for this ticket. Do not read a failed cron Job as an overlay fault. Record it in the PR description. |
| **Redis access (#2210 not merged)** | Pods start (the vault mount is fine), but web and api cannot authenticate to `cath-managed-redis-ithc`, because access keys are off and `REDIS_MI: 'true'`. Readiness or session handling fails. | Merge only after #2210 is applied. Verify with `az role assignment list` on the Redis resource for the MI's principal. |
| **Workload identity federation not in place** | `FederatedIdentityCredential` `cath-ithc-0X-fic` is created by ASO, whose ithc controller targets DCD-CNP-QA (`apps/azureserviceoperator-system/ithc/base/aso-controller-settings.yaml:6`), the subscription `cath-ithc-mi` lives in. If federation for `cath-ithc-mi` (QA) and the cluster issuers does not work, the SA token exchange fails and so does the CSI mount. | perftest has the same layout, and its `cath-perftest-00-fic` / `-01-fic` exist (checked 2026-12-29, Decision 5). After merging, check `kubectl -n cath get federatedidentitycredential` and the `Ready` condition. |
| **Wrong cluster** | ithc 00 and 01 both run Flux, and `clusters/ithc/base` feeds both, so the overlay lands on both. The GitHub deploy must target only one (default `00`). | Keep Flux on both, as in demo and perftest. When #1082 is wired, make sure it keeps `cluster-suffix` at one value. |
| **Image policy matches no tags** | Not applicable. The shared `cath-*` ImagePolicies already resolve `prod-*` tags (the base files carry `prod-a7a8356-…`). ithc only consumes the image already written into git. | A per-environment policy would bring this risk in, which is another reason to leave it out. |
| **Namespace missing** | Created by the overlay (`apps/base/namespace.yaml`). Until this merges, a #1082 helm deploy to `cath` on `cft-ithc-00` fails with `namespaces "cath" not found`. | Merge this before #1082 runs. Check with `kubectl get ns cath` on both clusters. |
| **Cron components** | Nine extra HelmReleases the ticket does not list. If the `ithc/00` or `ithc/01` patch files are missing, the kustomize build fails and **nothing** in `cath` reconciles. | Copy all 18 files. The local `kubectl kustomize` build catches any that are missing. |
| **Prune** | `apps/base/kustomize.yaml` sets `prune: true`. Removing the cluster line later deletes the namespace and everything in it, including the #1082 release. | Not a concern for this PR. Mention it in the PR description. |
| **Sign-in does not work** | Copied SSO and B2C values are registered against perftest. `B2C_CUSTOM_DOMAIN` templates to `sign-in.pip-frontend.ithc.platform.hmcts.net`. | Out of scope (#551, #553, #554). Health endpoints do not depend on sign-in. |

## 4. Acceptance Criteria Mapping

| AC | How it is met | Verification | Depends on |
|---|---|---|---|
| #1067 closed and ITHC infrastructure applied in DCD-CNP-QA | Not delivered here. It is a prerequisite. | #2209 merged and the apply succeeded. `az keyvault show -n cath-ithc --subscription DCD-CNP-QA` and `az identity show … cath-ithc-mi` both return. | **#1067** |
| `apps/cath/ithc/` overlay created with `base/`, `00/` and `01/` kustomizations | Three files from perftest (section 2) | The local `kubectl kustomize --load-restrictor LoadRestrictionsNone apps/cath/ithc/{00,01}` builds. The flux-config CI `schema` job for `ithc-00` and `ithc-01` (`tests/dry-run-kustomize.sh`) passes. | none |
| `base/kustomization.yaml` references the shared HelmReleases, the nonprod RBAC roles, and ITHC's `slack-provider` and `docker-registry` | References all **13** HelmReleases (the ticket's four is out of date), `rbac/nonprod-role.yaml`, `rbac/db-query-job-role.yaml`, `base/slack-provider/ithc`, `base/docker-registry/ithc` | Review the file. The build output contains Role `nonprod-team-permissions` and Secrets `slack-token` and `dockerhub-creds` with SOPS vault `dcdcftappsithckv`. | none |
| Per-environment patches: `cath-web/ithc.yaml`, `cath-api/ithc.yaml`, `identity/ithc.yaml`, `serviceaccount/ithc.yaml` | Four files, plus the 18 cron schedule patches the ticket did not know about | Review. The build diff against perftest shows only the identity and environment changes. | Identity values: **#1067 apply** |
| `ENABLE_TEST_SUPPORT` is `true` for ITHC | `"true"` in `cath-web/ithc.yaml` and `cath-api/ithc.yaml` | `kubectl -n cath get deploy cath-web -o jsonpath='{..env[?(@.name=="ENABLE_TEST_SUPPORT")].value}'` returns `true` (same for `cath-api`) | Merge |
| Per-environment image policy (`ithc-image-policy.yaml`) | **Dropped (Decision 1).** demo and perftest have none, and the shared `prod-*` policy plus image automation already sets the tag. | `kubectl -n cath get hr cath-web -o jsonpath='{.spec.values.nodejs.image}'` shows the current `prod-*` tag from `cath-web/cath-web.yaml` | Decision |
| The `cath` namespace exists in the target cluster | Created by the overlay through `apps/base/namespace.yaml` | `kubectl get ns cath` on `cft-ithc-00-aks` and `cft-ithc-01-aks` | Merge + reconcile |
| Flux reconciles without error and all HelmReleases report `Ready` | Cluster line plus overlay | `kubectl -n flux-system get kustomization cath` is `Ready=True`. `kubectl -n cath get hr` shows all 13 `Ready=True`. | **#1067**, **#2210**, **secrets seeded** |
| Web and API ingress resolve and return a healthy response | Ingress hosts come from chart values with `global.environment=ithc` | **Until DNS lands**, check in-cluster or by port-forward: `/health/readiness` and `/health/liveness` return 200 on both. `kubectl -n cath get ingress` lists `cath-web.ithc.platform.hmcts.net`, `cath.ithc.platform.hmcts.net` and `cath-api.ithc.platform.hmcts.net`. Name resolution itself needs **#1083 / #1117 / #1118**. | **DNS**, **#2210** |

## 5. Test Scenarios

Each scenario matches a task in `tasks.md`.

1. **Local build of each ithc overlay**: run `kubectl kustomize --load-restrictor LoadRestrictionsNone apps/cath/ithc/00` and the same for `01` in the PR branch. Each must output 13 HelmReleases and Namespace `cath`, with `cath-ithc-mi` in the AzureIdentity resourceID. (Task: PR, "Build locally".)
2. **Diff against perftest**: diff the ithc build output against the perftest build. The only differences should be the identity resourceID and clientID, the SA annotation, and the SOPS vault on the two secrets. (Task: PR, "Diff against perftest".)
3. **Cluster build**: run `kubectl kustomize --load-restrictor LoadRestrictionsNone clusters/ithc/00` (and `01`). The output contains `kind: Kustomization`, `name: cath`. (Task: PR, "Build cluster".)
4. **flux-config CI**: the `static_tests` job and the `schema` legs `ithc/00` and `ithc/01` pass on the PR. (Task: PR, "CI green".)
5. **Flux Kustomization ready**: after merge, on each ithc cluster, `kubectl -n flux-system get kustomization cath` shows `Ready=True` with the merge commit as the applied revision. (Task: Post-merge, "Kustomization Ready".)
6. **Namespace, identity and FIC**: `kubectl get ns cath`. `kubectl -n cath get sa cath -o jsonpath='{.metadata.annotations}'` shows the client ID. `kubectl -n cath get federatedidentitycredential,userassignedidentity` shows `Ready`. (Task: Post-merge, "Namespace and identity".)
7. **HelmReleases ready**: `kubectl -n cath get hr` shows all 13 `Ready=True`. For any that are not, use `kubectl -n cath describe hr <name>`. (Task: Post-merge, "HelmReleases Ready".)
8. **Pods healthy**: `kubectl -n cath get pods -l app.kubernetes.io/instance in (cath-web,cath-api,cath-postgres)` shows all Running and Ready. Check that no CSI `FailedMount` events appear in `kubectl -n cath get events`. (Task: Post-merge, "Pods healthy".)
9. **Test support on**: the env var check from AC 5 passes on web and api. (Task: Post-merge, "ENABLE_TEST_SUPPORT".)
10. **Health by port-forward**: `kubectl -n cath port-forward svc/cath-web 8080:80`, then `curl -fsS localhost:8080/health/readiness`. Do the same for `svc/cath-api` with `/health/readiness` and `/health/liveness`. All return 200. (Task: Post-merge, "Health via port-forward".)
11. **Ingress objects**: `kubectl -n cath get ingress` lists the three plain hosts. With DNS in place (#1083), `curl https://cath-web.ithc.platform.hmcts.net/health/readiness` returns 200 from a VPN or in-network host. (Task: Post-merge, "Ingress", marked dependent on DNS.)
12. **Redis**: web logs show no Redis auth errors after start, and session-backed pages load through the port-forward. (Task: Post-merge, "Redis via MI".)

## 6. Decisions (answered 2026-12-29)

1. **`ithc-image-policy.yaml`:** removed from the AC. ithc follows the other environments and uses the shared image policy; there is no per-environment policy.
2. **Clusters:** both `cft-ithc-00` and `cft-ithc-01`, as demo and perftest.
3. **Test support:** `ENABLE_TEST_SUPPORT: "true"` on `cath-web` and `cath-api` for ithc.
4. **Ticket wording:** #1069 updated: 13 HelmReleases, 30 secrets, the 18 cron schedule files, the `clusters/ithc/base` change, and the image policy AC removed.
5. **Workload identity federation:** check before merge how `cath-perftest-mi` is federated (`az identity federated-credential list -g managed-identities-perftest-rg --identity-name cath-perftest-mi --subscription DCD-CNP-QA`), and confirm `cath-ithc-mi` gets the same for both ithc cluster issuers.

## 7. CLARIFICATIONS NEEDED

None.
