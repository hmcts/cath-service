# #1067: Enable the ithc environment - technical plan

## 1. Technical Approach

The Key Vault purge windows have passed. As of 2026-12-29, `cath-ithc`, `cath-bootstrap-ithc`, `cath-tp-ithc` and `cath-sdp-ithc` all return `nameAvailable=true`. ithc now only needs to be added back to the Terraform environment matrix, so master plans and applies it into DCD-CNP-QA as it does for perftest.

The per-environment lookups in `stage.infrastructure.yml` already map ithc to:
- subscription `DCD-CNP-QA`, in both the `state-store-init` and `terraform` jobs
- state store postfix `qa` (`mgmtstatestoreqa` / `mgmtstatestorecontainerithc`)
- aks-subscription `DCD-CFTAPPS-ITHC`

`infrastructure/env-config.tf:40` pins `core_infra_subscription_id` to QA (`7a4e3bd5-…`) and sets `apim_suffix = null`, so no APIM resources or APIM secret reads happen for ithc.

The ticket expects this to be a workflow-only change. Reading the code turned up three things that change that:

1. **The ithc plan will fail on `crime_federation_enabled = true`.** `env-config.tf:40` sets it to true for ithc. `tf-crime-connection-mi.tf` reads `crime-oidc-config` from `module.key_vault`. On a new environment that vault does not exist yet, so `count` on `azurerm_federated_identity_credential` is unknown and the plan fails. The file's header comment says exactly this. The federation is for Common Platform's workloads (the code comments call it Crime Portal), and Common Platform has no ithc value for `crime-oidc-config`. So ithc is set to `false` **permanently**. There is no follow-up PR and no `crime-oidc-config` to seed.
2. **A workflow-only PR will not plan ithc.** `detect-infra-changes` in `workflow.preview.yml` filters on `^(infrastructure/|docs/api/openapi\.yaml$)`, which does not include `.github/workflows/`. `workflow.main.yml` does include `.github/workflows/`. A workflow-only PR would therefore skip the infrastructure stage, and the first ithc plan anyone sees would be the master run that applies it. The `env-config.tf` change in point 1 touches `infrastructure/`, so the PR plan runs. This needs no extra workaround, but the `env-config.tf` change must stay in the same PR as the workflow change.
3. **The storage account name is taken.** `storage.tf:13` names the account `cathsa${var.env}`, and `cathsaithc` exists in the DCD-CNP-DEV orphan RG `cath-ithc`. The QA apply will fail until PlatOps deletes it. A deleted storage account name is freed immediately.

Sequence:
1. Open the PR now. Review the ithc plan in the Actions log for the "Terraform ithc" job. Only aat and prod post PR comments.
2. Do not merge until PlatOps has deleted `cathsaithc` and the freeze has ended (2027-01-04).
3. Merge. Master applies ithc into QA.
4. Seed the application secrets into `cath-ithc` by copying them from `cath-perftest`.
5. Follow-up PR: set ithc `redis_mi_access = true` in `env-config.tf`. Its plan should only add the Data Owner access policy assignment for `cath-ithc-mi` on `cath-managed-redis-ithc`. Do this before #1069 deploys anything, because with access keys off the apps cannot reach Redis without it.

**Found on the first PR plan (2026-12-29):** the ithc plan failed with `Invalid for_each argument` in the Managed Redis module (`authentication.tf:26`). `redis.tf` passes `module.key_vault.managed_identity_objectid[0]` as the Data Owner principal. On a new environment that identity is created in the same apply, so its object id is unknown at plan time, and the module's `create = object_id == null` filter on `for_each` cannot be evaluated. The other environments had the identity before #697 added the assignment. The fix is a per-environment `redis_mi_access` flag: `false` for ithc's first apply, `true` everywhere else, then flipped for ithc in the follow-up above.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No database, API, page, Welsh or E2E changes. No new files.

### File changes

**`.github/workflows/workflow.main.yml` (lines 53-57)**
- Delete the 4-line comment that starts `# ithc is parked - its cath-ithc key vault name is held…`.
- Change `environments: '["aat","demo","perftest","prod"]'` to `'["aat","demo","ithc","perftest","prod"]'`.

**`.github/workflows/workflow.preview.yml` (lines 53-54)**
- Delete `# ithc is parked - see the note in workflow.main.yml.`
- Make the same `environments` change.

**`.github/workflows/stage.infrastructure.yml`**
- Delete lines 151-152, which say ithc is parked and that this value is not exercised.
- Optional tidy-up, lines 61-62: the state-store comment says "perftest uses mgmtstatestoreqa". Change it to "ithc and perftest use…" so it matches the lookup on line 91.

**`infrastructure/env-config.tf` (line 40)**
- In the ithc entry, set `crime_federation_enabled = true` to `false`. This is permanent: Common Platform has no ithc federation config. The existing comment ("The secret must exist in the vault before this is true") already covers why it is `false`, so no new comment is needed.
- This is the only Terraform change. It also makes the preview infra path filter fire.

All `fromJson` per-environment lookups in `stage.infrastructure.yml` (lines 90, 91, 153, 159, 167) already contain an `ithc` key. Verified.

Leave `workflow.ithc.yml` alone. Its header ("Not yet called… cannot be provisioned until… (#1067)") becomes partly stale, but the deploy wiring it describes belongs to #1082, which should rewrite that comment.

### Post-apply: secrets to seed into `cath-ithc`

**Source of values: copy from `cath-perftest`** (DCD-CNP-QA). Every secret below already exists there (checked 2026-12-29).

The list comes from the `keyVaults.cath.secrets` blocks in `apps/web/helm/values.yaml`, `apps/api/helm/values.yaml` and `apps/crons/helm/values.yaml`, with `<ENV>` set to `ithc` and the Terraform-written secrets removed. That gives 29 chart secrets, plus `cath-service-api-client-secret` for #1160, so the vault is seeded once: **30 secrets in total.** The ticket's "22" is out of date.

**Copied with the same name (25):**
`govuk-notify-api-key`, `sso-client-id`, `sso-client-secret`, `sso-issuer-url`, `sso-sg-system-admin`, `sso-sg-admin-ctsc`, `sso-sg-admin-local`, `cft-idam-client-secret`, `crime-idam-client-id`, `crime-idam-client-secret`, `courtel-certificate`, `b2c-tenant-id`, `b2c-ad-url`, `app-tenant-id`, `pip-frontend-id`, `pip-frontend-pwd`, `pip-data-management-scope`, `pip-account-management-scope`, `cath-ld-sdk-key`, `cath-service-api-client-id`, `cath-service-api-client-scope`, `cath-service-api-client-secret`, `xhibit-s3-access-key`, `xhibit-s3-access-key-secret`, `pip-team-email`

**Copied under a new name, because the environment is part of the name (5):**

| From `cath-perftest` | To `cath-ithc` |
|---|---|
| `auto-pip-perftest-courtel-api` | `auto-pip-ithc-courtel-api` |
| `b2c-perftest-client-id` | `b2c-ithc-client-id` |
| `b2c-perftest-client-secret` | `b2c-ithc-client-secret` |
| `b2c-perftest-graph-client-id` | `b2c-ithc-graph-client-id` |
| `b2c-perftest-graph-client-secret` | `b2c-ithc-graph-client-secret` |

**Do not copy:**
- Secrets Terraform writes: `app-insights-connection-string`, `session-secret`, `managed-redis-entra-url`, `postgres-url`, `postgres-host`, `postgres-user`, `postgres-password`, `postgres-port`, `storageaccount-connection-string`, `storageaccount-name`. Copying these would point ithc at perftest's database, storage and Redis.
- `crime-oidc-config`: ithc has federation off.
- E2E and CI-only secrets no chart mounts: `app-tenant`, `cath-service-client-id`, `cath-service-secret`, `crime-valid-test-account`, `crime-valid-test-account-password`, `gov-uk-notify-demo-api-key`, `gov-uk-notify-test-api-key`, `launchdarkly-api-token`, `slack-webhook-url`, `auto-pip-stg-courtel-api`.

Out of scope: the crons chart mounts `managed-redis-url`, which no environment's vault has. This is not specific to ithc and is left as it is.

**Known limitation of copied values:** perftest's values are registered against perftest. For example, the SSO and B2C app registrations will not list ithc's redirect URIs, so sign-in on ithc will not work until those are registered. That is tracked outside #1067 (#551, #553, #554). It does not block #1067, which only provisions infrastructure.

## 3. Error Handling & Edge Cases

| Risk | Effect | Mitigation |
|---|---|---|
| `cathsaithc` still exists in DCD-CNP-DEV | ithc apply fails creating the storage account (name is globally unique) | Do not merge until PlatOps deletes RG `cath-ithc` and `az storage account check-name -n cathsaithc` returns `nameAvailable: true`. The PR plan will not catch this, because plan does not check name availability. |
| `crime_federation_enabled = true` on first plan | Plan fails with an unknown `count` | Set it to `false` in this PR. Turn it on after seeding `crime-oidc-config`. |
| Stale ithc state already in `mgmtstatestoreqa` (nobody can read it to check) | Plan shows updates, replaces or destroys against resources that do not exist | The PR plan for ithc must show only creates (`N to add, 0 to change, 0 to destroy`). If not, stop and get PlatOps to inspect or delete the blob `mgmtstatestorecontainerithc/…/terraform.tfstate` in QA before merging. |
| Resources planned into the wrong subscription | Repeat of #1019: vaults created in DEV | In the ithc plan, check that every resource ID is under `/subscriptions/7a4e3bd5-…` and none is under `1c4f0704-…`. Check the `az account set` and `subscription` input in the job log both show DCD-CNP-QA. |
| Redis private endpoint, cross-subscription | `InvalidResourceReference` if the app and the vnet are in different subscriptions | App resources and `core-infra-vnet-ithc` are both in QA, and the `core_infra` provider is pinned to QA. Confirm `data.azurerm_subnet.managed_redis_private_endpoint` resolves in the plan. |
| `managed-identities-ithc-rg` missing | `cath-ithc-mi` / `cath-cp-ithc-mi` fail with `ResourceGroupNotFound` | Confirmed present in QA (uksouth). |
| Postgres / Managed Redis global names | Create fails if held elsewhere | `cath-ithc` Postgres flexible server name is available (checked 2026-12-29). `cath-managed-redis-ithc` is new. The old classic Redis `cath-ithc` in `cath-cache-ithc` is a different resource type and name, so there is no clash. Deleting it only saves cost. |
| ithc apply fails on master | `fail-fast: false` keeps the other legs running, but a failed leg fails the infrastructure stage. `deploy-stage` needs `success` or `skipped`, so **the AAT deploy is blocked** | Fix forward the same day if possible. Otherwise revert: remove `"ithc"` from `workflow.main.yml` (a revert of the merge commit is fine). Resources already created stay in QA and in the QA state, and the next apply carries on from there. |
| Copying a Terraform-written secret from perftest | ithc would use perftest's Postgres, storage or Redis | Copy only the 30 names in section 2. Never copy everything in the vault. |
| Partial apply leaves the vault without secrets | Pods cannot mount, which matters only once #1069/#1082 deploy | Seeding is a post-apply step, and nothing deploys to ithc until #1069/#1082. |
| Freeze | Master deploys are paused | The PR can be opened and reviewed now. Merge after the freeze ends. |

## 4. Acceptance Criteria Mapping

| Ticket item | Status | Type |
|---|---|---|
| Confirm `cath-ithc` is purgeable and purge it | Done: name available, no soft-deleted ithc vaults, no purge needed | Verified |
| Confirm `cath-bootstrap-ithc` and `cath-tp-ithc` names are free | Done: both available (`cath-sdp-ithc` also available) | Verified |
| Add ithc back to `environments` in `workflow.main.yml` and `workflow.preview.yml` | To do. Also the `env-config.tf` crime flag and the stale comment | Code |
| Confirm `managed-identities-ithc-rg` exists in DCD-CNP-QA | Done | Verified |
| Delete orphans in DEV: RG `cath-ithc` | To do. Blocks merge (`cathsaithc`) | PlatOps |
| Delete orphans in DEV: RG `cath-data-ithc` | Done: already gone | Verified |
| Delete orphans in DEV: RG `cath-cache-ithc` | To do. Tidy-up only, not blocking | PlatOps |
| Delete state blob `cath-service/ithc/terraform.tfstate` in `mgmtstatestorenonprod` | To do. Not blocking, because ithc state is now in `mgmtstatestoreqa` | PlatOps |
| Comment: `stage.infrastructure.yml` maps ithc to DCD-CNP-QA for `az account set`, `subscription` and the `qa` state store | Done: verified in lines 90-91, 153, 167 | Verified |
| Comment: plan shows every new resource in `7a4e3bd5-…` and nothing in `1c4f0704-…` | To do on the PR plan | Manual check |
| Verify the apply | To do after merge | Manual check |
| Seed application secrets into `cath-ithc` | To do after apply: 30 secrets copied from `cath-perftest` | Manual |
| Crime federation for ithc | Not needed: Common Platform has no ithc value, so it stays `false` | Decided |
| Flux overlay (#1069), deploy wiring (#1082), DNS (#1083) | Out of scope | Separate tickets |

## 5. Test Scenarios

No unit or E2E tests. This change is CI and infrastructure only. Every scenario below has a task in `tasks.md`.

1. **YAML is valid.** The three workflow files parse (`yq`/`actionlint` locally), and each `environments` value parses as a JSON array containing `ithc`. `terraform fmt -check` passes on `env-config.tf`.
2. **PR triggers an ithc plan.** On the PR, `Detect Infrastructure Changes` reports `has-changes=true` and a "Terraform ithc" job runs alongside aat, demo, perftest and prod.
3. **ithc plan is clean.** The log shows:
   - `az account set` to DCD-CNP-QA and backend `mgmtstatestoreqa` / `mgmtstatestorecontainerithc`
   - `N to add, 0 to change, 0 to destroy`
   - every resource ID under `7a4e3bd5-…`
   - no APIM resources and no `crime_oidc_config` read
4. **Other environments are unchanged.** The aat, demo, perftest and prod plans show no changes caused by this PR.
5. **Storage name is free before merge.** `az storage account check-name -n cathsaithc` returns `nameAvailable: true`.
6. **Master apply succeeds.** After merge, "Terraform ithc" applies successfully and the AAT deploy is not blocked.
7. **Resources exist in QA.** The following are in DCD-CNP-QA:
   - RG `cath-ithc` with vaults `cath-ithc`, `cath-bootstrap-ithc`, `cath-tp-ithc`, `cath-sdp-ithc`
   - storage `cathsaithc`
   - App Insights `cath-appinsights-ithc`
   - Postgres `cath-ithc`
   - Managed Redis `cath-managed-redis-ithc` with its private endpoint
   - identities `cath-ithc-mi` and `cath-cp-ithc-mi` in `managed-identities-ithc-rg`

   Nothing new is in DCD-CNP-DEV.
8. **Secrets seeded.** `az keyvault secret list --vault-name cath-ithc` contains the 30 copied names and the Terraform-written ones, and does not contain `crime-oidc-config` or the E2E/CI-only names.

## 6. Decisions (answered 2026-12-29)

1. **Crime federation:** the federation is for Common Platform, which has no ithc value. ithc stays `crime_federation_enabled = false` permanently. No follow-up PR.
2. **Secret values:** copy from `cath-perftest`.
3. **Secret list:** the 29 chart secrets plus the #1160 APIM secret (30). No E2E or CI-only secrets.
4. **`managed-redis-url` in the crons chart:** leave it, out of scope.
5. **Freeze:** no master deploys until 2027-01-04.
6. **Stale QA state:** no extra PlatOps request. Check the PR plan shows creates only.
7. **Terraform change in this PR:** agreed. `crime_federation_enabled = false` for ithc goes in the same PR as the workflow change.

## 7. CLARIFICATIONS NEEDED

None.
