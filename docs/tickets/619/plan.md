# Technical Plan: #619 Create APIM OTP API for cath-service

## 1. Technical Approach

### Strategy

Add a second API, `cath-otp-api`, to the CFT APIM instance that cath already publishes `apps/api` through. It is modelled on the existing `apim-testing-support.tf`, which already does this for `cath-testing-support-api` (same instance, provider, product and logger, its own resource directory). It is not modelled on the pip SDS files directly. The pip `pip-publication-services` files supply the shape of the swagger, policy fragment and operation policies only. I fetched them with `gh api` and checked them: `tf-apim-api.tf`, `tf-apim-operations.tf`, `tf-apim-policy-fragment.tf`, `tf-apim-logger.tf`, plus `resources/{api-policy,operation-policies,policy-fragments,swagger}`.

The change is Terraform and APIM XML/JSON only. There are no changes to `apps/`, `libs/`, the database, pages or Welsh content.

### Verified against the repo

| Ticket claim | Repo reality | Status |
|---|---|---|
| `data.azurerm_api_management.cft` (count, `azurerm.cftapps`) | `infrastructure/data.tf`, `count = local.deploy_apim ? 1 : 0` | Correct |
| `module.apim_product[0].product_id` (`cath` product) | `infrastructure/apim.tf`, `name = "cath"`, subscription off | Correct |
| `data.azurerm_key_vault_secret.apim_tenant_id` / `apim_client_id` | `data.tf` (`app-tenant-id`, `cath-service-api-client-id`), counted | Correct |
| `azurerm_key_vault_access_policy.apim` | `keyvault-access.tf`, counted | Correct |
| `azurerm_api_management_logger.apim` (`cath-apim-appinsights-logger`) | `apim-logger.tf`, `${var.product}-apim-appinsights-logger`, counted | Correct (`var.product` = `cath`, from the `team:` annotation in `helm/cath-service/Chart.yaml` via cnp-githubactions-library) |
| `data.azurerm_key_vault.key_vault` | `keyvault.tf`, **not counted** (no `[0]`) | Correct, as the ticket uses it |
| `local.apim_name` / `apim_rg` / `deploy_apim` | `env-config.tf` | Correct |
| "`deploy_apim`: aat, demo, perftest; none for ithc" | `env_config.prod.apim_suffix = "prod"`, so **`deploy_apim` is also true for prod** | **Wrong**, see Discrepancy 1 |
| `apps/api` has no `/notify/otp` | Confirmed: `apps/api/src/routes/` has only `index.ts`, `locations.ts`, `publication.ts`, `v1/publication.ts`. No OTP route in any lib | Correct |
| `path = "cath/otp"` does not clash | `cath-api` is at `cath` with operations `/` and `/publication` only (`resources/apim-operations.json`). `cath/testing-support` already proves a nested path works under `cath` | No clash |
| `${var.product}-jwt-validation` = `cath-jwt-validation` | `var.product` = `cath` | Correct |
| azurerm supports `azurerm_api_management_policy_fragment` | `azurerm ~> 4.57` (`state.tf`) | Correct |

### Discrepancies in the ticket that the implementation must resolve

1. **Prod is included in `local.deploy_apim`.** The AC says "deployed for aat/demo/perftest, not ithc", but guarding on `local.deploy_apim` also deploys to `cft-api-mgmt-prod`. We need a decision (Clarification 1). **Resolved (2026-12-02):** guard on `local.deploy_apim` as the AC says, so prod is included. The bracketed "aat/demo/perftest" predates #1161. #1320 ships to prod regardless, the `api.request.b2c` role exists in prod (central-app-registration#302), and OG CaTH is unaffected (SDS APIM). Nothing can call it in prod until a Front Door route for `/cath/otp/*` and a prod B2C policy exist.
2. **`service_url` uses `${var.env}.platform.hmcts.net`.** This copies `apim-testing-support.tf`, which is non-prod only. `apim.tf` uses `local.platform_domain`, which is correct for prod (`cath-api.platform.hmcts.net`). Use `local.platform_domain`. If the OTP API ever goes to prod, `var.env` would produce a host that does not exist (`cath-api.prod.platform.hmcts.net`).
3. **Where the JWT fragment is included, and apply ordering.** The ticket's resource tree puts `include-fragment cath-jwt-validation` in the API policy. Its HCL, though, puts `depends_on = [fragment]` only on the operation policies, and the API policy depends only on the Key Vault access policy. That combination is an ordering bug. On the first apply, APIM rejects an API policy that references a fragment that does not exist yet. pip includes the fragment in each *operation* policy, not the API policy. Decision in this plan: include the fragment in the **API policy**, so any future operation without a policy file is still authenticated. Also add the fragment to the API-policy module's `depends_on`. Keep the `depends_on` on the operation policies as the AC asks.
4. **Ordering of the 400 check against the 401 check.** pip's `sendOtpEmail.xml` runs the otp check before `<base />`, but there JWT validation comes first through the fragment inside the same operation policy. With the fragment at API level (point 3), the otp check must come **after** `<base />`. Otherwise a request with no token and no otp returns 400 instead of 401, which breaks the AC "calls without a token return 401".
5. **Diagnostics body logging is unspecified.** The ticket's diagnostic sets no `body_bytes`. The body carries a one-time password and an email address. Set `body_bytes = 0` explicitly on all four blocks, so a later copy-paste from `apim-logger.tf` (8192 bytes in non-prod) cannot start logging OTPs. Never log `Authorization`.
6. **The swagger has `servers`.** pip's swagger lists `servers[0]` = the pip backend. `apim.tf` documents that APIM can take the backend URL from `servers[0]` on import. The OTP swagger must have no `servers` block, or `servers` must be stripped as `apim.tf` does.
7. **The pip fragment uses `validate-jwt` with `openid-config`. cath uses `validate-azure-ad-token`.** Use `validate-azure-ad-token`, so cath stays consistent. It takes `tenant-id` directly and handles the v1 and v2 issuers. The required role differs from cath-api's `api.publisher.user` (pip uses `api.request.b2c`). See Clarification 3.
8. **CORS.** The pip operation policies add `<cors>` with origin `*`. The caller is server-to-server (B2C or another backend), so CORS is unnecessary and widens exposure. Omit it unless Clarification 4 says otherwise.

### Architecture

```
B2C policy B2C_1A_CATH_PASSWORD_RESET (pip-b2c-configuration, drafted in b2c-policy/)
   │  token A: client credentials as the SecureRESTClient app,
   │           aud = cath-service-api client id, role = <caller role, TBC>
   ▼
cft-api-mgmt-<suffix>   path /cath/otp            product "cath" (rate-limit-by-key 600/min)
   │  API policy:  include-fragment cath-jwt-validation  → 401 on missing/invalid token A
   │               client-credentials token exchange     → token B (as resources/api-policy/api-policy.xml)
   │  op policy (sendOtpEmail): <base/> → otp present/non-empty check → 400
   │                            set-body {otp, email} → rewrite-uri (path per #1320)
   ▼
service_url = https://cath-api.${local.platform_domain}
   POST /notify/otp (#1320): authenticateApi checks token B (backend role, see #1320)
   → validates otp + email → per-recipient rate limit → GOV.UK Notify
```

### Key considerations

- **Nothing is duplicated.** Only new resources are added. Existing files are touched only to add one local to `env-config.tf`.
- **Token cache key.** The existing API policy caches the backend token under `cathAuth`. The APIM internal cache is instance-wide. If the OTP backend is `cath-api` with the same scope, reusing `cathAuth` is correct and saves a token call. If the backend or scope differs, the key must be different (`cathOtpAuth`). Default: use `cathOtpAuth`, so a scope change cannot hand one API the other's token.
- **The API policy XML is duplicated.** The OTP API policy is the existing `resources/api-policy/api-policy.xml` with the inline `validate-azure-ad-token` swapped for `include-fragment` and a different cache key. A shared file is not possible without changing `cath-api`'s policy, which the AC forbids. So this duplication is accepted.
- **Public reachability differs by environment.** `cft-api-mgmt.aat.platform.hmcts.net` resolves publicly to Azure Front Door, and it does serve cath's API: an unauthenticated `GET /cath/` from outside the VPN returns APIM's own `401` (checked 2026-11-30). In **prod**, Front Door returns 404 for cath's API (see `.github/workflows/workflow.prod.yml`). This matters because B2C calls the OTP API from Microsoft's public infrastructure, not from inside HMCTS: the OTP API must be publicly routable in every environment where a B2C policy calls it. Before prod, the Front Door route for `cft-api-mgmt.platform.hmcts.net` needs to serve `/cath/otp/*`.

### Related work: #1320 (backend) and the B2C reset policy (caller)

`cath-otp-api` is the middle of a three-part chain. #619 only delivers the middle part.

| Part | Delivered by | Status |
|---|---|---|
| Caller: B2C reset policy that generates the OTP and calls APIM | `hmcts/pip-b2c-configuration`, uploaded to the B2C tenant by its admins | Drafted locally in `docs/tickets/619/b2c-policy/` (not uploaded, no PR) |
| Gateway: `cath-otp-api` on CFT APIM | #619 (this ticket) | Planned |
| Backend: `POST /notify/otp` on `cath-api` → GOV.UK Notify | #1320, PR #1403 (alao-daniel) | In review. Does not block this ticket (agreed with Daniel 2026-12-01) |

**Why a separate B2C policy.** AI CaTH uses OG CaTH's B2C tenant and, until now, OG CaTH's reset policy `B2C_1A_PASSWORD_RESET` (`pip-frontend` `authentication-config.json` sets `FORGOT_PASSWORD_POLICY` to the same name). That policy calls `https://sds-api-mgmt.staging.platform.hmcts.net/pip/publication-services/notify/otp`. Repointing it at CFT would move OG CaTH's live resets onto AI CaTH's backend. Instead, AI CaTH gets its own copy, `B2C_1A_CATH_PASSWORD_RESET`, and `apps/web/helm/values*.yaml` set `B2C_POLICY_RESET_CREDENTIALS` to it. OG CaTH is untouched.

**Rollout order.** The helm change makes AI CaTH's "Forgotten your password?" use the new policy name. Deploy it only after the policy is uploaded, or the reset journey fails with a B2C "policy not found" error. AI CaTH is not live, so this only affects testers in aat.

**What #1320 settles for this plan.**
- Backend: `cath-api` at `/notify/otp` (agreed with Daniel). `service_url` above stands, and no `rewrite-uri` path change is needed.
- Backend token: same backend and scope as `cath-api`, so reusing `cathAuth` would be safe. This plan keeps `cathOtpAuth`; the cost is one extra token fetch per 45 minutes.
- `email` validation: done by the backend (400). APIM checks only `otp`, as this ticket's AC says.

**Two role checks, at two hops.** The backend never sees the caller's token; APIM replaces it.

| | Caller role (this ticket) | Backend role (#1320) |
|---|---|---|
| Checked by | `cath-jwt-validation` fragment | `authenticateApi` in `apps/api` |
| Token | A, from B2C's `SecureRESTClient` app | B, from APIM's own identity |
| Role | `api.request.b2c`, the role OG CaTH already uses | `api.request.b2c` (PR #1403: `authenticateApi(API_ROLE.B2C)`) |
| Who must hold it | B2C's `SecureRESTClient` app | APIM's identity, i.e. the `cath-service-api-client-id` app it gets token B as |
| If wrong | `401` to B2C | backend `403` "Insufficient permissions", mapped to `502` by APIM |

Both checks stay (agreed with Daniel), so **both apps need `api.request.b2c`**. Today token B only carries `api.publisher.user`, so until platops grant the role to APIM's identity every `POST /notify/otp` through APIM returns `502`. This is likely the 403 Daniel is already chasing platops about.

**Contract agreed with #1320 (Daniel, 2026-12-01; checked against PR #1403):**
- Path `/notify/otp`.
- `email` is required in the request schema (format `email`). APIM still only enforces `otp`; the backend validates both.
- Responses: `200` `text/plain` with the reference UUID only (PR #1403 sends `result.referenceId`), `400` validation or Notify error, `401`, `413` body too large (in PR #1403, not in Daniel's list), `429` rate limited, `500` unexpected error, `502` backend rejected APIM's token. Through APIM a missing caller role is `401`, so `403` is not listed.
- #1320's own AC still says the 200 body is `OTP email successfully sent with referenceId: <id>`; PR #1403 returns only the UUID. B2C ignores the body (the send-code profile has no output claims), so either works. Not yet checked against pip's `B2cNotificationController` (GitHub API rate limit).

**What the B2C policy does with responses.** The send-code call is marked `ContinueOnError="true"`. B2C shows the "enter code" screen whatever APIM or the backend returns, so the user gets no error, just no email. Kept as is, to match OG CaTH (agreed with Daniel). Error body shapes therefore matter less than logging: every non-2xx on `cath-otp-api` must be visible in App Insights (`always_log_errors = true` covers this).

**Code expiry.** The policy sets `CodeExpirationInSeconds = 600` (10 minutes). #379 says 20 minutes. Not this ticket's to fix, but the B2C draft keeps 600 until someone decides.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

### File structure

```
infrastructure/
├── apim-otp.tf                         # NEW: api, api policy, operation policies, diagnostic
├── apim-policy-fragment.tf             # NEW: cath-jwt-validation fragment
└── resources/
    ├── policy-fragments/
    │   └── jwt-validation-fragment.xml # NEW: templatefile(tenant_id, client_id)
    └── otp/
        ├── api-policy/api-policy.xml   # NEW: templatefile(tenant_id, client_id, key_vault_uri)
        ├── swagger/api-swagger.json    # NEW: no servers block
        └── operation-policies/
            ├── sendOtpEmail.xml        # NEW: file(), no ${} placeholders
            └── welcome.xml             # NEW: file(), passthrough
```

### Resources

| Address | Notes |
|---|---|
| `azurerm_api_management_policy_fragment.jwt_validation[0]` | `api_management_id = data.azurerm_api_management.cft[0].id`, `name = "${var.product}-jwt-validation"`, `format = "rawxml"`, `provider = azurerm.cftapps` |
| `module.apim_api_otp[0]` | `cnp-module-api-mgmt-api`. Name `cath-otp-api`, path `cath/otp`, `service_url = "https://cath-api.${local.platform_domain}"`, `product_id = module.apim_product[0].product_id`, `swagger_url = file(...)`, `subscription_required = false` |
| `module.apim_api_otp_policy[0]` | `cnp-module-api-mgmt-api-policy`, `templatefile()` with `tenant_id`, `client_id`, `key_vault_uri`. `depends_on = [azurerm_key_vault_access_policy.apim, azurerm_api_management_policy_fragment.jwt_validation]` |
| `azurerm_api_management_api_operation_policy.apim_otp_operation_policy["sendOtpEmail" \| "welcome"]` | `for_each` over `fileset(path.module, "resources/otp/operation-policies/*.xml")`, guarded to `{}`. `depends_on` the fragment and `module.apim_api_otp_policy` |
| `azurerm_api_management_api_diagnostic.otp[0]` | `identifier = "applicationinsights"`, `api_management_logger_id = azurerm_api_management_logger.apim[0].id`, `sampling_percentage = 25.0`, `always_log_errors = true`, `body_bytes = 0` on every block, headers as in the ticket |

All of these use `count = local.deploy_apim ? 1 : 0` (or the equivalent guarded `for_each`) and `provider = azurerm.cftapps` / `providers = { azurerm = azurerm.cftapps }`.

### XML content

- `jwt-validation-fragment.xml`: `<fragment><validate-azure-ad-token tenant-id="${tenant_id}" header-name="Authorization" failed-validation-httpcode="401" failed-validation-error-message="Access denied due to invalid OAuth information"><audiences><audience>${client_id}</audience></audiences><required-claims><claim name="roles" match="any"><value>ROLE_TBC</value></claim></required-claims></validate-azure-ad-token></fragment>`
- `otp/api-policy/api-policy.xml`: `<base />`, then `<include-fragment fragment-id="cath-jwt-validation" />`, then the Key Vault plus client-credentials exchange and the outbound 401/403 → 502 mapping, copied from `resources/api-policy/api-policy.xml`. The cache key is `cathOtpAuth`. Keep the "never use C# `$"..."`" comment. All C# string literals inside attributes stay `&quot;`-escaped as in the original.
- `sendOtpEmail.xml`: `<base />`. Then a `set-variable` that safely reads `otp`, with `try/catch` around `Body.As<JObject>(preserveContent: true)` so a null, non-JSON or array body gives `""`. Then a `choose` returning `400` with `Content-Type: application/json` and a JSON message for "missing" or "empty/whitespace". Then `set-body` `{otp, email}`, then `rewrite-uri` (target TBC, Clarification 2). Loaded with `file()`, so `${` must not appear in this file.
- `welcome.xml`: `<base />` passthrough, the same as `resources/operation-policies/healthCheck.xml`.

### Swagger (`resources/otp/swagger/api-swagger.json`)

OpenAPI 3.0.3, adapted from pip:

- `POST /notify/otp`, `operationId: sendOtpEmail`. The request body `OtpEmail { otp: string, email: string (format email) }` has `required: ["otp", "email"]`, matching #1320. Responses are 200 (`text/plain`, the reference UUID), 400, 401, 413, 429, 500 and 502, as agreed with #1320.
- `GET /`, `operationId: welcome`. Responses are 200 and 401.
- `bearerAuth` security scheme. **No `servers`.**

The operationIds must match the operation-policy filenames exactly, or the apply fails.

### API endpoints (gateway)

| Method | Gateway URL (aat) | Backend |
|---|---|---|
| GET | `https://cft-api-mgmt.aat.platform.hmcts.net/cath/otp/` | `https://cath-api.aat.platform.hmcts.net/` (exists, `apps/api/src/routes/index.ts`) |
| POST | `https://cft-api-mgmt.aat.platform.hmcts.net/cath/otp/notify/otp` | `https://cath-api.aat.platform.hmcts.net/notify/otp` (#1320, PR #1403) |

The POST gateway URL is the `ServiceUrl` in the B2C draft. If the path changes, change both.

Through APIM, `POST` goes through three stages: `404` until PR #1403 is deployed to aat, then `502` until APIM's identity holds `api.request.b2c`, then `200`. None of this blocks building or merging #619.

### Database

No changes.

## 3. Error Handling & Edge Cases

| Case | Handling |
|---|---|
| No `Authorization` header | The fragment returns `401` before any backend or Key Vault call |
| Malformed, expired or wrong-tenant token | `401` from `validate-azure-ad-token` |
| Valid token, wrong audience (for example a token for another app) | `401` |
| Valid token, missing required role | `401` (the policy uses `failed-validation-httpcode="401"`, the same as cath-api) |
| No token and no `otp` | `401`, because the otp check runs after `<base />` (Discrepancy 4) |
| Body missing `otp` | `400` `{"message":"OTP must be present in the request body."}` |
| `otp` is `""` or whitespace | `400` `{"message":"OTP value must not be empty."}` |
| Empty body, non-JSON body or JSON array | `400`, not `500`. The `try/catch` in the `set-variable` expression prevents `Body.As<JObject>()` throwing into `on-error` |
| `otp` is a number or boolean | Coerced to a string by `Value<string>()`. Accepted (Clarification 5 if it should be rejected) |
| `email` missing | Forwarded as `null`, as pip does. Clarification 5 |
| The backend rejects APIM's token (401/403) | The outbound policy drops `cathOtpAuth` and returns `502`, as `cath-api` does |
| Backend has no `/notify/otp` | `404` passes through. This is expected until the backend exists, and is not an APIM fault |
| APIM managed identity lacks Key Vault `Get` | `send-request` fails and APIM returns `500`. The existing `azurerm_key_vault_access_policy.apim` covers this, and `depends_on` orders it |
| `templatefile()` escaping | Only `${tenant_id}`, `${client_id}` and `${key_vault_uri}` may appear in templated files. A literal `${` or `%{` anywhere (including in C# `$"..."` interpolation) breaks rendering or is silently substituted. Operation policies use `file()`, so the opposite applies: a `${...}` left in them reaches APIM unrendered. Grep for both before plan |
| `fileset` on an empty or missing directory | Returns an empty set, so nothing is applied and there is no error. Silently not applying `sendOtpEmail` would drop the 400 check, so check that the plan lists both keys |
| Operation-policy filename not an operationId | The apply fails. The filenames `sendOtpEmail.xml` and `welcome.xml` must match the swagger |
| ithc (and any env with `deploy_apim = false`) | All `count`s are 0 and the `for_each` is `{}`. `[0]` indexing only appears inside guarded expressions or counted resources, the same pattern as `apim-testing-support.tf` |
| First-apply ordering | Fragment, then API, then API policy (`depends_on` fragment and KV access), then operation policies (`depends_on` fragment and API policy), then the diagnostic. The diagnostic depends implicitly on `module.apim_api_otp` |
| Fragment deletion while still referenced | APIM refuses to delete a fragment that a policy includes. If this is ever torn down, remove the policies first. Note this in a comment |
| Path routing | `cath/otp` is a longer prefix than `cath`, so APIM routes `/cath/otp/*` to `cath-otp-api`. `cath-api` must never gain an `/otp` operation |
| Rate limit | The `cath` product policy (600 per minute per `azp`) also applies to OTP calls. This is acceptable, and noted |

## 4. Acceptance Criteria Mapping

| AC | Satisfied by | Verified by |
|---|---|---|
| Uses `local.apim_name`, `local.apim_rg`, `azurerm.cftapps`, with no SDS references | Every new resource and module in `apim-otp.tf` and `apim-policy-fragment.tf` | `grep -rn "sds-api-mgmt\|ss-.*-network-rg\|sds_apim" infrastructure` returns nothing. Code review checks `provider`/`providers` on each block |
| Existing data sources, product, KV access and logger reused | References only. No new `data`, `module "apim_product"`, access policy or logger | `terraform plan` (aat) shows no new `data`/logger/product/access-policy resources |
| `cath-otp-api` under the `cath` product with the OTP spec | `module.apim_api_otp`, `product_id = module.apim_product[0].product_id` | Plan shows `module.apim_api_otp[0]...` with the product link. After apply: APIM portal → Products → cath lists `CaTH OTP API` |
| API policy via `templatefile()` with `tenant_id`, `client_id`, `key_vault_uri` | `module.apim_api_otp_policy` | Plan shows the rendered XML (values are sensitive or redacted). Portal shows the API policy |
| `cath-jwt-validation` fragment on `data.azurerm_api_management.cft[0].id` | `apim-policy-fragment.tf` | Plan shows `azurerm_api_management_policy_fragment.jwt_validation[0]` with name `cath-jwt-validation`. Portal → Policy fragments |
| `sendOtpEmail` and `welcome` from `resources/otp/operation-policies/`, `depends_on` the fragment, `cath-api` policies unchanged | `azurerm_api_management_api_operation_policy.apim_otp_operation_policy` | Plan shows exactly two new keys, with no change to `apim_operation_policy["createPublication"\|"healthCheck"]` |
| 25% diagnostics on `azurerm_api_management_logger.apim` | `azurerm_api_management_api_diagnostic.otp` | Plan shows `sampling_percentage = 25` and the logger id. App Insights `cath-apim-appinsights-aat` gets requests for `cath-otp-api` |
| Guarded by `deploy_apim` (aat, demo, perftest, prod, not ithc) | `local.deploy_apim` (Discrepancy 1) | The ithc PR plan shows no OTP resources. The prod plan shows only the OTP additions |
| aat plan shows only the new OTP resources | Additive change only | The aat plan comment on the PR lists only create actions for the addresses in §2, with no update or replace |
| Reachable through `cft-api-mgmt-stg` with a valid token | Welcome passthrough | `curl -H "Authorization: Bearer $TOKEN" https://cft-api-mgmt.aat.platform.hmcts.net/cath/otp/` returns `200` with the cath-api welcome JSON (run from VPN or AKS) |
| No or invalid token returns 401 | Fragment | curl with no header, garbage and an expired token each return `401` |
| `POST /notify/otp` with no or empty `otp` returns 400 from APIM | `sendOtpEmail.xml` | curl with `{}`, `{"otp":""}` and `{"email":"a@b.c"}` each return `400` with the JSON message. The APIM trace or App Insights shows no backend request |

## 5. Test Scenarios

This is infrastructure-only, so there are no Vitest or Playwright tests. Each scenario is a static check, a plan check or a manual curl against aat. `$GW = https://cft-api-mgmt.aat.platform.hmcts.net/cath/otp`. `$TOKEN` is a client-credentials token for `api://<cath-service-api-client-id>/.default` from an app that has the required role.

1. **Static checks.** `terraform fmt -check -recursive infrastructure` and `terraform validate`. Check that every `.xml` file is well-formed (`xmllint --noout`). The `${`/`%{` grep from §3 passes. The swagger operationIds match the operation-policy filenames.
2. **Plan diff (aat).** Only create actions for the OTP addresses. Nothing for `module.apim_api`, `module.apim_api_policy`, `module.apim_product`, `apim_operation_policy`, `azurerm_api_management_logger.*`, `azurerm_api_management_api_diagnostic.cath` or `testing_support`.
3. **Plan diff (ithc and prod).** No OTP resources (subject to Clarification 1). demo and perftest show the same additions as aat.
4. **Happy path, welcome.** `GET $GW/` with a valid token returns `200`. Also check `$GW` without the trailing slash.
5. **Happy path, send OTP.** `POST $GW/notify/otp` with `{"otp":"123456","email":"x@example.com"}` and a valid token passes APIM. The response depends on the backend: `404` until PR #1403 is deployed to aat, `502` while APIM's identity lacks `api.request.b2c`, then `200` with a UUID. A `502` here proves APIM authenticated the caller and forwarded the request, which is all #619 controls. Record which stage was seen. The `200` part waits on #1320 and the platops role grant. `GET` (scenario 4) does not. The APIM trace shows the rewritten URI, a body of only `{otp, email}`, and the backend `Authorization` replaced by APIM's token.
6. **Auth: no token.** `GET $GW/` and `POST $GW/notify/otp` with no header return `401`.
7. **Auth: invalid token.** A garbage string, an expired token, a token from another tenant and a token for another audience each return `401`.
8. **Auth: missing role.** A valid token for the right audience but without the required role returns `401`.
9. **Auth before validation.** `POST $GW/notify/otp` with no token and `{}` returns `401`, not `400`.
10. **OTP validation.** With a valid token: `{}`, `{"email":"x@example.com"}`, `{"otp":""}`, `{"otp":"   "}`, an empty body, `not json` and `[]` each return `400` with `Content-Type: application/json`. None of them produce a backend request.
11. **Backend token rejected.** Revoke or misconfigure the backend scope in a non-prod env (or check by reading the policy) and confirm a backend 401 is mapped to `502` and the cache key is cleared.
12. **Diagnostics.** After scenarios 4 to 10, App Insights `cath-apim-appinsights-aat` has requests for `cath-otp-api`, including every 4xx (`always_log_errors`). No request or response bodies appear, and no `Authorization` header.
13. **No regression on cath-api.** `GET https://cft-api-mgmt.aat.platform.hmcts.net/cath/` with a publisher token still returns `200`. A `POST /cath/publication` without `x-provenance` still returns `400`. The testing-support `GET /cath/testing-support/third-party` still returns `200`.
14. **End-to-end password reset (after #1320 and the B2C upload).** On AI CaTH in aat: `/sign-in` → "With a Court and tribunal hearings account" → Continue → "Forgotten your password?" → enter a test account's email → Send verification code. The code email arrives from AI CaTH's Notify template. App Insights shows the request on `cath-otp-api` and on `cath-api` `/notify/otp`. Enter the code, set a new password, and land on `/password-reset-success`. Repeat the reset from OG CaTH (`pip-frontend` staging) and confirm it still goes through SDS APIM, with no request on `cath-otp-api`.

## CLARIFICATIONS NEEDED

1. ~~**Prod.**~~ **Resolved (2026-12-02):** included, via `local.deploy_apim` (see Discrepancy 1). Original question: `local.deploy_apim` is true for prod (`apim_suffix = "prod"`), which contradicts the AC. Should OTP go to `cft-api-mgmt-prod` now, or be limited to aat, demo and perftest with `local.deploy_apim_otp`? Daniel's view is "all envs" (aat, demo, perftest, prod; ithc has no APIM). The AC's own instruction (guard on `local.deploy_apim`) includes prod, so the allowlist was dropped. Prod still needs the Front Door route in clarification 10 before B2C could reach it.
2. ~~**Backend target.**~~ **Resolved by #1320:** `cath-api`, built under #1320. Still open there: `/notify/otp` or `/v1/notify/otp` (#1320 open question 4), which sets `rewrite-uri` and the B2C draft's `ServiceUrl`.
3. ~~**Caller role.**~~ **Resolved:** `api.request.b2c`, the same role the backend checks in PR #1403. Still open: does `api.request.b2c` exist on the `cath-service-api` app registration, and should B2C's existing `SecureRESTClient` app be granted it, or a separate client app created with new policy keys?
3a. ~~**Backend role.**~~ **Resolved with Daniel:** both checks stay, so APIM's identity also needs `api.request.b2c`. **Done:** hmcts/central-app-registration#302 (merged 2026-11-25) defines and self-grants `api.request.b2c` on `cath-service-api-non-prod` and `-prod`, with admin consent from platops. Daniel's endpoint returns 200 with that token. Raise it with platops together with Daniel's 403: grant `api.request.b2c` on `cath-service-api` to both the B2C client app and APIM's identity.
3b. **Entra tenant.** The B2C policy requests token A from tenant `531ff96d-0ae9-462a-8d2d-bec7c0b42082`. This only works if `cath-service-api` is registered in that tenant, i.e. if `app-tenant-id` in `cath-aat` Key Vault has that value. Not checked.
4. **CORS.** pip allows `*` origins on both operations. Is any browser caller expected? This plan omits CORS.
5. **Request contract.** Must `email` be present and valid at the APIM layer, or only `otp` (as the AC says)? Should a non-string `otp` be rejected?
6. ~~**Backend token scope.**~~ **Resolved by #1320:** the backend is `cath-api`, so the same scope secret is correct and reusing `cathAuth` would be safe. This plan keeps `cathOtpAuth` for isolation; switch to `cathAuth` if one fewer token fetch is preferred.
7. **Sampling.** 25% follows pip. cath-api and testing-support log 100%. Is 25% intended for a low-volume, security-relevant endpoint? Errors are always logged either way. Because B2C ignores send-code errors (`ContinueOnError="true"`), these logs are the only place a failure shows up; consider 100%.
8. **B2C policy owner.** Who reviews and uploads `B2C_1A_CATH_PASSWORD_RESET` (non-prod, then prod) to the B2C tenant? `hmcts/pip-b2c-configuration` has no deploy pipeline and is maintained by the OG CaTH team (PUB- tickets). The drafts and upload order are in `docs/tickets/619/b2c-policy/README.md`.
9. **Code expiry.** The B2C policy expires codes after 10 minutes; #379 says 20. Which is right?
10. **Prod reachability.** In prod, Front Door returns 404 for cath's API on `cft-api-mgmt.platform.hmcts.net`. B2C calls over the public internet, so before prod someone has to add a Front Door route for `/cath/otp/*`. Who owns that?
