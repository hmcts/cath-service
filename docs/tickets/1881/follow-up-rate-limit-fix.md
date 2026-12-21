# Draft follow-up ticket: cath Front Door rate-limit rules match every URL

> Split out of #1881, which only renamed `/courts-tribunals-list` to `/alphabetical-search` in these rules.
> Below is the investigation and a ready-made fix (`follow-up-rate-limit-fix.patch`, built on
> `hmcts/azure-platform-terraform` before #1881's rename, so rebase it onto master after that merges).
> It is not raised or applied anywhere yet.

## What

In the `cath` frontend in `prod`, `stg`, `demo` and `test` tfvars, the two rate-limit custom rules change:

- `/courts-tribunals-list` becomes `/alphabetical-search`. CaTH renamed its routes back to pip-frontend's paths in hmcts/cath-service#1808.
- Both rules move from `operator = "Contains"` with a list to one anchored `RegEx` with the `Lowercase` transform. The regex is identical in both rules.

Thresholds, priorities, actions and the prod IP allow-list are unchanged.

## Why the operator change

With `Contains`, the value `"/"` matches every request URI, so:

- `RateLimitGeneralPages` (350/min) applied to the whole site.
- `RateLimitAllOtherPages` (300/min, negated) never matched anything.

`Contains "/search"` would also have caught `/case-name-search` and similar paths. Also, `/create-media-account` was in the
General list but not in the AllOther exclusion list, so once matching worked it would have been counted by both rules.

The same rules exist for pip-frontend in `hmcts/sds-azure-platform` and have the same bug. That config is not changed here.

## RequestUri form

The stg WAF logs (`hmcts-nonprod` workspace, `FrontDoorWebApplicationFirewallLog`) show `requestUri_s` as the
full URL, for example `https://cath.aat.platform.hmcts.net:443/auth.json`. The regex therefore allows an optional `https?://host[:port]` prefix:

```
^(https?://[^/]+)?/(view-option|search|alphabetical-search|summary-of-publications|sign-in|create-media-account|cookie-policy|accessibility-statement)?/?(\?.*)?$
```

The regex was checked against 21 paths, each with and without the host prefix: 42 checks, 0 failures. Paths that match include `/`, `/?lng=cy`,
`/Search/` and `/alphabetical-search?locationId=1`. Paths that do not match include `/case-name-search`, `/search-results`, `/assets/...` and list pages.
`terraform fmt -check` passes.

## Expected `terraform plan`

In each of the four environments, only the cath WAF policy should change. It is an in-place update to its two
rate-limit `custom_rule` blocks (operator, match values, transforms). Any other change in the plan is unrelated
drift and should block the apply.

## Risk

Today every request from a client IP counts against one 350/min cap. That covers pages, static assets and API
fetches, because `RateLimitGeneralPages` matches everything. After this change there are two separate counts:

| Traffic | Before | After |
|---|---|---|
| The 8 general pages and `/` | shared 350/min | own 350/min |
| Everything else: assets, list pages, admin pages, `/locations?q=` autocomplete | shared 350/min | own 300/min |
| Total per IP | 350/min | up to 650/min |

For most traffic this loosens the limit. The only traffic newly blocked is an IP sending **300–350 non-general
requests a minute**, which is allowed today. The clients that could be in that range are:

- **Prod's allow-listed DOM1/MoJo egress IPs.** Many users share each one.
- **The cath-service ui-baseline check against aat.** It sends about 792 mostly non-general requests through this
  Front Door, 6 at a time.

**Before the prod apply:**
1. In stg, check `FrontDoorWebApplicationFirewallLog` over the last 30 days for blocks by `RateLimitGeneralPages`.
2. In stg, check the peak per-IP rate of non-general requests per minute. Include the ui-baseline run.
3. Repeat both checks in prod.

**Non-prod evidence (checked 2026-12-21, last 30 days):**
- **Blocks:** neither `RateLimit` rule has logged a hit on `cath.aat` or `cath.perftest` (`hmcts-nonprod` workspace,
  `FrontDoorWebApplicationFirewallLog`). Some clients were above 350/min in a single minute, so the limits
  appear to be enforced loosely. That fits Front Door's per-edge-server counters. "No blocks so far" is weak
  evidence either way.
- **Per-IP rates on `cath.perftest`** (access log, same regex):
  - Six cloud-hosted IPs sent 304–450 non-general requests in a single minute, each active for 1–2 minutes. They look
    like scanners. The new 300 limit is meant to catch these.
  - `20.58.23.145` is an allow-listed HMCTS egress IP, user agent `cath-perf-tests`. It peaked at 362/min, all
    to `/alphabetical-search`, which is a general page. Its peak non-general rate was 121/min. It stays in the
    350 bucket, so the change does not affect it. A future perf test aimed at non-general pages above 300/min from
    this IP would be blocked sooner than before.
  - No other IP came near 300 non-general requests a minute.
- **`cath.aat`:** the access log goes to storage account `hmctscftdiagaat` (about 47 GB/day for the whole Front
  Door), not Log Analytics. It was not scanned. To measure the ui-baseline check, filter one hour of blobs at a
  known run time for `cath.aat.platform.hmcts.net`.
- **Prod:** not checked; it needs access to the CFT prod Front Door subscription.

If any IP's peak is close to 300 non-general requests a minute, raise the `RateLimitAllOtherPages` threshold, or
exempt those ranges, before applying.

## Verification after the non-prod apply

Run these on `cath.aat.platform.hmcts.net` from an allow-listed IP that colleagues do not share. Anyone else behind
the same IP loses non-general pages for the rest of that minute.

1. **Separate counts.** In one minute, send about 340 requests to `/search`, then about 100 to `/case-name-search`.
   Expect no `403`. Under the old config these would be blocked after about 350 combined.
2. **Lower limit applies.** In a fresh minute, send about 500 requests to `/case-name-search`. Expect `403`s from
   roughly the 300th request. Front Door's counters are approximate, so do not expect the exact number.

Confirm both runs in `FrontDoorWebApplicationFirewallLog` by rule name. Then check the log for blocks on normal
browsing and on the next ui-baseline run.

Refs: hmcts/cath-service#1881, hmcts/cath-service#1808

