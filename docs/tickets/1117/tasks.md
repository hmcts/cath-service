# #1117: ITHC: register cath in azure-platform-terraform. Tasks

## Implementation Tasks

### Prerequisites
- [x] Confirm `_dnsauth.cath` and `cath` are still absent from the public `ithc.platform.hmcts.net` zone (`az network dns record-set list -g reformmgmtrg -z ithc.platform.hmcts.net --subscription Reform-CFT-Mgmt --query "[?contains(name,'cath')].name"`). Today only the SDS `cath-web` set exists. If `_dnsauth.cath` has appeared, delete it or add an ithc import block in `components/global/imports.tf` (there is none today; plan 3.7)
- [x] Confirm `cath-api-ithc` is absent from `service.core-compute-ithc.internal` (DTS-CFTPTL-INTSVC / `core-infra-intsvc-rg`)
- [x] Decide the rate-limit path: `/alphabetical-search` (plan Decision 2). Check whether hmcts/azure-platform-terraform#3424 has merged, and keep it either way
- [x] Decide WAF and merge timing: full non-prod WAF, no allowlist; merge after #2209, #2210, cnp-flux-config#49973 and #2212 (plan Decisions 3 and 4)
- [x] Update the #1117 issue wording (gateway 2, not after FACT)

### azure-platform-terraform PR
- [x] Branch from master (for example `feat/cath-ithc-front-door`)
- [x] `environments/ithc/ithc.tfvars`: add the `cath` block from plan 2.1 after the `caseman-frontend` entry, before the `]` that closes `frontends` (above `pubsub_frontends`)
- [x] `environments/ithc/backend_lb_config.yaml`: add the `# cath` / `product: cath` / `component: api` / `ssl_enabled: true` entry from plan 2.2 at the end of the file (second gateway, 10.11.225.115). **Not** under FACT
- [x] PR title `feat(cath): add the ithc Front Door frontend and backend gateway entry for cath`. In the body: what each change creates, why it is on gateway 2 (gateway 1 is at 100/100), that the backend domain is the same as the `fact` ithc entries, that the WAF is copied from demo with only the `/alphabetical-search` path changed (#3424), the expected plan (plan section 5, T-PR-2 to T-PR-5), that it should merge only after the other ithc PRs (#2209, #2210, cnp-flux-config#49973, #2212), and links to #1117, #1083, #1118 and cnp-flux-config#49973 Opened as hmcts/azure-platform-terraform#3428.

### PR verification
- [x] T-LOCAL-1: `terraform fmt -check` passes on the edited tfvars (Terraform 1.13.2)
- [x] T-LOCAL-2: `yq '.gateways[].app_configuration | length'` gives `100` and `41`
- [x] T-LOCAL-3: the ithc diff contains no `demo` strings
- [ ] T-PR-1: the `pre-commit` Action is green (`terraform_fmt`, `app_gateway_backend_check`)
- [ ] T-PR-2: the `ithc_global` plan only adds `cath`-keyed Front Door resources and TXT `_dnsauth.cath`, and the origin host is `firewall-nonprodi-palo-cftithc.uksouth.cloudapp.azure.com`
- [ ] T-PR-3: the `ithc_frontendappgateway` plan only adds cath's pool, probe, listener and rule
- [ ] T-PR-4: the `ithc_backendappgateway` plan only changes `cft-aks01-ithc-agw`, adding `cath-api` (priority 410), and leaves `cft-aks00-ithc-agw` unchanged
- [ ] T-PR-5: the `ithc_private_dns` plan adds one A record `cath-api-ithc` → `10.11.225.115`
- [ ] List any unrelated drift in the PR body as not ours
- [ ] Get approval from `@hmcts/platform-operations` (CODEOWNERS)
- [ ] Merge after the other ithc PRs have merged and the first ITHC deploy is healthy (plan Decision 4)

### Post-apply verification
- [ ] Confirm the master pipeline applied the ithc stages successfully (`ithc_global`, `ithc_frontendappgateway`, `ithc_backendappgateway`, `ithc_private_dns`)
- [ ] T-POST-1: `cath-api-ithc.service.core-compute-ithc.internal` resolves to `10.11.225.115` (az and VPN `nslookup`)
- [ ] T-POST-2: the `cath-api` pool on `cft-aks01-ithc-agw` is Healthy (once cath-api is deployed)
- [ ] T-POST-3: `az afd route list` shows `cath` and `cathHttpsRedirect`, Enabled
- [ ] T-POST-4: custom domain `cath` is `Approved` / `Succeeded` / `ManagedCertificate`, and `_dnsauth.cath` TXT exists
- [ ] T-POST-5: on VPN, `curl --resolve cath-api.ithc.platform.hmcts.net:443:10.11.225.115 https://cath-api.ithc.platform.hmcts.net/health/liveness` returns 200
- [ ] T-POST-7: WAF policy `cathithcPremium` is in Prevention mode
- [ ] Tick the ticket ACs that depend on apply, and comment on #1117 with the PR link and the results

### Follow-ups (#1083, #1118)
- [ ] #1083: raise the azure-public-dns PR with `cath` → `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net` and `afdverify.cath` → `afdverify.hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net` in `environments/ithc/ithc.yml`, as demo and perftest have. **Do not add `_dnsauth.cath`**
- [ ] After #1083 applies, T-POST-6: `curl -sI https://cath.ithc.platform.hmcts.net/health/liveness` returns 200 through Front Door, and http redirects to https
- [ ] #1118: raise the azure-private-dns PR with the `cath` and `cath-api` CNAMEs once T-POST-1 passes

### Remove the old SDS `cath-web` records (plan Decision 6)
- [ ] Confirm nothing on SDS ITHC still serves cath-web (#1327)
- [ ] hmcts/sds-azure-platform PR: remove the `cath-web` and `cath-web-b2c-sign-in` frontends from `environments/ithc/ithc.tfvars` (this also removes `_dnsauth.cath-web`)
- [ ] hmcts/azure-public-dns PR: remove `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` from `environments/ithc/ithc.yml` (lines 449-457)
- [ ] PlatOps: delete `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` from the private `ithc.platform.hmcts.net` zone (DTS-CFTPTL-INTSVC `core-infra-intsvc-rg`); they aren't in hmcts/azure-private-dns
- [ ] Check all three zones/configs no longer have any `cath-web` record
