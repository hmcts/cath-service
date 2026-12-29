# #1083: ITHC DNS. Tasks

## Implementation Tasks

### 1. Prerequisites

- [ ] 1.1 Confirm the upstream ITHC PRs are merged, in order: cath-service#2209, #2210, cnp-flux-config#49973, cath-service#2212 (first ITHC deploy healthy on `cft-ithc-01`)
- [x] 1.2 Re-check the public zone `ithc.platform.hmcts.net` has no `cath`, `afdverify.cath` or `_dnsauth.cath` (T-PRE-1). Done 2026-12-29: only the four `cath-web` names
- [x] 1.3 Confirm the ITHC CFT Front Door endpoint: `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net` (`az afd endpoint list` on `hmcts-ithc`, and `fact` / `caseman-frontend` in `ithc.yml`). Not aat, demo or SDS
- [x] 1.4 Decisions recorded (plan section 6): SDS ithc clean-up done here; PR A held until #3428 has applied; PIP reviewer arranged by the developer; B2C tenant unchanged
- [ ] 1.5 Comment on #1327 that the ithc `cath-web` clean-up is handled in #1083

### 2. azure-public-dns PR (A+C: add `cath`, remove `cath-web`)

- [x] 2.1 Branch from up-to-date master of hmcts/azure-public-dns, for example `feat/cath-ithc-public-dns`. Done locally: `/tmp/apd-1083-a`, branch `cath-ithc-public-dns` from master `d10f7d9`
- [x] 2.2 In `environments/ithc/ithc.yml`, insert the `cath` and `afdverify.cath` entries directly after `# Court and Tribunal Hearings` (line 448), before `cath-web` (plan section 2.1). Use the exact YAML from the plan: TTL 300 + `shutter: false` for `cath`, TTL 3600 for `afdverify.cath`
- [x] 2.3 Do not add `_dnsauth.cath` (owned by azure-platform-terraform#3428). No `txt:` change
- [x] 2.4 Check the diff is one file, `+7 -0`, only in `cname:` (T-PR-1), and the file parses with no duplicate names. Done: 142 CNAMEs, no duplicates; committed locally as `f9941bb` (not pushed)
- [x] 2.4a Fold C's removals into this branch (A and C combined, 2026-12-29). Commit `4e25867`: 139 CNAMEs, no duplicates, same three removals as C
- [x] 2.5 Opened as draft hmcts/azure-public-dns#2621. Open the PR: ITHC only, CFT Front Door `hmcts-ithc`, `_dnsauth.cath` omitted on purpose, **do not merge until azure-platform-terraform#3428 and the sds-azure-platform PR (B) have applied**; link #1083, #1117, #1118
- [ ] 2.6 Request PlatOps review (`@hmcts/platform-operations` is CODEOWNER)

### 3. PR verification

- [ ] 3.1 Ithc stage plan shows exactly `2 to add, 0 to change, 3 to destroy`: adds `this["cath"]` and `this["afdverify.cath"]`, both targeting `h2aabtenhae2aqda`; destroys the three `cath-web` CNAMEs (T-PR-2, T-SDS-3)
- [ ] 3.2 Other seven stages show no changes from this PR; note any unrelated drift in the PR (T-PR-3)
- [ ] 3.3 Before merge, confirm #3428 has applied (`cath` custom domain exists on `hmcts-ithc` and `_dnsauth.cath` TXT exists, T-PRE-2) **and** B has applied (5.4)
- [ ] 3.4 PlatOps approve and merge; master build applies

### 4. Post-apply verification

- [ ] 4.1 `dig CNAME cath.ithc.platform.hmcts.net` and `afdverify.cath...` return the ITHC Front Door targets (T-POST-1)
- [ ] 4.2 `curl -sI https://cath.ithc.platform.hmcts.net/` returns 200 or a redirect with a valid certificate; `/health/liveness` 200; HTTP redirects to HTTPS (T-POST-2)
- [ ] 4.3 Front Door custom domain `cath` is `Approved`; routes `cath` and `cathHttpsRedirect` Enabled (T-POST-3)
- [ ] 4.4 Sign-in redirect goes to `sign-in.pip-frontend.ithc` with a `redirect_uri` on `cath.ithc` (T-POST-4)
- [ ] 4.5 After the next 03:00 sync, the private zone has no `cath` copy made by the sync (T-POST-5)
- [ ] 4.6 Record in the ticket that the pipeline A records `cath-cath-service-ithc-{web,api,postgres}` → `10.11.223.250` exist from the #2212 deploy (T-POST-6)
- [ ] 4.7 Tick the ACs in #1083 using plan section 4

### 5. SDS cath-web removal

**sds-azure-platform PR B** (draft hmcts/sds-azure-platform#1219)

- [ ] 5.1 Re-check nothing serves SDS `cath-web` on ITHC: 502 from Front Door, cath not in `sds-flux-config` `clusters/ithc` (T-SDS-0)
- [x] 5.2 In hmcts/sds-azure-platform `environments/ithc/ithc.tfvars`, remove the `cath-web` (line ~355) and `cath-web-b2c-sign-in` (line ~459) `frontends` objects. Leave all `pip-frontend*` entries. Done locally: `/tmp/sap-1083-b`, branch `remove-cath-web-ithc`, commit `0acc951` (-163 lines, `terraform fmt -check` passes with 1.13.2; not pushed)
- [ ] 5.3 Check the `ithc_frontdoor` and `ithc_appgateway` plans destroy only `cath-web*` resources, `_dnsauth.cath-web` (ithc zone) and `_dnsauth.sign-in.cath-web.ithc.platform.hmcts.net` (demo zone) (T-SDS-1). Get PlatOps approval and PIP review; merge
- [ ] 5.4 After apply, confirm no `cath*` custom domains or routes remain on `sdshmcts-ithc` and `pip-frontend*` are still Approved (T-SDS-2)

**azure-public-dns `cath-web` removal** (now part of the section 2 PR, merged after 5.4)

- [x] 5.5 (Superseded: folded into the section 2 PR, see 2.4a; the separate `/tmp/apd-1083-c` branch is not raised.) Branch from master; delete the `cath-web`, `afdverify.cath-web`, `sign-in.cath-web` entries from `environments/ithc/ithc.yml` (plan section 2.3). Keep PR A's entries and the comment. Done locally: `/tmp/apd-1083-c`, branch `remove-cath-web-ithc`, commit `3b1f6d9` (-9 lines, 137 CNAMEs, no duplicates; not pushed). Branched from master, not from A: A and C conflict textually (adjacent hunks under the comment), so whichever merges second must be rebased. The resolution is to keep A's two entries and drop the three `cath-web` entries
- [ ] 5.6 Covered by 3.1 and 3.4 (combined PR)
- [ ] 5.7 After apply, `dig CNAME cath-web.ithc.platform.hmcts.net` is empty (T-SDS-3)

**PlatOps private zone D** (after 5.7 **and** #1118 applied)

- [ ] 5.8 Ask PlatOps to delete CNAMEs `cath-web`, `afdverify.cath-web`, `sign-in.cath-web` from private zone `ithc.platform.hmcts.net` (DTS-CFTPTL-INTSVC / core-infra-intsvc-rg). Mention they were made by the nightly sync and that the ITHC sync entry points at the non-existent `environments/ithc.yml`
  - [x] 5.8a Request text written: `docs/tickets/1083/platops-request.md` (not yet submitted)
- [ ] 5.9 Confirm the private copies are gone and are not recreated after the next 03:00 sync; `cath` is present only as #1118's record, and the sync-created `afdverify.cath` is expected and left in place (T-SDS-4)
- [ ] 5.10 Re-run the sign-in check: CaTH B2C via `sign-in.pip-frontend.ithc` still works (T-SDS-5)
