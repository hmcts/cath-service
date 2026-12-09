# #630: SDP read-only access via materialised views — Technical Plan

## 1. Technical Approach

### Summary

Expose four read-only, column-restricted materialised views (`sdp_mat_view_artefact`, `sdp_mat_view_location`, `sdp_mat_view_pi_user`, `sdp_mat_view_subscription`) to a dedicated SDP login role. The login and the connection details go in a new cath-owned vault, `cath-sdp-{env}`, which SDP reads. This follows pip, which keeps its own `pip-ss-sdp-kv-{env}` for this (`pip-shared-infrastructures/tf-kv-sdp-main.tf`).

The ticket's SQL and Terraform were checked against the repo. Two parts can't ship as written:

1. **The SQL doesn't match cath's schema.** `artefact.list_type` doesn't exist. cath also now has an `artefact_archive` table (added by #1589 in `20261119143551_add_artefact_archive`), although the ticket says it doesn't. Without it, SDP would lose every expired artefact once the cron archives it.
2. **The Terraform `postgresql` provider can't reach the database.** cath's Terraform runs on GitHub-hosted `ubuntu-latest` runners (`hmcts/cnp-githubactions-library` `terraform-deploy.yaml`, `runs-on: ${{ inputs.runner }}`, default `ubuntu-latest`). The flexible server is private, with a delegated subnet and the `private.postgres.database.azure.com` zone. This repo has already seen the result: `docs/tickets/1096/plan.md` records that the Postgres module's own `psql` step "cannot reach the private server from a GitHub runner" (perftest run 35854994597, `could not translate host name`). So `postgresql_role` and `postgresql_grant` would fail at apply, and at every later refresh.

### Architecture decisions

| Concern | Ticket | Plan | Why |
|---|---|---|---|
| View DDL | Prisma migration | Prisma migration (corrected SQL) | Versioned with the schema, and applied by `prisma migrate deploy` in `apps/postgres/start.sh` |
| SDP login role, password, grants | Terraform `cyrilgdn/postgresql` | Idempotent SQL from a new, separate script (`generate-sdp-access-sql.ts`, not the seed), run by `apps/postgres/start.sh` straight after `prisma migrate deploy` on every pod start | pip does this in Terraform because its Jenkins agents are inside the network; cath's GitHub runners aren't. The postgres pod runs inside AKS and can reach the DB. It connects as the module admin (`postgres-url`), which owns the tables and views and has CREATEROLE. Running on every start, rather than once, keeps the DB password in step with the vault after a rotation, restores grants after a later migration recreates a view (tested: `DROP` and recreate loses the grant), and keeps the role at exactly four grants. `CREATE ROLE` itself only takes effect on the first run |
| Where the SDP login and connection details live | Login: cath KV, pre-created by SDP. Connection details: an SDP-owned KV | One new cath-owned vault, `cath-sdp-{env}`, created by cath's Terraform with the existing `cnp-module-key-vault`. SDP's identity gets read access. The postgres pod mounts the login from it | Copies pip's `pip-ss-sdp-kv-{env}`. Needs no second subscription or provider, and no write access granted by another team. Granting SDP read on the main `cath-{env}` vault is ruled out, because vault access covers every secret, including `postgres-url` |
| Role credentials | Pre-created by the SDP team | Terraform `random_password` writes `CATH-SDP-USER` and `CATH-SDP-PASS` to `cath-sdp-{env}` | Removes the cross-team precondition. The infra stage runs before deploy (`workflow.main.yml`: `deploy-stage needs infrastructure-stage`), so the secrets exist before the pod needs them. The password sits in Terraform state, as the DB admin password (`module.postgresql.password`) already does |
| Secret expiry | `timeadd(timestamp(), "8760h")` | `local.secret_expiry` (existing `time_rotating` in `infrastructure/main.tf`) | `timestamp()` produces a diff on every plan, which breaks AC "no unexpected changes". The repo already solved this |
| Staleness | Out of scope | Refreshing belongs to #1273 (PR #1864): its `refresh-views` cron runs `REFRESH MATERIALIZED VIEW` on all four views. #630 neither refreshes nor adds an endpoint | pip needs `POST /view/refresh` because its trigger is a separate service (`pip-cron-trigger`). cath's cron talks to the DB directly with `postgres-url`, the owner login that `REFRESH` requires |
| Column names and content | cath names | Follow pip: alias to pip's column names, expose what pip exposes (`provenance_user_id`; no location contact details; location region and jurisdiction arrays and `location_type`; third-party users in the user view; subscription `search_value` as the location name only). Match pip's V1.19 artefact columns exactly: no `is_flat_file`, and `''` as `source_artefact_id` for archived rows (decided 2026-12-07) | Decided 2026-12-04, so SDP can reuse its pip pipelines |

### Verified facts the plan relies on

All of these were tested against a throwaway PG16 cluster with every cath migration applied.

- **Prisma ignores materialised views.** With the four views present, `prisma migrate diff --from-config-datasource --to-schema libs/postgres-prisma/prisma/schema --script` returned `-- This is an empty migration.` So `migrate dev` won't try to drop them and won't report them as drift.
- **Postgres blocks later DDL on columns the views use:**
  - `DROP COLUMN` on a selected column fails with `cannot drop column display_to of table artefact because other objects depend on it`.
  - `ALTER COLUMN ... TYPE` fails with `cannot alter type of a column used by a view or rule`. This covers `artefact.location_id` and `list_types.name`.
  - `DROP TABLE artefact_archive` fails.
  - `RENAME COLUMN`, `ADD COLUMN`, `SET/DROP NOT NULL` and dropping a column the views don't select (`user.email`, `location.email`) all succeed.
  - This is a real risk here: `change_subscription_location_id_to_int`, `refactor_subscription_and_add_artefact_search` (column drops) and `change_third_party_ids_to_uuid` are exactly this kind of change.
- **Grants work on materialised views.** `GRANT SELECT ON TABLE <matview>` applies to MVs. `information_schema.role_table_grants` does **not** list MVs (it returned 0 rows), so verify with `aclexplode(pg_class.relacl)` or `has_table_privilege`.
- **PUBLIC already holds the database and schema privileges.** In PG15+, `CONNECT` on the database and `USAGE` on `public` belong to PUBLIC (`{=Tc/...}` and `{=U/pg_database_owner}`). An explicit `GRANT CONNECT`/`USAGE` from a non-owner admin only emits `WARNING: no privileges were granted`, so the plan relies on the PUBLIC defaults.
- **Only the owner can refresh.** `REFRESH MATERIALIZED VIEW` must run as the view owner. Here that is the admin login that runs migrations.
- **The SDP role can read the views and nothing else.** It can `SELECT` the views. It gets `permission denied` on `artefact` and `"user"`, `must be owner` on `REFRESH`, and `permission denied for schema public` on `CREATE TABLE`.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

### Column verification (ticket → cath)

Tables: `artefact` ✓, `location` ✓, `"user"` ✓ (reserved word, must be quoted), `subscription` ✓, `list_types` ✓ (plural, needed for the list type name), `artefact_archive` ✓ (exists, contrary to the ticket).

| View | Ticket column | cath column | Status |
|---|---|---|---|
| artefact | artefact_id | `artefact.artefact_id` UUID | OK |
| | display_from | `artefact.display_from` (nullable) | OK |
| | display_to | `artefact.display_to` (nullable) | OK |
| | language | `artefact.language` | OK |
| | provenance | `artefact.provenance` | OK |
| | sensitivity | `artefact.sensitivity` | OK |
| | source_artefact_id | `artefact.source_artefact_id` | OK for live rows. **Archived rows give `''`**, as pip V1.19 does (decided 2026-12-07), although `artefact_archive.source_artefact_id` exists |
| | type | `artefact.type` VARCHAR(50) | OK |
| | content_date | `artefact.content_date` DATE | OK |
| | location_id | `artefact.location_id` **TEXT** (`location.location_id` is INT) | OK, but SDP joins need a cast |
| | **list_type** | — | **MISSING.** cath has `artefact.list_type_id` INT, an autoincrement value that differs per environment (CLAUDE.md). Use `list_types.name AS list_type`, or `artefact_archive.list_type_name` for archived rows |
| | superseded_count | `artefact.superseded_count` | OK |
| | last_received_date | `artefact.last_received_date` | OK |
| | is_flat_file | `artefact.is_flat_file` | Exists. **Left out to match pip V1.19** (decided 2026-12-07), although the ticket lists it. pip still stores it on both tables; only its view leaves it out |
| | (pip has `is_archived`) | derived `false`/`true` across the `UNION ALL` | ADDED to match pip V1.19 |
| location | location_id | `location.location_id` INT | OK |
| | name | `location.name` | OK |
| | welsh_name | `location.welsh_name` | OK |
| | (pip `region`, `jurisdiction`, `welsh_jurisdiction`, `welsh_region`, text[]) | `region`/`location_region`, and `jurisdiction` via `location_sub_jurisdiction` → `sub_jurisdiction` | **Added to match pip** (decided 2026-12-07). Arrays are built with `array_agg`, Welsh arrays are ordered by the English name so positions line up, and `{}` is used when a location has none. pip's `jurisdiction` holds top-level names (Civil, Family), which are CaTH's `jurisdiction`, not `sub_jurisdiction` |
| | (pip `location_type`) | `location.location_type` VARCHAR(50), nullable | **Included in pip's position** (decided 2026-12-07). Added to `location` by #1851, which fills it when locations are migrated from OG CaTH. `NULL` for locations not yet migrated |
| | email | `location.email` (nullable) | Exists. **Excluded**, as in pip's location view (decided) |
| | contact_no | `location.contact_no` (nullable) | Exists. **Excluded**, as in pip (decided) |
| pi_user | user_id | `"user".user_id` UUID | OK |
| | user_provenance_id | `"user".user_provenance_id` | OK, **aliased to pip's `provenance_user_id`** |
| | user_provenance | `"user".user_provenance` | OK |
| | role | `"user".role` | OK, **aliased to pip's `roles`** |
| | created_date | `"user".created_date` | OK |
| | (third parties) | `third_party_user` (`id`, `name`, `created_at`) | **Added** (decided 2026-12-07) with `UNION ALL`, the way pip's `pi_user` holds third parties: `user_provenance = 'THIRD_PARTY'`, `provenance_user_id` = the third party's name (as pip-frontend sets it), `roles = 'GENERAL_THIRD_PARTY'` (CaTH has no third-party role), every status |
| subscription | subscription_id | `subscription.subscription_id` | OK, **aliased to pip's `id`** |
| | user_id | `subscription.user_id` | OK |
| | search_type | `subscription.search_type` (`LOCATION_ID`, `CASE_NUMBER`, `CASE_NAME`, `CASE_ID`) | OK |
| | search_value | `subscription.search_value` | Exists. **Replaced with the location name**, as pip does (`location_name AS search_value`, "excluding case details"): a `LEFT JOIN location` for `LOCATION_ID` subscriptions, `NULL` for case subscriptions |
| | date_added | `subscription.date_added` | OK, **aliased to pip's `created_date`** |
| | last_updated_date | `subscription.last_updated_date` | Added by #1930 (migration `20261209150000_add_subscription_last_updated_date`). Set on create and never changed, as pip does |
| | (pip has `channel`) | — | Not stored by cath, so left out |

### Terraform reference verification

| Ticket reference | In repo? |
|---|---|
| `module.key_vault.key_vault_id` | Yes (`infrastructure/keyvault.tf`) |
| `module.postgresql.fqdn` | Yes (module output, used in `postgres.tf`) |
| database `"cath"` | Yes (`pgsql_databases = [{ name = "cath" }]`) |
| `var.env` | Yes |
| `provider = postgresql.postgres-flexible` | **No.** No `postgresql` provider block exists, and `cyrilgdn/postgresql` isn't in `required_providers` (`infrastructure/state.tf`). Not needed under this plan |
| `data "azurerm_key_vault" "sdp_kv"`: `sdp-kv-${var.env}` / `sdp-shared-${var.env}` | **Unverified and matches no known pattern.** pip uses `pip-ss-sdp-kv-${env}` in `pip-ss-${env}-rg` (created by `pip-shared-infrastructures/tf-kv-sdp-main.tf`, SDS subscriptions, `stg` naming). The platform `terraform-module-sdp-db-user` uses `mi-vault-${sdp_env}` in `mi-${sdp_env}-rg` in the SDP subscriptions, with `aat→dev` and `perftest→test`. Not needed under this plan: pip owns its SDP vault, and cath does the same with `cath-sdp-{env}` |
| `sdp-user` / `sdp-pass` in the cath KV | Not created by anything in the repo. Not needed under this plan: Terraform generates `CATH-SDP-USER`/`-PASS` in `cath-sdp-{env}` |
| `expiration_date = timeadd(timestamp(), "8760h")` | Gives a diff on every plan. pip has this problem. Use `local.secret_expiry`. Don't use `lifecycle { ignore_changes = [expiration_date] }`, which freezes the first expiry so the secret lapses after a year |
| `postgresql_grant.role = data...sdp_user.value` | Has no dependency edge on `postgresql_role.sdp_access`, so the grant can run before the role exists. Moot under this plan |
| `postgresql_grant object_type = "table"` on MVs | Works in Postgres, and pip relies on it. But the objects must exist at apply time, which is the wrong order (see Deploy ordering) |

Reject `hmcts/terraform-module-sdp-db-user` as an alternative. It runs `GRANT SELECT ON ALL TABLES IN SCHEMA public` and `ALTER DEFAULT PRIVILEGES ... GRANT SELECT ON TABLES TO PUBLIC`, which breaks AC "no other privileges". It also uses the same unreachable `psql` local-exec.

### File structure

```
apps/postgres/prisma/migrations/20261204120000_add_sdp_materialised_views/migration.sql   (new)
apps/postgres/prisma/generate-sdp-access-sql.ts                                          (new)
apps/postgres/prisma/generate-sdp-access-sql.test.ts                                     (new)
apps/postgres/start.sh                                                                   (new step after migrate deploy)
apps/postgres/helm/values.yaml                                                           (mount CATH-SDP-USER / CATH-SDP-PASS from cath-sdp)
apps/postgres/helm/values.yaml.test.ts                                                   (assert the mounts)
apps/postgres/README.md                                                                  (rule for migrations touching view columns)
helm/cath-service/values.preview.template.yaml                                           (preview: drop the cath-sdp vault)
infrastructure/tf-sdp.tf                                                                 (new: SDP vault, generated login, connection details)
```

The migration folder follows the repo convention: `YYYYMMDDHHMMSS_snake_case`, later than the latest (`20261203120000_rename_list_types_to_og_names`), with a hand-authored `120000` time like its neighbours. Create it by hand rather than with `yarn db:migrate:dev`, which can reset a drifted local DB (#352).

### Migration: `apps/postgres/prisma/migrations/20261204120000_add_sdp_materialised_views/migration.sql`

`IF NOT EXISTS` makes a retry safe. Prisma doesn't wrap migrations in a transaction, and `start.sh` re-runs stuck migrations. The SQL below was applied twice to a fully migrated DB without error.

```sql
-- Read-only snapshots for the Secure Data Platform. Prisma ignores materialised views, so they are not in the schema.
-- A later migration that drops or retypes a column these views read, or drops a table they read, must DROP the affected
-- views first and recreate them after. They read artefact, artefact_archive, list_types, location, location_region,
-- region, location_sub_jurisdiction, sub_jurisdiction, jurisdiction, "user", third_party_user and subscription.
-- apps/postgres/start.sh re-grants SDP access on every start. The refresh-views cron (#1273) refreshes them.
-- Columns and names match pip's SDP views (pip-data-management V1.19, V1.7; pip-account-management V1.5, V1.10) so SDP
-- can reuse its pipelines. Like pip V1.19, archived artefacts have an empty source_artefact_id and there is no is_flat_file.
-- Third-party users live in their own table in CaTH, so the user view adds them the way pip's pi_user holds them:
-- provenance THIRD_PARTY, named by provenance_user_id.
CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_artefact" AS
SELECT a."artefact_id", a."display_from", a."display_to", a."language", a."provenance", a."sensitivity",
       a."source_artefact_id", a."type", a."content_date", a."location_id", lt."name" AS "list_type",
       a."superseded_count", a."last_received_date", false AS "is_archived"
FROM "artefact" a
JOIN "list_types" lt ON lt."id" = a."list_type_id"
UNION ALL
SELECT aa."artefact_id", aa."display_from", aa."display_to", aa."language", aa."provenance", aa."sensitivity",
       '' AS "source_artefact_id", aa."type", aa."content_date", aa."location_id", aa."list_type_name" AS "list_type",
       aa."superseded_count", aa."last_received_date", true AS "is_archived"
FROM "artefact_archive" aa;

-- Welsh arrays are ordered by the English name, so each position lines up with the English array.
CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_location" AS
SELECT l."location_id",
       l."name",
       COALESCE(reg."region", '{}') AS "region",
       l."location_type",
       COALESCE(jur."jurisdiction", '{}') AS "jurisdiction",
       l."welsh_name",
       COALESCE(jur."welsh_jurisdiction", '{}') AS "welsh_jurisdiction",
       COALESCE(reg."welsh_region", '{}') AS "welsh_region"
FROM "location" l
LEFT JOIN LATERAL (
  SELECT array_agg(r."name"::text ORDER BY r."name") AS "region",
         array_agg(r."welsh_name"::text ORDER BY r."name") AS "welsh_region"
  FROM "location_region" lr
  JOIN "region" r ON r."region_id" = lr."region_id"
  WHERE lr."location_id" = l."location_id"
) reg ON true
LEFT JOIN LATERAL (
  SELECT array_agg(j."name"::text ORDER BY j."name") AS "jurisdiction",
         array_agg(j."welsh_name"::text ORDER BY j."name") AS "welsh_jurisdiction"
  FROM "jurisdiction" j
  WHERE j."jurisdiction_id" IN (
    SELECT sj."jurisdiction_id"
    FROM "location_sub_jurisdiction" lsj
    JOIN "sub_jurisdiction" sj ON sj."sub_jurisdiction_id" = lsj."sub_jurisdiction_id"
    WHERE lsj."location_id" = l."location_id"
  )
) jur ON true;

CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_pi_user" AS
SELECT "user_id", "user_provenance_id" AS "provenance_user_id", "user_provenance", "role" AS "roles", "created_date"
FROM "user"
UNION ALL
SELECT "id", "name", 'THIRD_PARTY', 'GENERAL_THIRD_PARTY', "created_at"
FROM "third_party_user";

CREATE MATERIALIZED VIEW IF NOT EXISTS "sdp_mat_view_subscription" AS
SELECT s."subscription_id" AS "id", s."user_id", s."search_type", l."name" AS "search_value",
       s."date_added" AS "created_date"
FROM "subscription" s
LEFT JOIN "location" l ON s."search_type" = 'LOCATION_ID' AND l."location_id"::text = s."search_value";
```

The `UNION ALL` column types line up (checked with `\d`): `list_types.name` and `artefact_archive.list_type_name` are both VARCHAR(1000), `location_id` is TEXT on both sides, and the archived half's `''` resolves to TEXT, matching `artefact.source_artefact_id`. `archiveAndDeleteArtefact` moves a row in one transaction, so no artefact appears in both halves.

The subscription join compares as text (`location_id::text = search_value`), so a non-numeric `search_value` can never make the refresh fail on a cast. A location subscription whose location has since been deleted gets a `NULL` name.

### SDP access SQL: `apps/postgres/prisma/generate-sdp-access-sql.ts`

This follows the `generate-seed-sql.ts` pattern: an exported generator plus an `import.meta.url` main block. The main block reads `SDP_USER` and `SDP_PASS` and writes SQL to stdout.

- The username must match `^[a-z_][a-z0-9_]{0,62}$`, otherwise the script throws. It is then used as a quoted identifier. The password is a single-quoted literal with `'` doubled, the same way `sqlStr` does it in `generate-seed-sql.ts`.
- The output is one transaction, so SDP never sees a window between the revoke and the grant:

```sql
BEGIN;
-- Serialises the 00 and 01 runners; released automatically on COMMIT, ROLLBACK or a dropped connection.
SELECT pg_advisory_xact_lock(630630);
DO $$
BEGIN
  CREATE ROLE "cath_sdp_reader" LOGIN PASSWORD '<pass>';
EXCEPTION WHEN duplicate_object OR unique_violation THEN
  NULL;
END
$$;
ALTER ROLE "cath_sdp_reader" WITH LOGIN PASSWORD '<pass>';
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM "cath_sdp_reader";
GRANT SELECT ON TABLE "sdp_mat_view_artefact", "sdp_mat_view_location", "sdp_mat_view_pi_user", "sdp_mat_view_subscription" TO "cath_sdp_reader";
COMMIT;
```

aat, demo, perftest and prod each run the postgres pod on both the 00 and 01 clusters against one DB, so two runners can execute this at the same moment. The `EXCEPTION` clause alone is not enough. Concurrent `ALTER ROLE`/`REVOKE`/`GRANT` on the same catalog rows fails the second transaction with `ERROR: tuple concurrently updated`. That error isn't caught, so `set -e` crash-loops the pod. This was reproduced on PG16 on 2026-12-04, and adding `pg_advisory_xact_lock` made both runners succeed. The lock key `630630` must not clash with Prisma's migration lock (`72707369`). Keep the `EXCEPTION` clause too, because it also covers a role created by hand. `ALTER ROLE` keeps the password in step with the Key Vault. `REVOKE ALL ... GRANT` brings the role back to exactly four `SELECT` grants (AC3). Don't set `NOSUPERUSER` and similar flags on `ALTER`: the defaults already apply, and non-superusers may not touch `SUPERUSER`. The CREATE and ALTER statements, and the idempotent re-run, were tested as a non-superuser CREATEROLE role that owns the views, which mirrors Azure's `pgadmin`.

### `apps/postgres/start.sh`

Add this step straight after `prisma migrate deploy`, so the views exist, and before the seed:

```sh
# SDP read-only access. Must run in every environment where the SDP secrets are mounted, prod included, whether or
# not seeding runs. Keep it outside any future environment guard on the seed step.
if [ -n "${SDP_USER:-}" ] && [ -n "${SDP_PASS:-}" ]; then
  echo "Applying SDP read-only access..."
  (umask 077 && ../../node_modules/.bin/tsx prisma/generate-sdp-access-sql.ts > /tmp/sdp-access.sql)
  ../../node_modules/.bin/prisma db execute --file /tmp/sdp-access.sql --config=./prisma.config.ts
  rm -f /tmp/sdp-access.sql
else
  echo "SDP credentials not mounted; skipping SDP access"
fi
```

It is a separate script and step from the seed on purpose:
- It needs secrets, while the seed SQL is built only from checked-in reference data.
- It only runs where SDP exists, while seeding runs everywhere, including locally.
- CLAUDE.md expects prod-specific guarding on `generate-seed-sql.ts` once prod has a pipeline. SDP access must keep working in prod if seeding is turned off there.

The final `start.sh` order is: migrations (create the views), SDP access, seed, Prisma Studio.

This writes to a file rather than a pipe for the same reason the seed step does: under `/bin/sh` without `pipefail`, a pipe would hide a generator failure. Never echo the SQL. The existing secret loader exports every `/mnt/secrets/<vault>/<alias>` file as an env var, from every mounted vault, so a second vault needs no loader change. `SDP_USER` and `SDP_PASS` arrive automatically.

### Helm

`apps/postgres/helm/values.yaml`: add a second vault under `keyVaults`. The nodejs chart appends `-{env}` to the key, as it does for `cath` → `cath-{env}`:

```yaml
  keyVaults:
    cath:
      secrets:
        - name: postgres-url
          alias: DATABASE_URL
    cath-sdp:
      secrets:
        - name: CATH-SDP-USER
          alias: SDP_USER
        - name: CATH-SDP-PASS
          alias: SDP_PASS
```

The CSI driver reads both vaults with the pod's existing identity (`aadIdentityName: cath`). Terraform grants that identity `Get`/`List` on `cath-sdp-{env}` (below). Confirm during implementation that this identity is `cath-{env}-mi`, the one `module.key_vault` creates.

`helm/cath-service/values.preview.template.yaml`, under `cath-postgres.nodejs`: set `keyVaults.cath-sdp: null`, so preview doesn't mount the SDP vault. Preview DBs on `cath-preview` are throwaway and aren't an SDP source. Preview's per-release DB user may also lack CREATEROLE, and a failure there would crash-loop the preview postgres pod. Removing a key with `null` across an umbrella chart into subcharts has been unreliable in some Helm versions, so check with `helm template` that the rendered SecretProviderClass has no `cath-sdp` entry. If it still does, add an explicit `SDP_ACCESS_ENABLED` env var, `"true"` in `apps/postgres/helm/values.yaml` and `"false"` in the preview template, and gate the `start.sh` step on it as well.

### Terraform

`infrastructure/tf-sdp.tf` (new). No other Terraform file changes: no new provider, no `env-config.tf` entries.

```hcl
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
}

# Separate from the map above, so the for_each collection holds no sensitive value (Terraform rejects sensitive for_each).
# Mounted by the cath-postgres pod, which sets it on the role (apps/postgres/start.sh), and read by SDP to log in.
resource "azurerm_key_vault_secret" "sdp_pass" {
  name            = "CATH-SDP-PASS"
  value           = random_password.sdp.result
  key_vault_id    = module.sdp_key_vault.key_vault_id
  expiration_date = local.secret_expiry
  tags            = merge(local.common_tags, { source = "Terraform" })
}
```

Notes:
- **Who else can read the vault:** like `cath-{env}`, the module gives "DTS CFT Developers" `Get`/`List` outside prod (`developer-access.tf`), and gives `local.key_vault_product_group_name` write access. So the SDP password is as readable as the DB admin `postgres-url` already is.
- **Naming (decided):** `cath-sdp-{env}`. Azure vault names are global and at most 24 characters; `cath-sdp-perftest` is 17. Renaming a vault later means destroying and recreating it, and purging the soft-deleted one.
- **How SDP reads the vault (decided 2026-12-07): by hand, so no identity is created for SDP.** The readers of pip's SDP vaults (checked 2026-12-04 and 2026-12-07) are DTS developer groups, Jenkins (`7ef3b6ce-…` is `jenkins-ptl-mi`, the vault admin), the Operations bootstrap app, and `pip-sdp-{env}-mi`. In prod they also include two named justice.gov.uk guests, granted by hand. `pip-sdp-{env}-mi` has no role assignments, no attached resources and no federated credentials, so nothing appears to use it. Outside prod, the vault module already gives DTS CFT Developers `Get`/`List` on `cath-sdp-{env}`. Prod read access for named SDP people is out of scope here (user decision 2026-12-07).
- **Secret names:** names are case-insensitive. The `CATH-` prefix matches pip's per-service prefix (`data-management-POSTGRES-*`), in case SDP's pipeline expects one.
- **No new provider plugin:** `random` and `time` are already in `required_providers`.
- **Password in Terraform state:** `random_password` keeps the value in state, as the DB admin password (`module.postgresql.password`) already is. Credentials supplied by SDP would keep it out of state, but bring back the dependency on the SDP team. This plan goes with generated credentials.

### Database schema changes

These are the four materialised views only. There are no Prisma model changes and no `yarn db:generate` impact. The SDP login role is created at runtime and isn't part of the migration, so local dev and nightly CI never create it.

### Deploy ordering

- **The ticket as written can't be ordered correctly.** `postgresql_grant` needs the views to exist, so the migration would have to run first. But `workflow.main.yml` runs `infrastructure-stage` before `deploy-stage`, and Flux only gets the new chart and image after Promote. So the first apply in every environment would fail with `relation "sdp_mat_view_artefact" does not exist`. Even with the order reversed, the provider can't reach the private server from `ubuntu-latest`.
- **This plan's order matches the pipeline:**
  1. Infra stage (aat, demo, perftest, prod): the `cath-sdp-{env}` vault and its access policies, `random_password`, `CATH-SDP-USER`/`-PASS` and `CATH-POSTGRES-*`. No DB access needed.
  2. Deploy stage (the GHA `cath-service-aat` release), then Promote → Flux (aat, perftest, demo, prod): the postgres pod mounts the secrets, runs `prisma migrate deploy` (creates the views), then the SDP access step (role, grants).
- **Constraint: the infra stage must have applied in an environment before the new postgres chart reaches it.** Otherwise the CSI mount of `cath-sdp-{env}` fails and the postgres pod, and with it every migration, is blocked. ithc's infra is parked (`workflow.main.yml` comment, until 2026-12-21), so don't deploy this chart to ithc until its infra apply has run (Clarification 7).
- **Ordering with #1273.** Its `refresh-views` cron fails on every run, with `does not exist` for each view, until this migration has run in that environment. Deploy #630 first, or don't schedule the cron in cnp-flux-config until #630 is out.
- **Flux only rolls pods on an image tag bump.** The `start.sh` change ships in a new `cath-postgres` image, so pods roll. A later password rotation needs a postgres pod restart to take effect, because the role's password is only set when the start-up step runs.

## 3. Error Handling & Edge Cases

- **Migration partially applied.** Prisma doesn't wrap migrations in a transaction, and `start.sh` marks stuck migrations as rolled back so they retry. `CREATE MATERIALIZED VIEW IF NOT EXISTS` makes the retry safe.
- **A later migration touches a view column.** It is blocked with `cannot drop column ... other objects depend on it` or `cannot alter type of a column used by a view or rule`. Mitigation: that migration must `DROP MATERIALIZED VIEW IF EXISTS` the affected view(s) first and `CREATE` them again at the end, as pip did in V1.6 and V1.19. Grants are lost on drop (tested), but the start-up access step restores them in the same pod run. Document the rule in `apps/postgres/README.md` and in the migration header comment. Renames, column adds and nullability changes are unaffected.
- **`prisma migrate dev` / drift.** The views are invisible to Prisma's differ (verified), so it won't generate drops or report drift. `yarn db:drop` (`migrate reset`) drops the schema with CASCADE, which is fine.
- **The `start.sh` pre-step.** It runs `ALTER TABLE "artefact" ADD COLUMN IF NOT EXISTS "file_extension"` on every boot. That is an add, so the views don't block it.
- **CSI vault or secret missing.** If `cath-sdp-{env}` or one of `CATH-SDP-USER`/`-PASS` is absent (deleted, or infra not yet applied), or the pod identity lacks `Get` on the vault, the pod stays in `ContainerCreating` and migrations stop. Terraform recreates the secrets on the next apply. Pre-flight check: `az keyvault secret show --vault-name cath-sdp-<env> -n CATH-SDP-PASS` in each environment before the chart promotes.
- **No named prod readers.** Outside prod, SDP staff in DTS CFT Developers can read `cath-sdp-{env}`. In prod nobody outside the cath team and CI can, until someone adds an access policy, which pip also did by hand. Nothing else is blocked.
- **Vault soft-delete.** Destroying and recreating `cath-sdp-{env}` (for example after a rename) collides with the soft-deleted vault of the same name until it is purged. Get the name right before the first apply.
- **Perma-diff.** `local.secret_expiry` is fixed in state and rotates every 180 days. A second `terraform plan` must show no changes.
- **Password rotation.** Tainting `random_password.sdp` updates `CATH-SDP-PASS` in one apply, and SDP reads the new value from the same vault. The DB password only changes on the next postgres pod start (`ALTER ROLE`), so restart the deployment straight after, or SDP logins fail in between. This is why the access step runs on every start, not once.
- **Password exposure.** It's written to `/tmp` with `umask 077` and removed immediately. It's never echoed. If the server's `log_statement` is ever set to `ddl` or `all`, `ALTER ROLE ... PASSWORD` would be logged. The Azure default is `none`, so check this hasn't been changed.
- **Two runners at once (00 and 01).** `prisma migrate deploy` holds its own advisory lock, and the seed SQL is atomic `INSERT ... ON CONFLICT`. The access SQL takes `pg_advisory_xact_lock(630630)` first, so the second runner waits and then re-applies the same state. Without the lock it fails with `tuple concurrently updated` (reproduced). If a pod dies mid-transaction, the connection drops, Postgres rolls back and releases the lock, so nothing is left stuck.
- **Refresh and staleness.** A materialised view is a snapshot. Rows inserted after the last refresh are invisible (tested: the base table had 1 row, the view 0). Deleted users and subscriptions also stay visible until the next refresh, which matters for right-to-erasure. #1273's `refresh-views` cron owns this, and its schedule in cnp-flux-config sets how stale SDP's data can get. A non-concurrent `REFRESH` takes an exclusive lock on the view only, and for tables this size it lasts seconds.
- **Rollback.** Reverting the migration doesn't remove the role. To decommission: `REVOKE ALL ... FROM cath_sdp_reader; DROP ROLE cath_sdp_reader;` as the admin, then drop the views and remove `tf-sdp.tf`, which destroys the vault.

## 4. Acceptance Criteria Mapping

Run these environment checks from a psql session as the admin, either a throwaway psql pod in the `cath` namespace using an allow-listed image, or the DB reader JIT route. Prod has no `pods/exec`, so verify prod from the pod logs plus a JIT session.

| AC | How it is satisfied | Verification |
|---|---|---|
| Four MVs exist | Migration `20261204120000_add_sdp_materialised_views` | `SELECT matviewname FROM pg_matviews WHERE schemaname='public' ORDER BY 1;` returns 4 rows. Also `\dm` |
| Dedicated SDP role with credentials from Key Vault | Terraform generates `CATH-SDP-USER`/`-PASS` in `cath-sdp-{env}` instead of the ticket's SDP-created `sdp-user`/`sdp-pass` in the cath KV. The postgres pod mounts them and creates the role | `SELECT rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname='cath_sdp_reader';` returns `t,f,f,f`. Pod log shows `Applying SDP read-only access...` |
| SELECT on the four MVs and nothing else | `REVOKE ALL` + `GRANT SELECT` on every start | `SELECT c.relname, c.relkind, a.privilege_type FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a WHERE a.grantee='cath_sdp_reader'::regrole;` returns exactly 4 `m`/`SELECT` rows. `\dp sdp_mat_view_*`. `SELECT has_table_privilege('cath_sdp_reader','artefact','SELECT'), has_table_privilege('cath_sdp_reader','"user"','SELECT'), has_table_privilege('cath_sdp_reader','subscription','SELECT'), has_table_privilege('cath_sdp_reader','sdp_mat_view_artefact','INSERT');` returns all `f`. `SELECT r.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid WHERE m.member = 'cath_sdp_reader'::regrole;` returns no rows (no inherited role memberships). Logged in as `cath_sdp_reader`: `SELECT count(*) FROM sdp_mat_view_artefact` succeeds, while `SELECT 1 FROM artefact LIMIT 1` and `CREATE TABLE x(id int)` fail with permission denied. Don't use `information_schema.role_table_grants`, which omits MVs. CONNECT/TEMP on the database and USAGE on `public` come from PUBLIC defaults and aren't granted to the role |
| HOST/PORT/DATABASE in the SDP KV as `CATH-POSTGRES-*` | `azurerm_key_vault_secret.sdp_connection` in the cath-owned `cath-sdp-{env}` (pip's pattern), which SDP reads by hand | `az keyvault secret list --vault-name cath-sdp-<env> --query "[?starts_with(name,'CATH-')].name"` lists the five secrets. Values match `postgres-host` and `cath`. `az keyvault show -n cath-sdp-<env> --query "properties.accessPolicies[].objectId"` includes the pod identity |
| `yarn db:migrate` applies cleanly | Idempotent migration | Fresh local DB: `yarn db:migrate` with no errors. Nightly CI runs `yarn db:migrate` on a fresh `postgres:18-alpine` |
| Terraform plan has no unexpected changes | Additive resources only in one new file, and `local.secret_expiry` | PR plan comment lists only `module.sdp_key_vault`, its access policies, `azurerm_key_vault_access_policy.sdp_kv_app_mi`, `random_password.sdp` and the five `cath-sdp` secrets, with no change to existing resources. A re-plan after apply shows `No changes` |
| `sdp-user`/`sdp-pass` present before applying (co-ordinate with SDP) | Replaced: Terraform generates the login, so there is nothing for SDP to pre-create. The equivalent check is that the infra stage has created it before the chart arrives | `az keyvault secret show --vault-name cath-sdp-<env> -n CATH-SDP-USER` and `-n CATH-SDP-PASS` before the chart is promoted (pre-flight) |

## 5. Test Scenarios

1. **The migration applies cleanly to a fresh DB and survives a retry, and the subscription view shows location names.** Run `yarn db:migrate` on a fresh local DB. Run the migration SQL a second time through `prisma db execute` and expect only `already exists, skipping` notices. Run `\d` on each view and confirm the pip column names. Insert a location subscription and a case-number subscription, run `REFRESH MATERIALIZED VIEW sdp_mat_view_subscription`, and confirm `search_value` is the location name for the first and `NULL` for the second. Nightly CI also covers the fresh-DB apply automatically.
2. **Prisma ignores the views.** After scenario 1, `prisma migrate diff --from-config-datasource --to-schema libs/postgres-prisma/prisma/schema --script` (from `apps/postgres`) prints `-- This is an empty migration.`
3. **Unit tests for `generateSdpAccessSql`** (`apps/postgres/prisma/generate-sdp-access-sql.test.ts`, restored 2026-12-07 for the SonarCloud new-code coverage gate):
   - one transaction, with `pg_advisory_xact_lock` as the first statement after `BEGIN`
   - creates the role if missing, and sets the password outside the `DO $$` block, including a password containing `$$`
   - doubles `'` in the password
   - `REVOKE ALL`, then `SELECT` on exactly the four views and nothing else, and no `REFRESH`
   - rejects invalid usernames (empty, hyphen, uppercase, leading digit, quote, over 63 characters) and an empty password
4. **Helm values test.** `apps/postgres/helm/values.yaml.test.ts` asserts that `keyVaults.cath-sdp` mounts `CATH-SDP-USER → SDP_USER` and `CATH-SDP-PASS → SDP_PASS`, alongside `keyVaults.cath` with `postgres-url`. Also run `helm template` on the preview umbrella values once, and confirm the postgres SecretProviderClass has no `cath-sdp` entry.
5. **Local access SQL check.** Run the generated SQL twice against the local docker DB, once one after the other and once as two sessions at the same time (both must succeed), then run the AC3 queries. Log in as the role to confirm view reads succeed, base-table reads are denied, and `REFRESH` is denied.
6. **Environment verification (aat first, then demo, perftest, prod).**
   - Pre-flight: the `cath-sdp-<env>` vault and its secrets are present.
   - The PR Terraform plan is additive only, and a re-plan after apply is clean.
   - The postgres pod log shows the SDP step.
   - The AC queries pass.
   - The pod identity is on the vault's access policies, and outside prod a member of DTS CFT Developers can read the `CATH-*` secrets.
   - After #1273's `refresh-views` cron has run, the row counts in the views match the base tables.

There are no E2E or UI tests, because there is no UI.

## 6. CLARIFICATIONS NEEDED

1. **Decided: refreshing belongs to #1273** (PR #1864, the `refresh-views` cron). #630 doesn't refresh. Tell SDP the data is only as current as that cron's schedule.
2. **Decided: SDP reads `cath-sdp-{env}` by hand**, as with pip's vault, so no identity is created for them. Outside prod they read it through DTS CFT Developers. Prod readers aren't handled in #630 (decided 2026-12-07). The vault name `cath-sdp-{env}` is decided.
3. **Decided: Terraform generates the SDP login** (`random_password` → `CATH-SDP-USER`/`-PASS` in `cath-sdp-{env}`). This replaces the ticket's SDP-created `sdp-user`/`sdp-pass` and removes the pre-apply step in AC7. The password is in Terraform state, as the DB admin password already is. Tell SDP they don't need to create credentials.
4. **Decided: the role and grants move from Terraform to the postgres deploy pod.** This changes `start.sh`, adds a SQL generator separate from the seed, and changes the Helm values for `apps/postgres` and preview, although the ticket says "no application code". It is forced because GitHub-hosted runners can't reach the private server. pip can do it in Terraform only because its Jenkins agents are inside the network. The step runs on every start (not once), separately from seeding, so it keeps working if seeding is turned off in prod. Update the ticket's scope to match.
5. **Decided: follow pip for personal data and column names.** Expose `provenance_user_id` (as pip does). Leave out location `email`/`contact_no`. Use the location name as subscription `search_value`, with `NULL` for case subscriptions. Alias to pip's column names. SDP's data-sharing cover is assumed to be the same as for pip; confirm with SDP if in doubt.
6. **Decided: artefact view shape.** It is pip's V1.19 shape (live and archived artefacts, with `is_archived`), with `list_type` as the list type name. To match pip exactly (decided 2026-12-07), there is no `is_flat_file`, although the ticket lists it, and archived rows give `''` as `source_artefact_id`. The location view matches pip V1.7 exactly, including `location_type` from #1851. The user view includes third-party users with `THIRD_PARTY` / `GENERAL_THIRD_PARTY`.
7. **Decided: environments.** Preview skips SDP access (`keyVaults.cath-sdp: null`). ithc doesn't get this chart until its infra apply (parked until 2026-12-21) has created `cath-sdp-ithc`.
8. **Decided: secret names.** `CATH-POSTGRES-HOST`/`-PORT`/`-DATABASE` and `CATH-SDP-USER`/`-PASS`. These follow pip's `{component}-POSTGRES-*` and `{component}-SDP-*` naming in `pip-ss-sdp-kv-stg`.
