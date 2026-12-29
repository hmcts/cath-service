# #1117: ITHC: register cath in azure-platform-terraform (Front Door and backend gateway) (blocked — see #1067)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-10-05T11:49:45Z
**Updated:** 2026-12-29T11:52:51Z

## Description

## User Story

As a platform engineer, I want cath-service registered in `hmcts/azure-platform-terraform` for ITHC, so that `cath.ithc` is served through Front Door and `cath-api.ithc` through the internal backend application gateway, as in aat, demo and perftest.

Follow-up to #1083.

## Blocked

**Do not start before 2026-12-21.** ITHC can't be provisioned until the `cath-ithc` Key Vault name is free. See **#1067**.

## Current state (checked 2026-10-05)

- `environments/ithc/ithc.tfvars` has **no `cath` Front Door entry**. demo, test and stg all have one.
- `environments/ithc/backend_lb_config.yaml` has **no `cath` entry**.
- `cath.ithc.platform.hmcts.net` has no public DNS record.

## Changes

### 1. Front Door: `environments/ithc/ithc.tfvars`

Add a `cath` frontend modelled on the `cath` block in `environments/demo/demo.tfvars`, with:

```hcl
name           = "cath"
custom_domain  = "cath.ithc.platform.hmcts.net"
dns_zone_name  = "ithc.platform.hmcts.net"
backend_domain = ["firewall-nonprodi-palo-cftithc.uksouth.cloudapp.azure.com"]
```

`backend_domain` is the value other ITHC CFT apps use (e.g. `fact-admin`). Don't copy the demo value. Copy the WAF settings (`ruleset_*`, `disabled_rules`, `global_exclusions`, `custom_rules`) from the demo block, the same as the other non-prod environments (no IP allowlist). In both rate-limit rules use `/alphabetical-search` instead of `/courts-tribunals-list`, which now returns 404 (see hmcts/azure-platform-terraform#3424).

### 2. Backend gateway: `environments/ithc/backend_lb_config.yaml`

Add at the **end of the file**, on the second gateway (after `docmosis-unified`). **Not** after the FACT entries: the first gateway already holds 100 apps, the Azure limit for this gateway type, and the `app_gateway_backend_check` pre-commit hook fails above 100. prod puts cath on its second gateway too.

```yaml
      # cath
      - product: cath
        component: api
        ssl_enabled: true
```

This creates `cath-api-ithc.service.core-compute-ithc.internal` pointing at the backend gateway. `ssl_enabled: true` makes the gateway accept `cath-api.ithc.platform.hmcts.net`, which is the host the `cath-api` ingress claims, as `fact-data-api` does.

## Acceptance Criteria

- [ ] #1067 closed and ITHC deployed at least once
- [ ] PR raised in `hmcts/azure-platform-terraform` with both changes above, and applied
- [ ] `cath-api-ithc.service.core-compute-ithc.internal` resolves to the ITHC backend gateway
- [ ] Front Door route for `cath.ithc.platform.hmcts.net` exists. The public CNAME is covered by #1083.
- [ ] Private DNS follow-up raised: see the linked azure-private-dns issue

## Reference

- aat, demo and perftest equivalents: `environments/stg|demo|test/backend_lb_config.yaml` (`product: cath`), and the `cath` blocks in `demo.tfvars` / `test.tfvars`

## Updated 2026-12-29 after planning (docs/tickets/1117/plan.md)

- **Backend gateway:** cath goes at the end of the second gateway, as above.
- **WAF:** the same as the other non-prod environments, with `/alphabetical-search` in the rate-limit rules.
- **Merge:** only after the other ithc PRs have merged: hmcts/cath-service#2209, #2210, hmcts/cnp-flux-config#49973 and hmcts/cath-service#2212.
- **#1083:** adds only `cath` and `afdverify.cath`, as demo and perftest do. Never `_dnsauth.cath`, which this change's Terraform writes.
- **Old SDS `cath-web` records:** they go. Remove the `cath-web` and `cath-web-b2c-sign-in` frontends from `hmcts/sds-azure-platform` ithc, then `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` from both the public and private `ithc.platform.hmcts.net` zones. The new cath uses `sign-in.pip-frontend.ithc.platform.hmcts.net` for B2C, not `sign-in.cath-web`.

## Comments

No comments on this issue.
