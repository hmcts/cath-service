# Code Review: Issue #1083

## Summary

ITHC DNS for the CNP CaTH service. There are no cath-service code changes. The work is four artefacts outside this repo's code:

| Item | Repo / location | Commit | Change |
|---|---|---|---|
| A | hmcts/azure-public-dns, `/tmp/apd-1083-a`, branch `cath-ithc-public-dns` | `f9941bb` | `+7` in `environments/ithc/ithc.yml`: `cath` and `afdverify.cath` CNAMEs to the CFT ITHC Front Door |
| B | hmcts/sds-azure-platform, `/tmp/sap-1083-b`, branch `remove-cath-web-ithc` | `0acc951` | `-163` in `environments/ithc/ithc.tfvars`: removes the `cath-web` and `cath-web-b2c-sign-in` frontends |
| C | hmcts/azure-public-dns, `/tmp/apd-1083-c`, branch `remove-cath-web-ithc` | `3b1f6d9` | `-9` in `environments/ithc/ithc.yml`: removes `cath-web`, `afdverify.cath-web`, `sign-in.cath-web` |
| D | `docs/tickets/1083/platops-request.md` | untracked | Asks PlatOps to delete the three private-zone `cath-web` copies after C and #1118 apply |

A, B and C are correct and minimal. All three branches sit on the current remote master (`git ls-remote`: azure-public-dns `d10f7d9`, sds-azure-platform `6281ac2`). Nothing has been pushed, and no PRs are open.

I found one real defect, in D. The request says that once #1118 has applied, the only `cath*` CNAMEs left in the private zone will be #1118's `cath` and `cath-api`. That is wrong. After the `cath-web` copies are deleted, the nightly sync's substring check stops masking `afdverify.cath`, so the sync will copy it into the private zone. Perftest's private zone already shows the same thing. The record is harmless, but the "expected" check PlatOps are given will not match what they see.

The remaining gaps are acceptance criteria that depend on other tickets and deploys (#1067, #1069, #1082, #1117). Nothing in this change causes them.

Review checks that do not apply: security (no secrets, no code), accessibility, GOV.UK Design System, Welsh, database and TypeScript. Every diff contains only public hostnames and Front Door endpoint names. `git show` on all three commits has no keys, tokens or credentials. Author emails are the GitHub noreply address.

## 🚨 CRITICAL Issues

None of these is a defect in A, B, C or D. Each is an acceptance criterion left `[ ]` only because it waits on other tickets or a deploy. The review rule puts every `[ ]` AC here.

1. **AC "#1067 closed and ITHC infrastructure applied in DCD-CNP-QA": blocked on sequencing.**
   - **Problem**: #1067 is OPEN, and its PRs cath-service#2209 and #2210 are OPEN (checked with `gh`, 2026-12-29).
   - **Impact**: There is no ITHC infrastructure behind the DNS yet.
   - **Solution**: Nothing to change here. Merge #2209 and #2210 and apply.

2. **AC "ITHC deployed at least once (#1069, #1082)": blocked on sequencing.**
   - **Problem**: #1069, #1082 and PR #2212 are OPEN.
   - **Impact**: Front Door has no origin to serve.
   - **Solution**: Nothing to change here.

3. **AC "Release-scoped A records ... registered by the pipeline": blocked on sequencing. The AC wording is also out of date.**
   - **Problem**: No ITHC deploy has run yet. Read-only `az network private-dns record-set list` on the ITHC private zone shows only the three `cath-web*` CNAMEs. `.github/workflows/job.helm-deploy.yml:305-362` registers A records only for hosts on the CI release's ingresses. Those hosts are `cath-${release}-{web,api,postgres}` (`helm/cath-service/values.template.yaml:41,47,66,87`, where `additionalIngressHosts: []` stops the release claiming `cath`). It never registers `cath-web.ithc` or `cath-api.ithc` as the AC says, and it skips any name that is already a CNAME (`job.helm-deploy.yml:335-339`). The plan says the same (plan.md:15, :195), and I confirmed it.
   - **Impact**: None from this change.
   - **Solution**: Verify with T-POST-6 after #2212's first run. Update the AC wording on the ticket (see Suggestion 5).

4. **AC "`https://cath.ithc.platform.hmcts.net` resolves and serves cath-web": blocked on sequencing.**
   - **Problem**: `dig +short CNAME cath.ithc.platform.hmcts.net @8.8.8.8` returns nothing today, which is expected because A is not merged. A has to wait for azure-platform-terraform#3428, which is OPEN with REVIEW_REQUIRED. It also needs the ITHC deploy.
   - **Impact**: None from this change. Holding A until #3428 applies is correct (plan.md:79).
   - **Solution**: T-POST-1 to T-POST-4 after #3428, A and #2212 apply.

## ⚠️ HIGH PRIORITY Issues

1. **D gives PlatOps a wrong expected result: the sync will create a private `afdverify.cath`.**
   - **Where**: `docs/tickets/1083/platops-request.md:59` ("If #1118 has already created `cath`, the substring check finds it and the sync skips it") and `:80` ("The only CNAMEs left are `cath` and `cath-api` from #1118"). The same omission is in plan T-SDS-4 (plan.md:221) and tasks 5.9 (tasks.md:58).
   - **Evidence**: `scripts/sync-to-private-dns-zone.sh:38` lists only private **CNAME** names. Line 81 skips a public record when `grep -q "$recordName"` matches any of them. #1118 adds only `cath` and `cath-api`, the same as the demo, perftest and aat precedents in `/tmp/azure-private-dns/environments/*`. Neither name contains `afdverify.cath`. Today `afdverify.cath` is masked only by the private `afdverify.cath-web`, which D deletes. So on the first 03:00 run after D, the sync creates `afdverify.cath` → `afdverify.hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net` (TTL 3600, no trailing dot). Perftest already has exactly this record: read-only `az network private-dns record-set list -z perftest.platform.hmcts.net` shows `afdverify.cath CNAME afdverify.hmcts-perftest-c5g8ard0d4c5cdd9.z01.azurefd.net 3600` next to #1118-style `cath` and `cath-api`.
   - **Impact**: The record is harmless (nothing resolves `afdverify.*` internally), and it does not conflict with #1118. But PlatOps are told to check for "no `cath*` other than `cath` and `cath-api`". They will see a fourth record and either reopen the request or delete it by hand, and the sync recreates it the next night. The private `cath` analysis in D is correct.
   - **Recommendation**: Fix `platops-request.md` before sending:
     - At :59, add that `afdverify.cath` is **not** masked by #1118 and will be copied after D. That is expected and harmless, as on perftest.
     - At :80, change the expected result to `cath` and `cath-api` (TTL 300, trailing dot, from #1118) plus `afdverify.cath` (TTL 3600, no trailing dot, from the sync).
     - Update T-SDS-4 and task 5.9 to match.

2. **AC "PR raised in `hmcts/azure-public-dns` adding `cath` and `afdverify.cath`": only partly done.**
   - **Where**: The content is complete in commit `f9941bb` (`/tmp/apd-1083-a/environments/ithc/ithc.yml:449-455`), but the branch is not pushed and no PR exists (tasks.md:19-20 unchecked).
   - **Impact**: The AC asks for a raised PR. This is a deliberate hold-off, not a defect.
   - **Recommendation**: Push and open the PR with the body from plan.md:120, including the "do not merge until #3428 has applied" note.

3. **Plan-added AC "Old SDS `cath-web` records removed": only partly done.**
   - **Where**: B (`0acc951`) and C (`3b1f6d9`) are committed locally, and D's text is written. None is pushed, raised or applied.
   - **Impact**: The SDS `cath-web` domain is still live. It returns 502, and `sign-in.cath-web` has no certificate (plan.md:42-43). This is cosmetic, not a user-facing break, because nothing in cath-service references it.
   - **Recommendation**: Raise B now with a PIP reviewer. Raise C after B applies. Send D, with the fix in High 1, after C and #1118 apply. This is sequencing, not a defect, apart from High 1.

## 💡 SUGGESTIONS

1. **Rebase C onto A now.** I confirmed the conflict: merging `remove-cath-web-ithc` into `cath-ithc-public-dns` in a scratch clone gives `CONFLICT (content)` in `environments/ithc/ithc.yml`. The two hunks touch adjacent lines under `# Court and Tribunal Hearings`. A merges first (it is gated only on #3428), so rebase C onto A once A is on master. Until then, the C PR body should say "rebase after azure-public-dns#<A>". The resolution is trivial: keep A's 7 lines and drop the 9 `cath-web` lines. Do not leave it for PlatOps to resolve.

2. **D overstates the sync path bug, and misses the one that matters.** `sync-zones-pipeline.yml:82` does point at the non-existent `environments/ithc.yml`, and the script has no `set -e` (`sync-to-private-dns-zone.sh:1-28`). But `environments/ithc/ithc.yml` and `ithc-apps-hmcts-net.yml` have **zero** `syncPrivateDNS` entries, so "every ITHC opt-out is ignored" (platops-request.md:69) changes nothing today. The sandbox entry (`sync-zones-pipeline.yml:52`) has the same bug: it points at `environments/sandbox.yml`, but the file is `environments/sandbox/sandbox.yml`. `environments/sandbox/sandbox.yml` is the only file in the repo that uses `syncPrivateDNS`. Reword :69 to "harmless for ITHC today, since it has no opt-outs" and mention the sandbox path as the case where the bug actually drops opt-outs. A side effect of the broken ITHC path: adding `syncPrivateDNS: false` to `afdverify.cath` in A would **not** stop the copy in High 1. Do not try it.

3. **The PR B body should list the demo-zone destroy explicitly.** B removes `cath-web-b2c-sign-in`, which has `dns_zone_name = "demo.platform.hmcts.net"` (parent `ithc.tfvars:461`). So the `ithc_frontdoor` plan will destroy a TXT in the **demo** zone. A read-only check shows the demo zone holds both `_dnsauth.sign-in.cath-web.ithc.platform.hmcts.net` (ITHC's stray record, which B removes) and `_dnsauth.sign-in.cath-web` (demo's own record, owned by the demo stage, which B must not touch). Say this in the PR body, so a PlatOps reviewer is not surprised by a demo-zone change in an ITHC stage.

4. **If azure-public-dns#2433 merges first, drop `shutter: false` from A.** `modules/azure-public-dns/cname_record.tf:11-21` never reads a per-record `shutter` key. It builds shuttering from `shutter_config` and `platform`, and `components/ithc` passes neither. So the line is a no-op, kept only to match demo and perftest. This is already noted in plan.md:97.

5. **Update ticket #1083's AC text.** "Release-scoped A records for `cath-web.ithc` and `cath-api.ithc`" no longer describes the design. It should be `cath-cath-service-ithc-{web,api,postgres}`. "DCD-CNP-QA" is the infra subscription, while the cluster is in DCD-CFTAPPS-ITHC (plan.md:195). Correcting the ticket stops someone ticking the AC against names that will never exist.

## ✅ Positive Feedback

- **A matches its siblings exactly.**
  - Quoting, field order, `shutter: false` on the main record only, and TTLs 300 and 3600 are identical to demo (`environments/demo/demo-platform-hmcts-net.yml:672-678`) and perftest (`environments/test/perftest.yml:373-379`).
  - Both targets use the ITHC endpoint `h2aabtenhae2aqda`. A read-only `az afd endpoint list` on `hmcts-ithc` returns only this endpoint. `fact` (`ithc.yml:205-210`) uses it, and `dig fact.ithc.platform.hmcts.net` resolves to it. It is not the aat, demo or SDS value.
  - The file parses with the `yaml` package (unique keys enforced): 142 CNAMEs, no duplicate names (also lower-cased, as the module does), every entry has `ttl` and `record`, and there are no name clashes with the `A`, `txt` or `mx` lists.
  - The ITHC file has no `platform:` keys, so leaving out prod's `platform: "cft"` is consistent.
- **Leaving out `_dnsauth.cath` is correct.** #3428 adds `cath` to the ITHC Front Door tfvars with `dns_zone_name = "ithc.platform.hmcts.net"` (`/tmp/apt-1117/environments/ithc/ithc.tfvars:5689-5691`). The frontdoor module writes that record as `azurerm_dns_txt_record.public_dns_record`, keyed `_dnsauth.<name>`, as `components/global/imports.tf:15-37` shows. `ithc.yml`'s `txt:` list holds only the two `contact.justice` records, so validation TXTs are never owned here. Adding one would have created two owners for the same record.
- **B is surgical.** It removes one contiguous 163-line hunk (parent lines 354-516): exactly the two `frontends` objects, starting at `{` and ending at `},`, with `pip-frontend*` untouched.
  - `terraform fmt -check` (1.13.2) passes on both the result and the parent file.
  - There are no dangling ITHC references. `grep cath` over `environments/ithc/` (`backend_lb_config.yaml`, `apim_appgw_config.yaml`, `ithc.tfvars`) and `components/` finds nothing.
  - `var.frontends` is used by `components/frontdoor`, `components/appgateway` and `components/shutter_static_webapp`. `azure-pipelines.yaml:149-155` runs `shutter_static_webapp` only for sbox and prod, so the plan's claim that only two ITHC stages change (frontdoor and appgateway) holds.
- **C is the exact inverse of the old entries.** `-9` lines, 137 CNAMEs, no duplicates. It keeps the group comment and is gated on B in the commit message.
- **Removing `sign-in.cath-web` cannot break CaTH sign-in.** `apps/web/helm/values.yaml:80` builds `B2C_CUSTOM_DOMAIN` as `sign-in.pip-frontend.<env>.platform.hmcts.net`. A repo grep outside `docs/` and `requirements/` finds no `cath-web.ithc` or `sign-in.cath-web` reference. The CNP `ingressHost: cath-web.<env>` (`apps/web/helm/values.yaml:18`) is never registered in DNS by the pipeline, so freeing the name in D does not affect it.
- **D's main reasoning holds up against the code.**
  - The substring check is at `sync-to-private-dns-zone.sh:81`.
  - The delete code is commented out at :73-77.
  - The cron schedule is `0 3 * * *` (`sync-zones-pipeline.yml:19`).
  - The wrong ITHC path is at `sync-zones-pipeline.yml:82`.
  - The TTL 3600 / no-trailing-dot fingerprint matches the live ITHC and demo private records.
  - The ordering C before D, and #1118 before D, is correct.
- **Commit messages are clear and state their merge gates.** "Do not merge until #3428 has applied" for A, "Merge only after the matching sds-azure-platform change" for C. Each links #1083.

## Test Coverage Assessment

N/A: no TypeScript workspaces changed, so `yarn test:coverage` was not run.

Static checks done in its place:

- YAML parse with unique-key enforcement, duplicate-name and clash checks on A, C and master: A 142 CNAMEs, C 137, master 140.
- `terraform fmt -check` on B.
- A scratch merge of A and C, which confirmed the conflict.
- Repo-wide greps for dangling references in sds-azure-platform and cath-service.

Runtime verification is the plan's T-PR-* (ADO plan output), T-POST-* and T-SDS-* scenarios, all still pending. The ADO `hmcts.azure-public-dns` Ithc plan is the only CI gate that would catch a duplicate key. No YAML lint runs in CI (plan.md:124).

## Acceptance Criteria Verification

- [ ] #1067 closed and ITHC infrastructure applied in DCD-CNP-QA
  - **Blocked on sequencing, not a defect.** #1067, #2209 and #2210 are OPEN (`gh`, 2026-12-29).
- [ ] ITHC deployed at least once (#1069, #1082)
  - **Blocked on sequencing, not a defect.** #1069, #1082 and #2212 are OPEN.
- [ ] Release-scoped A records for `cath-web.ithc` and `cath-api.ithc` registered by the pipeline and resolve inside the cluster network
  - **Blocked on sequencing, not a defect.** No ITHC deploy yet. The ITHC private zone has only the `cath-web*` CNAMEs.
  - The mechanism is confirmed at `.github/workflows/job.helm-deploy.yml:305-362` and `helm/cath-service/values.template.yaml:41,47,66,87`. The real names are `cath-cath-service-ithc-{web,api,postgres}`. The AC wording is stale (Suggestion 5).
- [x] Front Door endpoint for ITHC identified and confirmed — the aat value must not be copied
  - `/tmp/apd-1083-a/environments/ithc/ithc.yml:451,455` use `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net`.
  - `az afd endpoint list --profile-name hmcts-ithc` returns only this host. `ithc.yml:207` (`fact`) and `dig fact.ithc.platform.hmcts.net` give the same host.
  - It differs from aat `hmcts-aat-dbdveha6dnc7ejdt` (`environments/staging/aat.yml:462`).
- [x] Front Door origin/routing for ITHC confirmed to exist, or raised with the platform team if it does not
  - Raised as #1117 / azure-platform-terraform#3428 (OPEN, REVIEW_REQUIRED). The frontend entry is at `/tmp/apt-1117/environments/ithc/ithc.tfvars:5689-5692`, with `backend_domain` the CFT ITHC Palo Alto firewall.
  - That routing works once #3428 applies is checked by T-POST-3.
- [~] PR raised in `hmcts/azure-public-dns` adding `cath` and `afdverify.cath` CNAME entries to `environments/ithc/ithc.yml`
  - The change is complete and correct: commit `f9941bb`, `/tmp/apd-1083-a/environments/ithc/ithc.yml:449-455`.
  - It is not pushed and no PR has been raised (tasks.md:19). This is a deliberate hold, not a defect.
- [ ] `https://cath.ithc.platform.hmcts.net` resolves and serves cath-web
  - **Blocked on sequencing, not a defect.** `dig +short CNAME cath.ithc.platform.hmcts.net @8.8.8.8` returns nothing. It needs #3428 applied, then A merged, plus the #2212 deploy.
- [~] (Plan-added) Old SDS `cath-web` records removed
  - B: `0acc951`, `/tmp/sap-1083-b/environments/ithc/ithc.tfvars`, parent lines 354-516 removed.
  - C: `3b1f6d9`, `/tmp/apd-1083-c/environments/ithc/ithc.yml`, master lines 449-457 removed.
  - D: `docs/tickets/1083/platops-request.md`.
  - All are local or unsent, so the records are still live (public zone shows `cath-web`, `_dnsauth.cath-web`, `afdverify.cath-web`, `sign-in.cath-web`).
  - Mostly sequencing (B, then C, then D, with D also waiting on #1118). D has one wording defect (High 1).

Totals: 2 `[x]`, 2 `[~]`, 4 `[ ]` (all four `[ ]` blocked on other tickets or deploys).

## Next Steps

- [ ] Fix `platops-request.md:59` and `:80`, plan T-SDS-4 and task 5.9 to expect a sync-created `afdverify.cath` (High 1)
- [ ] Reword `platops-request.md:69` and add the sandbox path note (Suggestion 2)
- [ ] Push A and open the PR with the "hold until #3428 applied" note (High 2)
- [ ] Push B and open the PR with a PIP reviewer; call out the demo-zone TXT destroy (High 3, Suggestion 3)
- [ ] After A merges, rebase C onto master, resolve the adjacent-hunk conflict, then raise C once B has applied (Suggestion 1)
- [ ] Send D only after C and #1118 have applied
- [ ] Update the #1083 AC wording for the A records and subscription (Suggestion 5)
- [ ] Run T-PR-*, T-POST-* and T-SDS-* as each piece applies, then tick the ACs

## Overall Assessment

**NEEDS CHANGES**

The verdict is forced by the non-`[x]` criteria, and almost all of them wait on other tickets and deploys. The three repo changes (A, B, C) are correct and minimal, and each can be raised as it stands. The one real fix is in D. PlatOps should not be told to expect a private zone without `afdverify.cath`, because the sync will create it, as it already has on perftest. Correct that wording before sending D.

## Addendum (2026-12-29, after review)

- **High 1 fixed.** `platops-request.md` now expects the sync-created `afdverify.cath` (TTL 3600) to remain and says to leave it; plan T-SDS-4 and task 5.9 match. Verified against perftest's private zone (`cath`, `cath-api`, `afdverify.cath`).
- **Sync path suggestion applied.** The request now says the ithc path bug has no effect today and that sandbox has the same bug where it does matter.
- **Suggestion 1 superseded.** A and C are combined into one azure-public-dns PR (`cath-ithc-public-dns`, commit `4e25867`), so there is no conflict to rebase. Gate: #3428 and B both applied. Expected plan `2 to add, 0 to change, 3 to destroy`.
