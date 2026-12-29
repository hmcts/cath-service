# #1117: ITHC: register cath in azure-platform-terraform (Front Door and backend gateway). Technical plan

## 1. Technical Approach

One PR to **hmcts/azure-platform-terraform** that touches only `environments/ithc/`:

1. **Front Door.** Add a `cath` entry to the `frontends` list in `environments/ithc/ithc.tfvars`. This one entry creates resources in three ITHC pipeline stages:
   - `ithc_global` (Front Door profile `hmcts-ithc` in `lz-ithc-rg`): WAF policy `cathithcPremium`, security policy, origin group and origin (`firewall-nonprodi-palo-cftithc...`, with `cath.ithc.platform.hmcts.net` as the host header), custom domain `cath` with a managed certificate, routes, and the `_dnsauth.cath` TXT record in the public `ithc.platform.hmcts.net` zone (`reformmgmtrg`, Reform-CFT-Mgmt).
   - `ithc_frontendappgateway` (`cft-aks-fe-00-ithc-agw`): a listener, rule and probe for `cath.ithc.platform.hmcts.net`. The probe calls `/health/liveness` on traefik, which sends it to cath-web through its `additionalIngressHosts` entry (`apps/web/helm/values.yaml`).
2. **Backend gateway.** Add `cath` / `api` with `ssl_enabled: true` to the **second** gateway in `environments/ithc/backend_lb_config.yaml`. This creates resources in two stages:
   - `ithc_backendappgateway` (`cft-aks01-ithc-agw`, 10.11.225.115): a pool, probe, HTTPS listener and rule. Because `ssl_enabled` is set, the listener and probe host is `cath-api.ithc.platform.hmcts.net` (cert `wildcard-ithc-platform-hmcts-net`). The probe path is `/health/liveness`, which cath-api serves.
   - `ithc_private_dns`: an A record `cath-api-ithc` → `10.11.225.115` in `service.core-compute-ithc.internal` (DTS-CFTPTL-INTSVC / `core-infra-intsvc-rg`).

There is no change to modules, components or other repos. Earlier cath PRs (#3171, #3190, #3287, #3288) only changed tfvars or YAML too.

### What the repo looks like now (checked 2026-12-29 against master)

| Check | Result |
|---|---|
| `cath` frontend in `ithc.tfvars` | None. `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` exist in DNS, but those point at the **SDS** Front Door (`sdshmcts-ithc-...`) and are not in this repo |
| `cath` in ithc `backend_lb_config.yaml` | None |
| ITHC CFT `backend_domain` | `firewall-nonprodi-palo-cftithc.uksouth.cloudapp.azure.com`. 62 ithc frontend entries use it, including `fact`, `fact-admin-legacy`, `fact-public-frontend`, `fact-admin-frontend` and `caseman-frontend`. The ticket's value is correct |
| demo / test / stg `cath` blocks | Identical except `custom_domain`, `dns_zone_name` and `backend_domain`. prod also has an `IPMatchWhitelist` rule |
| ITHC backend gateway 1 (`10.11.225.111`, `cft-aks00-ithc-agw`) | **Full: 100 app entries.** It holds FACT and carries "DO NOT ADD ANY MORE SERVICES" banners |
| ITHC backend gateway 2 (`10.11.225.115`, `cft-aks01-ithc-agw`) | 40 entries. All later additions go here (snl, amp, docmosis-unified) |
| `cft_apps_cluster_ips` | `["10.11.223.250"]`. This is `kubernetes-internal` in `cft-ithc-01-aks-node-rg` (az, read-only) |
| AKS clusters in DCD-CFTAPPS-ITHC | Only `cft-ithc-01-aks` (Running) |
| Public zone `ithc.platform.hmcts.net` | No `cath`, `_dnsauth.cath` or `afdverify.cath` |
| Private zone `ithc.platform.hmcts.net` (intsvc) | No `cath` or `cath-api` (only the SDS `cath-web` set). #1118 has nothing to conflict with |
| `service.core-compute-ithc.internal` | No `cath-api-ithc` yet. The reference record `fact-data-api-ithc` → 10.11.225.111 exists |
| ITHC Front Door endpoint | `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net`. `fact` and `caseman-frontend` CNAME to it, which matches #1118 |

### Correction to the ticket: do not add the YAML "after the FACT entries"

FACT is on gateway 1, which is at exactly 100 entries. Adding cath there:
- breaks the `app_gateway_backend_check` pre-commit hook (it fails any gateway with more than 100 entries), and
- would exceed the Application Gateway v2 limit of 100 backend pools.

The entry goes at the **end of gateway 2** instead. That is where prod put it (#3287), and it is where demo, test and stg have it (always the second gateway).

### Cluster 00 vs 01

The `00` and `01` in the gateway names (`cft-aks00-ithc-agw`, `cft-aks01-ithc-agw`, `cft-aks-fe-00-ithc-agw`) number the gateways. They do not refer to AKS clusters. All three gateways send traffic to one backend IP, `10.11.223.250`, which is the traefik internal load balancer on **cft-ithc-01**. There is no reference to a 00 cluster: there is no second IP in `cft_apps_cluster_ips`, where demo/test/stg/prod have two. So the missing `cft-ithc-00-aks` does not affect cath-api routing or health probes. The pools are owned in this repo (`components/backendappgateway`, `components/frontendappgateway`), not elsewhere.

### Order relative to the ITHC deploy, #1083 and #1118

- **Raise the PR now.** A PR run only plans. `detect-pr-envs` limits the run to ithc stages, so there is no risk.
- **Applying happens on merge.** `finalAction` is `apply` for master CI, and PlatOps (CODEOWNERS `@hmcts/platform-operations`) control the merge. An apply **before** cath exists in ITHC does not fail. Nothing checks backend health, the TXT name is free, and the WAF policy name is new. The only effect is that both gateway probes for cath report unhealthy, so `cath.ithc...` and `cath-api.ithc...` return 502 until the Flux release is up. Nobody can reach them before #1083 and #1118 anyway. The AC says "deployed at least once", so ask PlatOps to merge once the first Flux deploy (hmcts/cnp-flux-config#49973, hmcts/cath-service#2212) is healthy. If they want to batch it sooner, that is safe.
- **#1083 after this applies.** Terraform here writes `_dnsauth.cath` itself and validates the managed certificate through it. So the custom domain moves from Pending to Approved without #1083. `caseman-frontend` is Approved with only `_dnsauth` and no `afdverify` record. #1083's `cath` CNAME is what sends traffic to the route. If it were applied first, AFD would return its own 404 for an unknown host. `afdverify.cath` is not needed for Front Door Premium, but it does no harm (`fact` has one). **#1083 must not add a `_dnsauth.cath` TXT**, or the next `ithc_global` apply will fail as prod did (#3292).
- **#1118 after this applies.** Its `cath-api` CNAME target `cath-api-ithc.service.core-compute-ithc.internal` is created by the `ithc_private_dns` stage of this PR.

Order: ITHC infra (#2209) → first Flux deploy → **this PR merged and applied** → #1083 and #1118 (in either order).

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No pages, TypeScript, database, API or Welsh changes. Both edits are in hmcts/azure-platform-terraform. Branch from master, for example `feat/cath-ithc-front-door`.

### 2.1 `environments/ithc/ithc.tfvars`: new `frontends` entry

**Where it goes:** the `frontends` list is not alphabetical. New apps go at the end (the last ones are `amp-marketplace-web`, then `caseman-frontend`). Put the block after the `caseman-frontend` entry's closing `},` (currently line 5687) and before the `]` that closes `frontends`, just above `pubsub_frontends = [`.

**Field sources:**

| Field | Value | Source |
|---|---|---|
| `name` | `"cath"` | demo cath block. This is also the key for the WAF policy (`cathithcPremium`), custom domain, route and `_dnsauth.cath` |
| `custom_domain` | `"cath.ithc.platform.hmcts.net"` | Ticket. Matches `BASE_URL` and the web `additionalIngressHosts` |
| `dns_zone_name` | `"ithc.platform.hmcts.net"` | ithc `fact` block |
| `backend_domain` | `["firewall-nonprodi-palo-cftithc.uksouth.cloudapp.azure.com"]` | ithc `fact` / `fact-admin-frontend` blocks. Not the demo value `...cftdemoappgateway...` |
| `managed_rulesets` (BotManager 1.1 with UnknownBots overrides; DefaultRuleSet 2.1, `disabled_rules_action = "AnomalyScoring"`, `disabled_rules` General 200002/200003 and PROTOCOL-ENFORCEMENT 920120, 16 `global_exclusions`) | unchanged | demo cath block (the same in test and stg) |
| `custom_rules` `RateLimitGeneralPages` (350/min) and `RateLimitAllOtherPages` (300/min) | as demo, except `/courts-tribunals-list` becomes `/alphabetical-search` | demo cath block, plus open PR hmcts/azure-platform-terraform#3424. cath-service renamed the page (#1808) and the old path returns 404 |
| `mode` | omitted (the module default is `"Prevention"`) | Same as demo/test/stg/prod cath. Many ithc entries set `mode = "Prevention"` explicitly, which has the same effect |
| `cache_enabled`, `ssl_mode`, `certificate_name_check_enabled`, `cipher_suite_policy`, `health_path` | omitted | Not set in any cath block. The defaults are a static-file caching rule set, a managed certificate and a certificate name check, which is what demo uses |

Which env to copy: demo, test and stg are byte-identical apart from the three host fields (diffed), so it makes no difference. Do **not** copy prod: its `IPMatchWhitelist` limits access to DOM1/MoJo networks, which would lock out ITHC testers.

The block below was checked with `terraform fmt -check` (Terraform 1.13.2, the repo's `.terraform-version`) after being inserted into a scratch copy of `ithc.tfvars`:

```hcl
  {
    name           = "cath"
    custom_domain  = "cath.ithc.platform.hmcts.net"
    dns_zone_name  = "ithc.platform.hmcts.net"
    backend_domain = ["firewall-nonprodi-palo-cftithc.uksouth.cloudapp.azure.com"]
    managed_rulesets = [
      {
        ruleset_type  = "Microsoft_BotManagerRuleSet"
        ruleset_value = "1.1"
        action        = "Block"

        rule_group_override = [
          {
            rule_group_name = "UnknownBots"

            rules = [
              {
                rule_id = "Bot300200"
                enabled = true
                action  = "Block"
              },
              {
                rule_id = "Bot300300"
                enabled = true
                action  = "Block"
              }
            ]
          }
        ]
      },
      {
        ruleset_type  = "Microsoft_DefaultRuleSet"
        ruleset_value = "2.1"

        disabled_rules_action = "AnomalyScoring"
        disabled_rules = {
          General = [
            "200002",
            "200003"
          ],
          PROTOCOL-ENFORCEMENT = [
            "920120"
          ]
        }

        global_exclusions = [
          ## Open ID response parameters
          {
            match_variable = "RequestBodyPostArgNames"
            operator       = "Equals"
            selector       = "code"
          },
          {
            match_variable = "RequestBodyPostArgNames"
            operator       = "Equals"
            selector       = "state"
          },
          {
            match_variable = "RequestCookieNames"
            operator       = "Equals"
            selector       = "formCookie"
          },
          {
            match_variable = "RequestCookieNames"
            operator       = "Equals"
            selector       = "session"
          },
          {
            match_variable = "RequestCookieNames"
            operator       = "Equals"
            selector       = "dtSa"
          },
          {
            match_variable = "RequestCookieNames"
            operator       = "Equals"
            selector       = "court-and-tribunal-hearings-cookie-preferences"
          },
          {
            match_variable = "RequestCookieNames"
            operator       = "Equals"
            selector       = "cookie_policy"
          },
          {
            match_variable = "QueryStringArgNames"
            operator       = "Equals"
            selector       = "iss"
          },
          {
            match_variable = "QueryStringArgNames"
            operator       = "Equals"
            selector       = "code"
          },
          {
            match_variable = "QueryStringArgNames"
            operator       = "Equals"
            selector       = "error_description"
          },
          {
            match_variable = "RequestBodyPostArgNames"
            operator       = "Equals"
            selector       = "subscriptions"
          },
          {
            match_variable = "RequestCookieNames"
            operator       = "Equals"
            selector       = "connect.sid"
          },
          {
            match_variable = "RequestBodyPostArgNames"
            operator       = "Equals"
            selector       = "english-caution-message"
          },
          {
            match_variable = "RequestBodyPostArgNames"
            operator       = "Equals"
            selector       = "welsh-caution-message"
          },
          {
            match_variable = "RequestBodyPostArgNames"
            operator       = "Equals"
            selector       = "english-no-list-message"
          },
          {
            match_variable = "RequestBodyPostArgNames"
            operator       = "Equals"
            selector       = "welsh-no-list-message"
          }
        ]
      }
    ]

    custom_rules = [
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
            operator           = "Contains"
            negation_condition = false
            match_values = [
              "/",
              "/view-option",
              "/search",
              "/alphabetical-search",
              "/summary-of-publications",
              "/sign-in",
              "/create-media-account",
              "/cookie-policy",
              "/accessibility-statement"
            ]
          }
        ]
      },
      {
        name     = "RateLimitAllOtherPages"
        priority = 30
        type     = "RateLimitRule"

        action                         = "Block"
        rate_limit_duration_in_minutes = 1
        rate_limit_threshold           = 300

        match_conditions = [
          {
            match_variable     = "RequestUri"
            operator           = "Contains"
            negation_condition = true
            match_values = [
              "/",
              "/view-option",
              "/search",
              "/alphabetical-search",
              "/summary-of-publications",
              "/sign-in",
              "/cookie-policy",
              "/accessibility-statement"
            ]
          }
        ]
      }
    ]
  },
```

### 2.2 `environments/ithc/backend_lb_config.yaml`: new app on gateway 2

**Where it goes:** at the end of the file, after the `docmosis-unified` entry (`health_path_override: /api/ping`, the last line, currently 429). This is inside the second gateway (`private_ip_address: 10.11.225.115`). Add a blank line before it, as the other entries have:

```yaml

    # cath
      - product: cath
        component: api
        ssl_enabled: true
```

The comment and the four-space/six-space indentation match demo (line 479), test (395), stg (434) and prod (379). The fields are identical to those envs. After the edit the YAML parses with gateway 1 at 100 entries and gateway 2 at 41.

The entry goes at the end, not between `snl` and `amp` as in demo/test. The module sets rule priority from list position (`(i + 1) * 10`). Inserting mid-list would renumber the `amp` and `docmosis-unified` rules and add unrelated lines to the plan. Prod (#3287) also appended at the end.

What it creates:
- Gateway `cft-aks01-ithc-agw`: pool `cath-api` → `10.11.223.250`; probe `cath-api` with Host `cath-api.ithc.platform.hmcts.net` and path `/health/liveness` over HTTP:80; HTTPS listener `cath-api` for `cath-api.ithc.platform.hmcts.net` using `wildcard-ithc-platform-hmcts-net`; rule priority 410.
- Private DNS: A `cath-api-ithc.service.core-compute-ithc.internal` → `10.11.225.115`.

### 2.3 No other files

- No certificate or Key Vault entry is needed. The backend listener uses the wildcard cert that the gateway already loads, and Front Door uses a managed cert.
- No list of products, schema or `hostname` override lives anywhere else. `cftapps_private_dns` reads the same YAML.
- No `components/global/imports.tf` entry, because `_dnsauth.cath` does not exist yet. There is no ithc import map in that file; an import is needed only if `_dnsauth.cath` appears before apply (see 3.7).
- The Palo Alto firewall (`firewall-nonprodi-palo-cftithc`) forwards to the frontend gateway for every host. Recent ithc additions such as `caseman-frontend` needed no firewall change.

### 2.4 PR checks and approval

- **GitHub Action `pre-commit`**: `terraform_fmt` (it auto-commits any fmt fix to the branch) and `app_gateway_backend_check` (no gateway may have more than 100 entries).
- **Azure DevOps `azure-platform-terraform`**: `Precheck`, then plans for the env stages that `detect-pr-envs` selects. For an ithc-only PR that should be `ithc_global`, `ithc_frontendappgateway`, `ithc_backendappgateway`, `ithc_private_dns`, plus `ithc_pubsubappgateway`/`ithc_apim` (expected no-op). Then `Analyse terraform plan`. The plan is linked at `https://tfplan-viewer.hmcts.net/azure-platform-terraform/<PR>`.
- **Approval**: CODEOWNERS is `* @hmcts/platform-operations`. The ithc paths have no exemption (only demo and sbox are exempt), so a PlatOps approval is required. On merge the master build applies, after `CheckLatestCommit`. ITHC stages also run `PipelineTests`, a jest smoke test against a fixed platform app, not cath.

## 3. Error Handling & Edge Cases

1. **Wrong `backend_domain`.** If the demo value (`...cftdemoappgateway...`) is copied, Front Door sends ITHC traffic to demo's firewall, which has no listener for `cath.ithc...`. The result is 502/404 and no apply error, so it is easy to miss. In review, check the plan's `azurerm_cdn_frontdoor_origin.front_door_origin["cath"].host_name` equals `firewall-nonprodi-palo-cftithc.uksouth.cloudapp.azure.com`.
2. **Copying other demo values.** Only the three host fields differ between envs. `grep -n 'demo' ` on the added hunk should return nothing. Do not copy prod's `IPMatchWhitelist`.
3. **Adding the YAML under FACT.** Gateway 1 is at 100 entries: pre-commit fails, and the gateway would go over the Azure pool limit. Use gateway 2.
4. **WAF false positives on cath routes.** The exclusions are the ones that already work on demo, perftest, aat and prod: OIDC `code`/`state`/`iss`/`error_description`, session and preference cookies, `subscriptions`, and the caution/no-list messages. The ITHC differences are the testers' traffic and the B2C/crime IdP hosts for ITHC. Scanners will hit the rate limits (300 to 350 a minute per IP) and BotManager `UnknownBots` rules, and get 403/429. That is the protection being tested, not a fault. If a real journey is blocked, find the rule ID in the `FrontDoorWebApplicationFirewallLog` for policy `cathithcPremium` and add a narrow exclusion in a follow-up PR. Do not switch ITHC to Detection without the ITHC test lead agreeing.
5. **Custom domain stays Pending.** Terraform writes `_dnsauth.cath` with the validation token in the same apply, so validation normally finishes within minutes to hours. Once Front Door clears the token, a later apply rewrites the TXT to `validated`, as with `fact`. If it stays Pending for more than 24 hours, compare the TXT value with `az afd custom-domain show ... --query validationProperties` and ask PlatOps to re-run `ithc_global`. Pending does not fail the apply.
6. **Cluster 00 missing.** This has no effect (see section 1). If a `cft-ithc-00` cluster is ever added back, PlatOps add its ILB IP to `cft_apps_cluster_ips`. cath's pools pick it up automatically, and the Flux release would need to run there too.
7. **Name collisions.** If `_dnsauth.cath` appears in the public zone before apply (for example, if #1083 adds it), `ithc_global` fails with "already exists - needs to be imported". `components/global/imports.tf` has no ithc import map (all three import blocks are prod only), so the fix is to delete the stray record, or add an ithc import block following the prod pattern from #3292. If someone creates `cath-api-ithc` in `service.core-compute-ithc.internal` by hand, `ithc_private_dns` fails with a conflict and PlatOps must delete it. Neither record exists now. The SDS-owned `cath-web` records do not collide with any name here.
8. **Applied before cath is deployed.** No apply failure. Gateway probes report unhealthy (`minimum_servers = 0`), and the cath hosts return 502 until the pods are up. No other app is affected, because every app has its own pool and probe.
9. **Plan shows unrelated drift.** ITHC stages can carry drift from other teams. Anything outside the `cath` resources should be called out in the PR body as not ours, as #3424 does.
10. **#3424 merges first or later.** If it merges first, demo has `/alphabetical-search` and this block matches it. If it merges later, ask its author to leave ithc alone, since this block already has the new path.

## 4. Acceptance Criteria Mapping

| AC | How it is met | Depends on |
|---|---|---|
| #1067 closed and ITHC deployed at least once | Not done by this PR. A gate on **merge**, not on raising it | #2209 apply (after `cathsaithc` deletion, freeze ends 2027-01-04), #2210, secrets copy, cnp-flux-config#49973, #2212 |
| PR raised in azure-platform-terraform with both changes, and applied | Sections 2.1 and 2.2 in one PR. Applied by the master pipeline when PlatOps merge | Raise: now. Apply: **PlatOps merge** |
| `cath-api-ithc.service.core-compute-ithc.internal` resolves to the ITHC backend gateway | `ithc_private_dns` creates A → `10.11.225.115` (`cft-aks01-ithc-agw`). Verified with T-POST-1 | PlatOps apply. A healthy backend also needs the **ITHC deploy** |
| Front Door route for `cath.ithc.platform.hmcts.net` exists. Public CNAME is #1083 | `ithc_global` creates custom domain `cath`, routes `cath` / `cathHttpsRedirect`, and WAF `cathithcPremium`. Verified with T-POST-3/4. End-to-end serving is checked after #1083 (T-POST-6) | PlatOps apply. Serving also needs the **ITHC deploy** and **#1083** |
| Private DNS follow-up raised | #1118 exists. Raise its azure-private-dns PR once T-POST-1 passes | **#1118**, after this applies |

## 5. Test Scenarios

| ID | Scenario | How | Expected |
|---|---|---|---|
| T-LOCAL-1 | HCL formatting | Copy `ithc.tfvars` to a scratch `.tfvars` and run `terraform fmt -check` (1.13.2) | Exit 0 (already checked on a scratch copy) |
| T-LOCAL-2 | YAML structure and pool limit | `yq '.gateways[].app_configuration \| length' environments/ithc/backend_lb_config.yaml` | `100`, `41`. `cath` is the last item of gateway index 1 |
| T-LOCAL-3 | No demo values left | `git diff master -- environments/ithc \| grep -n 'demo'` | No output |
| T-PR-1 | pre-commit Action | GitHub checks | `pre-commit` green, with no auto-fmt commit, or only a whitespace one |
| T-PR-2 | Plan scope, `ithc_global` | tfplan-viewer | Only additions keyed `cath`: firewall policy, security policy, origin group, origin (host `firewall-nonprodi-palo-cftithc...`, host header `cath.ithc.platform.hmcts.net`), custom domain, routes, caching rule set, TXT `_dnsauth.cath`. No changes or destroys to other frontends |
| T-PR-3 | Plan scope, `ithc_frontendappgateway` | tfplan-viewer | In-place update of `cft-aks-fe-00-ithc-agw` that adds only cath's pool, probe, settings, listener(s) and rule(s) |
| T-PR-4 | Plan scope, `ithc_backendappgateway` | tfplan-viewer | In-place update of `cft-aks01-ithc-agw` only, adding `cath-api` pool, probe (`cath-api.ithc.platform.hmcts.net`, `/health/liveness`), settings, HTTPS listener and rule priority 410. `cft-aks00-ithc-agw` unchanged |
| T-PR-5 | Plan scope, `ithc_private_dns` | tfplan-viewer | One add: A `cath-api-ithc` → `10.11.225.115` |
| T-POST-1 | Private A record | `az network private-dns record-set a show -g core-infra-intsvc-rg -z service.core-compute-ithc.internal -n cath-api-ithc --subscription DTS-CFTPTL-INTSVC --query aRecords` and, on VPN, `nslookup cath-api-ithc.service.core-compute-ithc.internal` | `10.11.225.115` |
| T-POST-2 | Backend gateway health | `az network application-gateway show-backend-health -g cft-ithc-network-rg -n cft-aks01-ithc-agw --subscription DCD-CFTAPPS-ITHC --query "backendAddressPools[?ends_with(backendAddressPool.id,'/cath-api')].backendHttpSettingsCollection[].servers[]"` | `Healthy` once cath-api is deployed. `Unhealthy` before that is expected |
| T-POST-3 | Front Door route present | `az afd route list --profile-name hmcts-ithc -g lz-ithc-rg --endpoint-name hmcts-ithc --subscription DCD-CFTAPPS-ITHC --query "[?starts_with(name,'cath')].{name:name,fwd:forwardingProtocol,state:enabledState}" -o table` | `cath` (HttpOnly) and `cathHttpsRedirect` (MatchRequest), Enabled |
| T-POST-4 | Custom domain validation | `az afd custom-domain show --profile-name hmcts-ithc -g lz-ithc-rg --custom-domain-name cath --subscription DCD-CFTAPPS-ITHC --query "{v:domainValidationState,p:provisioningState,c:tlsSettings.certificateType}"` and `az network dns record-set txt show -g reformmgmtrg -z ithc.platform.hmcts.net -n _dnsauth.cath --subscription Reform-CFT-Mgmt` | `Approved`, `Succeeded`, `ManagedCertificate`. The TXT exists |
| T-POST-5 | cath-api through the gateway, before #1118 | On VPN: `curl -sI --resolve cath-api.ithc.platform.hmcts.net:443:10.11.225.115 https://cath-api.ithc.platform.hmcts.net/health/liveness` | `200` |
| T-POST-6 | Public site, after #1083 | `curl -sI https://cath.ithc.platform.hmcts.net/health/liveness` and `curl -sI http://cath.ithc.platform.hmcts.net/` | `200`, then `301`/`307` to https. Response has the `x-azure-ref` header (it went through Front Door) |
| T-POST-7 | WAF in Prevention | `az network front-door waf-policy show -g lz-ithc-rg -n cathithcPremium --subscription DCD-CFTAPPS-ITHC --query policySettings.mode` (needs the `front-door` CLI extension) or the portal | `Prevention` |

## 6. Decisions (answered 2026-12-29)

1. **Ticket wording:** #1117 updated. The backend entry goes at the end of the second gateway (gateway 1 is at 100/100), not after FACT.
2. **Rate-limit path:** use `/alphabetical-search` in both rate-limit rules.
3. **WAF for ITHC testers:** same as the other non-prod environments (demo, test, stg): the full WAF and rate limits, no IP allowlist.
4. **Merge timing:** merge this PR after the other ithc PRs have merged: hmcts/cath-service#2209, #2210, hmcts/cnp-flux-config#49973 and hmcts/cath-service#2212.
5. **#1083 scope:** consistent with demo and perftest, whose azure-public-dns files have only `cath` and `afdverify.cath` (`environments/demo/demo-platform-hmcts-net.yml:672-678`, `environments/test/perftest.yml:373-379`). So #1083 adds `cath` and `afdverify.cath` to `environments/ithc/ithc.yml`, and never `_dnsauth.cath` (this PR's Terraform writes that).
6. **Old SDS `cath-web` records:** remove them. Checked 2026-12-29:
   - The new cath doesn't use them. Its B2C custom domain is `sign-in.pip-frontend.<env>.platform.hmcts.net` (`apps/web/helm/values.yaml:80`), and `sign-in.pip-frontend` exists in the public ithc zone.
   - **SDS Front Door** (`hmcts/sds-azure-platform`, `environments/ithc/ithc.tfvars`): the `cath-web` frontend (line 355) and `cath-web-b2c-sign-in` (line 459, B2C `sign-in.cath-web`). Removing these also removes `_dnsauth.cath-web`, which that Terraform manages.
   - **Public zone** (`hmcts/azure-public-dns`, `environments/ithc/ithc.yml:449-457`): `cath-web`, `afdverify.cath-web`, `sign-in.cath-web`.
   - **Private zone** (`ithc.platform.hmcts.net`, DTS-CFTPTL-INTSVC `core-infra-intsvc-rg`): `cath-web`, `afdverify.cath-web`, `sign-in.cath-web`. These aren't in `hmcts/azure-private-dns`, so they were made by hand and PlatOps must delete them.
   - Order: SDS Front Door entries first, then the public and private records, so the SDS Front Door never serves a custom domain whose DNS has gone. Before the first step, confirm nothing on SDS ITHC still serves cath-web (the SDS decommission is #1327).

## 7. CLARIFICATIONS NEEDED

None.
