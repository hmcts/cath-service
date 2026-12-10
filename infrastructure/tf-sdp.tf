locals {
  sdp_db_username = "cath_sdp_reader"

  sdp_connection_secrets = {
    "CATH-POSTGRES-HOST"     = module.postgresql.fqdn
    "CATH-POSTGRES-PORT"     = "5432"
    "CATH-POSTGRES-DATABASE" = "cath"
    "CATH-SDP-USER"          = local.sdp_db_username
  }
}

# Owned by cath and read by SDP, the same way pip owns pip-ss-sdp-kv-{env}. Kept apart from cath-{env}, because
# vault access covers every secret in a vault, and SDP must not be able to read postgres-url. SDP reads these secrets
# by hand, as with pip's vault, so no identity is created for SDP.
module "sdp_key_vault" {
  source = "git::https://github.com/hmcts/cnp-module-key-vault?ref=DTSPO-31965/remove-jenkins-ptl-access"

  product             = "${var.product}-sdp" # vault name cath-sdp-{env}
  env                 = var.env
  tenant_id           = var.tenant_id
  object_id           = var.ci_service_principal_object_id
  resource_group_name = azurerm_resource_group.shared.name
  product_group_name  = local.key_vault_product_group_name
  common_tags         = local.common_tags
}

# The cath-postgres pod mounts CATH-SDP-USER/-PASS with the identity it already uses for cath-{env}. A standalone policy
# rather than the module's managed_identity_object_ids, which feeds a for_each and fails at plan time wherever
# cath-{env}-mi is created in the same apply. Same pattern as keyvault-third-party.tf.
resource "azurerm_key_vault_access_policy" "sdp_kv_app_mi" {
  key_vault_id = module.sdp_key_vault.key_vault_id
  tenant_id    = var.tenant_id
  object_id    = module.key_vault.managed_identity_objectid[0]

  secret_permissions = ["Get", "List"]

  depends_on = [module.sdp_key_vault]
}

# special = false keeps the password usable unescaped in SDP connection strings.
resource "random_password" "sdp" {
  length  = 32
  special = false
}

resource "azurerm_key_vault_secret" "sdp_connection" {
  for_each = local.sdp_connection_secrets

  name            = each.key
  value           = each.value
  key_vault_id    = module.sdp_key_vault.key_vault_id
  expiration_date = local.secret_expiry
  tags            = merge(local.common_tags, { source = "Terraform" })

  # key_vault_id is known once the vault exists, before the module's access policies are in place, so without this
  # the secrets are written while CI still has no access and most writes fail with 403
  depends_on = [module.sdp_key_vault]
}

# Separate from the map above, so the for_each collection holds no sensitive value (Terraform rejects sensitive for_each).
# Mounted by the cath-postgres pod, which sets it on the role (apps/postgres/start.sh), and read by SDP to log in.
resource "azurerm_key_vault_secret" "sdp_pass" {
  name            = "CATH-SDP-PASS"
  value           = random_password.sdp.result
  key_vault_id    = module.sdp_key_vault.key_vault_id
  expiration_date = local.secret_expiry
  tags            = merge(local.common_tags, { source = "Terraform" })

  depends_on = [module.sdp_key_vault]
}
