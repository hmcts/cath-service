# Code Review: #1881 — Front Door rate-limit paths for the renamed CaTH pages

## Summary

Two pieces of work were reviewed:

1. **`hmcts/azure-platform-terraform`**, branch `cath-1881-rate-limit-paths`, commit `d1b7184`. It is pushed and has no PR yet. In the `cath` frontend of `environments/{prod,stg,demo,test}/*.tfvars`, both WAF rate-limit custom rules move from a `Contains` list to one identical anchored `RegEx` with the `Lowercase` transform, and `/courts-tribunals-list` becomes `/alphabetical-search`.
2. **cath-service**, uncommitted on `fix/1881-front-door-paths`. It fixes stale `courts-tribunals-list` references in 3 comments, 1 e2e comment, 3 e2e `goto`s and 1 template-test fixture. `.devcontainer/devcontainer.json` was ignored as instructed.

The Front Door change is correct. Under Azure Front Door WAF semantics, the regex gives the intended split: the 8 general pages plus `/` are counted against 350/min, and every other request is counted against 300/min. The two rules cannot overlap, because they use the same regex and one of them is negated. The escaping, the transform and the module passthrough are all sound. The same `^https?://[^/]+/...(\\?...)?$` form is already used on `RequestUri` by other frontends in the same repo.

There are two problems:
- **The cath-service e2e journey fixed here still fails.** `court-maintenance.spec.ts` also calls `/audit-log-list`, which #1808 renamed to `/audit-log-viewer`.
- **The PR's risk analysis is inaccurate.** The stricter limit is not "never applied before". Today everything is capped at 350/min per IP, so the real change is narrower than the PR says. The planned burst test also cannot tell the old and new behaviour apart.

Security, accessibility, GOV.UK Design System, Welsh and database categories do not apply to this diff. No templates, controllers, content, schema or user-facing behaviour change in cath-service. The WAF change only affects rate limiting and adds no new exposure.

## CRITICAL Issues

None.

## HIGH PRIORITY Issues

### 1. `court-maintenance.spec.ts` still navigates to a removed route, so the journey this ticket fixes still fails

- **File:** `e2e-tests/tests/system-admin/court-maintenance.spec.ts:62`
  ```ts
  const listUrl = `/audit-log-list?actions=${action}`;
  ```
- **Problem:** #1808 renamed `/audit-log-list` to `/audit-log-viewer` (see `apps/ui-baseline/routes/route-map.json:1486`, `"cathWas": "/audit-log-list"`). No `audit-log-list` page exists any more. `expectAuditEntry` is called at line 214, straight after the `/alphabetical-search` gotos this diff fixes, so the journey moves from failing at line 208 to failing at line 63. Task "Run the court-maintenance e2e journey" was left to CI. CI will not catch it on PRs either, because system-admin journeys now run only in the nightly build (`a7a835601`).
- **Why it was missed:** the cleanup only grepped for `courts-tribunals-list`. The spec came in with #1874 (`ad930fab0`) after #1808 and uses pre-#1808 names. I grepped e2e, `apps/web/src` and `libs` for every `cathWas` path in the route map. This is the only literal that still points at a removed route.
- **Fix:** use `/audit-log-viewer?actions=${action}`. `apps/web/src/pages/(system-admin)/audit-log-viewer/index.ts:23` still reads `actions`. Line 71, `waitForURL(/\/audit-log-detail/)`, passes only because it is a substring of the real `/audit-log-details` (the link at `audit-log-viewer/index.njk:181`). Change it to `/\/audit-log-details/` so the intent is explicit.

### 2. The operational-risk analysis is wrong in a way that affects the go/no-go and the verification plan

- **Files:** `docs/tickets/1881/azure-platform-terraform-pr.md` ("Risk" and "Verification" sections), `docs/tickets/1881/plan.md` section 3 and Clarification 1.
- **Problem, framing:** the PR says the 300/min limit "now actually applies", which implies there was no limit before. In fact, before this change `RateLimitGeneralPages` matched every request (`Contains "/"` on a full URL). So **every request from an IP, assets included, was already capped at 350/min**. After the change:
  - general pages (HTML only): 350/min
  - everything else (assets, `/locations?q=` autocomplete fetches from `search-autocomplete.ts:28`, list pages, admin pages): 300/min
  - the combined ceiling per IP rises from 350 to 650.

  The only traffic newly blocked is an IP sending **300–350 non-general requests a minute**, which was allowed before and is blocked now. For most traffic the change makes the limit looser. The prod shared-egress risk is real but much narrower than "a limit that never applied", and the WAF logs can measure it directly.
- **Problem, evidence:** whether the old 350 cap has ever fired is answerable in non-prod now. Query `FrontDoorWebApplicationFirewallLog` for `ruleName_s` containing `RateLimitGeneralPages` with `action_s == "Block"`, over the last 30 days, on `cath.aat.platform.hmcts.net`. Then repeat with a per-IP count of non-general requests per minute (`requestUri_s` not matching the new regex). Do this in prod as well once someone has access. That is the actual input for task "Check prod per-IP request rates", which is still blocked.
- **Problem, automated clients on stg:** `apps/ui-baseline/environments.json:24` points the `aat` check at `https://cath.aat.platform.hmcts.net`, through this Front Door. Its URL check runs about 792 requests (396 pip URLs × EN/CY) with 6 concurrent workers (`apps/ui-baseline/urls.ts:67`). Almost all of them are non-general, so they now go to the 300 bucket instead of the 350 bucket. If the check is already near the old limit, it will fail sooner. Add it to the stg log check.
- **Problem, burst test cannot tell old from new:** plan section 5 and the PR's "Verification" section say "320 requests to `/search` → no 403". That also happens under the **old** config, because 320 < 350, so it proves nothing. "320 to `/case-name-search` → 403 after ~300" is a real discriminator, since the old config allowed it. But a 20-request margin is too thin: Front Door rate-limit counters are kept per edge server and are approximate, so a 403 may not appear at 320. A test that does tell them apart: in one window, send about 340 requests to `/search` and then about 100 to `/case-name-search`.
  - New config: no 403s, because the two buckets are separate.
  - Old config: blocked after about 350 combined.

  Then, in a fresh window, send about 500 requests to `/case-name-search` and expect 403s from roughly 300. Run it from an IP that colleagues do not share. Every stg tester behind the same egress loses non-general pages for the rest of that minute.
- **Recommendation:** rewrite the "Risk" and "Verification" sections as above before raising the PR. Platform Ops will judge the prod apply on that text.

## SUGGESTIONS

1. **The PR description refers to a patch file that the PR will not contain.** `azure-platform-terraform-pr.md:3` says "Patch: `azure-platform-terraform.patch` (in this folder). Apply with `git am`…". The branch is already pushed (`git ls-remote` shows `refs/heads/cath-1881-rate-limit-paths` at `d1b7184`). Remove that line. `tasks.md` ("Not done yet: … pushing … needs confirmation") is also out of date.
2. **Record the match-value length limit next to the regex.** The value is 161 characters. azurerm/AFD allow a maximum of 256 characters per match value. Anyone who adds pages to the alternation later should know about the limit. One more line in the existing tfvars comment would do it, e.g. at `environments/prod/prod.tfvars:7333-7335`.
3. **One stale-name comment was left in a line this diff edits.** `apps/web/src/assets/css/filter-overrides.scss:11-12` now says `alphabetical-search`, but still lists `audit-log-list, find-users`. Those were renamed to `audit-log-viewer` and `user-management` (`route-map.json:1486,1364`). Fix both in the same edit.
4. **Note the expected `terraform plan` shape in the PR.** Only `azurerm_cdn_frontdoor_firewall_policy.custom["cath"]` should change in place, with two `custom_rule` blocks, in each env. `terraform` is not installed here, so neither I nor the author could run `plan` or `validate`. `fmt -check` was reported as passing but I could not reproduce it.
5. **Optional: mention the trailing-slash and empty-query edge cases in the PR.** `/search/` and `/search?` match the general rule, and `//` does too. All are harmless and covered by `/?` and `(\?.*)?`. Listing them saves a reviewer from re-deriving it.

## Positive Feedback

- **The regex is correct under AFD semantics.** I checked each part:
  - **RequestUri form.** The full URL (`https://host:443/path?query`) is confirmed from stg WAF logs. Other frontends in the same repo already anchor on it, e.g. `environments/stg/stg.tfvars:943` and `environments/prod/prod.tfvars:6993`. The optional `(https?://[^/]+)?` group covers the full URL including `:443`, and a bare path as well.
  - **Escaping.** HCL `"\\?"` becomes the regex `\?`, the same convention as `stg.tfvars:943`.
  - **Lowercase.** The transform runs before the match. Because host and path are already lowercase, the alternation stays all lowercase without any case-insensitive flag.
  - **Anchoring.** `$` stops `/search` matching `/case-name-search`, `/search-results` or `/search/x`. The empty alternative plus `/?` covers `/` and `/?lng=cy`.
  - **Engine features.** Only basic constructs are used, with no lookarounds or inline flags, so there is no RE2 or PCRE portability risk.
- **The rule logic is sound.**
  - Front Door combines `match_values` with OR and applies `negation_condition` to the whole condition. That is why the old negated `Contains "/"` never matched, and why the new identical-regex pair splits traffic exactly in two.
  - A rate-limit rule only counts requests that match its condition. Below the threshold, evaluation continues to the next rule.
  - Priorities 20 and 30 are unchanged and still sit after `IPMatchWhitelist` (priority 1, prod) and the global-blocklist offset (`frontdoor_waf_policy.tf:119`).
- **Module passthrough is verified.** `frontdoor_waf_policy.tf:125-135` forwards `operator`, `negation_condition`, `match_values` and `transforms` (through `can(...)`). `frontends` is `type = any` (`variables.tf:19-22`), and other frontends already use `transforms = ["Lowercase"]` on custom rules.
- **The `/create-media-account` asymmetry inherited from pip is fixed** by using one list for both rules, and the reason is written down.
- **The tfvars change is the same in all four envs**, and nothing outside the two cath custom rules changed. Line refs:

  | Env file | `RateLimitGeneralPages` | `RateLimitAllOtherPages` |
  |---|---|---|
  | prod | :7339 | :7363 |
  | stg | :6750 | :6774 |
  | demo | :6214 | :6238 |
  | test | :4231 | :4255 |

  `grep courts-tribunals-list environments/` returns nothing.
- **Nothing else in the Front Door config needed changing.** The only page paths in the cath block are in these two rules.
- **The saved patch matches the commit.** `docs/tickets/1881/azure-platform-terraform.patch` is identical to `d1b7184`.
- **The cath-service fixes are right as far as they go:**
  - `alphabetical-search.spec.ts` exists and does contain the footer `target-size`/`link-name` note that `session-timeout.spec.ts:17` now points to.
  - `alphabetical-search` is the real route.
  - Biome is clean on the touched TS files.
  - The only remaining `courts-tribunals-list` hits outside docs are `route-map.json:60` (`cathWas`, intentional) and historical `requirements/` SQL.

## Test Coverage Assessment

- `libs/web-core`, `npx vitest run src/views/components/phase-banner-content.njk.test.ts`: **7/7 pass**.
- `libs/web-core`, full suite with coverage, which takes about 6 seconds: 46 files and 452 tests pass. Statements 94.41%, branches 89.51%, functions 87.75%, lines 95.39%. The diff changes no executable code, only a fixture string and comments, so these figures say nothing about this change.
- **Regex**: `python3 -I /tmp/afd1881-scripts/test_regex.py` gives **42 checks, 0 failures**. It covers 21 paths, each with and without the `https://cath.aat.platform.hmcts.net:443` prefix, lowercased first. Python `re` and AFD's engine behave the same for these constructs.
- **E2E**: not runnable here, because there is no database or Docker. The static check above shows that `court-maintenance` will still fail (HIGH #1).
- **Front Door**: cannot be tested until it is applied. The current post-apply plan does not tell the old and new behaviour apart (HIGH #2).

## Acceptance Criteria Verification

**How I treat them:** the last ticket comment (junaidiqbalmoj, 2026-12-11) narrows the ticket to "just update azure frontdoor configuration for the new pages name", because #1808 already renamed the routes instead of adding redirects. The 8 original criteria below all concern a redirect map that was never built, by design. I mark them **N/A (superseded)**, give the reason, and **leave them out of the verdict**. The verdict is based on the narrowed-scope criteria from `plan.md` section 4, which are listed after them.

### Original acceptance criteria (ticket.md, verbatim)

| # | Criterion | Status | Reason |
|---|---|---|---|
| 1 | Every OG CaTH URL in sections 1 and 2 returns `301` to its AI CaTH URL, keeping the query string (`artefactId`, `locationId`, `lng`, etc.). | N/A (superseded) | #1808 serves the OG URLs directly, so no 301 is needed. The ui-baseline URL check (0 of 396 failing, per the #1808 comment) is the substitute evidence. Not re-verified here. |
| 2 | `/file-publication?artefactId=X` redirects to `/publication/X`, and `/manage-user?id=X` redirects to `/manage-user/X`. | N/A (superseded) | Both pages take pip's query parameters directly after #1808. The #1808 comment notes a separate open bug: `/file-publication` returns 500. |
| 3 | The redirect map is a single data file in a lib (e.g. `libs/web-core`), applied by one middleware registered before page routes. It is not spread across page controllers. | N/A (superseded) | There is no redirect map. |
| 4 | Redirect targets are only paths from the map, so the redirect cannot be used as an open redirect. | N/A (superseded) | No redirect middleware was added, so there is no new open-redirect surface. |
| 5 | Unit tests cover the map and the middleware (path redirect, query string kept, ID moved into the path, unknown path passed through). | N/A (superseded) | Neither the map nor the middleware exists. |
| 6 | A test fails if a redirect target is not a real AI CaTH route. | N/A (superseded) | Per the #1808 comment, the ui-baseline URL check covers this instead. |
| 7 | A decision is recorded for each page in "no AI CaTH equivalent". | N/A for this ticket | This was done in #1808 (`route-map.json` and its PR description), though most decisions are still pending product owner sign-off. It is outside the narrowed scope. |
| 8 | Merged list-type pages render the correct list title when reached through a redirect. | N/A (superseded) | There are no redirects. #1808 gives each list type its own pip URL. |

### Narrowed-scope criteria (plan.md section 4), which the verdict uses

| Criterion | Status | Evidence |
|---|---|---|
| Front Door config updated for the new page names | **Met** | `/alphabetical-search` is in place in all 4 envs, and grep finds no `courts-tribunals-list`. `terraform plan` is not yet run (repo CI). |
| General pages get 350/min, all others 300/min | **Met in config, not yet verified live** | The regex is correct under AFD semantics (42/42 local checks). The planned live verification needs reworking (HIGH #2). |
| One list, so the two rules cannot overlap | **Met** | The regex is identical at each pair of line refs listed under Positive Feedback, with negation on the second rule. |
| No stale old paths in this repo | **Partially met** | No `courts-tribunals-list` remains. `court-maintenance.spec.ts:62` still uses the renamed `/audit-log-list`, and `filter-overrides.scss:12` has stale names (HIGH #1, Suggestion 3). |

## Next Steps

- [ ] Change `court-maintenance.spec.ts:62` to `/audit-log-viewer?actions=${action}`, and line 71 to `/\/audit-log-details/` (HIGH #1)
- [ ] Fix the stale `audit-log-list, find-users` names in `filter-overrides.scss:12` (Suggestion 3)
- [ ] Rewrite the PR's "Risk" and "Verification" sections: the old limit was 350/min on everything, the new risk is the 300–350 non-general band, and use a burst test that tells old from new (HIGH #2)
- [ ] Query stg WAF logs for past `RateLimitGeneralPages` blocks and non-general per-IP rates, including the ui-baseline `aat` run. Get the same data for prod before the prod apply
- [ ] Drop the `git am` patch line from the PR description, and update `tasks.md` (Suggestion 1)
- [ ] Raise the azure-platform-terraform PR and confirm `terraform plan` touches only the cath WAF policy in each env
- [ ] Run the nightly system-admin e2e (or `court-maintenance.spec.ts` on its own) against a deployed env after the fix

## Overall Assessment

**NEEDS CHANGES**

The Front Door change itself is correct and could merge as it stands. The cath-service side does not achieve its own goal: the court-maintenance journey still fails on `/audit-log-list`. The PR description also overstates the risk and proposes a verification that cannot show the fix worked. Both are small fixes. Neither needs a change to the regex or the tfvars.
