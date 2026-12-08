## Implementation Tasks

### Decisions (before apply)
- [x] Clarification 1 (prod): included via `local.deploy_apim`, as the AC says (2026-12-02)
- [ ] Resolve Clarifications 3b (Entra tenant) and 8 (B2C policy owner) from plan.md. Record the answers in plan.md
- [x] Agree the API contract with #1320 (Daniel, 2026-12-01): `/notify/otp`, `api.request.b2c` on both checks, 429 for rate limit, 200 `text/plain` UUID. Recorded in plan.md
- [x] `api.request.b2c` on `cath-service-api` for APIM's identity: done by Daniel (central-app-registration#302, admin consent by platops)
- [ ] Grant `api.request.b2c` to the B2C caller app (SecureRESTClient, or a dedicated `cath-b2c-client` like PRE's `pre-b2c-client-<env>`). B2C follow-up

### Terraform
- [x] Guard every OTP resource on `local.deploy_apim` as the AC says (prod included; `deploy_apim_otp` allowlist dropped 2026-12-02). No `env-config.tf` change
- [x] Create `infrastructure/apim-policy-fragment.tf` with `azurerm_api_management_policy_fragment.jwt_validation`. Use `count = local.deploy_apim ? 1 : 0`, `provider = azurerm.cftapps`, `api_management_id = data.azurerm_api_management.cft[0].id`, `name = "${var.product}-jwt-validation"`, `format = "rawxml"`, and `templatefile()` with `tenant_id` and `client_id`
- [x] Create `infrastructure/apim-otp.tf`, `module.apim_api_otp`: `cath-otp-api`, path `cath/otp`, `service_url = "https://cath-api.${local.platform_domain}"`, `product_id = module.apim_product[0].product_id`, `swagger_url = file(...)`, `subscription_required = false`, `providers = { azurerm = azurerm.cftapps }`
- [x] Add `module.apim_api_otp_policy` to `apim-otp.tf`, using `templatefile()` with `tenant_id`, `client_id` and `key_vault_uri`, and `depends_on = [azurerm_key_vault_access_policy.apim, azurerm_api_management_policy_fragment.jwt_validation]`
- [x] Add the `local.apim_otp_operation_policies` `fileset` over `resources/otp/operation-policies/*.xml` (guarded to `{}`) and `azurerm_api_management_api_operation_policy.apim_otp_operation_policy`, with `depends_on` the fragment and `module.apim_api_otp_policy`. Add a comment saying why it uses a separate directory
- [x] Add `azurerm_api_management_api_diagnostic.otp`: `azurerm_api_management_logger.apim[0].id`, sampling 25%, `always_log_errors = true`, W3C, `body_bytes = 0` and the ticket's headers on all four blocks. Add a comment that bodies carry OTPs and must never be logged, and that `Authorization` must never be added

### APIM resources
- [x] Create `infrastructure/resources/policy-fragments/jwt-validation-fragment.xml`: `<fragment>` wrapping `validate-azure-ad-token` (`${tenant_id}`, audience `${client_id}`, required role `api.request.b2c`, 401)
- [x] Create `infrastructure/resources/otp/api-policy/api-policy.xml`: `<base />`, `include-fragment cath-jwt-validation`, then the Key Vault and client-credentials exchange copied from `resources/api-policy/api-policy.xml` with cache key `cathOtpAuth`, and the outbound 401/403 to 502 mapping. Keep the "no C# `$"..."`" comment
- [x] Create `infrastructure/resources/otp/operation-policies/sendOtpEmail.xml`: `<base />` first, then a `try/catch` read of `otp`, then `400` JSON responses for missing and for empty or whitespace, then `set-body {otp, email}`, then `rewrite-uri` (path agreed with #1320). No `${`, and no CORS
- [x] Create `infrastructure/resources/otp/operation-policies/welcome.xml` as a `<base />` passthrough
- [x] Create `infrastructure/resources/otp/swagger/api-swagger.json` (OpenAPI 3.0.3) with `POST /notify/otp` (`sendOtpEmail`, `OtpEmail` with `required: ["otp", "email"]`, `email` format `email`, responses 200 `text/plain` (UUID)/400/401/413/429/500/502), `GET /` (`welcome`, 200/401), `bearerAuth`, and **no `servers`**

### Verification
- [x] Scenario 1, static checks: `terraform fmt -check -recursive`, `terraform validate`, `xmllint --noout` on every new XML file, the `${`/`%{` grep on `file()`-loaded policies, operationIds matching filenames, and the SDS-reference grep returning nothing. Run 2026-12-01 (terraform 1.14 in Docker): all pass, except that `xmllint` rejects `resources/otp/api-policy/api-policy.xml`. It fails only on the raw policy expressions in the token exchange, copied unchanged from `resources/api-policy/api-policy.xml`, which fails `xmllint` the same way. APIM stores policies as rawxml
- [ ] Scenario 2, aat plan: the PR plan comment shows only create actions for the OTP addresses, and none for existing APIM resources
- [ ] Scenario 3: the ithc plan shows no OTP resources. The demo, perftest and prod plans show only the OTP additions
- [ ] Scenario 4: from VPN or AKS, `GET $GW/` and `GET $GW` with a valid token both return `200`
- [ ] Scenario 5: `POST $GW/notify/otp` with a valid body and token passes APIM. Use the APIM trace to confirm the rewritten URI, the body containing only `{otp, email}` and APIM's backend token. Record the backend status (`404` before PR #1403 is deployed, `502` until APIM's identity has `api.request.b2c`, then `200` with a UUID)
- [ ] Scenario 6: no token on GET and POST returns `401`
- [ ] Scenario 7: a garbage, expired, wrong-tenant or wrong-audience token returns `401`
- [ ] Scenario 8: a valid token without the required role returns `401`
- [ ] Scenario 9: no token plus `{}` on POST returns `401`, not `400`
- [ ] Scenario 10: `{}`, an email-only body, `""`, whitespace, an empty body, non-JSON and `[]` each return `400` JSON, with no backend request
- [ ] Scenario 11: confirm a backend 401/403 is mapped to `502` and `cathOtpAuth` is cleared (non-prod test, or review the policy if it cannot be induced)
- [ ] Scenario 12: App Insights `cath-apim-appinsights-aat` shows `cath-otp-api` requests including the 4xx, and no bodies or `Authorization`
- [ ] Scenario 13, no regression: `GET /cath/` returns `200`, `POST /cath/publication` without `x-provenance` returns `400`, and `GET /cath/testing-support/third-party` returns `200`
- [ ] Scenario 14, end-to-end (after #1320 and the B2C upload): AI CaTH reset journey from `/sign-in` sends the code email through `cath-otp-api` and lands on `/password-reset-success`; an OG CaTH reset still goes through SDS APIM

### B2C reset policy (drafted in `b2c-policy/`, not uploaded)
- [ ] Fill in `REPLACE_WITH_CATH_SERVICE_API_CLIENT_ID` and confirm the Entra tenant (`b2c-policy/README.md`, "Before upload")
- [ ] Grant the B2C `SecureRESTClient` app the caller role on `cath-service-api` (or create a separate client app and policy keys)
- [ ] Hand the drafts to the B2C policy owner for a PR to `hmcts/pip-b2c-configuration` and upload to the non-prod tenant (extension first, then entry point)

### Web app config (edited locally, not committed)
- [ ] `apps/web/helm/values.yaml` and `values.dev.yaml`: `B2C_POLICY_RESET_CREDENTIALS: B2C_1A_CATH_PASSWORD_RESET`, and `MEDIA_PASSWORD_RESET_LINK` pointing at CaTH's own `/b2c-forgot-password`. Merge and deploy only after the B2C policy is uploaded
