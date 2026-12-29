# Code Review: Issue #1117

## Summary

The change is one local commit, `8ce9371`, on branch `feat/cath-ithc-front-door` in a clone of hmcts/azure-platform-terraform (`/tmp/apt-1117`). Its base is `f484af1`, which is the current `origin/master`. The branch has not been pushed and no PR exists yet. Nothing in cath-service changed apart from the docs in `docs/tickets/1117/`.

Two files changed (+194 lines):

- `environments/ithc/ithc.tfvars:5688-5876`: a new `cath` entry at the end of `frontends`, after `caseman-frontend` and before the closing `]` at line 5877.
- `environments/ithc/backend_lb_config.yaml:430-434`: `# cath` / `product: cath` / `component: api` / `ssl_enabled: true`, at the end of the second gateway (`10.11.225.115`).

The config is correct and matches the plan's decisions in section 6. I found no defects in the change itself. The ticket stays open because of things config cannot do: #1067 and the ITHC deploy, raising the PR, PlatOps approval and apply, and checks after apply.

Accessibility, TypeScript, database/mobile performance and GOV.UK Design System: N/A, there are no UI or TypeScript changes.

### What I checked

| Check | Result |
|---|---|
| ithc `cath` block vs current demo (`demo.tfvars:6105`), test (`test.tfvars:4081`) and stg (`stg.tfvars:6676`) | Each block is 189 lines. Only 5 lines differ in each diff: `custom_domain`, `dns_zone_name`, `backend_domain` (lines 3-5 of the block) and `/courts-tribunals-list` → `/alphabetical-search` (block lines 151 and 179, i.e. `ithc.tfvars:5838` and `:5866`). There are no stray `demo`/`perftest`/`aat` strings in the diff |
| prod block not copied | Correct. prod's block is 236 lines with `IPMatchWhitelist`; ithc has no allowlist (Decision 3) |
| `backend_domain` | `firewall-nonprodi-palo-cftithc.uksouth.cloudapp.azure.com` (`ithc.tfvars:5692`). This matches `fact` (`:1086`), `fact-admin-legacy` (`:1183`), `fact-public-frontend` (`:1344`) and `fact-admin-frontend` (`:1409`). 63 ithc entries now use it (62 plus cath) |
| Front Door module keys (`hmcts/terraform-module-frontdoor@master`, head `4fc33d14`) | Every key in the block is consumed. Defaults for keys not set: `mode` → `Prevention`, `forwarding_protocol` → `HttpOnly`, `cache_enabled` → `"true"`, `www_redirect` → false, `hosted_externally` → false (so the module writes `_dnsauth.cath`), `health_path` → `/health/liveness`. These are the same as demo/test/stg cath. `product` (set on `caseman-frontend`) and `shutter_app` are not needed: the FD module doesn't read `product`, and ithc has no `shutter_static_webapp` stage in `azure_pipeline.yaml`. One key, `rule_group_override`, is silently ignored (see Suggestion 2) |
| WAF paths vs cath-service | Each match value exists under `apps/web/src/pages`: `(public)/view-option`, `(public)/search`, `(public)/alphabetical-search`, `(public)/summary-of-publications`, `(public)/sign-in`, `(public)/create-media-account`, `(core)/cookie-policy`, `(core)/accessibility-statement`. There is no `courts-tribunals-list` page; it appears only in the `apps/ui-baseline/routes/route-map.json:60` history and in a test fixture |
| YAML | Parses with node `yaml` and `yq`. Gateway counts are **100** and **41**. `cath` is item 40 (the last) of gateway 1's `app_configuration`. The indentation (4-space comment, 6-space item, 8-space keys) matches the surrounding entries |
| Same entry in other envs | demo, test, stg and prod all have `{product: cath, component: api, ssl_enabled: true}` on their second gateway. ithc is identical |
| Rule priorities | `terraform-module-application-backend` sets priority to `(i + 1) * 10` (`+5` for redirects). cath at index 40 gets **410**. Live `cft-aks01-ithc-agw` has 40 pools and a max priority of 405 (docmosis-unified redirect), so no other app is renumbered. The frontend gateway module is also index-based. cath is the last frontend, so `cft-aks-fe-00-ithc-agw` goes from 65 to 66 pools and nothing is renumbered |
| Health probes | Backend probe: `/health/liveness` (module default; no `health_path_override`), host `cath-api.ithc.platform.hmcts.net` because `ssl_enabled`. cath-api serves it through `healthcheck()` (`apps/api/src/app.ts:24`, listed in `apps/api/src/routes/index.ts:12`). Frontend gateway and AFD origin probes: `/health/liveness` on `cath.ithc.platform.hmcts.net`, served by cath-web (`apps/web/src/app.ts:100`) through `additionalIngressHosts` (`apps/web/helm/values.yaml:19-20`) |
| Listener host vs ingress | The listener for `cath-api.ithc.platform.hmcts.net` matches the cath-api `ingressHost` (`apps/api/helm/values.yaml:5`) and the web `CATH_API_URL` (`apps/web/helm/values.yaml:69`) |
| Private DNS | `components/cftapps_private_dns/main.tf` builds `${product}-${component}-${env}` → gateway IP from the same YAML, giving A `cath-api-ithc` → `10.11.225.115` |
| Other files needing changes | None. No certificate is needed (backend uses the loaded `wildcard-ithc-platform-hmcts-net`; AFD uses a managed cert). `components/global/imports.tf` has no ithc map and doesn't need one, because `_dnsauth.cath` doesn't exist. `pubsub_frontends` isn't relevant. No product allowlist exists anywhere |
| Live DNS (read-only az) | Public `ithc.platform.hmcts.net` has only the SDS set: `cath-web`, `_dnsauth.cath-web`, `afdverify.cath-web` and `sign-in.cath-web`. **No `_dnsauth.cath`**. `service.core-compute-ithc.internal` has no `cath-api-ithc` (reference: `fact-data-api-ithc` → 10.11.225.111). There are no `cath*` resources in `lz-ithc-rg` and no `cath` custom domain on profile `hmcts-ithc`. Neither gateway has a `cath` pool |
| `terraform fmt -check` (1.13.2 = repo `.terraform-version`) | `environments/ithc/ithc.tfvars`: exit 0; `-recursive environments/ithc`: exit 0 |
| pre-commit (`/tmp/precommit-venv`, `yq` on PATH) | `Terraform fmt` **Passed**, `app_gateway_backend_check` **Passed**. The hook fails only when a gateway has more than 100 entries. It made no file changes |
| Pipeline | `detect-pr-envs` always includes `sbox` and adds envs from changed `environments/<env>/` paths. An ithc-only PR therefore plans the sbox stages plus `ithc_frontendappgateway`, `ithc_pubsubappgateway`, `ithc_backendappgateway`, `ithc_global`, `ithc_private_dns` and `ithc_apim` (`azure_pipeline.yaml:154-205`, condition at `:545`). Apply happens on the master build |
| CODEOWNERS | `.github/CODEOWNERS`: `* @hmcts/platform-operations`. Only `/environments/demo/` and `/environments/sbox/` are exempt, so ithc needs a PlatOps approval |
| hmcts/azure-platform-terraform#3424 (OPEN) | It touches only the demo/prod/stg/test tfvars, so it can't conflict with this change |

## 🚨 CRITICAL Issues

1. **AC "#1067 closed and ITHC deployed at least once" is not met.** This is a **prerequisite, not a code gap**. #1067 is OPEN, as are hmcts/cath-service#2209, #2210, #2212 and hmcts/cnp-flux-config#49973. Config in this repo cannot close it. Under Decision 4, merging waits for these, so this blocks the merge but not raising the PR.

There are no critical code defects.

## ⚠️ HIGH PRIORITY Issues

1. **AC "PR raised ... with both changes above, and applied" is partly met.** This is a **process and PlatOps step, not a code gap**. Both changes are in commit `8ce9371` (`environments/ithc/ithc.tfvars:5688-5876`, `environments/ithc/backend_lb_config.yaml:430-434`). The branch is not pushed, no PR exists, and apply needs a PlatOps approval and merge. The PR body task in `tasks.md` (what each change creates, why gateway 2, expected plan T-PR-2 to T-PR-5, merge order, links) is also still open.
2. **AC "`cath-api-ithc.service.core-compute-ithc.internal` resolves to the ITHC backend gateway" is partly met.** This is a **post-apply step**. `backend_lb_config.yaml:432-434` makes `ithc_private_dns` create A `cath-api-ithc` → `10.11.225.115`. The record doesn't exist yet (checked with az). Verify with T-POST-1 after apply.
3. **AC "Front Door route for `cath.ithc.platform.hmcts.net` exists" is partly met.** This is a **post-apply step**. `ithc.tfvars:5689-5692` will create custom domain `cath`, routes `cath` / `cathHttpsRedirect`, WAF `cathithcPremium` and TXT `_dnsauth.cath`. There is no route on `hmcts-ithc` yet. Verify with T-POST-3/T-POST-4 after apply. Public traffic also needs #1083.

There are no high-priority code defects.

## 💡 SUGGESTIONS

None of these are defects introduced by this change. Suggestions 1 and 2 already exist in every cath block (demo, test, stg, prod). Copying them was right for consistency (Decision 3), but the PR body or a follow-up should not overstate what they do.

1. **The `/alphabetical-search` swap does nothing to the rate limits.** Both custom rules use `operator = "Contains"` with `"/"` in `match_values` (`ithc.tfvars:5834`, `:5862`). Every request URI contains `/`, so:
   - `RateLimitGeneralPages` (350/min) matches **every** request, and
   - `RateLimitAllOtherPages` (negated, 300/min) matches **no** request.

   In practice the policy is a flat 350/min per IP for all paths. Also, `/alphabetical-search` already contains `/search`. So the path change is correct housekeeping, but it changes no behaviour. The ITHC test team should know this, because they will test this WAF. A fix (for example `BeginsWith` with exact paths, or `Equal` for `/`) belongs in a separate all-env PR, not here.
2. **`rule_group_override` is ignored by the Front Door module.** In `managed_rulesets`, the module reads `type/ruleset_type`, `version/ruleset_value`, `action`, `disabled_rules_action`, `disabled_rules` and `exclusions/global_exclusions` (`terraform-module-frontdoor/frontdoor_waf_policy.tf`, normalisation block). It reads only `overrides` (exclusions per group), never `rule_group_override`. So the `UnknownBots` Bot300200/Bot300300 overrides at `ithc.tfvars:5699-5717` don't reach Azure in ithc, as is already the case for the other cath envs. In the tfplan (T-PR-2), check that the BotManager ruleset has no override block, so nobody thinks the plan is wrong. Raise it with PlatOps or the module owners if the overrides are meant to apply.
3. **Plan 3.7 describes `imports.tf` wrongly.** It says to "add `"cath" = "cath"` to the `ithc.platform.hmcts.net` import map". `components/global/imports.tf` has no ithc map. All three import blocks are `var.env == "prod"` only. If `_dnsauth.cath` appears before apply, a new `import` block is needed, conditioned on `var.env == "ithc"`, with the `ithc.platform.hmcts.net` zone ID. This doesn't matter today because the record is absent, but correct the plan so it can be followed later.
4. **The internal hostname has no plain-HTTP listener.** Because `ssl_enabled: true` is set, the only listener is HTTPS for `cath-api.ithc.platform.hmcts.net`. A request to `http://cath-api-ithc.service.core-compute-ithc.internal` resolves to the gateway but matches no listener. This is intended and the same as every other env. cath-web uses `https://cath-api.ithc.platform.hmcts.net` (`apps/web/helm/values.yaml:69`), which works only once #1118 adds the private CNAME. Until then, web's `deploymentHealthCheck` (`libs/web-core/src/health/deployment-health-check.ts`) reports the API as DOWN. That has no effect on liveness. Mention it in the PR or #1118 so nobody reads that 503 as a gateway fault.
5. **The PR body should list the expected plan footprint.** Gateway 2: pool, probe, settings, HTTPS listener and rule `cath-api` at priority 410, and `cft-aks00-ithc-agw` unchanged. Frontend gateway: one new pool and probe, 65 → 66, with no renumbering. Private DNS: one A record. With these numbers a PlatOps reviewer can tick each one off against the tfplan.

## ✅ Positive Feedback

- The ithc block is byte-identical to demo/test/stg apart from the five intended lines. This was checked with a mechanical diff, not by eye.
- The backend entry is in the right place. Gateway 1 is at 100/100, and appending at the end keeps every other app's rule priority, so the plan stays minimal.
- `backend_domain` is the ithc CFT firewall host and not the demo value, which avoids the silent 502/404 case in plan 3.1.
- No IP allowlist was copied from prod, which would have locked out ITHC testers.
- The commit touches only `environments/ithc/`, so the PR plans only sbox and ithc stages.
- fmt and both pre-commit hooks pass locally with the repo's pinned Terraform 1.13.2.
- The plan's statements on name collisions were checked against live state: no `_dnsauth.cath`, no `cath-api-ithc`, no AFD cath resources and no gateway cath pools.

## Test Coverage Assessment

No cath-service workspaces changed (`libs/*` and `apps/*` are untouched), so coverage does not apply and `yarn test:coverage` was not run.

For the infrastructure change:
- T-LOCAL-1 (`terraform fmt -check`, 1.13.2): **pass**.
- T-LOCAL-2 (`yq '.gateways[].app_configuration | length'`): **100, 41**, and cath is the last item of gateway index 1: **pass**.
- T-LOCAL-3 (no demo values in the ithc diff): **pass**.
- pre-commit (`terraform_fmt`, `app_gateway_backend_check`): **pass**.
- T-PR-1 to T-PR-5 (GitHub Action and ADO tfplan): **not run**, because there is no PR.
- T-POST-1 to T-POST-7: **not run**, because nothing has been applied.

## Acceptance Criteria Verification

- [ ] #1067 closed and ITHC deployed at least once: no evidence. #1067 is OPEN, and #2209, #2210, #2212 and cnp-flux-config#49973 are all OPEN. This is a prerequisite, not a code gap.
- [~] PR raised in `hmcts/azure-platform-terraform` with both changes above, and applied: both changes are made in commit `8ce9371` (`environments/ithc/ithc.tfvars:5688-5876`, `environments/ithc/backend_lb_config.yaml:430-434`). The branch is not pushed, no PR is raised and nothing is applied. This is a process/PlatOps step.
- [~] `cath-api-ithc.service.core-compute-ithc.internal` resolves to the ITHC backend gateway: `environments/ithc/backend_lb_config.yaml:432-434` (gateway `10.11.225.115`, `backend_lb_config.yaml` gateway 2) together with `components/cftapps_private_dns/main.tf:8-16` will create A `cath-api-ithc` → `10.11.225.115`. The record doesn't exist until apply. This is a post-apply check.
- [~] Front Door route for `cath.ithc.platform.hmcts.net` exists (public CNAME is #1083): `environments/ithc/ithc.tfvars:5689-5692` defines the frontend, from which the module creates the custom domain, routes, WAF and `_dnsauth.cath`. There is no route on `hmcts-ithc` until apply. This is a post-apply check.
- [x] Private DNS follow-up raised: #1118 ("ITHC: add cath and cath-api private DNS records in azure-private-dns") exists and is OPEN. Its order is recorded in `docs/tickets/1117/plan.md:50` and `:327`.

## Next Steps

- [ ] Push `feat/cath-ithc-front-door` and raise the PR with the title and body from `tasks.md`, including the expected plan footprint (Suggestion 5) and a note that the `/alphabetical-search` swap changes no behaviour (Suggestion 1).
- [ ] Check the GitHub `pre-commit` Action and the ADO plan: T-PR-2 to T-PR-5, priority 410 on `cft-aks01-ithc-agw`, origin host `firewall-nonprodi-palo-cftithc...`, the BotManager override missing (Suggestion 2), and list any unrelated drift as not ours.
- [ ] Fix plan 3.7's `imports.tf` wording (Suggestion 3).
- [ ] Wait for #1067, #2209, #2210, #2212 and cnp-flux-config#49973 to merge and for the first ITHC deploy to be healthy. Then ask `@hmcts/platform-operations` to approve and merge.
- [ ] After apply, run T-POST-1 to T-POST-5 and T-POST-7, tick the ACs, and comment on #1117.
- [ ] Then do #1083 (`cath` and `afdverify.cath` only, never `_dnsauth.cath`) and #1118. Run T-POST-6 after #1083.
- [ ] Remove the SDS `cath-web` records separately (plan Decision 6).

## Overall Assessment

**NEEDS CHANGES**

There are no code defects. The tfvars and YAML are correct, minimal, and consistent with the other environments, and they pass fmt and pre-commit. The verdict is NEEDS CHANGES only because of the acceptance criteria rule. One AC is unmet (prerequisite #1067 and the ITHC deploy) and three are partly met (PR not raised or applied, and two checks that need an apply first). Code cannot close any of them. Raise the PR now and merge it after the other ithc PRs, as Decision 4 says.
