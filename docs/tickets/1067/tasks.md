# #1067: Enable the ithc environment - tasks

## Implementation Tasks

### Pre-checks (verified 2026-12-29)
- [x] `cath-ithc`, `cath-bootstrap-ithc`, `cath-tp-ithc` (and `cath-sdp-ithc`) Key Vault names are available, and there are no soft-deleted ithc vaults to purge
- [x] `managed-identities-ithc-rg` exists in DCD-CNP-QA (uksouth)
- [x] No cath ithc resource groups exist in DCD-CNP-QA yet
- [x] `stage.infrastructure.yml` maps ithc to DCD-CNP-QA (`az account set` and `subscription`), the `qa` state store and DCD-CFTAPPS-ITHC; `env-config.tf` pins `core_infra_subscription_id` to QA and sets `apim_suffix = null`
- [x] RG `cath-data-ithc` already deleted from DCD-CNP-DEV
- [x] Postgres flexible server name `cath-ithc` is available

### PlatOps (raise one ticket)
- [ ] Delete RG `cath-ithc` in DCD-CNP-DEV, which holds `cathsaithc` (**blocks merge**)
- [ ] Delete RG `cath-cache-ithc` in DCD-CNP-DEV (cost/tidy-up only)
- [ ] Delete stale blob `cath-service/ithc/terraform.tfstate` in `mgmtstatestorenonprod` / `mgmtstatestorecontainerithc` (not blocking)

### Code (one PR)
- [x] `workflow.main.yml`: remove the 4-line "ithc is parked" comment and add `"ithc"` to `environments`
- [x] `workflow.preview.yml`: remove the "ithc is parked" comment and add `"ithc"` to `environments`
- [x] `stage.infrastructure.yml`: remove the stale comment on lines 151-152; optionally update the state-store comment on lines 61-62 to "ithc and perftest use mgmtstatestoreqa"
- [x] `infrastructure/env-config.tf`: set ithc `crime_federation_enabled = false`, permanently (Common Platform has no ithc value; it also makes the PR run an ithc plan)
- [x] Validate locally: workflow YAML parses (`yq`/`actionlint`), `terraform fmt -check infrastructure/` passes

- [x] `infrastructure/env-config.tf` + `redis.tf`: add `redis_mi_access` (false for ithc) so the first plan does not fail on the Managed Redis module's `for_each`

### PR verification (before merge)
- [ ] `Detect Infrastructure Changes` reports changes and a "Terraform ithc" job runs
- [ ] ithc plan log shows DCD-CNP-QA and the `mgmtstatestoreqa` / `mgmtstatestorecontainerithc` backend
- [ ] ithc plan is creates only (`0 to change, 0 to destroy`); every resource ID is under `7a4e3bd5-…` and none is under `1c4f0704-…`; no APIM resources; no `crime_oidc_config` read
- [ ] aat, demo, perftest and prod plans show no changes from this PR
- [ ] `az storage account check-name -n cathsaithc` returns `nameAvailable: true`
- [ ] Freeze has ended (2027-01-04)

### Merge and apply
- [ ] Merge; confirm "Terraform ithc" applies successfully on master and the AAT deploy runs
- [ ] If the ithc apply fails and cannot be fixed the same day, revert the `"ithc"` addition in `workflow.main.yml` to unblock the AAT deploy
- [ ] Confirm resources in DCD-CNP-QA: RG `cath-ithc`, vaults `cath-ithc` / `cath-bootstrap-ithc` / `cath-tp-ithc` / `cath-sdp-ithc`, storage `cathsaithc`, App Insights `cath-appinsights-ithc`, Postgres `cath-ithc`, Managed Redis `cath-managed-redis-ithc` and its private endpoint, `cath-ithc-mi` and `cath-cp-ithc-mi` in `managed-identities-ithc-rg`
- [ ] Confirm nothing new was created in DCD-CNP-DEV

### Post-apply secrets (copy from `cath-perftest`)
- [ ] Copy the 25 same-name secrets from `cath-perftest` to `cath-ithc` (list in plan section 2)
- [ ] Copy the 5 environment-named secrets under their ithc names: `auto-pip-perftest-courtel-api` → `auto-pip-ithc-courtel-api`, `b2c-perftest-{client-id,client-secret,graph-client-id,graph-client-secret}` → `b2c-ithc-*`
- [ ] Do not copy Terraform-written secrets, `crime-oidc-config`, or E2E/CI-only secrets
- [ ] `az keyvault secret list --vault-name cath-ithc` contains the 30 copied names plus the Terraform-written ones

### Redis access (follow-up PR, after the first apply)
- [ ] Set ithc `redis_mi_access = true` in `env-config.tf`; the plan adds only the Data Owner assignment for `cath-ithc-mi`
- [ ] Merge and confirm the apply succeeds, before #1069 deploys anything

### Close-out
- [ ] Update #1067 with the outcome and hand over to #1069 (Flux), #1082 (deploy wiring, including the `workflow.ithc.yml` header comment), #1083 (DNS) and #1160 (APIM)
