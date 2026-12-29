# Code Review: Issue #1082

## Summary

The change wires `workflow.ithc.yml` into the same `workflow_run` pattern that demo and perftest already use. Changed files (uncommitted working tree):

- `.github/workflows/workflow.ithc.yml` (functional change)
- `.github/workflows/job.check-promoted.yml`, `.github/workflows/job.resolve-promoted-images.yml`, `.github/workflows/job.helm-deploy.yml`, `.github/workflows/workflow.main.yml` (comments only)
- `docs/tickets/1082/` (untracked planning docs)

I found no code defects. I checked these points:

- **Same as demo and perftest.** `diff workflow.perftest.yml workflow.ithc.yml` and `diff workflow.demo.yml workflow.ithc.yml` show only the environment name and release name lines, plus the new `cluster-suffix: "01"` (`workflow.ithc.yml:69-72`). Everything else is the same: the trigger block, `check-promoted` with `permissions: actions: read`, the `needs`/`if`/`sha`/`ref` wiring, `concurrency` with `cancel-in-progress: false`, `secrets: inherit` on both called stages, the smoke-test `if: always() && needs.deploy-stage.result == 'success'` and `runner-group: azure-nonprod`. Neither demo nor perftest has a top-level `permissions:`, so not adding one here is correct.
- **When Main did not promote, the run skips.** `check-promoted` outputs `should-deploy=false` (`job.check-promoted.yml:58-62,74-77`). Then:
  - `resolve-images` is skipped by its `if` (`workflow.ithc.yml:47`).
  - `deploy-stage` has no `if`, so it is skipped because one of its `needs` was skipped.
  - `smoke-test-stage` sees `deploy-stage.result == 'skipped'` and skips.
  - Demo run 49812990048 has the same structure and shows exactly this: Check Promoted success, Resolve, Deploy and Smoke Test skipped, run conclusion `success`.
- **Dispatch and push deploy the dispatched commit.** For any event other than `workflow_run`, `job.check-promoted.yml:50-54` outputs `sha=${GITHUB_SHA}` and `should-deploy=true`. So a manual `workflow_dispatch` deploys the dispatched ref's HEAD. The "manual dispatch" AC can be met in code.
- **`cluster-suffix` reaches the deploy job.** `stage.deploy.yml:43-47` declares the input and `stage.deploy.yml:75` passes it to `job.helm-deploy.yml`, which builds `CLUSTER="cft-ithc-01"` (`job.helm-deploy.yml:154`). `workflow.preview.yml:73` already uses the same input, so it is a known-good path. Nothing else builds a cluster name or hostname from the ordinal:
  - Smoke tests use the `urls` output, which comes from the ingress via `get-deployment-urls.sh` (`job.helm-deploy.yml:366-372`).
  - DNS uses `${ENVIRONMENT}.platform.hmcts.net` (`job.helm-deploy.yml:164`).
  - The read-only `az aks list --subscription DCD-CFTAPPS-ITHC` returns only `cft-ithc-01-aks` / `cft-ithc-01-rg` (Running). That confirms the default `00` would fail.
- **`runner-group: azure-nonprod` is accepted and can resolve ithc hosts.** `stage.smoke-test.yml:25-29` takes any string and passes it to `job.smoke-test.yml:34` (`runs-on.group`). Demo (`workflow.demo.yml:84`) and perftest (`workflow.perftest.yml:85`) use the same value. The read-only `az network private-dns link vnet list` on `ithc.platform.hmcts.net` shows `hub-github-network-github-stg` linked and no `hub-github-network-github-prod` link. So the comment at `workflow.ithc.yml:83-87` is accurate, and `azure-prod` would have failed with NXDOMAIN.
- **No clash with the DNS records #1118 plans.**
  - Release `cath-service-ithc` (`change-id: ithc`, `workflow.ithc.yml:60`) goes into namespace `cath`.
  - Hosts are release-scoped: `cath-cath-service-ithc-{web,api,postgres}.ithc.platform.hmcts.net` (`helm/cath-service/values.template.yaml:41,66,87`), and `additionalIngressHosts: []` (`:47`).
  - Register DNS skips any name that is already a CNAME (`job.helm-deploy.yml:337-342`).
  - The zone today holds only the `cath-web` / `afdverify.cath-web` / `sign-in.cath-web` CNAMEs and the traefik A records. There are no `cath` or `cath-api` records, and the pipeline cannot create them.
- **`workflow.main.yml` changes only a comment.** The hunk is `@@ -132,5 +132,5 @@`. No job and no `environments` line changes. PR #2209 (`origin/feature/1067-enable-ithc-environment`) changes `workflow.main.yml` only at lines 48-57. Both branches are based on master `a7a835601`, and the hunks are about 75 lines apart, so they will not conflict.
- **actionlint.** `workflow.ithc.yml`, `job.check-promoted.yml` and `job.resolve-promoted-images.yml` are clean. `job.helm-deploy.yml` (shellcheck SC2086/SC2129/SC2295) and `workflow.main.yml:112` (`if: false`) report 7 findings. Master reports the same 7, shifted by 2 lines, so this change adds none.

Every open acceptance criterion is a prerequisite, or a runtime or post-merge check. None is a code gap.

## 🚨 CRITICAL Issues

These come from the acceptance-criteria rule (each unmet AC goes here). **Neither is a code defect.** Both are prerequisites outside this repository change, and no edit to this PR can close them.

1. **AC "#1067 closed and ITHC infrastructure applied in DCD-CNP-QA" is unmet.**
   - **Type:** prerequisite, not a code gap.
   - **Problem:** PR #2209 is not merged, and the ithc Terraform leg has not run. The deploy freeze runs until 2027-01-04, and PlatOps still have to delete `cathsaithc` (tasks.md, Prerequisites).
   - **Impact:** if #1082 merges first, every promote starts an ITHC run that fails. The failure would be at the Key Vault, Redis or secrets, or at the missing `cath` service account. Main is not affected, but the failures are noise.
   - **Solution:** merge #2209, confirm the Main `infrastructure-stage` ithc leg is green, then merge #1082.

2. **AC "#1069 closed: the ITHC Flux overlay exists, so the `cath` namespace is present in the target cluster" is unmet.**
   - **Type:** prerequisite, not a code gap.
   - **Problem:** hmcts/cnp-flux-config#49973 is not merged with the real cath-ithc-mi client ID. Until it is, `cft-ithc-01` has no `cath` namespace or `cath` service account.
   - **Impact:** helm deploys into namespace `cath` (from the `team: cath` annotation, read at `job.helm-deploy.yml:178`) and fails without it.
   - **Solution:** merge and reconcile #49973, and confirm `kubectl get ns cath` and `kubectl get sa cath -n cath` on `cft-ithc-01` before the first dispatch.

## ⚠️ HIGH PRIORITY Issues

These come from the acceptance-criteria rule (each partially met AC goes here). **None is a code defect.** The code for each is in place; what is missing is a runtime check.

1. **AC "One manual `workflow_dispatch` of `workflow.ithc.yml` succeeds" is partially met.**
   - **Type:** runtime check that has to wait for the prerequisites. Not a code gap.
   - **What is in place:** `workflow_dispatch` is declared (`workflow.ithc.yml:25`). Under dispatch, `check-promoted` returns `should-deploy=true` and `sha=GITHUB_SHA` (`job.check-promoted.yml:50-54`). The deploy targets `cft-ithc-01` (`workflow.ithc.yml:72`), and the smoke test runs on `azure-nonprod` (`workflow.ithc.yml:88`).
   - **What is missing:** `gh run list --workflow=workflow.ithc.yml` is empty, so there has been no dispatch yet.
   - **Recommendation:** after Critical 1 and 2, run T3 (`gh workflow run workflow.ithc.yml --ref feature/1082-ithc-deploy-workflow`). Do not dispatch from master before the merge: master's copy still targets `00` and `azure-prod`.

2. **AC "A merge to master that promotes starts a separate ITHC run that deploys the promoted commit, and smoke tests pass" is partially met.**
   - **Type:** post-merge runtime check. Not a code gap.
   - **What is in place:** the `workflow_run` trigger (`workflow.ithc.yml:26-29`). The promoted `head_sha` flows to resolve (`workflow.ithc.yml:50`) and to the chart checkout (`workflow.ithc.yml:68`, from `job.check-promoted.yml:56`).
   - **What is missing:** `workflow_run` only runs the default-branch copy of the file, so this can only be seen after the merge.
   - **Recommendation:** check T4 on the Main run for the #1082 merge commit.

3. **AC "A Main run that doesn't promote produces an ITHC run with the deploy skipped" is partially met.**
   - **Type:** post-merge runtime check. Not a code gap.
   - **What is in place:** the skip logic (`job.check-promoted.yml:58-62,71-77`) and the `if` gate (`workflow.ithc.yml:47`). Skips carry through to deploy and smoke (`workflow.ithc.yml:55,78`). The same structure has been seen working in demo run 49812990048.
   - **What is missing:** no ITHC run of this kind exists until after the merge.
   - **Recommendation:** check T5 on the next docs-only or infrastructure-only merge.

## 💡 SUGGESTIONS

1. **tasks.md T1 is ticked as "actionlint passes on every changed workflow file". That is not literally true.**
   - **Problem:** `job.helm-deploy.yml` and `workflow.main.yml` report 7 findings. They are all pre-existing and identical on master, so this change adds none.
   - **Benefit:** the task list stays accurate for whoever picks it up.
   - **Approach:** reword T1 to "actionlint reports no new findings (7 pre-existing in job.helm-deploy.yml / workflow.main.yml, unchanged from master)".

2. **Merge order guard.**
   - **Problem:** the trigger becomes live the moment this merges. Its value depends entirely on merging in the order tasks.md gives.
   - **Benefit:** avoids a run of red ITHC runs if someone merges early.
   - **Approach:** keep the PR in draft, or add a blocking label, until T3 has passed from the feature branch. T3 needs the prerequisites, so it is a natural gate.

3. **`workflow.ithc.yml:69-71` says 01 is ithc's ACTIVE_CRON_CLUSTER in cnp-flux-config. That cross-repo fact will drift.**
   - **Problem:** I could not check `apps/flux-system/ithc/01/kustomize.yaml` from this repo. The plan cites it.
   - **Benefit:** fewer comments that go stale silently.
   - **Approach:** the comment is fine as it is. The first sentence (01 is the only cluster) is the reason for the value, and it is confirmed. Optionally drop the ACTIVE_CRON_CLUSTER clause.

4. **The zone has a `traefik-cft-00` A record (10.11.207.250), but there is no `cft-ithc-00` cluster.**
   - **Type:** information only.
   - **Impact:** none for this pipeline. Register DNS reads the Traefik IP from the cluster, not from this record.
   - **Approach:** worth mentioning to PlatOps if it causes confusion.

5. **Demo, ithc and perftest are now three near-identical files.**
   - **Benefit:** one place to change the deploy wiring.
   - **Approach:** a reusable `workflow.promoted-env.yml` with `environment`, `cluster-suffix` and `runner-group` inputs would remove the duplication. This is out of scope for #1082, and the current copies match, so it should not block this PR.

## ✅ Positive Feedback

- The structure matches demo and perftest exactly. The only intended differences are the environment name and `cluster-suffix`.
- Both ithc-specific values (`cluster-suffix: "01"` and `runner-group: azure-nonprod`) are correct, checked against live Azure resources. Each has a comment that explains why, and what to change if CNP rebuilds the clusters.
- The `workflow.main.yml` edit is kept to the comment only, and is placed so it cannot conflict with PR #2209.
- The stale "(and ithc, once #1082 lands)" and "demo, ithc and perftest have 00 and 01" comments have been fixed, so the other workflows no longer describe ithc wrongly.
- The header comment (`workflow.ithc.yml:7-20`) accurately describes all three triggers, and notes that the default-branch-only behaviour of `workflow_run` means trigger edits do nothing until merged.

## Test Coverage Assessment

- No `libs/*` or `apps/*` workspace changed (`git diff --name-only` lists only `.github/workflows/*`). There are no changed workspaces, so coverage does not apply, and `yarn test:coverage` was not run.
- Static checks done:
  - actionlint on all changed files: no new findings against master.
  - Structural diff against demo and perftest.
  - Tracing every reusable-workflow input `workflow.ithc.yml` passes.
- Runtime checks T3 to T7 are still to do, and depend on the prerequisites and the merge.
- Security, accessibility, GOV.UK, TypeScript, performance and database: N/A, as there are no UI or TypeScript changes.
- Secrets handling: unchanged, with `secrets: inherit` as in demo and perftest. `check-promoted` gets only `actions: read`.

## Acceptance Criteria Verification

- [ ] #1067 closed and ITHC infrastructure applied in DCD-CNP-QA: no evidence. This is a prerequisite: PR #2209 is not merged, and the deploy freeze runs until 2027-01-04.
- [ ] #1069 closed: the ITHC Flux overlay exists, so the `cath` namespace is present in the target cluster: no evidence. This is a prerequisite: hmcts/cnp-flux-config#49973 is not merged.
- [~] One manual `workflow_dispatch` of `workflow.ithc.yml` succeeds: the code supports it at `.github/workflows/workflow.ithc.yml:25`, `.github/workflows/job.check-promoted.yml:50-54` and `.github/workflows/workflow.ithc.yml:72,88`. No run has happened yet (`gh run list --workflow=workflow.ithc.yml` is empty).
- [x] `workflow.ithc.yml` is triggered by Main completing on master (`workflow_run`) and gated by `job.check-promoted.yml`, the same as demo and perftest: `.github/workflows/workflow.ithc.yml:26-29,38-47`. The diff against `workflow.demo.yml` / `workflow.perftest.yml` shows no structural differences.
- [~] A merge to master that promotes starts a separate ITHC run that deploys the promoted commit, and smoke tests pass: the wiring is at `.github/workflows/workflow.ithc.yml:26-29,50,68` and `.github/workflows/job.check-promoted.yml:56,71-73`. This can only be seen after the merge (T4).
- [~] A Main run that doesn't promote (e.g. infrastructure-only change) produces an ITHC run with the deploy skipped: the logic is at `.github/workflows/job.check-promoted.yml:58-62,74-77` and `.github/workflows/workflow.ithc.yml:47,55,78`, and demo run 49812990048 shows the same structure working. This can only be seen for ithc after the merge (T5).
- [x] An ITHC failure shows on the ITHC run only and doesn't affect the Main, Demo or Perftest runs: ITHC is a separate `workflow_run` workflow (`.github/workflows/workflow.ithc.yml:26-29`) with its own concurrency group (`.github/workflows/workflow.ithc.yml:33-35`). There is no ITHC job in Main (`.github/workflows/workflow.main.yml:132-136`, comment only).

## Next Steps

- [ ] Prerequisite: PR #2209 merged, and the Main `infrastructure-stage` ithc leg green (Critical 1)
- [ ] Prerequisite: PR #2210 merged, and the 30 secrets copied to `cath-ithc`
- [ ] Prerequisite: hmcts/cnp-flux-config#49973 merged, with the `cath` namespace and service account on `cft-ithc-01` (Critical 2)
- [ ] T7 DNS pre-check (passed today: no `cath` / `cath-api` records)
- [ ] T3 dispatch from the feature branch (High 1)
- [ ] Optional: reword tasks.md T1 (Suggestion 1)
- [ ] Merge #1082, then T4 (High 2), T5 (High 3), T6, and tell #1118 that pipeline deploys only create `cath-cath-service-ithc-*` records

## Overall Assessment

**NEEDS CHANGES**

This rating comes from the acceptance-criteria rule: 2 criteria are unmet and 3 are partially met. The code itself is correct and ready. I found no code defects. Every open criterion is a prerequisite, or a runtime or post-merge check, that no edit to this PR can close. Once Critical 1 and 2 are done and T3 passes, the PR can merge without code changes.
