# #1160: ITHC: publish cath-api through CFT APIM (blocked — see #1067)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-10-13T14:43:25Z
**Updated:** 2026-12-29T13:12:43Z

## Description

## User Story

As a platform engineer, I want `cath-api` published through the CFT API Management gateway in ITHC, so that ITHC matches aat, demo and perftest and suppliers only ever call APIM.

Follow-up to #359 (#1152, #1155, #1156, #1158, #1159), which enabled APIM for aat, demo and perftest only.

## Blocked

**Do not start before 2026-12-21.** ITHC can't be provisioned until the `cath-ithc` Key Vault name is free. See **#1067**. Do this as part of, or straight after, the ITHC tickets (#1082, #1083, #1117, #1118).

## Current state (checked 2026-10-13)

- `infrastructure/env-config.tf` has `apim_suffix = null` for `ithc`, so `deploy_apim` is false and **no APIM resource is planned for ITHC**.
- The APIM instance exists: **`cft-api-mgmt-ithc`** in `cft-ithc-network-rg` (DCD-CFTAPPS-ITHC), gateway `https://cft-api-mgmt.ithc.platform.hmcts.net`.
- The CI service principal (`cath-service`) already has Contributor on DCD-CFTAPPS-ITHC through `DTS Contributors (sub:dcd-cftapps-ithc)`.

## Changes

1. **`infrastructure/env-config.tf`:** set `apim_suffix = "ithc"` for `ithc`. Nothing else in Terraform needs changing; every APIM resource is gated on `deploy_apim`.
2. **Key Vault `cath-ithc`:** make sure these secrets exist before the first apply. The API policy and the token swap read them:
   - `app-tenant-id`
   - `cath-service-api-client-id`, `cath-service-api-client-secret`, `cath-service-api-client-scope` (scope `api://<client-id>`)
   - The `cath-service-api` app registration must have `api.publisher.user` assigned to itself, as in non-prod today, so APIM's own token carries the role.
3. **`docs/api/openapi.yaml`:** add `ithc` to the `environment` enum of the APIM `servers` entry.
4. **Suppliers:** give each ITHC supplier its own client ID and secret, with `api.publisher.user` on the `cath-service-api` app registration.

## Expected plan (ithc)

10 to add: product `cath` and its product policy, API `cath-api` and its product link, the API policy, operation policies `createPublication` and `healthCheck`, App Insights `cath-apim-appinsights-ithc`, logger `cath-apim-appinsights-logger`, the `applicationinsights` diagnostic, and the Key Vault access policy for the APIM managed identity.

## Acceptance Criteria

- [ ] #1067 closed and ITHC deployed at least once
- [ ] `apim_suffix = "ithc"` merged; the ithc plan shows only the APIM resources above
- [ ] Apply succeeds in ITHC
- [ ] `POST https://cft-api-mgmt.ithc.platform.hmcts.net/cath/publication` and `GET .../cath/` return 401 without a token
- [ ] `/cath/v1/publication` and `/cath/health` return 404
- [ ] A request with a valid supplier token returns 201, not 502 (502 means the token swap failed)
- [ ] Requests appear in `cath-apim-appinsights-ithc`, with no `Authorization` header logged

## Reference

- aat, demo and perftest setup: `infrastructure/apim*.tf`, `infrastructure/resources/`, `docs/tickets/359/`

## Comments

No comments on this issue.
