# #630: Add SDP (Secure Data Platform) read-only access via materialised views

**State:** OPEN
**Assignees:** josh-uk
**Author:** junaidiqbalmoj
**Labels:** enhancement, type:story
**Created:** 2026-05-15T10:29:33Z
**Updated:** 2026-12-04T08:36:57Z

## Description

## Background

pip-data-management and pip-account-management both expose read-only access to their PostgreSQL databases to the Secure Data Platform (SDP) via materialised views and a dedicated SDP database role. cath-service holds the same core data (artefacts, locations, users, subscriptions) and needs the equivalent SDP integration.

Reference implementations:
- [pip-data-management migrations](https://github.com/hmcts/pip-data-management/tree/master/src/main/resources/db/migration)
- [pip-data-management infrastructure](https://github.com/hmcts/pip-data-management/tree/master/infrastructure)
- [pip-account-management migrations](https://github.com/hmcts/pip-account-management/tree/master/src/main/resources/db/migration)
- [pip-account-management infrastructure](https://github.com/hmcts/pip-account-management/tree/master/infrastructure)

---

## What needs to be built

### 1. Prisma migrations — create materialised views

Four materialised views need to be created in the `cath` database, mirroring the pip service equivalents:

#### `sdp_mat_view_artefact`
Selects from the `artefact` table only (cath-service has no `artefact_archive` table):

```sql
CREATE MATERIALIZED VIEW sdp_mat_view_artefact AS
SELECT
  artefact_id, display_from, display_to, language, provenance,
  sensitivity, source_artefact_id, type, content_date,
  location_id, list_type, superseded_count, last_received_date,
  is_flat_file
FROM artefact;
```

#### `sdp_mat_view_location`
Equivalent to pip-data-management `V1.5`:

```sql
CREATE MATERIALIZED VIEW sdp_mat_view_location AS
SELECT
  location_id, name, welsh_name, email, contact_no
FROM location;
```

#### `sdp_mat_view_pi_user`
Equivalent to pip-account-management `V1.5` (with `created_date`):

```sql
CREATE MATERIALIZED VIEW sdp_mat_view_pi_user AS
SELECT
  user_id, user_provenance_id, user_provenance,
  role, created_date
FROM "user";
```

#### `sdp_mat_view_subscription`
Equivalent to pip-account-management `V1.10`:

```sql
CREATE MATERIALIZED VIEW sdp_mat_view_subscription AS
SELECT
  subscription_id, user_id, search_type,
  search_value, date_added
FROM subscription;
```

---

### 2. Infrastructure — SDP database role and grants (`infrastructure/postgres.tf`)

Add an SDP PostgreSQL role (credentials sourced from Key Vault) and grant `SELECT` on all four materialised views:

```hcl
# SDP Key Vault secrets (read)
data "azurerm_key_vault_secret" "sdp_user" {
  name         = "sdp-user"
  key_vault_id = module.key_vault.key_vault_id
}

data "azurerm_key_vault_secret" "sdp_pass" {
  name         = "sdp-pass"
  key_vault_id = module.key_vault.key_vault_id
}

# SDP read-only role
resource "postgresql_role" "sdp_access" {
  provider            = postgresql.postgres-flexible
  name                = data.azurerm_key_vault_secret.sdp_user.value
  login               = true
  password            = data.azurerm_key_vault_secret.sdp_pass.value
  skip_reassign_owned = true
  skip_drop_role      = true
}

# Grant SELECT on all four materialised views
resource "postgresql_grant" "sdp_readonly_mv" {
  provider    = postgresql.postgres-flexible
  database    = "cath"
  role        = data.azurerm_key_vault_secret.sdp_user.value
  schema      = "public"
  object_type = "table"
  privileges  = ["SELECT"]
  objects     = [
    "sdp_mat_view_artefact",
    "sdp_mat_view_location",
    "sdp_mat_view_pi_user",
    "sdp_mat_view_subscription",
  ]
}
```

> `sdp-user` and `sdp-pass` secrets must be pre-created in the `cath` Key Vault by the SDP team before running `terraform apply`.

---

### 3. Infrastructure — publish connection details to SDP Key Vault (`infrastructure/tf-sdp-secrets.tf`)

Create a new Terraform file that writes the database host, port, and database name into the SDP-owned Key Vault so the SDP pipeline can discover the connection endpoint:

```hcl
data "azurerm_key_vault" "sdp_kv" {
  name                = "sdp-kv-${var.env}"
  resource_group_name = "sdp-shared-${var.env}"
}

resource "azurerm_key_vault_secret" "sdp_postgres_host" {
  name            = "CATH-POSTGRES-HOST"
  value           = module.postgresql.fqdn
  key_vault_id    = data.azurerm_key_vault.sdp_kv.id
  expiration_date = timeadd(timestamp(), "8760h")
}

resource "azurerm_key_vault_secret" "sdp_postgres_port" {
  name            = "CATH-POSTGRES-PORT"
  value           = "5432"
  key_vault_id    = data.azurerm_key_vault.sdp_kv.id
  expiration_date = timeadd(timestamp(), "8760h")
}

resource "azurerm_key_vault_secret" "sdp_postgres_database" {
  name            = "CATH-POSTGRES-DATABASE"
  value           = "cath"
  key_vault_id    = data.azurerm_key_vault.sdp_kv.id
  expiration_date = timeadd(timestamp(), "8760h")
}
```

> The SDP Key Vault name and resource group may need confirming with the SDP team. Align naming with the pip service pattern (`{COMPONENT}-POSTGRES-HOST/PORT/DATABASE`).

---

## Acceptance Criteria

- [ ] Four materialised views exist in the `cath` database: `sdp_mat_view_artefact`, `sdp_mat_view_location`, `sdp_mat_view_pi_user`, `sdp_mat_view_subscription`
- [ ] A dedicated SDP PostgreSQL role is created with login credentials from Key Vault (`sdp-user` / `sdp-pass`)
- [ ] The SDP role has `SELECT` privilege on all four materialised views and no other privileges
- [ ] Database host, port, and database name are written to the SDP Key Vault using the `CATH-POSTGRES-*` naming convention
- [ ] Prisma migrations apply cleanly via `yarn db:migrate` with no errors
- [ ] Terraform plan shows no unexpected changes to existing resources
- [ ] `sdp-user` and `sdp-pass` secrets are confirmed present in `cath` Key Vault before applying (co-ordinate with SDP team)

---

## Out of scope

- Refreshing materialised views on a schedule (can be addressed in a follow-up if SDP requires it)
- Any changes to application code — these are infrastructure and database-only changes

## Comments

No comments on this issue.
