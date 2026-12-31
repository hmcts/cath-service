# #2041: Only run Prisma Studio in preview: stop the postgres pod serving it in every other environment

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** josh-uk
**Labels:** bug
**Created:** 2026-12-11T15:38:30Z
**Updated:** 2026-12-31T13:05:59Z

## Description

## Problem
The postgres deploy pod starts Prisma Studio, an unauthenticated read/write database UI, in every environment and exposes it through an ingress.

- `apps/postgres/start.sh:120` always runs `prisma studio … --port 5556` after migrating and seeding.
- `apps/postgres/health-server.mjs` listens on 5555 (the chart's `applicationPort`), answers `/health/liveness` and `/health/readiness`, and proxies every other path to Studio (`proxy.web(req, res)`, line 17).
- `apps/postgres/helm/values.yaml:12` sets `ingressHost: cath-postgres.{{ .Values.global.environment }}.platform.hmcts.net` for every Flux release.
- `helm/cath-service/values.template.yaml:87` gives the pipeline releases (aat, demo, ithc, perftest) their own `…-postgres.{env}.platform.hmcts.net` host.
- Studio connects with `DATABASE_URL` (Key Vault `postgres-url`), which is the flexible-server admin login.

Anyone who can reach the internal ingress can read, edit or drop every table, with no CaTH audit trail.

Prod is already covered outside this repo: cnp-flux-config `apps/cath/cath-postgres/prod.yaml` sets `ingressHost: ""` on the prod `cath-postgres` HelmRelease. Studio still starts in the prod pod, and aat, demo and perftest still expose it.

## Approach
Fix it in this repo for every environment except preview:

1. Only start Studio when a flag is set, e.g. `ENABLE_PRISMA_STUDIO=true`, at `start.sh:120`. Default off.
2. Make `health-server.mjs` return 404 for non-health paths when Studio is off, instead of proxying.
3. Remove `ingressHost` from `apps/postgres/helm/values.yaml` and from the `cath-postgres` block in `helm/cath-service/values.template.yaml`.
4. Keep Studio and its host in `helm/cath-service/values.preview.template.yaml` only (the postgres host is already at line 198), and set the flag there.
5. Once released, raise a cnp-flux-config PR to drop the now-redundant prod patch (`apps/cath/cath-postgres/prod.yaml`).

Check first that nobody relies on Studio in aat/demo/perftest for data fixes; `kubectl port-forward` with a read-only role is the alternative.

## Acceptance criteria
- [ ] Studio does not start, and no postgres ingress host is rendered, for aat, demo, ithc, perftest and prod.
- [ ] Preview still serves Studio on its postgres host.
- [ ] `apps/postgres/helm/values.yaml.test.ts` asserts `nodejs.ingressHost` is unset.
- [ ] A test for `health-server.mjs` asserts `/` returns 404 when Studio is disabled.
- [ ] After deploy, `https://cath-postgres.aat.platform.hmcts.net/` no longer serves Studio.


## Comments

No comments on this issue.
