# OTP API called by the AI CaTH B2C password reset policy. APIM checks the caller's
# token and the otp field, then forwards to cath-api's POST /notify/otp (#1320) with
# its own token. In prod nothing can call it until Front Door routes /cath/otp/* and a
# prod B2C policy exists.
module "apim_api_otp" {
  count  = local.deploy_apim_otp ? 1 : 0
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
  service_url   = "https://cath-api.${local.platform_domain}"
  product_id    = module.apim_product[0].product_id

  # The swagger has no servers block: APIM can take the backend URL from servers[0]
  # on import instead of service_url (see apim.tf).
  content_format = "openapi+json"
  swagger_url    = file("${path.module}/resources/otp/swagger/api-swagger.json")

  subscription_required = false
}

# The API policy includes the fragment, so APIM rejects it if the fragment does not
# exist yet.
module "apim_api_otp_policy" {
  count  = local.deploy_apim_otp ? 1 : 0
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

  depends_on = [
    azurerm_key_vault_access_policy.apim,
    azurerm_api_management_policy_fragment.jwt_validation,
  ]
}

# Separate directory: apim-operation.tf applies every file in resources/operation-policies/
# to cath-api, and a file that is not one of its operationIds fails the apply.
# Loaded with file(), not templatefile(), so a ${...} in these files reaches APIM as is.
locals {
  apim_otp_operation_policies = local.deploy_apim_otp ? {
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

  depends_on = [
    azurerm_api_management_policy_fragment.jwt_validation,
    module.apim_api_otp_policy,
  ]
}

# Request bodies carry a one-time password and an email address, so no bodies are
# logged in any environment. Never add Authorization: it carries the caller's token.
resource "azurerm_api_management_api_diagnostic" "otp" {
  count    = local.deploy_apim_otp ? 1 : 0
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

  frontend_request {
    body_bytes     = 0
    headers_to_log = ["content-type", "accept"]
  }

  frontend_response {
    body_bytes     = 0
    headers_to_log = ["content-type", "content-length"]
  }

  backend_request {
    body_bytes     = 0
    headers_to_log = ["content-type", "accept"]
  }

  backend_response {
    body_bytes     = 0
    headers_to_log = ["content-type", "content-length"]
  }
}
