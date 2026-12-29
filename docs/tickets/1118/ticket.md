# #1118: ITHC: add cath and cath-api private DNS records in azure-private-dns (blocked — see #1067)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-10-05T11:49:47Z
**Updated:** 2026-12-29T13:41:59Z

## Description

## User Story

As a developer on VPN, I want `cath.ithc` and `cath-api.ithc` to resolve through private DNS records managed in `hmcts/azure-private-dns`, so that ITHC behaves like aat, demo and perftest, with no hand-made or pipeline-made records.

Follow-up to #1083. Depends on #1117.

## Blocked

**Do not start before 2026-12-21.** See **#1067**. The `cath-api` CNAME target is only created by #1117.

## Changes

In `environments/ithc/ithc-platform-hmcts-net.yml`, add at the end of the `cname:` list:

```yaml
  - name: cath
    record: hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.
    ttl: 300
  - name: cath-api
    record: cath-api-ithc.service.core-compute-ithc.internal.
    ttl: 300
```

- `cath` points at ITHC's CFT Front Door endpoint, the one `fact` and the other ITHC CFT apps use. Without it, VPN users skip Front Door and get a 404 from traefik, as happened on demo and perftest.
- `cath-api` points at the backend gateway, the same pattern as `fact-data-api`, so it doesn't break when traefik's IP changes, as it did in aat.

## Watch out for

- **Conflicting records.** Before ITHC's first deploy, check the zone for existing `cath` / `cath-api` A records. The pipeline's "Register DNS" step in `job.helm-deploy.yml` created them in demo, perftest and aat. If they exist, PlatOps must delete them before this PR applies, or it fails with `409 Conflict`, as hmcts/azure-private-dns#1085 did.
- **B2C token exchange.** Check that the ITHC cluster VNet (`cft-ithc-vnet`) can resolve the B2C domain the app uses for ITHC. On perftest it couldn't, because `cft-perftest-vnet` wasn't linked to `test.platform.hmcts.net`, and sign-in failed with `auth_failed`.

## Acceptance Criteria

- [ ] #1117 applied, and `cath-api-ithc.service.core-compute-ithc.internal` resolves
- [ ] No conflicting `cath` / `cath-api` records left in `ithc.platform.hmcts.net`
- [ ] PR raised in `hmcts/azure-private-dns` with the two CNAMEs above, and applied
- [ ] On VPN, `https://cath.ithc.platform.hmcts.net` loads through Front Door and `https://cath-api.ithc.platform.hmcts.net/health` returns 200
- [ ] B2C sign-in completes on ITHC (no `/sign-in?error=auth_failed`)

## Reference

- aat / demo / perftest equivalents: `cath` and `cath-api` entries in `environments/staging/aat-platform-hmcts-net.yml`, `environments/demo/demo-platform-hmcts-net.yml`, `environments/test/perftest-platform-hmcts-net.yml`


## Comments

No comments on this issue.
