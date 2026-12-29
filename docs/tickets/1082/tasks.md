# #1082: Implementation Tasks

## Implementation Tasks

### Prerequisites (outside this PR, in this order)

- [ ] Deploy freeze ends (2027-01-04) and PlatOps has deleted `cathsaithc`
- [ ] PR #2209 merged and the Main `infrastructure-stage` ithc leg green in DCD-CNP-QA (closes #1067; also re-adds `ithc` to `environments`, so #1082 doesn't)
- [ ] PR #2210 merged (cath-ithc-mi Data Owner on Managed Redis)
- [ ] 30 secrets copied from `cath-perftest` to `cath-ithc`
- [ ] hmcts/cnp-flux-config#49973 updated with the real cath-ithc-mi client ID and merged. `cath` namespace and `cath` service account present on `cft-ithc-01` (closes #1069)
- [x] Decide the target cluster: `01`, the only ithc cluster (checked 2026-12-29 against other teams in cnp-flux-config; plan Decision 1)
- [ ] Read-only DNS check (T7): no `cath` / `cath-api` A records in `ithc.platform.hmcts.net`

### Code (one PR, branch `feature/1082-ithc-deploy-workflow`)

- [x] `workflow.ithc.yml`: replace the header comment with the perftest "How it runs" / workflow_run note (ithc wording)
- [x] `workflow.ithc.yml`: drop the push-trigger comment and add `workflow_run` (`workflows: [Main]`, `types: [completed]`, `branches: [master]`)
- [x] `workflow.ithc.yml`: add the "Serialises…" comment above `concurrency` (group `ithc`, `cancel-in-progress: false` unchanged)
- [x] `workflow.ithc.yml`: add the `check-promoted` job (`permissions: actions: read`, `uses: ./.github/workflows/job.check-promoted.yml`)
- [x] `workflow.ithc.yml`: `resolve-images` gets `needs: [check-promoted]`, `if: needs.check-promoted.outputs.should-deploy == 'true'` and `sha: ${{ needs.check-promoted.outputs.sha }}`
- [x] `workflow.ithc.yml`: `deploy-stage` gets `needs: [check-promoted, resolve-images]`, `ref: ${{ needs.check-promoted.outputs.sha }}` and `cluster-suffix: "01"` with its comment
- [x] `workflow.ithc.yml`: smoke test `runner-group: azure-nonprod` with the ithc zone comment
- [x] Comment-only updates: `job.check-promoted.yml:3`, `job.resolve-promoted-images.yml:3-4,13`, `job.helm-deploy.yml:45-46` and the `cluster-suffix` description at `:52-53` (ithc has only 01), `workflow.main.yml:132-136` (comment only, no jobs, no `environments` change)

### Pre-merge verification

- [x] T1: `actionlint` finds nothing new on any changed workflow file (`workflow.ithc.yml` is clean; the 7 findings in `job.helm-deploy.yml` and `workflow.main.yml` are already on master)
- [x] T2: `diff workflow.perftest.yml workflow.ithc.yml` shows only the expected rows (plan 2.1 table). `workflow.main.yml` diff is comment-only
- [ ] T3: `gh workflow run workflow.ithc.yml --ref feature/1082-ithc-deploy-workflow` succeeds: cluster `cft-ithc-01`, release `cath-service-ithc` in `cath`, Register DNS uses `10.11.223.250` and creates only `cath-cath-service-ithc-{web,api,postgres}`, smoke test on `azure-nonprod` passes (AC: one manual dispatch)
- [ ] If T3 fails at "Get AKS Credentials" or "Register DNS", check the `AZURE_CREDENTIALS_CFT_ITHC` scope (plan Decision 4) before retrying
- [ ] T7 again after T3: only the release-scoped A records plus the existing `cath-web` CNAMEs

### Post-merge verification

- [ ] T4: the Main run for the #1082 merge commit promotes, and a separate ITHC `workflow_run` run deploys that run's `head_sha` (`aat-<short-sha>` for rebuilt apps). Smoke tests pass
- [ ] T5: the next docs-only or infra-only merge gives an ITHC run that logs "did not promote", with Resolve, Deploy and Smoke Test skipped
- [ ] T6: no ITHC job in Main. ITHC runs listed separately. Any ITHC failure leaves the Main, Demo and Perftest runs from the same event green
- [ ] Optional: one `gh workflow run workflow.ithc.yml --ref master` dispatch succeeds from master
- [ ] Tick the #1082 ACs and close. Tell #1118 that pipeline deploys only create `cath-cath-service-ithc-*` records
