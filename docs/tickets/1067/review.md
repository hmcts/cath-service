# Code Review: Issue #1067

## Summary

The change re-enables ithc in the Terraform matrix. It touches four files:

- `.github/workflows/workflow.main.yml:53` and `.github/workflows/workflow.preview.yml:53` add `"ithc"` to `environments` and remove the "ithc is parked" comments.
- `.github/workflows/stage.infrastructure.yml:61-64` corrects the state-store comment ("ithc and perftest use mgmtstatestoreqa"). Lines 148-150 lose the stale "currently parked" sentence.
- `infrastructure/env-config.tf:40` sets ithc `crime_federation_enabled = false`.

No `apps/*` or `libs/*` workspace changed (`git diff --name-only` lists only the four files above, plus the untracked `docs/tickets/1067/`).

I traced the pipeline and the Terraform by reading the code. The code change is correct and minimal. I found no defect that would make the PR plan fail:

- Every per-environment lookup has an `ithc` key.
- ithc cannot deploy from master.
- With `apim_suffix = null` and `crime_federation_enabled = false`, no data source reads a secret from the not-yet-existing `cath-ithc` vault on the first plan.

The real risk is environmental, not code. **`cathsaithc` is still taken.** I re-checked it on 2026-12-29: `az storage account check-name` returns `AlreadyExists`, and RG `cath-ithc` still exists in DCD-CNP-DEV. If this merges before PlatOps deletes that RG, the master ithc apply fails. That failure blocks the AAT deploy, smoke tests, promotion and, through promotion, the demo and perftest deploys.

## 🚨 CRITICAL Issues

1. **AC6 not met: verify the apply, seed secrets, Flux overlay, deploy wiring and DNS.** *This is a post-merge manual step, not a code gap.*
   - The apply can only happen after merge. Seeding the 30 secrets from `cath-perftest` is manual (`docs/tickets/1067/plan.md:54-80`). Flux (#1069), deploy wiring (#1082) and DNS (#1083) are separate tickets (`plan.md:115`).
   - No code change in this PR can close this item. It stays open until after merge and the follow-up tickets.

No code defects reach CRITICAL.

## ⚠️ HIGH PRIORITY Issues

1. **AC5 partially met: delete the orphaned ithc resources in DCD-CNP-DEV.** *This is a PlatOps/manual step, not a code gap. Part of it blocks merge.*
   - Done: RG `cath-data-ithc` is gone (`plan.md:107`, re-verified with `az group exists` → `false`).
   - Missing: RG `cath-ithc` still exists in DEV (re-verified → `true`), and `cathsaithc` in it is `nameAvailable: false`. `infrastructure/storage.tf:13` names the account `cathsa${var.env}`, so the QA apply will fail creating the storage account.
     - The PR plan will not catch this, because `terraform plan` does not check name availability.
     - **Do not merge until this is cleared** (`plan.md:86`).
   - Missing: RG `cath-cache-ithc` still exists (re-verified → `true`). This is cost and tidy-up only.
   - Missing: the stale blob `cath-service/ithc/terraform.tfstate` in `mgmtstatestorenonprod`. I did not verify it, because listing blobs needs account keys. It does not block, because ithc state now lives in `mgmtstatestoreqa` (`stage.infrastructure.yml:91,165`).

2. **A failed ithc apply on master blocks the whole master pipeline, not just AAT.** *This is the pipeline's existing design, not a defect in this change, but it matters most here.*
   - `deploy-stage` requires `infrastructure-stage` to be `success` or `skipped` (`workflow.main.yml:59-62`). Smoke, E2E and Promote cascade from it (`workflow.main.yml:76,95,118`).
   - demo and perftest deploy only when Promote succeeds (`workflow.main.yml:128-132`), so they are blocked too.
   - ithc is the leg most likely to fail on its first apply: storage name, first-time Postgres and Managed Redis, and its first use of the DCD-CFTAPPS-ITHC `postgres_network` and `cftapps` providers.
   - The revert plan in `plan.md:93` covers this. Run the merge as a watched event, outside the freeze (`plan.md:148`).

## 💡 SUGGESTIONS

1. **`workflow.main.yml:47-52`: the comment names only prod as the leg to revert.** The rollback advice is "revert the commit that added "prod" here (#1096 plan 3.6)". ithc now has the same failure mode. Consider making it general, e.g. "revert the commit that added the failing environment here". Without that, someone on call may not realise ithc can be dropped the same way. This is a comment accuracy point.
2. **`workflow.preview.yml:51-52`: the comment is now slightly misleading.** It says "workflow.main.yml adds it separately, so merging this alone applies nothing to prod". That describes how prod was rolled out in #1096. In this PR ithc is added to both files at once, so a reader might expect the same staging for ithc. Consider dropping the sentence or making it past tense ("prod was added here first (#1096)…").
3. **`infrastructure/env-config.tf:34-35,40`: record why ithc is `false`.** The existing comment explains when the flag may be true. It does not say that ithc is off for good because Common Platform has no ithc federation config (`plan.md:144`). A future reader could "fix" it to `true` to match the other environments, which would fail the plan. One line of why-comment would prevent that.
4. **`infrastructure/tf-crime-connection-mi.tf:30-35`: an unused identity is created.** `azurerm_user_assigned_identity.app_cp_mi` (`cath-cp-ithc-mi`) is still created for ithc, but it has zero federated credentials. It is harmless and keeps the code simple, and `plan.md:137` expects it, so leave it. Just note that it is deliberate when you check the plan.
5. **`workflow.ithc.yml:7-10`: the header is now stale.** It says "ithc cannot be provisioned until its key vault name frees up (#1067)". The plan defers the rewrite to #1082 (`plan.md:52`), which is reasonable. Make sure #1082 has it on its checklist.
6. **Preview deploy gate.** `workflow.preview.yml:59` blocks preview deploys when `infrastructure-stage` is `failure`. If the ithc plan is broken (e.g. the preview principal lacks read on DCD-CFTAPPS-ITHC), every infra-touching PR loses its preview deploy until it is fixed. This PR's own run will show whether that happens. Confirm the "Terraform ithc" plan is green before asking others to rebase.
7. **Managed Redis name not checked.** I could not verify that `cath-managed-redis-ithc` is free: the `Microsoft.Cache` checkNameAvailability call returned "requested location is invalid". The name is new, so a clash is unlikely, but it is not proven.

## ✅ Positive Feedback

- **Every per-environment lookup reached by an ithc leg has an `ithc` key.** These are `stage.infrastructure.yml:90` (subscription → DCD-CNP-QA), `:91` (postfix → qa), `:151` (subscription → DCD-CNP-QA), `:157` (aks → DCD-CFTAPPS-ITHC) and `:165` (storage-account → qa). Two more lookups need no key: credentials (`:81,:173`) fall back to `AZURE_CREDENTIALS_CFT_PREVIEW`, as perftest's do, and `post-plan-to-pr` (`:170`) is false for ithc. `job.terraform.yml` passes its inputs straight through and has no lookups of its own.
- **ithc cannot deploy or smoke-test inside the master run.** `deploy-stage`, smoke, E2E and promote are hard-coded to aat (`workflow.main.yml:65,70,79,121`). `workflow.ithc.yml` runs only on push to an `ithc` branch or on `workflow_dispatch` (`workflow.ithc.yml:14-21`), with no `workflow_run` on Main. Adding ithc to the matrix only adds a Terraform leg.
- **Turning crime federation off is clean.** `local.crime_federation_enabled` (`env-config.tf:64`) is used only in `tf-crime-connection-mi.tf`:
  - `:15`: the ternary guards the `[0]` index, so `crime_oidc_connections = []`.
  - `:22`: the data source gets `count = 0`.
  - `:40`: the credential gets `count = length([]) = 0`.
  - There are no outputs (`output.tf` is empty) and no other references. The plan will not read `crime-oidc-config`.
- **No other data source reads from the new vault on the first plan.**
  - The APIM secret reads (`data.tf:8-18`), the APIM data source (`data.tf:1-6`) and the APIM access policy (`keyvault-access.tf:2-9`) are gated on `local.deploy_apim`, which is false when `apim_suffix = null` (`env-config.tf:111-112`).
  - Every `module.apim_*[0]` reference sits inside a `count`/`for_each` gated on `deploy_apim`, or on `deploy_apim_testing_support` for the testing-support blocks (`apim-operation.tf:3`, `apim-otp.tf:61`, `apim-testing-support.tf:43`, `apim-logger.tf:4,19,37,52`).
  - `data.azurerm_key_vault.key_vault` (`keyvault.tf:20-24`) is read only from the gated APIM modules (`apim.tf:83`, `apim-otp.tf:48`).
  - `session-secret.tf`, `tf-sdp.tf`, `postgres.tf`, `redis.tf`, `storage.tf` and `appinsights.tf` only write secrets. Nothing reads them.
- **`detect-infra-changes` will fire on the PR.** In `workflow.preview.yml:28` the filter is `^(infrastructure/|docs/api/openapi\.yaml$)`. The `infrastructure/env-config.tf` change matches it, so the PR plans ithc. Keeping the Terraform change in the same PR as the workflow change (`plan.md:150`) is what makes that work.
- **The edited comments are accurate.** The state-store comment at `stage.infrastructure.yml:61-64` now matches the lookup on `:91`. Removing the parked sentence at `:148-150` leaves a correct rationale.
- **The change follows YAGNI.** There are no renames, no new files, and no speculative crime-federation follow-up.
- **Local checks pass.** `terraform fmt -check infrastructure/` passes. `actionlint` on the three workflows reports only the pre-existing `if: false` at `workflow.main.yml:108` (already on HEAD, deliberate per its comment).

### Globally-unique names derived from `var.env` (checked read-only, 2026-12-29)

| Resource | Name | Source | Available? |
|---|---|---|---|
| Storage account | `cathsaithc` | `storage.tf:13` | **No. AlreadyExists (DEV RG `cath-ithc`)** |
| Key Vault (app) | `cath-ithc` | `keyvault.tf:1-5` (module default `{product}-{env}`) | Yes |
| Key Vault (bootstrap) | `cath-bootstrap-ithc` | `keyvault-bootstrap.tf:31` | Yes |
| Key Vault (third party) | `cath-tp-ithc` | `keyvault-third-party.tf:4` | Yes |
| Key Vault (SDP) | `cath-sdp-ithc` | `tf-sdp.tf:18` | Yes |
| Postgres flexible server | `cath-ithc` | `postgres.tf:9-10` | Yes |
| Managed Redis | `cath-managed-redis-ithc` | `redis.tf:20` | Not verified (API error) |

App Insights (`cath-appinsights-ithc`, `cath-apim-appinsights-ithc` (not created, since APIM is off)), the web test, resource groups and managed identities are scoped to a subscription or resource group, not global. They can only clash inside DCD-CNP-QA, where RG `cath-ithc` does not exist yet (re-verified → `false`).

## Test Coverage Assessment

- **Unit tests:** N/A. There are no TypeScript changes, and no test in the repo guards the workflow `environments` lists or `env-config.tf`.
- **E2E tests:** N/A. Nothing deploys to ithc in this PR.
- **Accessibility tests:** N/A. No UI changes.
- **Statement coverage per changed workspace:** no changed workspaces, so coverage is not applicable.
- **Pipeline verification stands in for tests:** the PR's "Terraform ithc" plan must show:
  - DCD-CNP-QA and `mgmtstatestoreqa` / `mgmtstatestorecontainerithc`
  - creates only (`0 to change, 0 to destroy`)
  - every resource ID under `7a4e3bd5-…`
  - no APIM resources and no `crime_oidc_config` read

  The other four plans must show no changes from this PR (`tasks.md:26-31`).

Other review categories:
- **Security:** no secrets in the diff, and no permission changes. ithc uses the existing preview principal (`stage.infrastructure.yml:81,173`). Copy the post-apply secrets by the explicit 30-name list only (`plan.md:60-76`), never vault-wide, or ithc ends up on perftest's database.
- **Accessibility / GOV.UK standards:** N/A. No UI or TypeScript changes.
- **Code quality:** good. It is a minimal diff and the comments were updated.
- **Performance:** N/A at runtime. CI gains one extra matrix leg in `state-store-init` and `terraform`, which run in parallel.

## Acceptance Criteria Verification

From the ticket's "To do, on or after 2026-12-21" checklist (6 items):

- [x] **Confirm `cath-ithc` is purgeable, and purge it in `ba71a911-…`.** The name is available and there is no soft-deleted ithc vault, so no purge is needed (`docs/tickets/1067/plan.md:5`, `plan.md:102`). I re-verified with Key Vault checkNameAvailability → `nameAvailable: true`.
- [x] **Confirm `cath-bootstrap-ithc` and `cath-tp-ithc` names are free.** Both are available (`docs/tickets/1067/plan.md:5`, `plan.md:103`). I re-verified both, plus `cath-sdp-ithc` → `nameAvailable: true`.
- [x] **Add `ithc` back to `environments` in `workflow.main.yml` and `workflow.preview.yml`.** Done in `.github/workflows/workflow.main.yml:53` and `.github/workflows/workflow.preview.yml:53`. The lookups point to DCD-CNP-QA and `qa` at `stage.infrastructure.yml:90,91,151,165`.
- [x] **Confirm `managed-identities-ithc-rg` exists in DCD-CNP-QA.** Recorded in `docs/tickets/1067/plan.md:91` and `plan.md:105`. I re-verified with `az group exists` → `true`.
- [~] **Delete the orphaned ithc resources in DCD-CNP-DEV** (RGs `cath-ithc`, `cath-data-ithc`, `cath-cache-ithc` and the state blob).
  - Done: `cath-data-ithc` is gone (`plan.md:107`).
  - Missing: `cath-ithc` (holds `cathsaithc` and **blocks merge**), `cath-cache-ithc`, and the state blob (`plan.md:106,108,109`). These are PlatOps steps.
- [ ] **Verify the apply, then seed secrets into `cath-ithc`, Flux overlay (#1069), deploy wiring (#1082) and DNS (#1083).** No evidence. These are post-merge manual steps and separate tickets.

**Pre-enable checks from the 2026-10-22 ticket comment** (not counted above):
- [x] `stage.infrastructure.yml` maps ithc to DCD-CNP-QA for both `az account set` and the `subscription` input, and to the `qa` state store. See `.github/workflows/stage.infrastructure.yml:90` (feeds `az account set` at `:104`), `:151` and `:91,:165`.
- [ ] The first ithc plan shows every new resource in `7a4e3bd5-…` and none in `1c4f0704-…`. No evidence yet. This needs the PR's "Terraform ithc" plan log.

## Next Steps

- [ ] Raise or chase the PlatOps request to delete RG `cath-ithc` in DCD-CNP-DEV. Re-run `az storage account check-name -n cathsaithc` until it returns `nameAvailable: true`. **This is the merge gate.**
- [ ] Open the PR and check the "Terraform ithc" plan: QA subscription and backend, creates only, no `1c4f0704-…` IDs, no APIM, no `crime_oidc_config` read. The other four plans should show no changes from this PR.
- [ ] Optionally apply suggestions 1-3 (comment wording in `workflow.main.yml` and `workflow.preview.yml`, and a why-comment in `env-config.tf`).
- [ ] Merge after the freeze ends (2027-01-04) and watch the master run. If the ithc apply fails and cannot be fixed the same day, revert the `"ithc"` addition in `workflow.main.yml` to unblock AAT.
- [ ] After the apply: seed the 30 secrets from `cath-perftest` by explicit name, and confirm nothing new was created in DEV.
- [ ] PlatOps tidy-up: RG `cath-cache-ithc`, and the stale nonprod state blob.
- [ ] Hand over to #1069, #1082 (including the `workflow.ithc.yml` header), #1083 and #1160.

## Overall Assessment

**NEEDS CHANGES**

This assessment comes from the checklist rule, not from code defects. One criterion is unmet: AC6, a post-merge manual step. One is partial: AC5, a PlatOps step, and the `cath-ithc` RG deletion in it blocks merge because `cathsaithc` is taken. The code itself is correct and ready to raise as a PR. Only optional comment-wording suggestions remain.
