# #1118: ITHC private DNS for `cath` and `cath-api`. Tasks

## Implementation Tasks

### 1. Prerequisites

- [x] 1.1 Verify the facts behind the ticket (plan section 1): file path, format, append convention, module behaviour, pipeline, CODEOWNERS, live zone, Register DNS names, what creates `cath-api-ithc`, B2C resolution from `cft-ithc-vnet`. Done 2026-12-29 at azure-private-dns `fe8848d`
- [x] 1.2 Live private zone has no `cath` / `cath-api` record of any type (T-PRE-1). Done 2026-12-29: only the three sync-made `cath-web*` CNAMEs. Re-run 2026-12-29 after the local commit: same result (`cath-web`, `afdverify.cath-web`, `sign-in.cath-web` → `sdshmcts-ithc-hjd8acedcyeygkgk`, TTL 3600). No A records with `cath`. `dig @10.11.75.4` for `cath.ithc` and `cath-api.ithc`: NXDOMAIN
- [ ] 1.3 Wait for azure-platform-terraform#3428 (#1117) to merge and apply: A `cath-api-ithc` → `10.11.225.115` exists in `service.core-compute-ithc.internal`, and the `cath` custom domain exists on `hmcts-ithc` (T-PRE-2). Status 2026-12-29: still blocked. (a) `az ... record-set a show -n cath-api-ithc`: NotFound; (b) `dig @10.11.75.4`: NXDOMAIN (sibling `snl-backend-ithc` → 10.11.225.115 resolves, so the resolver works); (c) no `cath.ithc.platform.hmcts.net` custom domain on `hmcts-ithc`; (d) #3428 OPEN, REVIEW_REQUIRED, not merged
- [ ] 1.4 Update ticket #1118's "Watch out for" section with the corrections in plan section 1 ("Where the ticket is out of date"): the Register DNS conflict does not apply, the real risk is the sync, and the B2C name is in `ithc.platform.hmcts.net`, which `cft-ithc-vnet` is already linked to

### 2. azure-private-dns PR

- [x] 2.1 Clone or refresh hmcts/azure-private-dns, then branch `cath-ithc-private-dns` from up-to-date `master`. Reused `/tmp/apd-priv-1118` (clean, `git fetch` → `origin/master` still `fe8848d`). Branch did not exist locally or on the remote
- [x] 2.2 In `environments/ithc/ithc-platform-hmcts-net.yml`, append the `cath` and `cath-api` entries after line 311 (`amp-marketplace-web`), exactly as in plan section 2.2. Keep the trailing newline. Now lines 312-317, file ends with `\n`, no tabs or trailing spaces
- [x] 2.3 Do not add `afdverify.cath`, `cath-web` or an `imports.tf` (unless 3.3 finds an existing record). None added; T-PRE-1 found no existing record
- [x] 2.4 Check that the diff is 1 file, `+6 -0`, that the YAML parses, that `cname` count goes 66 → 68 with no duplicate names, and that the targets contain `h2aabtenhae2aqda` and `cath-api-ithc.service.core-compute-ithc.internal.` (T-PR-1). Done: 1 file `+6 -0`; parses with node `yaml` (`uniqueKeys`, no errors); cname 66 → 68, A 21 → 21; no duplicate CNAME or A names (case-insensitive); no CNAME/A name clash; field order `name,record,ttl`. No repo-local lint exists (Precheck is the external `cnp-azuredevops-libraries` template); `terraform validate` not run because local Terraform 1.5.7 < required `>= 1.8.0`
- [x] 2.5 Pushed and opened as draft hmcts/azure-private-dns#1183. Commit with the message in plan section 2.2, push, and open a **draft** PR with the body points in plan section 2.3 (merge gate: after #3428 applied; must apply before PlatOps step D). Partly done: committed locally as `15220d6` on `cath-ithc-private-dns` in `/tmp/apd-priv-1118`. Not pushed, no PR
- [ ] 2.6 Request review from `@hmcts/platform-operations`, and link the PR on #1118 and #1083

### 3. PR verification and merge

- [ ] 3.1 The ithc stage plan shows `Plan: 2 to add, 0 to change, 0 to destroy` for `this["cath"]` and `this["cath-api"]` with the right targets (T-PR-2). The other seven stages show no changes from this PR, and any drift is noted as not ours (T-PR-3)
- [ ] 3.2 Re-run T-PRE-2 and confirm #3428 has applied, then mark the PR ready for review
- [ ] 3.3 On merge day, re-run T-PRE-1. If a `cath` / `cath-api` CNAME now exists, add `components/ithc/imports.tf` (plan section 3.1). If it is an A record, ask PlatOps to delete it first
- [ ] 3.4 PlatOps approve and merge. Confirm the master build's ithc stage applies successfully

### 4. Post-apply verification

- [ ] 4.1 Records exist with TTL 300 and trailing dots (T-POST-1)
- [ ] 4.2 `dig @10.11.75.4`: `cath` → CFT Front Door, `cath-api` → `10.11.225.115` (T-POST-2)
- [ ] 4.3 On VPN, `https://cath.ithc.platform.hmcts.net/` loads through Front Door (`x-azure-ref`, valid certificate), and `/health/liveness` returns 200 (T-POST-3)
- [ ] 4.4 On VPN, `https://cath-api.ithc.platform.hmcts.net/health` returns 200 (T-POST-4)
- [ ] 4.5 From a cath-web pod on `cft-ithc-01`: `cath-api.ithc` and `sign-in.pip-frontend.ithc` resolve, and B2C OIDC discovery returns 200 (T-POST-5)
- [ ] 4.6 After apply and after the next 03:00 sync, only the Terraform `cath` and `cath-api` exist at those names (T-POST-6)
- [ ] 4.7 B2C sign-in on `https://cath.ithc.platform.hmcts.net/sign-in` completes without `/sign-in?error=auth_failed` (T-POST-7)

### 5. Hand-off to #1083

- [ ] 5.1 Tell the #1083 owner (and PlatOps, through the `docs/tickets/1083/platops-request.md` request) that #1118 has applied, which unblocks step D once azure-public-dns#2621 has also applied
- [ ] 5.2 After step D and the next 03:00 sync, re-run T-POST-6: no `cath-web*`, `cath` / `cath-api` unchanged, and the sync-made `afdverify.cath` (TTL 3600) left in place
- [ ] 5.3 Tick the #1118 ACs using plan section 4
