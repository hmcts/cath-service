# Plan: #1881 — Update Azure Front Door for the renamed CaTH page paths

> **Scope cut back (2026-12-21):** this ticket now only renames `/courts-tribunals-list` to `/alphabetical-search`
> in the cath rate-limit rules, plus the cath-service path cleanup. Everything below about fixing the `Contains "/"`
> matching (the regex, the risk analysis, the burst test) has moved to `follow-up-rate-limit-fix.md`. It is kept
> here only as history.

## Scope

The original ticket asked for a redirect map. That was superseded by #1808 (commit `22a57b91f`), which
renamed CaTH's routes back to pip-frontend's paths. The final comment (junaidiqbalmoj, 2026-12-11) narrows
this ticket to updating the Azure Front Door configuration for the new page names.

Agreed in refinement (2026-12-21):
- Fix the broken rate-limit matching in this ticket, not in a follow-up.
- We raise the `azure-platform-terraform` PR ourselves.
- No other Front Door config needs changing.

The redirect-map acceptance criteria are dropped (see section 4).

## 1. Technical Approach

### Where the Front Door config lives

The config is not in this repo. CaTH runs on CFT AKS, and its Front Door frontend is defined in
**`hmcts/azure-platform-terraform`**, one `frontends` entry `name = "cath"` per environment:

| Env file | Custom domain | Line of `name = "cath"` (master @ `de1e2f8`, 2026-12-18) |
|---|---|---|
| `environments/prod/prod.tfvars` | `cath.platform.hmcts.net` | 7143 |
| `environments/stg/stg.tfvars` | `cath.aat.platform.hmcts.net` | 6601 |
| `environments/demo/demo.tfvars` | `cath.demo.platform.hmcts.net` | 6065 |
| `environments/test/test.tfvars` | `cath.perftest.platform.hmcts.net` | 4082 |

`backend_lb_config.yaml` (product `cath`, component `api`) has no paths, so nothing changes there.

### What references page names

The only page paths are in the two WAF rate-limit custom rules in each cath block:

- `RateLimitGeneralPages`: priority 20, limit of 350 requests/min, `RequestUri Contains`, not negated
- `RateLimitAllOtherPages`: priority 30, limit of 300 requests/min, `RequestUri Contains`, negated

These were copied unchanged from pip-frontend's own Front Door entry (`hmcts/sds-azure-platform`,
`environments/prod/prod.tfvars`, `www.court-tribunal-hearings.service.gov.uk`). The only difference is that
CaTH has `/courts-tribunals-list` where pip has `/alphabetical-search`, and has dropped pip's `/home`, which
pip-frontend no longer serves.

The intent is that the main public pages get the higher limit (350/min per client IP) and every other page
gets 300/min.

### Problem 1: a renamed path

`/courts-tribunals-list` no longer exists. #1808 renamed it to `/alphabetical-search`; see the `cathWas` entry
in `apps/ui-baseline/routes/route-map.json`. The other paths all still exist in CaTH: `/`, `/view-option`,
`/search`, `/summary-of-publications`, `/sign-in`, `/create-media-account`, `/cookie-policy` and
`/accessibility-statement`.

### Problem 2: the matching does nothing (inherited from pip)

`"/"` is one of the `Contains` values, and every request URI contains `/`. So:

- `RateLimitGeneralPages` matches **every** request, which means 350/min applies site-wide.
- `RateLimitAllOtherPages`, which is negated, matches **no** request, so the 300/min limit never applies.
- Even without `"/"`, `Contains "/search"` would also catch `/case-name-search`,
  `/case-reference-number-search-results`, and so on.

### Problem 3: `/create-media-account` is in one list only (inherited from pip)

`/create-media-account` is in the General list but missing from the AllOther exclusion list. pip's config has
the same asymmetry, so this is not new in CaTH. Once the matching works, that page would be counted by both
rules, and the stricter 300/min limit would win. That contradicts listing it as a general page.

**Decision:** use one list for both rules, with `/create-media-account` in it. The page then gets 350/min like
the other general pages. If a stricter limit on account creation is wanted later, give it its own rule
rather than relying on the side effect of two overlapping lists.

### The fix

Front Door has no path-only match variable: `RequestUri` is the only one, and it includes the query string.
It may also include the scheme and host, so step 1 below confirms this. To be safe in either form, both rules
use one anchored regex that matches the path exactly, with an optional query string and an optional host
prefix. The `Lowercase` transform makes the match case-insensitive.

```hcl
{
  name     = "RateLimitGeneralPages"
  priority = 20
  type     = "RateLimitRule"
  action                         = "Block"
  rate_limit_duration_in_minutes = 1
  rate_limit_threshold           = 350
  match_conditions = [
    {
      match_variable     = "RequestUri"
      operator           = "RegEx"
      negation_condition = false
      match_values = [
        "^(https?://[^/]+)?/(view-option|search|alphabetical-search|summary-of-publications|sign-in|create-media-account|cookie-policy|accessibility-statement)?/?(\\?.*)?$"
      ]
      transforms = ["Lowercase"]
    }
  ]
},
{
  name     = "RateLimitAllOtherPages"
  priority = 30
  # same as above, but threshold 300 and negation_condition = true, with the identical regex
}
```

What the regex does:
- The empty alternative plus `/?` matches the root `/`, including `/?lng=cy`.
- `(\?.*)?$` keeps query strings such as `?lng=cy` and `?locationId=…` on the same page, so they count
  toward that page's limit.
- The `$` anchor stops `/search` from matching `/case-name-search` or `/search-results`.

Rule names, priorities, thresholds, the action and the IP allow-list stay as they are.

To keep the two rules from drifting apart, put the regex in a `locals` value if the module allows it.
Otherwise duplicate the literal and say so in a comment. tfvars files cannot use locals, so duplication is
the likely outcome.

## 2. Implementation Details

- **TEMPLATE SOURCE:** `n/a` (infrastructure config and test path fixes; no rendered page)
- **TICKET FORMAT:** `full`

### Step 1: confirm what `RequestUri` contains

In the stg (AAT) Log Analytics workspace for Front Door, query `FrontDoorWebApplicationFirewallLog`, or
`AzureDiagnostics` with `Category == "FrontDoorWebApplicationFirewallLog"`, for `host_s` matching
`cath.aat.platform.hmcts.net`. Look at `requestUri_s`: is it `/search?x=1` or
`https://cath.aat.platform.hmcts.net:443/search?x=1`?

If it includes a port, change the host group to `(https?://[^/]+)?`. That already covers it, because `[^/]+`
matches `host:443`. Record the observed form in the PR description.

### Step 2: `hmcts/azure-platform-terraform` PR

1. Branch from `master`.
2. In the cath block of `environments/{prod,stg,demo,test}/*.tfvars`, replace both rules' `match_conditions`
   with the regex condition above. Do not touch other frontends.
3. Run `grep -n courts-tribunals-list environments/` and confirm it returns nothing.
4. Before raising the PR, run each test URL from section 5 against the regex locally, using `grep -E` or a
   small script.
5. Open the PR, linking #1881 and #1808. In the description, explain the three problems and the observed
   `RequestUri` form.
6. That repo's CI runs `terraform plan` per environment. The expected diff is an in-place update of the cath
   WAF policy's two custom rules and nothing else.
7. Apply to non-prod first and verify (section 5). Then prod follows Platform Ops' process.

### Step 3: in-repo cleanup in `cath-service`

- `e2e-tests/tests/system-admin/court-maintenance.spec.ts:208-212` uses `page.goto("/courts-tribunals-list?lng=…")`.
  That route now 404s, so this journey **fails**. Change it to `/alphabetical-search`.
- `apps/web/src/assets/js/filter-panel.ts:2` has a comment naming `courts-tribunals-list`. Change it to `alphabetical-search`.
- `libs/web-core/src/views/components/phase-banner-content.njk.test.ts:23,75` uses the fixture
  `pageUrl: "courts-tribunals-list"`. Rename it to `alphabetical-search`.
- `e2e-tests/tests/session-timeout.spec.ts:17` has a comment referencing `courts-tribunals-list.spec.ts`. Fix it
  to the current spec name.

## 3. Error Handling & Edge Cases

- **Regex mistakes.** If it is too broad, it recreates the "all pages are general" bug. If it is too narrow,
  general pages get the lower limit. Section 5's URL table covers both directions.
- **Trailing slash or uppercase** (`/Search/`): covered by `/?` and the `Lowercase` transform.
- **What actually changes.** Today every request from an IP counts against one 350/min cap, because
  `RateLimitGeneralPages` matches everything. After the change, general pages have their own 350/min and
  everything else (assets, list pages, admin pages, autocomplete) has its own 300/min. That is up to 650/min
  in total. For most traffic this loosens the limit. The only traffic newly blocked is an IP sending
  **300–350 non-general requests a minute**.
- **Clients that could be in that range:** prod's allow-listed DOM1/MoJo egress IPs, where many users share each
  IP, and the ui-baseline check against aat, which sends about 792 mostly non-general requests, 6 at a time.
  Before the prod apply, check `FrontDoorWebApplicationFirewallLog` for past `RateLimitGeneralPages` blocks, and
  check the peak per-IP rate of non-general requests per minute. Do this in stg now and in prod once someone has
  access. If any IP is close to 300, raise the threshold or exempt those ranges in the same PR. If assets are what
  pushes an IP over, an alternative is to add `assets/` to the exclusion as a prefix, with no `$` anchor.
- **Unrelated drift in `terraform plan`** for the shared tfvars file: do not apply. Raise it with Platform Ops.
- **Line numbers have moved** by implementation time: find the `name = "cath"` block by name. Grep all of
  `environments/` in case new cath envs (e.g. `ithc`) have appeared.
- pip-frontend's own Front Door (`sds-azure-platform`) has the same bug. Fixing it there is out of scope; note it in the PR.

## 4. Acceptance Criteria Mapping

| Criterion | How it is met | Verification |
|---|---|---|
| Front Door config updated for the new page names | `/alphabetical-search` replaces `/courts-tribunals-list` in all 4 envs | `grep` finds no old path. `terraform plan` diff limited to the cath custom rules |
| General pages get 350/min, all others 300/min | Anchored regex, shared by both rules, with negation on the second | URL table tested against the regex before the PR, plus the stg burst test after apply |
| One list, so the two rules cannot overlap | Identical regex in both rules; `/create-media-account` included | Review of the diff |
| No stale old paths in this repo | e2e, comment and fixture updated | `grep -rn courts-tribunals-list apps libs e2e-tests --exclude-dir=dist --exclude-dir=node_modules` finds only `route-map.json` (`cathWas`) |

The original redirect-map ACs are dropped, because #1808 replaced redirects with renamed routes. Those were:
the single map file, the middleware, the open-redirect guard, the redirect-target test,
`/file-publication` → `/publication/X`, and list titles reached through redirects.

## 5. Test Scenarios

### Regex check (before the PR)

Each URL is tested with and without an `https://cath.aat.platform.hmcts.net:443` prefix, after lowercasing.

| URL | Should match General? |
|---|---|
| `/` | yes |
| `/?lng=cy` | yes |
| `/search` | yes |
| `/search?lng=cy` | yes |
| `/Search/` | yes |
| `/alphabetical-search?locationId=1` | yes |
| `/view-option`, `/summary-of-publications?locationId=9` | yes |
| `/sign-in`, `/create-media-account`, `/cookie-policy`, `/accessibility-statement` | yes |
| `/case-name-search` | **no** |
| `/case-reference-number-search-results` | **no** |
| `/search-results` | **no** |
| `/courts-tribunals-list` | **no** |
| `/assets/css/main.css` | **no** |
| `/sscs-daily-list?artefactId=x` | **no** |
| `/admin-dashboard` | **no** |

### stg (AAT) burst test (after the non-prod apply)

Run it from an allow-listed IP that colleagues do not share, and tell Platform Ops first. It has to tell the old
config apart from the new one; "320 requests to `/search`, expect no 403" passes under both.

1. **Separate counts.** In one minute, send about 340 requests to `/search`, then about 100 to `/case-name-search`.
   Expect no `403`. The old config would block after about 350 combined.
2. **Lower limit.** In a fresh minute, send about 500 requests to `/case-name-search`. Expect `403`s from roughly
   the 300th request. Front Door's counters are approximate.

Confirm both by rule name in `FrontDoorWebApplicationFirewallLog`.

### Existing tests touched in this repo

- The `court-maintenance.spec.ts` journey passes with `/alphabetical-search`, `/audit-log-viewer` and `/audit-log-details`.
- `phase-banner-content.njk.test.ts` passes with the renamed fixture.

## CLARIFICATIONS NEEDED

1. **Shared-IP risk in prod.** With the IP allow-list, all prod traffic comes from a few DOM1/MoJo egress IPs.
   Non-general traffic drops from the shared 350/min cap to its own 300/min, so an IP sending 300–350
   non-general requests a minute would now be blocked. Someone with prod WAF log access needs to check the peak
   per-IP non-general rate before the prod apply. If it is close to 300, decide in the same PR whether to raise
   the threshold or exempt the allow-listed ranges.
