# #1082: ITHC deploy as a separate workflow after a successful master promote - Technical Plan

## 1. Technical Approach

Make `workflow.ithc.yml` work the way `workflow.perftest.yml` works now (the #1093 pattern). It starts on `workflow_run` when Main completes on master, `job.check-promoted.yml` gates it, and it deploys the commit Main built and promoted. ITHC is not added as a job inside the Main run. Branch sync (#1084) is on hold, so the `workflow_run` wiring is the right route.

`workflow.ithc.yml` needs three changes beyond copying the pattern. Two of them are values demo and perftest don't need:

1. **Cluster `01`, not the default `00`.** `cft-ithc-00-aks` does not exist. `az aks list --subscription DCD-CFTAPPS-ITHC` returned only `cft-ithc-01-aks` (Running) on 2026-12-29, and `cft-ithc-00-rg` returns `ResourceGroupNotFound`. `job.helm-deploy.yml` builds `CLUSTER="cft-${ENVIRONMENT}-${cluster-suffix}"`, and `hmcts/cnp-githubactions-library/helm-deploy` turns that into `-g cft-ithc-00-rg -n cft-ithc-00-aks`. With the default `00`, the deploy fails at "Get AKS Credentials". Flux also has `ACTIVE_CRON_CLUSTER: "true"` on ithc `01` (`apps/flux-system/ithc/01/kustomize.yaml`). Demo and perftest have both clusters, so they keep the default.
2. **Smoke tests on `azure-nonprod`, not `azure-prod`.** `ithc.platform.hmcts.net` (`environments/ithc/ithc-platform-hmcts-net.yml` in hmcts/azure-private-dns) is linked to `hub-github-network-github-stg` and not to `hub-github-network-github-prod`. That is the same gap that broke demo and perftest in #1086. On `azure-prod`, every release host would return NXDOMAIN.
3. The trigger, the `check-promoted` job, the `needs`/`if`/`sha`/`ref` wiring and the header comment, copied exactly from perftest.

Nothing else needs an ithc value. The per-environment lookups already cover ithc correctly (see 2.3). PR #2209 already re-adds `ithc` to `environments` in `workflow.main.yml` and `workflow.preview.yml` (checked on `origin/feature/1067-enable-ithc-environment`), so #1082 must not touch those lines.

**Release and namespace:** `change-id: ithc` gives `RELEASE_NAME=cath-service-ithc` (`set-image-variables.sh`, non-numeric change-id). The namespace is the `team: cath` annotation in `helm/cath-service/Chart.yaml`, so `cath`. This release runs alongside Flux's `cath-web` / `cath-api` releases in the same namespace and uses the `cath` service account (`aadIdentityName: cath`) that the Flux overlay hmcts/cnp-flux-config#49973 creates with the cath-ithc-mi client ID. So #49973 must be merged and reconciled on `cft-ithc-01` before the first deploy.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No pages, TypeScript, Welsh, database, API or E2E changes. One PR.

### 2.1 `.github/workflows/workflow.ithc.yml` (the change)

Diff against the current file:

```diff
 name: ITHC

 # Deploys the image master already built and promoted. There is deliberately no
 # build, promote or e2e stage here: rebuilding would produce a different image
 # for the same source.
 #
-# Not yet called from workflow.main.yml: ithc cannot be provisioned until its
-# key vault name frees up (#1067). Wiring it in, like demo and perftest, is
-# #1082. Until then it only runs on workflow_dispatch, or on push to an ithc
-# branch, which does not exist (#1084).
+# How it runs:
+#   - workflow_run: starts when a Main run on master completes, so it is a
+#     separate run that cannot turn the master build red or hold it open.
+#     job.check-promoted.yml skips the deploy unless that run promoted, and
+#     deploys the commit it built rather than the current master HEAD.
+#   - workflow_dispatch: redeploys the dispatched ref's HEAD (normally master).
+#   - push to ithc: inert until the ithc branch exists. Moving the deploy onto
+#     a dedicated branch is #1084.
 #
-# Infrastructure is applied from master (stage.infrastructure.yml), so it is not
-# repeated here either.
+# workflow_run only ever runs the default-branch copy of this file, so edits to
+# the trigger do nothing until merged.
+#
+# Infrastructure is applied from master (stage.infrastructure.yml runs Terraform
+# for every non-prod environment), so it is not repeated here either.
 on:
   push:
     branches:
       - ithc
-  # The push trigger is inert until the ithc branch exists - GitHub shows the
-  # workflow with no runs and no error. Dispatch makes it verifiable before then,
-  # and lets the first deploy be triggered deliberately.
   workflow_dispatch:
+  workflow_run:
+    workflows: [Main]
+    types: [completed]
+    branches: [master]

+# Serialises a master-triggered deploy against a manual dispatch of the same
+# release.
 concurrency:
   group: ithc
   cancel-in-progress: false

 jobs:
+  check-promoted:
+    name: Check Promoted
+    permissions:
+      actions: read
+    uses: ./.github/workflows/job.check-promoted.yml
+
   resolve-images:
     name: Resolve Promoted Images
+    needs: [check-promoted]
+    if: needs.check-promoted.outputs.should-deploy == 'true'
     uses: ./.github/workflows/job.resolve-promoted-images.yml
     with:
-      sha: ${{ github.sha }}
+      sha: ${{ needs.check-promoted.outputs.sha }}
     secrets: inherit

   deploy-stage:
     name: Deploy to ITHC
-    needs: [resolve-images]
+    needs: [check-promoted, resolve-images]
     uses: ./.github/workflows/stage.deploy.yml
     with:
       # change-id gives the release name cath-service-ithc. It must NOT drive the
       # image tag: no `ithc` tag was ever pushed. That is what image-tag is for.
       change-id: ithc
       timestamp: ${{ needs.resolve-images.outputs.timestamp }}
       short-sha: ${{ needs.resolve-images.outputs.short-sha }}
       # Nothing was built in this run, so no app counts as affected.
       affected-apps: '[]'
       helm-apps: ${{ needs.resolve-images.outputs.helm-apps }}
       image-tag: ${{ needs.resolve-images.outputs.image-tag }}
       environment: ithc
+      ref: ${{ needs.check-promoted.outputs.sha }}
+      # Unlike demo and perftest, ithc has no 00 cluster: cft-ithc-01-aks is the
+      # only one in DCD-CFTAPPS-ITHC, and it is ithc's ACTIVE_CRON_CLUSTER in
+      # cnp-flux-config. If CNP rebuilds 00 and retires 01, change this.
+      cluster-suffix: "01"
     secrets: inherit

   smoke-test-stage:
     name: Smoke Test
     needs: [deploy-stage]
     if: always() && needs.deploy-stage.result == 'success'
     uses: ./.github/workflows/stage.smoke-test.yml
     with:
       change-id: ithc
       urls: ${{ needs.deploy-stage.outputs.urls }}
-      runner-group: azure-prod
+      # ithc.platform.hmcts.net is linked to the stg GitHub runner vnet
+      # (hub-github-network-github-stg) but not the prod one, so azure-prod
+      # runners fall through to public DNS and get NXDOMAIN for every release
+      # host. See environments/ithc/ithc-platform-hmcts-net.yml in
+      # hmcts/azure-private-dns.
+      runner-group: azure-nonprod
```

After the change, `diff workflow.perftest.yml workflow.ithc.yml` should show only these differences:

| Line(s) | Must differ (ithc value) | Why |
|---|---|---|
| `name:` | `ITHC` | Run list and `workflow_run` identity |
| header `push to …` comment | `ithc` | |
| `push.branches` | `ithc` | Inert until #1084 |
| `concurrency.group` | `ithc` | Own group, so no cross-blocking with `main`/`demo`/`perftest` |
| `deploy-stage.name` | `Deploy to ITHC` | |
| `change-id` (deploy + smoke) and its comment | `ithc` → release `cath-service-ithc` | |
| `environment` | `ithc` | Drives AKS creds secret, cluster, vault, DNS zone |
| `cluster-suffix` | `"01"` (new, ithc only) | `cft-ithc-00-aks` does not exist |
| smoke comment zone/file path | `ithc.platform.hmcts.net`, `environments/ithc/...` | |

These must stay identical to perftest: the `workflow_dispatch` and `workflow_run` block (`[Main]`, `completed`, `[master]`), `cancel-in-progress: false`, `check-promoted` with `permissions: actions: read`, the `needs`/`if`/`sha`/`ref` wiring, `affected-apps: '[]'`, `secrets: inherit`, the smoke `if: always() && …success`, and `runner-group: azure-nonprod`. There is no top-level `permissions:` in either file, so don't add one.

### 2.2 Comment-only updates (same PR)

These comments still describe ITHC as not wired in:

- `.github/workflows/job.check-promoted.yml:3`: "Decides whether the demo/perftest workflows…" → "demo/ithc/perftest".
- `.github/workflows/job.resolve-promoted-images.yml:3-4` "(and ithc, once #1082 lands)" → list ithc with demo and perftest. Change line 13 "The demo/perftest workflows" the same way.
- `.github/workflows/job.helm-deploy.yml:45-46` "The demo/perftest workflows set it…" → "demo/ithc/perftest".
- `.github/workflows/job.helm-deploy.yml:52-53` `cluster-suffix` description: change "CNP provides 00 and 01 for demo, ithc and perftest" to say demo and perftest have 00 and 01, and ithc has only 01 (so `workflow.ithc.yml` passes "01"). Keep "only ever target one, or two traefiks claim the same host".
- `.github/workflows/workflow.main.yml:132-136`: the comment "Demo and perftest are not deployed from here. workflow.demo.yml and workflow.perftest.yml start…" → add ithc / `workflow.ithc.yml`. **Only this comment changes. No jobs change, and the `environments` line stays as it is** (#2209 owns it, and its hunk is at lines 48-57, so the two PRs don't overlap).

### 2.3 Per-environment lookups traced for `ithc`

| Where | What happens for `ithc` | Status |
|---|---|---|
| `job.check-promoted.yml` | No per-environment values | OK, reused unchanged |
| `job.resolve-promoted-images.yml` | `SOURCE_CHANGE_ID=aat`, so it resolves `aat-<short-sha>`, falling back to floating `aat` per app | OK |
| `job.helm-deploy.yml:102,216,270` `AZURE_CREDENTIALS_CFT_ITHC` | Repo secret exists (created 2026-09-23) | OK. Its scope is unverified (Decision 4) |
| `job.helm-deploy.yml:128` `case aat\|ithc\|perftest)` | `GLOBAL_ENVIRONMENT=ithc`, `values.template.yaml`, `ENABLE_TEST_SUPPORT=true` | OK, matches "test support on in ithc" |
| `job.helm-deploy.yml:143` ui-baseline case | Disabled (aat/preview only) | OK |
| `job.helm-deploy.yml:152` `CLUSTER=cft-ithc-${suffix}` | Default `00` → `cft-ithc-00-rg` / `cft-ithc-00-aks`, which don't exist | **Wrong default, fixed by `cluster-suffix: "01"`** |
| cnp `helm-deploy` action | RG `{env}-rg`, cluster `{env}-aks`. Subscription comes from the credentials JSON (must be DCD-CFTAPPS-ITHC) | OK once the suffix is `01` |
| `job.helm-deploy.yml:162` `DNS_ZONE` | `ithc.platform.hmcts.net`. The zone exists in `core-infra-intsvc-rg` / DTS-CFTPTL-INTSVC | OK |
| Register DNS Traefik lookup | `kubectl get svc traefik -n admin` on `cft-ithc-01`. The zone's `traefik-cft-01` A record is `10.11.223.250` | OK. Confirm in the run log |
| `helm/cath-service/values.template.yaml` | Hosts `cath-cath-service-ithc-{web,api,postgres}.ithc.platform.hmcts.net`, `additionalIngressHosts: []` | OK |
| `stage.smoke-test.yml` / `job.smoke-test.yml` | `runner-group` input | **Wrong value (`azure-prod`), fixed by `azure-nonprod`** |
| `stage.infrastructure.yml` subscription map | `ithc: DCD-CNP-QA` already present | OK (#2209) |

### 2.4 DNS records the deploy creates, and #1118

For release `cath-service-ithc`, Register DNS lists the ingress hosts with label `app.kubernetes.io/instance in (cath-service-ithc, cath-service-ithc-ui-baseline)`. It then creates or updates A records in `ithc.platform.hmcts.net` for:

- `cath-cath-service-ithc-web`
- `cath-cath-service-ithc-api`
- `cath-cath-service-ithc-postgres`

The step never creates bare `cath` or `cath-api`. Hosts have been release-scoped since #996, and the `cath.{env}` Front Door host was cleared from the pipeline release in #1111. The A records #1118 warns about in demo, perftest and aat came from deploys before those fixes. ithc has never been deployed by the pipeline (`gh run list --workflow=workflow.ithc.yml` is empty). On 2026-12-29 the zone held only the CNAMEs `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` (to the SDS Front Door), and no `cath` / `cath-api` records. So the #1082 deploys will not block #1118's CNAMEs.

To keep it that way:

- Don't add `additionalIngressHosts` or plain hostnames to `values.template.yaml`. The file's own comment already says this.
- The step also skips any name that is already a CNAME, so it won't collide with `cath-web` or with #1118's records whichever lands first.
- Before #1118 applies, re-run the read-only check in Test Scenario T7.

The pipeline doesn't need #1118. Smoke tests hit the release-scoped hosts, not `cath.ithc` or `cath-api.ithc`.

## 3. Error Handling & Edge Cases

- **Main run did not promote** (infrastructure-only or docs-only change, failed aat smoke test, or a Main run not triggered by a push): `check-promoted` outputs `should-deploy=false`. `resolve-images` is skipped, and `deploy-stage` and `smoke-test-stage` are skipped too, because skipped needs propagate. The ITHC run ends green with skipped jobs, as demo run 49812990048 (8s) does.
- **ITHC failure is isolated:** it is a separate `workflow_run` run with its own concurrency group. It cannot change the conclusion of the Main run that triggered it, or of the Demo and Perftest runs started by the same event. It shows only on the ITHC run.
- **Concurrency/cancellation:** `group: ithc`, `cancel-in-progress: false`. A running deploy is never cancelled. If two more runs queue behind it, GitHub keeps only the newest pending one and cancels the older pending one. That is the right outcome, because the newest Main run is the newest promoted commit. A cancelled pending run shows as "cancelled", not failed. Dispatch and `workflow_run` share the group, so a manual redeploy can't race an automatic one.
- **`workflow_run` firing before the environment exists:** if #1082 merges before the ithc infra is applied, #2210 and the secrets are in, and #49973 has reconciled, every promote starts an ITHC run that fails. The failure would come at AKS credentials, at a missing `cath` namespace or service account, or at pods failing on Key Vault, Redis or secrets. Main is not affected, but this is noise. Prevention: the merge order in tasks.md. If it happens anyway, the repo admin can disable the ITHC workflow until the prerequisites are in. Disabling is a repo-settings change for the user to make.
- **Main blocked by an ithc Terraform leg:** after #2209, a failing ithc apply fails `infrastructure-stage`, which blocks the aat deploy. Nothing promotes, so ITHC skips. #2209 owns this. The fix is to remove `ithc` from `environments` there, not in #1082.
- **DNS record conflicts:** see 2.4. Release-scoped A records only, and existing CNAMEs are skipped. Main residual risk: someone adds a plain or Front Door host to `values.template.yaml`.
- **Runner group DNS resolution:** `azure-nonprod` sits in the stg runner vnet, which is linked to the ithc zone. If smoke tests show NXDOMAIN in "Network diagnostics" (`dig`), the vnet link has been removed or changed. Re-check `environments/ithc/ithc-platform-hmcts-net.yml`.
- **Cluster 00 vs 01:** targeting `00` fails today because the cluster does not exist. Target only one cluster. The `job.helm-deploy.yml` input notes that two Traefiks claiming one host cause intermittent 502s. If CNP later recreates `cft-ithc-00` and retires `01`, the deploy fails at "Get AKS Credentials" with `ResourceGroupNotFound`, and the fix is the one-line `cluster-suffix` change.
- **Unaffected apps:** apps master didn't rebuild fall back to the floating `aat` tag with a warning, the same as demo and perftest.
- **Pre-merge dispatch image:** a dispatch from the feature branch resolves `aat-<branch-head-sha>`. That tag was never built, so every app falls back to floating `aat`, which is the last master build. This is expected for the pre-merge test only. The exact promoted image is checked by the post-merge run (T4).

## 4. Acceptance Criteria Mapping

| AC | How it is met | Depends on |
|---|---|---|
| #1067 closed, ITHC infra applied in DCD-CNP-QA | PR #2209 merged, and the Main `infrastructure-stage` ithc leg green | #1067, PlatOps deleting `cathsaithc`, freeze ending 2027-01-04 |
| #1069 closed, `cath` namespace present in the target cluster | hmcts/cnp-flux-config#49973 merged with the real cath-ithc-mi client ID. `cath` namespace and service account present on **`cft-ithc-01`** | #49973, #1067 (MI client ID) |
| One manual `workflow_dispatch` succeeds | T3: dispatch from the feature branch before merge, and optionally again from master after merge | #1067, #2210, secrets copied, #49973 |
| Triggered by Main on master via `workflow_run`, gated by `job.check-promoted.yml` | 2.1 diff. T1 and T2 check it statically, T4 and T5 at runtime | Merge to master (freeze) |
| A promoting merge starts a separate ITHC run that deploys the promoted commit, and smoke tests pass | T4: the Main run for #1082's own merge commit (it touches `.github/workflows/`, so it builds and promotes) | All of the above, and the #1082 merge |
| A non-promoting Main run gives an ITHC run with the deploy skipped | T5: the next docs-only or infra-only merge | #1082 merged |
| An ITHC failure shows only on the ITHC run | T6: structural check, plus any natural failure | #1082 merged |

## 5. Test Scenarios

- **T1 - Lint.** `actionlint .github/workflows/workflow.ithc.yml` (and the comment-touched files) passes. The current files pass today.
- **T2 - Structure.** `diff .github/workflows/workflow.perftest.yml .github/workflows/workflow.ithc.yml` shows only the rows in the 2.1 table. YAML parses (actionlint does this). `git diff origin/master -- .github/workflows/workflow.main.yml` touches only the comment.
- **T3 - Manual dispatch before merge.** After the prerequisites, run `gh workflow run workflow.ithc.yml --ref feature/1082-ithc-deploy-workflow`. Dispatch works because `workflow.ithc.yml` with `workflow_dispatch` already exists on master, and `--ref` runs the branch's copy. There is no sha input; this is by design and matches demo. Expected results:
  - Check Promoted reports `should-deploy=true` and the branch head sha.
  - Resolve warns and falls back to floating `aat`.
  - Deploy uses cluster `cft-ithc-01`, release `cath-service-ithc` and namespace `cath`.
  - Register DNS shows Traefik IP `10.11.223.250` and three `cath-cath-service-ithc-*` records.
  - Smoke Test runs on `azure-nonprod`, `dig` resolves, and web and API return 2xx/3xx.

  Don't dispatch from master before merge: master's copy targets `00` and `azure-prod`, so it fails.
- **T4 - Promoted Main → ITHC deploy.** After merging #1082, the Main run for the merge commit promotes, and an ITHC run appears with event `workflow_run`. Check Promoted logs "promoted <sha> - deploying", where `<sha>` is the Main run's `head_sha`. Resolve finds `aat-<short-sha>` for the rebuilt apps, deploy-stage checks out that sha, and smoke tests pass.
- **T5 - Non-promoted Main → skip.** On the next merge that doesn't build (a docs-only change such as `docs/tickets/**`, or infra-only), the ITHC run shows Check Promoted logging "did not promote", and Resolve, Deploy and Smoke Test as skipped. The run is green.
- **T6 - Failure isolation.** Check that `workflow.main.yml` has no ITHC job and that ITHC runs are listed separately (`gh run list --workflow=workflow.ithc.yml`). If any ITHC run fails during T3–T5, confirm the Main, Demo and Perftest runs from the same event stay green. Don't break ITHC on purpose.
- **T7 - DNS pre-check (read-only), before T3 and again before #1118 applies.** Run `az network private-dns record-set list -g core-infra-intsvc-rg -z ithc.platform.hmcts.net --subscription DTS-CFTPTL-INTSVC --query "[?contains(name,'cath')].{name:name,type:type}" -o table`. Expected: no `cath` or `cath-api` A records. After T3 there should be only the `cath-cath-service-ithc-*` A records plus the existing `cath-web` CNAMEs.

## 6. Decisions (answered 2026-12-29)

1. **Cluster:** deploy to `01`. Checked against other teams in cnp-flux-config: only `cft-ithc-01-aks` exists in DCD-CFTAPPS-ITHC (demo and perftest have both 00 and 01). FACT's Flux path is cluster-agnostic (`./apps/fact/${ENVIRONMENT}/base`), so it runs on whichever ithc cluster exists. cath's is per cluster (`./apps/cath/${ENVIRONMENT}/${CLUSTER}`), so the Flux PR (hmcts/cnp-flux-config#49973) keeps both `00` and `01` overlays, and cath comes up on `00` too if that cluster is rebuilt. The GitHub deploy targets only one cluster, `01`. If `00` returns and `01` is retired, the fix is the one-line `cluster-suffix` change.
2. **`cluster-suffix` description in `job.helm-deploy.yml`:** change it to say ithc has only `01`.
3. **Manual dispatch:** keep it the same as demo and perftest: no `sha` input. A pre-merge dispatch from the feature branch deploys the floating `aat` image, which is enough for the "one manual dispatch succeeds" AC.
4. **`AZURE_CREDENTIALS_CFT_ITHC` scope:** not a decision. The first dispatch is the check; a failure at "Get AKS Credentials" or "Register DNS" with `AuthorizationFailed` means a missing grant.

## 7. CLARIFICATIONS NEEDED

None.
