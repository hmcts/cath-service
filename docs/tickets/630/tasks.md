# #630: Implementation Tasks

## Implementation Tasks

- [ ] Tell SDP where the connection details are (`CATH-*` secrets in `cath-sdp-{env}`), that cath generates the credentials, and that refreshes come from #1273's cron. Update the ticket's scope for the move to the postgres pod and for the decided column shape.
- [x] Create `apps/postgres/prisma/migrations/20261204120000_add_sdp_materialised_views/migration.sql` by hand, with the four `CREATE MATERIALIZED VIEW IF NOT EXISTS` statements (pip's column aliases, subscription `search_value` as the location name) and the header comment from the plan. Use a timestamp later than the latest migration on master at implementation time.
- [x] Test scenario 1: apply the migration with `yarn db:migrate` on a fresh local DB, then run the migration SQL again through `prisma db execute` (expect only `already exists, skipping`). Check each view's columns with `\d`. Then refresh the subscription view and check that `search_value` is the location name for a location subscription and `NULL` for a case subscription.
- [x] Test scenario 2: from `apps/postgres`, run `prisma migrate diff --from-config-datasource --to-schema ../../libs/postgres-prisma/prisma/schema --script` and confirm it prints an empty migration.
- [x] Add `apps/postgres/prisma/generate-sdp-access-sql.ts`. It should have an exported `generateSdpAccessSql(username, password)` that validates the username, quotes the password, and emits the transaction: `pg_advisory_xact_lock(630630)` first, then create-or-ignore role, `ALTER ROLE` password, `REVOKE ALL`, and `GRANT SELECT` on the four views. No `REFRESH`, because that is #1273's job. It also needs an `import.meta.url` main block that reads `SDP_USER` and `SDP_PASS`.
- [x] Test scenario 3: add `apps/postgres/prisma/generate-sdp-access-sql.test.ts`, covering the advisory lock first, password quoting (including `$$`), invalid usernames, an empty password, exactly four `SELECT` grants, the revoke, and no `REFRESH`.
- [x] Add the SDP access step to `apps/postgres/start.sh` straight after `prisma migrate deploy` and before the seed, as its own step and not part of the seed. Gate it on `SDP_USER` and `SDP_PASS` only. Add the comment saying it must run in every environment where the secrets are mounted, prod included, whether or not seeding runs. Write the SQL to a `umask 077` temp file, run it with `prisma db execute --file`, remove the file, and never echo the SQL.
- [x] In `apps/postgres/helm/values.yaml`, add a second vault `keyVaults.cath-sdp` mounting `CATH-SDP-USER` (alias `SDP_USER`) and `CATH-SDP-PASS` (alias `SDP_PASS`).
- [x] Test scenario 4: extend `apps/postgres/helm/values.yaml.test.ts` to assert the `cath-sdp` mounts alongside `cath` / `postgres-url`.
- [x] In `helm/cath-service/values.preview.template.yaml`, set `cath-postgres.nodejs.keyVaults.cath-sdp: null`. Run `helm template` on the preview values and confirm the postgres SecretProviderClass has no `cath-sdp` entry. If it still has one, add the `SDP_ACCESS_ENABLED` gate described in the plan.
- [x] Test scenario 5: run the generated access SQL twice against the local docker DB, once sequentially and once as two concurrent sessions, and expect both to succeed. Then run the AC3 queries: `aclexplode` returns 4 `SELECT` rows, `has_table_privilege` is false on base tables, and as the SDP role, view reads succeed while base-table reads and `REFRESH` are denied.
- [x] Add the rule to `apps/postgres/README.md`: a migration that drops or retypes a column the SDP views select must drop and recreate the affected views. That covers every table the views read (see the migration header), including `location_region`, `region`, `location_sub_jurisdiction`, `sub_jurisdiction`, `jurisdiction` and `third_party_user`. `start.sh` re-grants access afterwards.
- [x] Add `infrastructure/tf-sdp.tf`, with these parts, all as in the plan:
  - `module.sdp_key_vault` (`cath-sdp-{env}`), plus a standalone `azurerm_key_vault_access_policy.sdp_kv_app_mi` giving the pod identity (`module.key_vault.managed_identity_objectid[0]`) `Get`/`List`
  - `random_password.sdp`
  - `CATH-POSTGRES-HOST`/`-PORT`/`-DATABASE`, `CATH-SDP-USER` and `CATH-SDP-PASS`, every secret with `expiration_date = local.secret_expiry`
- [ ] Run `terraform fmt` and check that the PR plan comment shows only `module.sdp_key_vault`, its access policies, `random_password.sdp` and the five secrets, with no changes to existing resources.
- [x] Run `yarn lint:fix` and `yarn test` from the repo root.
- [ ] Test scenario 6, pre-flight: after the infra stage applies, confirm `cath-sdp-aat`, `cath-sdp-demo`, `cath-sdp-perftest` and `cath-sdp-prod` exist with `CATH-SDP-USER`/`-PASS` (`az keyvault secret show`), and that the pod identity is on each vault's access policies, before the chart is promoted to Flux. Do not deploy this chart to ithc until its infra apply has run.
- [ ] Test scenario 6, environment check, aat first and then demo, perftest and prod:
  - a re-plan shows `No changes`
  - the postgres pod log shows `Applying SDP read-only access...`
  - the AC queries pass (`pg_matviews`, `pg_roles`, `aclexplode`, `has_table_privilege`, `pg_auth_members`, and logging in as `cath_sdp_reader`)
  - the five `CATH-*` secrets are in `cath-sdp-<env>`
  - after #1273's cron has run, the view row counts match the base tables

  Prod has no exec, so verify it from the logs and a JIT session.
- [ ] Co-ordinate with #1273 (PR #1864). Its `refresh-views` cron fails until #630's migration has run in an environment, so deploy #630 first, or hold the cron's cnp-flux-config schedule until then.
