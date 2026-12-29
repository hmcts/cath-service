# #1160: ITHC: publish cath-api through CFT APIM - Technical Plan

TEMPLATE SOURCE: n/a

## 1. Technical Approach

### Strategy

Turn on the existing, count-gated APIM Terraform for ithc by setting `env_config.ithc.apim_suffix = "ithc"`. Then update the published OpenAPI document so ithc is a valid environment everywhere the other non-prod environments are listed. Verify it the same way #359 was verified for aat, demo and perftest. No new policies, endpoints or database changes are needed.

The work ships as **two PRs** (decision, see section 6):

- **PR A: publication API (`cath-api`).** Sets `apim_suffix = "ithc"`, updates the OpenAPI document, and adds a temporary local, `deploy_apim_otp = local.deploy_apim && var.env != "ithc"`. That local now gates the OTP resources and the JWT policy fragment, which only the OTP policy includes. In aat, demo, perftest and prod it is equal to `deploy_apim`, so their plans show `No changes`. In ithc it holds back the OTP API.
- **PR B: OTP API (`cath-otp-api`).** Removes the ithc exclusion, so `deploy_apim_otp` equals `deploy_apim` everywhere. Then either inline `local.deploy_apim` back or keep the local, whichever reads more simply. OTP reads the same `cath-ithc` secrets as the publication API, so PR B needs no new manual Azure steps.

### What the repo confirms

| Ticket claim | Repo state | Verdict |
|---|---|---|
| `apim_suffix = null` for ithc, so `deploy_apim` is false | `infrastructure/env-config.tf:40` is null. Lines 111-114: `deploy_apim = local.apim_suffix != null`, `apim_name = "cft-api-mgmt-${coalesce(suffix, env)}"`, `apim_rg = "cft-${var.env}-network-rg"`. That gives `cft-api-mgmt-ithc` / `cft-ithc-network-rg` | Correct |
| Every APIM resource is gated on `deploy_apim` | True for `apim.tf`, `apim-logger.tf`, `apim-operation.tf`, `apim-otp.tf`, `apim-policy-fragment.tf`, `keyvault-access.tf` and `data.tf`. `apim-testing-support.tf` uses `deploy_apim_testing_support`, which has a hard allowlist (`aat`, `demo`, `perftest`), so ithc gets no testing-support API | Correct, and the testing-support API is excluded |
| "10 to add" | Wrong. The ticket lists 11 items, and the real ithc plan adds **19** (see below). The ticket was written on 2026-10-13, before the OTP API (#619) and the JWT policy fragment were added. It also leaves out the legacy `cath-appinsights-logger` | **Mismatch** |
| Only `docs/api/openapi.yaml` needs a docs change | The enum appears in two APIM server entries: top-level `servers[1]` (line 60) and `x-publisher.servers[0]` (line 1179). The second one generates `infrastructure/resources/swagger/api-swagger.json`, which is drift-checked by `libs/api/openapi/committed-publisher-document.test.ts`. That test hard-codes `enum: ["aat", "demo", "perftest"]` (the "should list only the APIM gateway servers" test) | **Incomplete**: also regenerate the JSON and update the test |
| Secrets are read from `cath-ithc` | Terraform reads `app-tenant-id` and `cath-service-api-client-id` through count-gated `data "azurerm_key_vault_secret"` (`data.tf`), so they must exist at **plan** time. APIM reads `cath-service-api-client-id`, `-secret` and `-scope` at **runtime** (`api-policy.xml`), using its managed identity against `data.azurerm_key_vault.key_vault.vault_uri`, which is the app vault `cath-ithc` | Correct. Note that `cath-service-api-client-secret` is not mounted by `apps/api/helm/values.yaml`, and `docs/tickets/1019/plan.md:400` says not to add it to the app vault. APIM needs it there regardless (it is in cath-aat today for the same reason) |

### Expected ithc plan: 19 to add in total

- **PR A:** rows 1-12, so `12 to add, 0 to change, 0 to destroy`
- **PR B:** rows 13-19, so `7 to add, 0 to change, 0 to destroy`

Row 12 (the old logger) is kept on purpose. It matches aat, demo and perftest, which all have it.

| # | Address | Ticket listed |
|---|---|---|
| 1-2 | `module.apim_product[0]`: `azurerm_api_management_product.product`, `azurerm_api_management_product_policy.apim_product_policy[0]` | yes |
| 3-4 | `module.apim_api[0]`: `azurerm_api_management_api.api`, `azurerm_api_management_product_api.link_to_product[0]` | yes |
| 5 | `module.apim_api_policy[0].azurerm_api_management_api_policy.api_policy` | yes |
| 6-7 | `azurerm_api_management_api_operation_policy.apim_operation_policy["createPublication"]` and `["healthCheck"]` | yes |
| 8 | `azurerm_application_insights.apim[0]` (`cath-apim-appinsights-ithc`) | yes |
| 9 | `azurerm_api_management_logger.apim[0]` (`cath-apim-appinsights-logger`) | yes |
| 10 | `azurerm_api_management_api_diagnostic.cath[0]` | yes |
| 11 | `azurerm_key_vault_access_policy.apim[0]` | yes |
| 12 | `azurerm_api_management_logger.cath[0]` (legacy `cath-appinsights-logger`; `count = deploy_apim && !is_prod`) | **no** |
| 13 | `azurerm_api_management_policy_fragment.jwt_validation[0]` (`cath-jwt-validation`) | **no** |
| 14-15 | `module.apim_api_otp[0]`: `cath-otp-api` and its product link | **no** |
| 16 | `module.apim_api_otp_policy[0].azurerm_api_management_api_policy.api_policy` | **no** |
| 17-18 | `azurerm_api_management_api_operation_policy.apim_otp_operation_policy["sendOtpEmail"]` and `["welcome"]` | **no** |
| 19 | `azurerm_api_management_api_diagnostic.otp[0]` | **no** |

The data sources `data.azurerm_api_management.cft[0]`, `apim_tenant_id[0]` and `apim_client_id[0]` are read, not added. The product module's `access_control_groups` is empty, so it adds nothing.

### Prerequisites and ordering (hard gates)

1. **ITHC must already be provisioned and applied once (#1067, #1082).** Today `ithc` is **not** in the `environments` list in `workflow.main.yml:57` or `workflow.preview.yml:54` (it was parked by #1068), and `workflow.ithc.yml` is dispatch-only. Until #1082 re-adds it, CI never plans or applies this change for ithc. "The ithc plan shows only the APIM resources" can only be true after ithc has a clean baseline apply. If ithc is re-enabled and APIM is turned on in the same PR, the first plan creates `cath-ithc` and reads secrets from it in the same run. The secret data sources then fail at apply, because the vault exists but the secrets do not. So: ithc baseline first, then this PR.
2. **Secrets go into `cath-ithc` after the baseline apply and before this PR is planned.** All four `cath-service-api-*` and `app-tenant-id` must be there. The two Terraform reads fail the plan if they are missing. The runtime-only ones (`-secret`, `-scope`) fail silently until the first request.
3. **App role assignment.** The `cath-service-api` app registration must hold `api.publisher.user` on itself, so APIM's client-credentials token passes `libs/api/src/middleware/oauth-middleware.ts`. If ithc uses the same non-prod registration as aat, demo and perftest, this already exists. Only confirm it.
4. **Today is 2026-12-29.** The KV names were expected to free on 21-23 Dec. The repo cannot show whether #1067 has been closed or ithc deployed. There are no `docs/tickets/` folders for #1067, #1082, #1083, #1117 or #1118. Treat this as a gate to check before starting.
5. **APIM RBAC.** The ticket says the CI principal has Contributor on DCD-CFTAPPS-ITHC (`aks-subscription` maps `ithc` to `DCD-CFTAPPS-ITHC` in `stage.infrastructure.yml:159`). That is enough for APIM writes. Confirm `cft-api-mgmt-ithc` exists in `cft-ithc-network-rg` and has a system-assigned identity, because `keyvault-access.tf` indexes `identity[0]`.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No API endpoints, pages or database changes.

### PR A: publication API

| File | Change |
|---|---|
| `infrastructure/env-config.tf` | Line 40: change `apim_suffix = null` to `"ithc"`. Next to `deploy_apim_testing_support` (line 118), add `deploy_apim_otp = local.deploy_apim && var.env != "ithc"`, with a comment that #1160 PR B removes the exclusion |
| `infrastructure/apim-otp.tf` | Swap `local.deploy_apim` for `local.deploy_apim_otp` in the four gates: `module.apim_api_otp` (line 6), `module.apim_api_otp_policy` (line 34), the `apim_otp_operation_policies` local (line 61), and `azurerm_api_management_api_diagnostic.otp` (line 86) |
| `infrastructure/apim-policy-fragment.tf` | Line 4: gate on `local.deploy_apim_otp`. Only `resources/otp/api-policy/api-policy.xml` includes `cath-jwt-validation` |
| `docs/api/openapi.yaml` | Add `- ithc` to all three non-prod `environment` enums, so ithc is listed everywhere aat, demo and perftest are: `cath-api.{environment}` (around line 48), the APIM gateway (around line 60), and the release-scoped hostname (around line 76). Also add it to the APIM gateway entry under `x-publisher.servers` (around line 1179). Keep the order `aat, demo, ithc, perftest`. Before editing, grep the file for any other `- perftest` enum and treat those the same way |
| `infrastructure/resources/swagger/api-swagger.json` | Regenerate with `yarn openapi:publisher`. Do not hand-edit. Only `servers[0].variables.environment.enum` should change. `apim.tf` sets `servers = []` on import, so this produces **no** APIM diff in aat, demo, perftest or prod |
| `libs/api/openapi/committed-publisher-document.test.ts` | Update the enum in "should list only the APIM gateway servers" to `["aat", "demo", "ithc", "perftest"]` |

Leave the testing-support allowlist (`aat`, `demo`, `perftest`) unchanged. The mock third party stays out of ithc.

### PR B: OTP API

| File | Change |
|---|---|
| `infrastructure/env-config.tf` | Remove the ithc exclusion. Either drop `deploy_apim_otp` and go back to `local.deploy_apim` in `apim-otp.tf` and `apim-policy-fragment.tf` (recommended: no leftover indirection), or set it to `local.deploy_apim` |

No OpenAPI change: the OTP swagger (`resources/otp/swagger/api-swagger.json`) has no servers block.

### Manual Azure work (before PR A is planned)

- Copy the values for `app-tenant-id`, `cath-service-api-client-id`, `cath-service-api-client-secret` and `cath-service-api-client-scope` from `cath-aat` into `cath-ithc`. ithc reuses the non-prod `cath-service-api` app registration (decision Q4), so the values are the same.
- Supplier credentials are deferred (decision Q5). Do not create ITHC supplier apps in this ticket.

## 3. Error Handling & Edge Cases

| Case | Behaviour / mitigation |
|---|---|
| `app-tenant-id` or `cath-service-api-client-id` missing in `cath-ithc` | `data.azurerm_key_vault_secret` fails the plan with a 404 (SecretNotFound). Fix by adding the secret and re-running. Nothing is half-applied |
| `cath-service-api-client-secret` or `-scope` missing, or the secret has expired | Plan and apply succeed. At runtime the KV `send-request` returns an error body, and the `JObject["value"]` dereference throws. That gives a 500 from `on-error`, or a token request APIM cannot use. Caught by Test Scenario 3, not by Terraform |
| APIM token rejected by cath-api (role not self-assigned, wrong audience or scope) | Outbound policy clears `cathAuth` and returns **502** with the "Authenticated by APIM, but the CaTH API rejected the request" body. Check the self-assignment and that `cath-service-api-client-scope` is `api://<client-id>` |
| APIM managed identity cannot read the vault | `azurerm_key_vault_access_policy.apim` grants `Get`. `apim_api_policy` and `apim_api_otp_policy` `depends_on` it, so the ordering is correct within one apply. If the access policy is removed out of band, the result is a runtime 500 or 403 from KV, and the next plan re-adds it as drift |
| cath-api not reachable from `cft-api-mgmt-ithc` (`https://cath-api.ithc.platform.hmcts.net`) | 500 or 504 from APIM. This needs the ithc Flux deploy and private DNS. Compare with the known CFT to SDS network issue (#1482). Check with `curl` from inside the ithc network, or a direct `GET /health` from a pod |
| Authorization header in telemetry | The diagnostic header lists in `apim-logger.tf` and `apim-otp.tf` exclude `Authorization`. Do not change them. Verify with KQL (AC 7). Non-prod logs 8192 body bytes of publication payloads into `cath-apim-appinsights-ithc`. This was accepted for non-prod in #359 |
| Legacy `cath-appinsights-logger` created in ithc | Harmless: nothing attaches to it in ithc. It is created only because of the `!is_prod` gate. Removing it is the follow-up noted in `apim-logger.tf`. Kept so ithc matches aat, demo and perftest (decision Q1) |
| OTP API published in ithc (PR B) | `cath-otp-api` goes live at `/cath/otp`. It requires the `api.request.b2c` role, and there is no ithc B2C policy yet, so no real caller can reach it. It is in scope (decision Q3), so verify it only up to the gateway: 401 without a token |
| PR A leaks OTP into ithc | If any OTP resource or the fragment still uses `local.deploy_apim`, the PR A ithc plan shows more than 12 additions. Check the address list, not just the count |
| `deploy_apim_otp` left behind after PR B | Indirection with no purpose. PR B removes it |
| Drift on later runs | `subscriptions_limit = 0` already prevents the known product drift. Expect a clean `No changes` on the second ithc plan. Any recurring in-place update is a defect to raise, not to ignore |
| Name collision with the platform logger | `cath-apim-appinsights-logger` does not clash with `cft-api-mgmt-ithc-logger`. If APIM rejects it, confirm with PlatOps that no CaTH logger exists in the ithc instance from the SDS era |
| Unknown court in the happy-path request | Locations are not seeded in ithc (CLAUDE.md). Use an `x-court-id` that exists in ithc, so the 201 check exercises a normal artefact rather than a no-match one |

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | Verification |
|---|---|---|
| #1067 closed and ITHC deployed at least once | Prerequisite, outside this change (#1082 re-adds `ithc` to the two `environments` lists) | `gh issue view 1067 --json state` gives `CLOSED`. The master `Terraform ithc` leg has a successful apply. `az keyvault show -n cath-ithc` succeeds |
| `apim_suffix = "ithc"` merged; the plan shows only APIM resources | PR A (`env-config.tf` plus the temporary OTP gate), then PR B | In each PR's `Terraform ithc` job log (not posted to the PR, because `post-plan-to-pr` is aat/prod only): PR A gives `Plan: 12 to add, 0 to change, 0 to destroy`, PR B gives `Plan: 7 to add, 0 to change, 0 to destroy`. Every address is in the table in section 1. The aat, demo, perftest and prod plans show `No changes` (swagger `servers` is stripped on import) |
| Apply succeeds in ITHC | Master apply | Master `Terraform ithc` leg is green. `az apim api list -g cft-ithc-network-rg -n cft-api-mgmt-ithc --subscription DCD-CFTAPPS-ITHC -o table` shows `cath-api` (path `cath`) and `cath-otp-api`. `az apim api operation list --api-id cath-api ...` shows only `createPublication` and `healthCheck` |
| POST `/cath/publication` and GET `/cath/` return 401 without a token | API policy `validate-azure-ad-token` | `curl -s -o /dev/null -w '%{http_code}' -X POST "$GW/cath/publication"` gives `401`. `curl -s -o /dev/null -w '%{http_code}' "$GW/cath/"` gives `401` (`GW=https://cft-api-mgmt.ithc.platform.hmcts.net`). A token from an app without the role also gives 401 |
| `/cath/v1/publication` and `/cath/health` return 404 | Only the two operations in `apim-operations.json` are imported | `curl -s -o /dev/null -w '%{http_code}' -X POST "$GW/cath/v1/publication"` and `curl ... "$GW/cath/health"` both give `404` |
| Valid supplier token gives 201, not 502 | Token swap using the `cath-ithc` secrets and the self-assigned role | ITHC supplier apps are deferred (Q5), so use an existing non-prod test client that already holds `api.publisher.user` on the shared `cath-service-api` registration (the one used to verify #359), or a temporary one. Get a client-credentials token for it (`scope=api://$CATH_API_CLIENT_ID/.default`, secret from the environment, never a literal). POST a valid publication with the required `x-*` headers (for example `x-provenance: SNL`, and an `x-court-id` that exists in ithc) and get `201` with an artefact body. `GET $GW/cath/` with the same token gives `200` |
| Requests in `cath-apim-appinsights-ithc`, no Authorization logged | Dedicated App Insights, logger and diagnostic | KQL: `requests \| where timestamp > ago(1h) \| where url has "/cath/" \| project timestamp, name, resultCode, customDimensions` shows the 401, 404 and 201 calls. `requests \| where timestamp > ago(1h) \| where tostring(customDimensions) has_cs "Authorization"` returns 0 rows. `customDimensions` contains `Request-x-provenance` |

## 5. Test Scenarios

1. **Unauthenticated and unauthorised rejection.** POST `/cath/publication` and GET `/cath/` with no token, a tampered token, and a valid token without `api.publisher.user` all give 401 with APIM's "Access denied due to invalid OAuth information" body. App Insights shows no backend dependency call for these.
2. **Unexposed and legacy paths.** `POST /cath/v1/publication` and `GET /cath/health` give 404 from APIM.
3. **Happy path (PR A).** A valid non-prod test-client token on `POST /cath/publication` gives 201 with the artefact. `GET /cath/` gives 200. A second call within 45 minutes uses the cached APIM token, and its latency drops.
4. **Telemetry and redaction.** The calls from scenarios 1-3 appear in `cath-apim-appinsights-ithc` with the configured headers, and none has an `Authorization` dimension.
5. **Plan shape.** The PR A ithc plan has exactly 12 additions (rows 1-12, no OTP, no fragment, no testing-support). The PR B ithc plan has exactly 7 (rows 13-19). Both PRs show `No changes` in aat, demo, perftest and prod. After each apply, a re-plan shows `No changes`.
7. **OTP gateway (PR B).** `POST $GW/cath/otp/...` (operation paths from `resources/otp/swagger/api-swagger.json`) without a token gives 401. `az apim api list` shows `cath-otp-api`, and its operations are `sendOtpEmail` and `welcome`. Its requests appear in `cath-apim-appinsights-ithc` with no request body and no `Authorization`.
6. **Unit test.** `libs/api/openapi/committed-publisher-document.test.ts` passes with the regenerated `api-swagger.json` and the updated enum assertion. `publisher-document.test.ts` uses synthetic servers and needs no change.

No E2E spec: the Playwright suite has no ithc target, and #359 verified the gateway manually the same way.

## 6. Decisions (answered 2026-12-29)

1. **Old `cath-appinsights-logger`:** keep it in ithc, the same as the other non-prod environments. No Terraform change.
2. **Other `openapi.yaml` enums:** add `ithc` to every `environment` enum that lists the other non-prod environments.
3. **OTP API:** in scope. It ships in PR B.
4. **App registration:** ithc reuses the non-prod `cath-service-api` registration. The secrets are copied from `cath-aat`, and the self-assigned role only needs checking.
5. **ITHC supplier credentials:** deferred, not part of this ticket. The 201 check uses an existing non-prod test client.
6. **Sequencing:** separate from #1082. Two PRs: PR A for the publication API, then PR B for OTP.

## CLARIFICATIONS NEEDED

- Which non-prod test client (with `api.publisher.user` on `cath-service-api`) should be used for the 201 check? The plan assumes the one used for #359.
