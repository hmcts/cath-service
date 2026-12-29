# #1083: ITHC: configure DNS for the ITHC environment (blocked — see #1067)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-09-28T11:55:22Z
**Updated:** 2026-12-29T11:51:49Z

## Description

## User Story

As a platform engineer, I want DNS configured for cath-service in the ITHC environment, so that the application is reachable at its expected hostnames in ITHC.

Split out of #1021, which now covers demo and perftest only.

## Blocked

**Do not start before 2026-12-21.** ITHC's infrastructure cannot be provisioned until then — the Key Vault name `cath-ithc` is held by a soft-deleted, purge-protected vault. See **#1067** for the detail and the unblock checklist.

The private A records are created from a live ingress, so nothing can be registered until ITHC has been deployed at least once.

## Scope

Follow the approach #1021 lands with for demo and perftest. There are two mechanisms:

### 1. Private A records — created by our own pipeline

Once #1021 generalises the "Register DNS" step in `job.helm-deploy.yml` (zone derived from the environment), ITHC should need no pipeline change — the release-scoped A records in `ithc.platform.hmcts.net` are registered on the first ITHC deploy. Confirm this rather than assume it: ITHC's cluster is in DCD-CNP-QA, so check the Traefik load balancer lookup resolves there.

### 2. Public Front Door CNAME — a PR to azure-public-dns

`cath.ithc.platform.hmcts.net` is a CNAME to ITHC's Front Door endpoint, and it is the host `BASE_URL` uses, so every OIDC redirect URI is built from it. Add `cath` and `afdverify.cath` entries to `environments/ithc/ithc.yml` in `hmcts/azure-public-dns`, following the aat entry in `environments/staging/aat.yml`.

## Acceptance Criteria

- [ ] #1067 closed and ITHC infrastructure applied in DCD-CNP-QA
- [ ] ITHC deployed at least once (#1069, #1082)
- [ ] Release-scoped A records for `cath-web.ithc` and `cath-api.ithc` registered by the pipeline and resolve inside the cluster network
- [ ] Front Door endpoint for ITHC identified and confirmed — the aat value must not be copied
- [ ] Front Door origin/routing for ITHC confirmed to exist, or raised with the platform team if it does not
- [ ] PR raised in `hmcts/azure-public-dns` adding `cath` and `afdverify.cath` CNAME entries to `environments/ithc/ithc.yml`
- [ ] `https://cath.ithc.platform.hmcts.net` resolves and serves cath-web

## Dependencies

- **#1067** — ITHC infrastructure, blocked until 2026-12-21
- **#1069** — ITHC Flux overlay
- **#1082** — ITHC deploy from the master build
- **#1021** — generalised "Register DNS" step

## Out of Scope

- demo and perftest DNS — #1021
- Registering redirect URIs with the identity providers — #551, #553, #554



## Comments

### Comment by junaidiqbalmoj on 2026-10-05T11:49:48Z
Follow-ups for the CFT approach that demo, perftest and aat ended up using:
- #1117: azure-platform-terraform (Front Door entry and backend gateway for cath-api)
- #1118: azure-private-dns (`cath` and `cath-api` CNAMEs)

