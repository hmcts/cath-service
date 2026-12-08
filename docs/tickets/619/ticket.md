# #619: Create APIM OTP API for cath-service

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-05-14T12:02:25Z
**Updated:** 2026-11-30T14:12:32Z

## Description

## Overview

Register an OTP (One-Time Password) API for cath-service in Azure API Management (APIM). This follows the API pattern of [pip-publication-services](https://github.com/hmcts/pip-publication-services/tree/master/infrastructure), but publishes through the **CNP/CFT APIM instance (`cft-api-mgmt-<env>`) that cath already uses**, not the SDS instance (`sds-api-mgmt-<env>`) that pip uses.

cath already publishes `apps/api` through CFT APIM (`infrastructure/apim.tf`, `apim-operation.tf`, `apim-logger.tf`, `data.tf`, `env-config.tf`). This story adds the OTP API alongside it and reuses the existing APIM instance lookup, provider, product, secrets, Key Vault access and logger. It does not create a second set of them.

This story builds on the base APIM infrastructure pattern defined in #359.

---

## Background

pip-publication-services registers its main API in **SDS** APIM with:
- A reusable JWT validation policy fragment (`azurerm_api_management_policy_fragment`)
- An API-level policy applying JWT validation and the client credentials token exchange
- Per-operation policies for `sendOtpEmail` (`POST /notify/otp`) and `welcome` (`GET /`)
- Application Insights diagnostics via the central `sds-api-mgmt-<env>-logger`

cath must provide the same OTP API using the **CNP/CFT** setup already in this repo:

| | pip-publication-services (SDS) | cath-service (CNP/CFT — use this) |
|---|---|---|
| APIM instance | `sds-api-mgmt-${local.env}` | `local.apim_name` = `cft-api-mgmt-<apim_suffix>` |
| Resource group | `ss-${local.env}-network-rg` | `local.apim_rg` = `cft-${var.env}-network-rg` |
| Data source | `data.azurerm_api_management.sds_apim` | `data.azurerm_api_management.cft` (existing, `provider = azurerm.cftapps`) |
| Provider | default | `azurerm.cftapps` on every APIM resource and module |
| Environments | stg, demo, test, sbox, prod | `local.deploy_apim` (existing): aat→stg, demo, perftest→test; none for ithc |
| Product | data lookup `pip-product-${env}` | `module.apim_product[0].product_id` (existing `cath` product) |
| Client ID for JWT | `app-pip-id` secret | `data.azurerm_key_vault_secret.apim_client_id` (`cath-service-api-client-id`, existing) |
| Tenant ID | `data.azurerm_client_config.current` | `data.azurerm_key_vault_secret.apim_tenant_id` (`app-tenant-id`, existing) |
| Logger | `sds-api-mgmt-${env}-logger` | `azurerm_api_management_logger.apim` (`cath-apim-appinsights-logger`, existing) |
| Placeholder substitution | `replace()` on `{TENANT_ID}` etc. | `templatefile()` with `${tenant_id}`, `${client_id}`, `${key_vault_uri}` (as `apim.tf`) |
| File naming | `tf-apim-*.tf` | `apim-*.tf` |

---

## Terraform Changes

No new APIM instance, product, data sources, locals or Key Vault access are needed. These already exist and must be reused:
- `data.azurerm_api_management.cft`
- `module.apim_product`
- `data.azurerm_key_vault_secret.apim_tenant_id` / `apim_client_id`
- `azurerm_key_vault_access_policy.apim`
- `azurerm_api_management_logger.apim`
- `local.apim_name` / `apim_rg` / `deploy_apim`

### `infrastructure/apim-otp.tf` (new)

```hcl
module "apim_api_otp" {
  count  = local.deploy_apim ? 1 : 0
  source = "git::https://github.com/hmcts/cnp-module-api-mgmt-api?ref=master"

  providers = {
    azurerm = azurerm.cftapps
  }

  api_mgmt_name = local.apim_name
  api_mgmt_rg   = local.apim_rg
  name          = "cath-otp-api"
  display_name  = "CaTH OTP API"
  path          = "cath/otp"
  revision      = "1"
  protocols     = ["https"]
  service_url   = "https://cath-api.${var.env}.platform.hmcts.net"
  product_id    = module.apim_product[0].product_id

  content_format = "openapi+json"
  swagger_url    = file("${path.module}/resources/otp/swagger/api-swagger.json")

  subscription_required = false
}

module "apim_api_otp_policy" {
  count  = local.deploy_apim ? 1 : 0
  source = "git::https://github.com/hmcts/cnp-module-api-mgmt-api-policy?ref=master"

  providers = {
    azurerm = azurerm.cftapps
  }

  api_mgmt_name = local.apim_name
  api_mgmt_rg   = local.apim_rg
  api_name      = module.apim_api_otp[0].name

  api_policy_xml_content = templatefile("${path.module}/resources/otp/api-policy/api-policy.xml", {
    tenant_id     = data.azurerm_key_vault_secret.apim_tenant_id[0].value
    client_id     = data.azurerm_key_vault_secret.apim_client_id[0].value
    key_vault_uri = data.azurerm_key_vault.key_vault.vault_uri
  })

  depends_on = [azurerm_key_vault_access_policy.apim]
}
```

`path` and `service_url` must be confirmed against the backend that serves the OTP endpoint (see Dependencies). `path` must not clash with the existing `cath` API's operations.

### `infrastructure/apim-policy-fragment.tf` (new)

```hcl
resource "azurerm_api_management_policy_fragment" "jwt_validation" {
  count    = local.deploy_apim ? 1 : 0
  provider = azurerm.cftapps

  api_management_id = data.azurerm_api_management.cft[0].id
  name              = "${var.product}-jwt-validation"
  format            = "rawxml"
  description       = "Validates the caller's Entra ID token"
  value = templatefile("${path.module}/resources/policy-fragments/jwt-validation-fragment.xml", {
    tenant_id = data.azurerm_key_vault_secret.apim_tenant_id[0].value
    client_id = data.azurerm_key_vault_secret.apim_client_id[0].value
  })
}
```

### OTP operation policies (in `apim-otp.tf`)

Use a **separate** directory. The existing `apim-operation.tf` applies every file in `resources/operation-policies/*.xml` to `cath-api`, and a file whose name is not an operationId of that API fails the apply.

```hcl
locals {
  apim_otp_operation_policies = local.deploy_apim ? {
    for file in fileset(path.module, "resources/otp/operation-policies/*.xml") :
    trimsuffix(basename(file), ".xml") => file("${path.module}/${file}")
  } : {}
}

resource "azurerm_api_management_api_operation_policy" "apim_otp_operation_policy" {
  for_each = local.apim_otp_operation_policies
  provider = azurerm.cftapps

  api_name            = module.apim_api_otp[0].name
  api_management_name = local.apim_name
  resource_group_name = local.apim_rg
  operation_id        = each.key
  xml_content         = each.value

  depends_on = [azurerm_api_management_policy_fragment.jwt_validation]
}
```

### Diagnostics (in `apim-otp.tf`)

```hcl
resource "azurerm_api_management_api_diagnostic" "otp" {
  count    = local.deploy_apim ? 1 : 0
  provider = azurerm.cftapps

  identifier               = "applicationinsights"
  api_name                 = module.apim_api_otp[0].name
  api_management_name      = local.apim_name
  resource_group_name      = local.apim_rg
  api_management_logger_id = azurerm_api_management_logger.apim[0].id

  sampling_percentage       = 25.0
  always_log_errors         = true
  log_client_ip             = true
  verbosity                 = "verbose"
  http_correlation_protocol = "W3C"

  frontend_request  { headers_to_log = ["content-type", "accept"] }
  frontend_response { headers_to_log = ["content-type", "content-length"] }
  backend_request   { headers_to_log = ["content-type", "accept"] }
  backend_response  { headers_to_log = ["content-type", "content-length"] }
}
```

---

## New Resources

```
infrastructure/resources/
├── policy-fragments/
│   └── jwt-validation-fragment.xml     # Reusable fragment: validate-azure-ad-token (${tenant_id}, ${client_id})
└── otp/
    ├── api-policy/
    │   └── api-policy.xml              # include-fragment cath-jwt-validation + client credentials token exchange (as resources/api-policy/api-policy.xml)
    ├── swagger/
    │   └── api-swagger.json            # OpenAPI spec: POST /notify/otp (sendOtpEmail), GET / (welcome)
    └── operation-policies/
        ├── sendOtpEmail.xml            # Validates otp present and non-empty (400 otherwise), forwards {otp, email}
        └── welcome.xml                 # Passthrough health operation
```

All XML rendered with `templatefile()` must use `${...}` placeholders and must not use C# `$"..."` interpolation (see the comment in the existing `resources/api-policy/api-policy.xml`).

---

## Acceptance Criteria

- [ ] All OTP APIM resources use the existing CNP/CFT instance: `local.apim_name`, `local.apim_rg`, `provider = azurerm.cftapps`. Nothing references `sds-api-mgmt`, `ss-<env>-network-rg` or `data.azurerm_api_management.sds_apim`
- [ ] Existing data sources, product, Key Vault access policy and logger are reused, not duplicated
- [ ] `cnp-module-api-mgmt-api` registers `cath-otp-api` under the existing `cath` product (`module.apim_product[0].product_id`), with the OTP OpenAPI spec
- [ ] `cnp-module-api-mgmt-api-policy` applies the OTP API policy via `templatefile()` with `tenant_id`, `client_id`, `key_vault_uri`
- [ ] A `cath-jwt-validation` policy fragment is created on `data.azurerm_api_management.cft[0].id`
- [ ] Operation policies for `sendOtpEmail` and `welcome` are applied to `cath-otp-api` from `resources/otp/operation-policies/`, with `depends_on` the fragment. The existing `cath-api` operation policies are unchanged
- [ ] API diagnostics at 25% sampling use `azurerm_api_management_logger.apim`
- [ ] All new resources are guarded by `local.deploy_apim` (deployed for aat/demo/perftest, not ithc)
- [ ] `terraform plan` for aat shows only the new OTP resources and no changes to the existing `cath-api`, product, logger or diagnostics
- [ ] The OTP API is reachable through `cft-api-mgmt-stg` with a valid token
- [ ] Calls without a token, or with an invalid one, return `401`
- [ ] `POST /notify/otp` without `otp`, or with an empty `otp`, returns `400` from APIM

## Dependencies

- #359: base APIM infrastructure pattern
- The backend OTP email endpoint must exist on the target service before `service_url` / `path` are final. cath has no `/notify/otp` endpoint today.
- The CI service principal already has API Management Service Contributor on the CFT instances (see `apim.tf`). No new RBAC is expected.

## References

- [pip-publication-services APIM infrastructure](https://github.com/hmcts/pip-publication-services/tree/master/infrastructure) (SDS: reference for API shape and policies only)
- Existing cath CFT APIM: `infrastructure/apim.tf`, `apim-operation.tf`, `apim-logger.tf`, `data.tf`, `env-config.tf`
- [cnp-module-api-mgmt-api](https://github.com/hmcts/cnp-module-api-mgmt-api)
- [cnp-module-api-mgmt-api-policy](https://github.com/hmcts/cnp-module-api-mgmt-api-policy)
- [cnp-module-api-mgmt-product](https://github.com/hmcts/cnp-module-api-mgmt-product)


## Comments

No comments on this issue.
