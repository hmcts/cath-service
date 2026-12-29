# Included by the cath-otp-api API policy. APIM refuses to delete a fragment that a
# policy still includes, so remove the including policies before this.
resource "azurerm_api_management_policy_fragment" "jwt_validation" {
  count    = local.deploy_apim_otp ? 1 : 0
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
