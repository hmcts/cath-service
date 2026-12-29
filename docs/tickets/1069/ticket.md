# #1069: ITHC: set up the ITHC environment in Flux (blocked — see #1067)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-09-23T13:22:00Z
**Updated:** 2026-12-29T10:52:59Z

## Description

## User Story

As a platform engineer, I want a Flux kustomization overlay created for the ITHC environment in [hmcts/cnp-flux-config](https://github.com/hmcts/cnp-flux-config), so that Flux can manage `cath-service` deployments to ITHC.

Split out of #566, which now covers demo and perftest only.

## Blocked

**Do not start before 2026-12-21.** ITHC's infrastructure cannot be provisioned until then — the Key Vault name `cath-ithc` is held by a soft-deleted, purge-protected vault. See **#1067** for the detail and the unblock checklist.

ITHC is currently excluded from the `environments` list in `workflow.main.yml` and `workflow.preview.yml`, so no Terraform runs for it. This ticket only becomes actionable once #1067 is closed and the infrastructure exists.

## Also note: ITHC goes in DCD-CNP-QA

Unlike demo, ITHC's application resources belong in **DCD-CNP-QA**, not DCD-CNP-DEV — its `core-infra-vnet-ithc` is in QA, and `managed-identities-ithc-rg` does not exist in DEV. The per-environment lookups in `.github/workflows/stage.infrastructure.yml` already carry the correct values. Worth confirming which cluster (`00` or `01`) the overlay should target in QA.

## Scope

Model on `apps/cath/perftest/` and `apps/cath/demo/`, which exist now (#566).

> **Updated 2026-12-29 after planning (docs/tickets/1069/plan.md):** the overlay covers 13 HelmReleases, not four; 30 secrets, not 22; it also needs the 18 cron schedule files and the `clusters/ithc/base` entry. The per-environment image policy AC is dropped: no environment has one, and the shared policy sets the image. ithc targets both clusters, 00 and 01.

```
apps/cath/ithc/
├── base/kustomization.yaml
├── 00/kustomization.yaml
└── 01/kustomization.yaml
```

Hostnames follow automatically once the overlay sets `global.environment`, because `apps/web/helm/values.yaml` and `apps/api/helm/values.yaml` template it in:

| Web ingress | API ingress | `BASE_URL` |
|---|---|---|
| `cath-web.ithc.platform.hmcts.net` | `cath-api.ithc.platform.hmcts.net` | `https://cath.ithc.platform.hmcts.net` |

## Acceptance Criteria

- [ ] #1067 closed and ITHC infrastructure applied in DCD-CNP-QA
- [ ] `apps/cath/ithc/` overlay created with `base/`, `00/` and `01/` kustomizations
- [ ] `clusters/ithc/base/kustomization.yaml` includes `../../../apps/cath/base/kustomize.yaml`, as demo, perftest and aat do. Without it Flux never deploys cath to ithc.
- [ ] `base/kustomization.yaml` references all 13 shared HelmReleases (`cath-web`, `cath-api`, `cath-crons`, `cath-postgres` and the nine cron components), the nonprod RBAC roles, and ITHC's `slack-provider` and `docker-registry` bases
- [ ] Per-environment patches added: `cath-web/ithc.yaml`, `cath-api/ithc.yaml`, `identity/ithc.yaml`, `serviceaccount/ithc.yaml`
- [ ] Cron schedules added for both clusters: `apps/cath/<cron>/ithc/00.yaml` and `01.yaml` for each of the nine cron components (18 files). A missing one breaks the build for the whole namespace.
- [ ] `ENABLE_TEST_SUPPORT` is `true` for ITHC
- [ ] The `cath` namespace exists in the target cluster
- [ ] Flux reconciles without error and all 13 HelmReleases report `Ready` on both `cft-ithc-00` and `cft-ithc-01`
- [ ] Web and API ingress resolve and return a healthy response

## Dependencies

- **#1067** — ITHC infrastructure, blocked until 2026-12-21
- The 30 application secrets seeded into `cath-ithc` once it exists
- **#1082** — wiring ITHC into the master deploy, for the deploy trigger
- **#1083** — public / Front Door DNS

## Out of Scope

- demo and perftest overlays — #566
- Pipeline workflow changes — `workflow.ithc.yml` already exists from #1019
- Terraform changes — the lookups already carry ITHC's values

## Comments

No comments on this issue.
