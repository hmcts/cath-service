# Code Review: Issue #1118

ITHC private DNS: `cath` and `cath-api` CNAMEs in hmcts/azure-private-dns.

Reviewed 2026-12-29, read-only. No pushes, PRs or `az`/`gh` write commands.

## Summary

cath-service has no code changes. Only `docs/tickets/1118/` is untracked, as expected. The change is local commit `15220d6` on branch `cath-ithc-private-dns` in `/tmp/apd-priv-1118` (hmcts/azure-private-dns). Its parent `fe8848d` is still `origin/master` (`git ls-remote`). The commit adds 6 lines to one file, `environments/ithc/ithc-platform-hmcts-net.yml:312-317`:

| Name | Target | TTL |
|---|---|---|
| `cath` | `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.` | 300 |
| `cath-api` | `cath-api-ithc.service.core-compute-ithc.internal.` | 300 |

I checked each point myself rather than relying on the plan:

- **Format.** Matches aat (`environments/staging/aat-platform-hmcts-net.yml:486-491`), perftest (`environments/test/perftest-platform-hmcts-net.yml:268-273`) and prod (`environments/prod/platform-hmcts-net.yml:709-714`): field order `name, record, ttl`, unquoted, trailing dot, TTL 300. Demo (`environments/demo/demo-platform-hmcts-net.yml:601-606`) uses the order `name, ttl, record`, which makes no difference to Terraform. It also matches ITHC `fact` (`:198-200`) and `fact-data-api` (`:210-212`).
- **Front Door target.** Correct. It is the same endpoint as ITHC `fact` (`:199`), `sign-in.pip-frontend` (`:136`) and `amp-marketplace-web` (`:310`). Public `fact.ithc.platform.hmcts.net` resolves to `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.`. It is not the aat, demo, perftest or SDS endpoint.
- **YAML parse.** Done with node `yaml` and `uniqueKeys: true`: 0 errors, 0 warnings.
  - `cname` grows from 66 to 68 entries; `A` stays at 21.
  - No duplicate CNAME names, checked case-insensitively.
  - No name is used by both a CNAME and an A record.
  - File ends with a single `\n`.
- **Terraform module.** `components/ithc/ithc-platform.tf` passes `yamldecode(...).cname` to `modules/azure-private-dns`.
  - `cname_record.tf:2` sets `for_each = { for record in var.cname_records : record.name => record }`, and applies `lower()` to the name and the record.
  - Entries are keyed by name, not by list index, so appending does not re-key any existing entry.
  - There is no per-record stage and no naming rule beyond a unique `name`. The trailing dot is not required (7 existing entries have none, e.g. `pt`, `civil-citizen-ui`), but it is the house style.
  - Expected ithc plan: `2 to add, 0 to change, 0 to destroy`, keys `this["cath"]` and `this["cath-api"]`. Other stages read other files, so they should show no changes from this PR.
- **`cath-api-ithc` target.** azure-platform-terraform#3428 (head `8ce9371`, matches `/tmp/apt-1117` HEAD) creates it.
  - The PR adds `product: cath, component: api, ssl_enabled: true` at `environments/ithc/backend_lb_config.yaml:431-434`. That is under the second gateway (`private_ip_address: 10.11.225.115`, `:297`). There are only two `gateway_configuration` blocks (`:9`, `:293`).
  - `components/cftapps_private_dns/main.tf:11` names records `${app.product}-${app.component}-${local.dns_zone}`. `:29` puts them in zone `service.core-compute-${dns_zone}.internal`. Result: A `cath-api-ithc` → `10.11.225.115`, next to the live `snl-backend-ithc` → `10.11.225.115`.
  - The same `backendappgateway` component (`components/backendappgateway/main.tf:26`) reads the same YAML. The gateway therefore gets a `cath` / `api` app entry, exactly as in stg, demo, test and prod `backend_lb_config.yaml`.
- **Live state (read-only `az`).**
  - Private zone `ithc.platform.hmcts.net` (DTS-CFTPTL-INTSVC / core-infra-intsvc-rg): the only names containing `cath` are the CNAMEs `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` → SDS Front Door, TTL 3600, made by the sync. There is no `cath` or `cath-api` of any type.
  - `service.core-compute-ithc.internal`: no `cath-api-ithc` yet.
  - Public zone `ithc.platform.hmcts.net`: only `cath-web`, `_dnsauth.cath-web`, `afdverify.cath-web` and `sign-in.cath-web`.
  - Both private zones have a `cftithc` link to `cft-ithc-vnet` in state Completed, so in-cluster resolution of `cath-api.ithc` → `cath-api-ithc...internal` will work.
- **Sync ordering.** `scripts/sync-to-private-dns-zone.sh:38` lists private CNAME names only. `:81` skips a public name when `grep -q "$recordName"` finds it as a substring of any private name. `:57-93` reads records from the live public zone; it reads the YAML only for `syncPrivateDNS: false` opt-outs. The plan's analysis is correct; see the ordering note under SUGGESTIONS.

The change itself has no defect. The verdict is NEEDS CHANGES only because every acceptance criterion depends on later steps: pushing, a PlatOps merge, #3428 applying, and post-apply checks.

## 🚨 CRITICAL Issues

None of these is a defect in the change. All of them are acceptance criteria that cannot be met yet because they depend on sequencing or on other tickets.

1. **AC 1 is not met: blocked on #1117.** azure-platform-terraform#3428 is OPEN with REVIEW_REQUIRED and not merged. `cath-api-ithc` is absent from `service.core-compute-ithc.internal` (live query, 2026-12-29).
   - **Solution:** wait for PlatOps to approve and apply #3428 (both the `ithc_private_dns` stage and the Front Door stage), then re-run T-PRE-2.
2. **AC 3 is not met: not yet pushed.** The commit is local only. No PR exists, and `git ls-remote` shows no `cath-ithc-private-dns` branch.
   - **Solution:** push, then open a draft PR with the body from plan section 2.3, including both the merge gate and the "must apply before step D" note (tasks 2.5, 2.6).
3. **AC 4 is not met: blocked on #3428, the Flux release (#1069) and the first deploy (#1082).** It can only be checked after apply (T-POST-2 to T-POST-4).
4. **AC 5 is not met: blocked on the same dependencies, plus the B2C redirect URI and Key Vault secrets (#1067).** It can only be checked after apply (T-POST-5, T-POST-7).

## ⚠️ HIGH PRIORITY Issues

1. **AC 2 is partly met ([~]).** Today no conflicting `cath` / `cath-api` record exists (live query above). The AC says "left", so it also needs a check after apply and after the next 03:00 sync (T-POST-6), and again after PlatOps step D.
   - **Recommendation:** re-run T-PRE-1 on merge day, before approval. If a CNAME has appeared, use the `imports.tf` recovery in plan section 3.1.

## 💡 SUGGESTIONS

1. **The step D precondition is only a request, not a technical control.** The plan's order is correct and sufficient: after #3428 applies; any order relative to #2621; strictly before PlatOps step D.
   - Correct because while the private `cath-web*` copies exist they mask `cath` and `afdverify.cath` (substring match at `:81`). Once this PR applies, the private `cath` masks itself. `cath-api` is never public.
   - #2621 only touches the public `environments/ithc/ithc.yml`, so it cannot conflict with this file.
   - But only `docs/tickets/1083/platops-request.md` "Preconditions" item 2 enforces the step D ordering. If PlatOps delete early, the next 03:00 run creates a private `cath` (TTL 3600) and this apply fails with "already exists".
   - **Approach:** put the precondition in the PR description and in the #1083 PlatOps ticket. Keep the `imports.tf` recovery ready: a same-target CNAME can be imported, and `ttl` then changes from 3600 to 300.
2. **Merging before #3428 is technically safe but makes things worse for users.** Azure does not validate CNAME targets, so the apply would succeed. But `cath.ithc` would change from NXDOMAIN to a Front Door TLS error or 404 on VPN, and `cath-api.ithc` would point at a target that does not resolve.
   - **Approach:** keep the PR in draft until T-PRE-2 passes, as the plan already says.
3. **Gateway listener behaviour comes from an external module.** The listener and host handling for `cath-api` is built by `hmcts/terraform-module-application-backend`, which is not cloned here. I relied on the identical `cath`/`api`/`ssl_enabled: true` entries that already work in stg, demo, test and prod.
   - **Approach:** T-POST-4 (`/health` returns 200 on VPN) is the real proof. Do not skip it.
4. **The ticket text is out of date (task 1.4 still open).** The "Register DNS conflict" and "B2C VNet link" warnings do not apply to ITHC, for the reasons in plan section 1.
   - **Approach:** update the ticket body so the next reader is not misled.
5. **Fix the sync config separately (not in scope).** The ITHC entry in `sync-zones-pipeline.yml:82` points at `environments/ithc.yml`, which does not exist. Any future ITHC `syncPrivateDNS: false` opt-out would be silently ignored. This is already raised in the #1083 PlatOps request. It does not affect this change.
6. **Stale open PR on the same file.** hmcts/azure-private-dns#585 (stale since 2023) also touches `ithc-platform-hmcts-net.yml`. It is not a real conflict risk, but mention it if PlatOps ask.

## ✅ Positive Feedback

- The change is exactly as small as the ticket asks: 6 lines appended at the end of `cname`, with no stray records. `afdverify.cath`, `cath-web` and `imports.tf` are deliberately left out, with reasons in the plan.
- The targets are correct for ITHC (CFT `hmcts-ithc` endpoint and `-ithc` backend record), not copied from another environment.
- `cath-api` goes through the backend gateway, not the Traefik IP, so it avoids the aat breakage.
- The plan's ordering analysis follows from reading the sync script itself (`:38`, `:57-93`, `:81`), not from guesses.
- Commit message: Conventional Commits prefix; explains the purpose of both targets and the #3428 dependency; `Refs hmcts/cath-service#1118`; attribution line present. The only nit is that "Same as aat, demo and perftest" could add "and prod".
- **Secrets:** none. A grep of the diff for password, secret, key and token returned nothing. Only public DNS names appear.

## Test Coverage Assessment

- **Unit and integration coverage: N/A.** No TypeScript workspaces changed, so `yarn test:coverage` was not run.
- **Static checks done:** YAML parse with `uniqueKeys`, duplicate and clash detection, field-order check, trailing-newline check, and `git diff origin/master --stat` (1 file, +6 −0).
- **Not run:** `terraform validate` and `terraform plan`. Local Terraform 1.5.7 is older than the required `>= 1.8.0` (`components/ithc/provider.tf`), and a plan needs ADO credentials. The PR's `tfcmt` plan comment (T-PR-2) is the real check.
- **Security, accessibility, GOV.UK Design System and Welsh: mostly not applicable.** These are DNS records only, with no UI, input handling or user data. The only security point is that `cath-api` is reachable only on private networks (VPN and VNet). That is unchanged and consistent with other environments.

## Acceptance Criteria Verification

- [ ] #1117 applied, and `cath-api-ithc.service.core-compute-ithc.internal` resolves
  - **Blocked on sequencing (#1117).** The definition is correct: `/tmp/apt-1117/environments/ithc/backend_lb_config.yaml:431-434` and `components/cftapps_private_dns/main.tf:11,29`. But #3428 is OPEN and not merged, and the live record is absent.
- [~] No conflicting `cath` / `cath-api` records left in `ithc.platform.hmcts.net`
  - Live private zone checked 2026-12-29: only `cath-web`, `afdverify.cath-web`, `sign-in.cath-web`.
  - Still needed: post-apply, post-sync and post-step-D checks (T-POST-6).
- [ ] PR raised in `hmcts/azure-private-dns` with the two CNAMEs above, and applied
  - Content is correct at `/tmp/apd-priv-1118/environments/ithc/ithc-platform-hmcts-net.yml:312-317`, commit `15220d6`.
  - Not pushed, no PR, not applied.
- [ ] On VPN, `https://cath.ithc.platform.hmcts.net` loads through Front Door and `https://cath-api.ithc.platform.hmcts.net/health` returns 200
  - **Blocked on sequencing** (#3428, #1069, #1082, then this PR's apply).
- [ ] B2C sign-in completes on ITHC (no `/sign-in?error=auth_failed`)
  - **Blocked on sequencing.** DNS prerequisites are in place: `sign-in.pip-frontend` is at `ithc-platform-hmcts-net.yml:135-137`, and the `cftithc` link to `cft-ithc-vnet` is Completed. Sign-in itself cannot be tested until the app is deployed and this PR is applied.

**Counts:** 0 [x], 1 [~], 4 [ ]. All four [ ] criteria are blocked on sequencing or other tickets, not on a defect.

## Next Steps

- [ ] Push `cath-ithc-private-dns`, then open a **draft** PR with the plan section 2.3 body (task 2.5). Request review from `@hmcts/platform-operations` and link the PR on #1118 and #1083 (task 2.6).
- [ ] Confirm the ithc `tfcmt` comment shows `Plan: 2 to add, 0 to change, 0 to destroy`, and that the other stages show no changes from this PR (T-PR-2, T-PR-3).
- [ ] Wait for #3428 to apply, then re-run T-PRE-2 and mark the PR ready.
- [ ] On merge day, re-run T-PRE-1 (no `cath` / `cath-api`).
- [ ] After apply, run T-POST-1 to T-POST-7, then hand off to #1083 step D (task 5.1).
- [ ] Update the ticket's "Watch out for" section (task 1.4).

## Overall Assessment

**NEEDS CHANGES**, forced by the open acceptance criteria. The change is correct and ready to push: right file, right position, right targets, right format, valid YAML, no clashes, and an expected plan of `2 to add`. Nothing in the change needs fixing. The remaining work is pushing and opening the PR, waiting for #3428, merging before #1083 step D, and the post-apply checks.
