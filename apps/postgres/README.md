# @hmcts/postgres

Migration and seed runner for the CaTH database. It owns the Prisma migrations; the schema itself lives in `libs/postgres-prisma/prisma/schema/` (one `.prisma` file per domain — see the root `CLAUDE.md`).

## Layout

| Path | Purpose |
|------|---------|
| `prisma.config.ts` | Points Prisma at the shared schema directory and at `prisma/migrations`. Builds `DATABASE_URL` from `POSTGRES_*` vars when they are set (deployed environments), otherwise falls back to the local docker-compose database. |
| `prisma/migrations/` | Prisma migrations, applied to every environment. |
| `prisma/generate-seed-sql.ts` | Emits idempotent `INSERT ... ON CONFLICT` SQL for reference data (regions, jurisdictions, sub-jurisdictions, list types) from `location-data.ts` and `list-type-data.ts`. Used on deploy. Locations are not seeded; they come from OG CaTH through System Admin > Migration > Locations. |
| `prisma/generate-sdp-access-sql.ts` | Emits the SQL that creates the SDP login role from `SDP_USER`/`SDP_PASS` and grants it `SELECT` on the four SDP views only. Used on deploy. |
| `prisma/seed.ts` | Local seed via Prisma upserts (`yarn db:seed`). Seeds the same reference data as the deploy path, without locations. |
| `start.sh` | Container entrypoint: loads Key Vault secrets, starts the health server, applies migrations, applies SDP access when the SDP secrets are mounted, runs the generated seed SQL, then starts Prisma Studio only when `ENABLE_PRISMA_STUDIO=true`. That flag is set in preview only (`helm/cath-service/values.preview.template.yaml`). |
| `health-server.mjs` | Answers `/health/liveness` and `/health/readiness`. When `ENABLE_PRISMA_STUDIO=true` it proxies everything else to Prisma Studio; otherwise it returns 404. |

## Local commands

Run from the repo root:

```bash
yarn db:migrate:dev   # Apply migrations, creating a new one if the schema changed
yarn db:migrate       # Apply existing migrations only
yarn db:seed          # Seed reference data
yarn db:generate      # Regenerate the Prisma client
yarn db:studio        # Open Prisma Studio
yarn db:drop          # Drop all tables and reset the database
```

To point at a different database, export `DATABASE_URL` before running these. Prisma does not read a `.env` file when a `prisma.config.ts` is present.

## Deployment

The postgres pod runs as a single replica (`autoscaling.enabled: false` in `helm/values.yaml`) so that migrations and seeding never run concurrently. The web app does not seed.

Prisma Studio is an unauthenticated read/write UI, so it runs and has an ingress in preview only. Outside preview the postgres pod has no ingress and only answers the health checks on port 5555, so it offers no database access. Ad-hoc access to those databases has to go to the Azure flexible server directly; no read-only role exists for this yet.

## SDP materialised views

Migration `20261204120000_add_sdp_materialised_views` creates four materialised views for the Secure Data Platform (SDP): `sdp_mat_view_artefact`, `sdp_mat_view_location`, `sdp_mat_view_pi_user` and `sdp_mat_view_subscription`. Prisma ignores materialised views, so they are not in the schema and `migrate dev` does not try to drop them.

On every start, `start.sh` runs `prisma/generate-sdp-access-sql.ts` straight after `prisma migrate deploy`, when `SDP_USER` and `SDP_PASS` are mounted from the `cath-sdp-{env}` vault. That step creates the `cath_sdp_reader` role if it is missing, sets its password from the vault, and resets its grants to `SELECT` on the four views. Preview disables the vault, so it skips the step. The views are refreshed by the `refresh-views` cron (#1273), not here.

**Rule for migrations:** Postgres blocks a migration that drops or retypes a column one of these views selects. It fails with `cannot drop column ... because other objects depend on it` or `cannot alter type of a column used by a view or rule`. The views read `artefact`, `artefact_archive`, `list_types`, `location`, `location_region`, `region`, `location_sub_jurisdiction`, `sub_jurisdiction`, `jurisdiction`, `"user"`, `third_party_user` and `subscription`. Dropping one of those tables is blocked in the same way. Such a migration must:

1. `DROP MATERIALIZED VIEW IF EXISTS` the affected view or views first.
2. Make the change.
3. `CREATE MATERIALIZED VIEW` them again at the end, keeping the column names SDP reads.

Dropping a view loses its grants. `start.sh` grants access again on the same pod start, after the migrations. Renames, added columns, nullability changes and dropping a column the views do not select are unaffected.
