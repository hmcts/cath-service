# #1083: ITHC: configure DNS for the ITHC environment. Technical plan

> **Update 2026-12-29: PRs A and C are combined.** The developer will merge every #1083 PR only after the upstream PRs are in, so the add (A) and the public `cath-web` removal (C) go in a single hmcts/azure-public-dns PR (branch `cath-ithc-public-dns`). This also removes the A/C merge conflict. Its gate is the union of both: merge only after azure-platform-terraform#3428 **and** the sds-azure-platform PR (B) have applied. Expected Ithc plan: `2 to add, 0 to change, 3 to destroy`. Where sections below say "PR A" or "PR C", read "the azure-public-dns PR"; the order is now B, then A+C, then D. PRs: B = hmcts/sds-azure-platform#1219, A+C = hmcts/azure-public-dns#2621.

## 1. Technical Approach

This is DNS configuration only. No pages, TypeScript, Welsh, database, API or E2E changes in cath-service.

The CFT approach used for demo, perftest and aat splits ITHC DNS into three pieces of work:

| Piece | Repo | Ticket | What it does |
|---|---|---|---|
| Front Door custom domain, route, WAF, `_dnsauth.cath` TXT, backend gateway | hmcts/azure-platform-terraform | #1117 (PR #3428, open) | Makes Front Door accept `cath.ithc.platform.hmcts.net` and validates its managed certificate |
| Private `cath` and `cath-api` CNAMEs | hmcts/azure-private-dns | #1118 | Internal name resolution |
| **Public `cath` and `afdverify.cath` CNAMEs** | **hmcts/azure-public-dns** | **#1083 (this plan)** | Sends public traffic for `cath.ithc.platform.hmcts.net` to the ITHC Front Door |

The ticket's other mechanism, private A records created by our pipeline, needs no work here. It was settled in #1082 planning (`docs/tickets/1082/plan.md` section 2.4 on branch `feature/1082-ithc-deploy-workflow`): `job.helm-deploy.yml` "Register DNS" creates only the release-scoped `cath-cath-service-ithc-{web,api,postgres}` A records in the private `ithc.platform.hmcts.net` zone, skips any name that is already a CNAME, and never creates bare `cath` or `cath-api`. So it cannot conflict with #1118. The Traefik lookup runs on `cft-ithc-01` (the only ITHC cluster; `cft-ithc-00` does not exist), whose Traefik ILB is `10.11.223.250`. These ACs are proved by the first #2212 deploy, not by this PR.

The work in this plan is two separate tracks:

1. **Add `cath` (PR A, azure-public-dns).** Two CNAMEs in `environments/ithc/ithc.yml`. Raise now, merge after azure-platform-terraform#3428 has applied.
2. **Remove the old SDS `cath-web` set.** Three steps in a fixed order: (B) hmcts/sds-azure-platform PR removing the SDS Front Door entries, then (C) a second azure-public-dns PR removing the public `cath-web` CNAMEs, then (D) PlatOps deleting the private-zone copies.

### Why the SDS removal is a separate azure-public-dns PR

Recommendation: **separate**. Reasons:

- The two changes have different gates. PR A waits for #3428 (CFT Front Door). PR C waits for the sds-azure-platform PR (SDS Front Door), which needs PlatOps plus a PIP team review (#1327: shared `sdshmcts-ithc` profile, PIP's `sign-in.pip-frontend` lives next to it). Bundling ties `cath` going live to an unrelated SDS clean-up.
- Nothing about `cath` depends on `cath-web` going away. They are different names, and #1327 already records that the SDS domains "don't block CNP ... ithc (#1117) and can be removed in any order".
- A one-purpose plan is easier for PlatOps to review and revert.

Demo did bundle (azure-public-dns#2510 replaced `cath-web` with `cath` in one diff). That left the SDS demo Front Door entries orphaned: `cath-web` and `cath-web-b2c-sign-in` are still in sds-azure-platform `environments/demo/demo.tfvars` and `_dnsauth.cath-web` is still in the demo zone. It is a reason not to copy the bundled approach, not a reason for it.

### What I checked (2026-12-29, read-only)

| Check | Result |
|---|---|
| azure-public-dns clone `/tmp/azure-public-dns` | At `d10f7d9` (2026-12-18), equal to `origin/master` (`git ls-remote`). Last change to `ithc.yml` is e208615 (#2611, caseman-frontend) |
| ITHC CFT Front Door endpoint | `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net`. `az afd endpoint list --profile-name hmcts-ithc -g lz-ithc-rg --subscription DCD-CFTAPPS-ITHC` returns only this endpoint. 70 CNAMEs in `ithc.yml` use it, including `fact` (line 205) and `caseman-frontend` (line 489). Not the aat value (`hmcts-aat-dbdveha6dnc7ejdt`), not the demo value (`hmcts-demo-hpfvc6a4frdsdtbc`), not SDS (`sdshmcts-ithc-hjd8acedcyeygkgk`) |
| CFT custom domains on `hmcts-ithc` | `fact`, `caseman-frontend` Approved. No `cath` yet (#3428 not applied) |
| Public zone `ithc.platform.hmcts.net` (Reform-CFT-Mgmt / reformmgmtrg) | Only `cath-web`, `_dnsauth.cath-web`, `afdverify.cath-web`, `sign-in.cath-web`. No `cath`, `afdverify.cath`, `_dnsauth.cath` |
| Private zone `ithc.platform.hmcts.net` (DTS-CFTPTL-INTSVC / core-infra-intsvc-rg) | Only CNAMEs `cath-web`, `afdverify.cath-web`, `sign-in.cath-web` to SDS Front Door. No `cath` / `cath-api` |
| `ithc.yml` for name clashes | No `cath` or `afdverify.cath` in `cname`, `A`, `txt` or `mx`. The only TXT records are the two `contact.justice` ones, so no `_dnsauth.*` is ever managed in this file |
| SDS ITHC Front Door `sdshmcts-ithc` (DTS-SHAREDSERVICES-ITHC / lz-ithc-rg) | Custom domain `cath-web` Approved; `cath-web-b2c-sign-in` **TimedOut** (its tfvars entry has `dns_zone_name = "demo.platform.hmcts.net"`, so its `_dnsauth` TXT went to the demo zone as `_dnsauth.sign-in.cath-web.ithc.platform.hmcts.net`, where it still is). Routes `cath-web`, `cath-webHttpsRedirect`, `cath-web-b2c-sign-in`, `cath-web-b2c-sign-inHttpsRedirect` Enabled |
| SDS cath-web origin health | `https://cath-web.ithc.platform.hmcts.net/` and `/health/liveness` return **502** from Front Door. On the SDS frontend gateway `aks-fe-00-ithc-agw`, both `cath-web` pools are **Unhealthy** (backend `10.143.15.250` returns 404). `sign-in.cath-web.ithc` fails TLS (no certificate, validation timed out) |
| Is cath deployed on SDS ITHC? | No. `hmcts/sds-flux-config` has `apps/cath` overlays only for `dev` and `stg`; `clusters/ithc` includes PIP but not cath. Only cluster in DTS-SHAREDSERVICES-ITHC is `ss-ithc-00-aks` |
| Anything in cath-service using `cath-web.ithc` or `sign-in.cath-web` | No. B2C uses `sign-in.pip-frontend.<env>.platform.hmcts.net` (`apps/web/helm/values.yaml:80`), which is a separate SDS Front Door domain (Approved) and a separate public CNAME (`ithc.yml:81`) |
| `components/` and `shuttering/` references to `cath-web` | None. `components/ithc/ithc-platform.tf` passes no `shutter_config`, and there is no `shuttering/ithc/` directory |
| Unregistered host on the ITHC Front Door | `curl --resolve cath.ithc.platform.hmcts.net:443:<AFD IP>` fails TLS (AFD serves `CN=*.azureedge.net`); with `-k` and on HTTP it returns **404**. This is what users would see if PR A applied before #3428 |

What I could not check: Azure DevOps run history (the sync pipeline and the azure-public-dns pipeline), and whether the B2C tenant `hmctspipnonprod` has `sign-in.cath-web.ithc` registered as a custom domain (owned by the PIP team).

### Private-zone copies come from the nightly sync, not by hand

The task brief says the private `cath-web` copies were hand-made. The evidence says they were made by `scripts/sync-to-private-dns-zone.sh` (ADO definition 961, nightly at 03:00, `sync-zones-pipeline.yml`), which copies every public CNAME missing from the private zone:

- All three private `cath-web` records have TTL 3600 and no trailing dot. That is what `az network private-dns record-set cname create` produces. `caseman-frontend` (added publicly on 2026-12-16 by #2611, not in azure-private-dns) has the same fingerprint. Terraform-managed records such as `fact` have TTL 300 and a trailing dot.
- The script never deletes (the delete code is commented out).

This changes two things:

1. **Order inside the clean-up.** If PlatOps delete the private `cath-web` copies while the public ones still exist, the sync recreates them at 03:00. So the public removal (C) must apply before the private deletion (D). That is the agreed order anyway.
2. **The sync can race #1118.** The script checks "exists in private zone" with `grep -q "$recordName"`, a substring match. Today the private `cath-web` and `afdverify.cath-web` names mask `cath` and `afdverify.cath`, so the sync will not copy PR A's records. Once the private `cath-web` copies are deleted, the next sync **will** create a private `cath` CNAME (and `afdverify.cath`) unless #1118 has already created `cath` through Terraform. #1118's apply would then fail with "already exists - needs to be imported". So **D must wait until #1118 has applied.**

The sync pipeline entry for ITHC also points at `environments/ithc.yml`, which does not exist (the file is `environments/ithc/ithc.yml`). The effect is that `syncPrivateDNS: false` flags are ignored for ITHC. It does not affect this work beyond the race above; worth mentioning to PlatOps when raising D.

### Order

```
#2209 → #2210 → cnp-flux-config#49973 → #2212 (first ITHC deploy)
   → azure-platform-terraform#3428 merged and applied (#1117)
      → PR A (this plan) merged and applied
      → #1118 merged and applied (any order relative to PR A)

SDS clean-up, independent of the above except D:
   B  sds-azure-platform PR (remove cath-web and cath-web-b2c-sign-in from environments/ithc/ithc.tfvars)
   → C  azure-public-dns PR (remove cath-web, afdverify.cath-web, sign-in.cath-web from environments/ithc/ithc.yml)
   → D  PlatOps delete the three private-zone copies (only after C applied AND #1118 applied)
```

**If PR A applied before #3428:** nothing breaks. `cath.ithc.platform.hmcts.net` would resolve to the ITHC Front Door, which has no custom domain for that host, so browsers get a certificate error (`*.azureedge.net`) and HTTP gets a Front Door 404. No other app is affected and #3428's later apply does not care that the CNAME exists (validation is by the `_dnsauth.cath` TXT that #3428 writes). It is harmless but shows a broken site under the real name and makes the post-apply checks meaningless. So: **raise PR A now, ask PlatOps to merge only after #3428's `ithc_global` stage has applied.**

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No database or API changes. No cath-service code changes. All edits are in other repos.

### 2.1 PR A: hmcts/azure-public-dns, add `cath` and `afdverify.cath`

**File:** `environments/ithc/ithc.yml` (zone `ithc.platform.hmcts.net`, loaded by `components/ithc/ithc-platform.tf` as module `public-dns`).

**Branch:** for example `feat/cath-ithc-public-dns` from master.

**Ordering convention:** the `cname:` list (from line 65) is not alphabetical. Entries are grouped by service under `# <Service>` comments, and new services are mostly appended at the end. There is already a `# Court and Tribunal Hearings` group at line 448. Put the new entries at the top of that group, directly after the comment (line 448) and before `- name: "cath-web"` (line 449). That keeps CaTH together and means PR C later deletes a contiguous block below them.

**Format:** copied from demo (`environments/demo/demo-platform-hmcts-net.yml:672-678`) and perftest (`environments/test/perftest.yml:373-379`): double-quoted names and targets, two-space list indent, field order `name`, `ttl`, `record`, `shutter: false` on the main record only, TTL 300 for `cath` and 3600 for `afdverify.cath`. aat (`environments/staging/aat.yml:460-465`) uses TTL 300 for both and has no `shutter` line; the decision is to match demo and perftest.

`shutter: false` is a no-op: the module reads shuttering only from a separate `shutter_config` file (`modules/azure-public-dns/cname_record.tf`), and ITHC passes none. It is kept so the three non-prod entries are identical. ITHC already has three entries with it (lines 120, 280, 284). Open azure-public-dns#2433 would strip these lines repo-wide; if it merges first, drop the line.

**Diff** (checked on a scratch copy: parses with `yaml`, 142 CNAMEs, no duplicate names, every entry has a `ttl`):

```diff
@@ -446,6 +446,13 @@
     ttl: 300
     record: "sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net"
   # Court and Tribunal Hearings
+  - name: "cath"
+    ttl: 300
+    record: "hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net"
+    shutter: false
+  - name: "afdverify.cath"
+    ttl: 3600
+    record: "afdverify.hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net"
   - name: "cath-web"
     ttl: 300
     record: "sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net"
```

**Not added:** `_dnsauth.cath`. azure-platform-terraform#3428 creates and owns that TXT. If it also appeared here, two Terraform states would own one record and the next `ithc_global` apply fails, as prod did in azure-platform-terraform#3292.

**PR body** should state: ITHC only; target is the CFT ITHC Front Door `hmcts-ithc`; depends on azure-platform-terraform#3428 being applied before merge; `_dnsauth.cath` deliberately omitted (owned by #3428); links #1083, #1117, #1118.

**CI on the PR** (from `azure-pipelines.yml`, precedent #2510, #2567, #2611):
- Azure DevOps pipeline `hmcts.azure-public-dns`: `Precheck`, then a `TerraformPlanApply` job for **all eight** stages (Sandbox, Demo, Dev, Ithc, Test, Staging, nle, Prod). There is no path filter, so every stage plans. On a PR they only plan; the master build after merge applies.
- No YAML schema, lint or duplicate-name check runs in CI. Duplicate names fail at plan time in the Ithc stage (`for_each` key collision). `.pre-commit-config.yaml` has only `terraform_fmt` / `terraform_docs`, run locally, not in a GitHub Action. The only GitHub workflow is the Backstage record creator (dispatch only).
- **Approval:** CODEOWNERS `* @hmcts/platform-operations`. `environments/ithc/` has no override, so a PlatOps approval is required. Previous CaTH DNS PRs were approved by a single PlatOps member.

**Expected Ithc plan:** `2 to add, 0 to change, 0 to destroy`:
- `module.public-dns.azurerm_dns_cname_record.this["cath"]` → `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net`, TTL 300
- `module.public-dns.azurerm_dns_cname_record.this["afdverify.cath"]` → `afdverify.hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net`, TTL 3600

Other stages: no changes from this PR. Any drift there is not ours and should be noted as such in the PR.

### 2.2 PR B: hmcts/sds-azure-platform, remove SDS Front Door entries

**File:** `environments/ithc/ithc.tfvars`. Remove two whole objects from `frontends`:
- `name = "cath-web"` (starts line 355, `custom_domain = "cath-web.ithc.platform.hmcts.net"`)
- `name = "cath-web-b2c-sign-in"` (starts line 459, `custom_domain = "sign-in.cath-web.ithc.platform.hmcts.net"`)

Do **not** touch `pip-frontend`, `pip-frontend-b2c-sign-in` or `pip-frontend-b2c-staff` (lines 96, 248, 304). CaTH's live B2C sign-in uses `sign-in.pip-frontend.ithc.platform.hmcts.net`.

The same `frontends` variable feeds two components, so the plan should show destroys in two stages only:
- `ithc_frontdoor` (`sdshmcts-ithc`): custom domains, routes (4), origin groups and origins, security policies and WAF policies for both entries; TXT `_dnsauth.cath-web` in the ithc zone; and the stray TXT `_dnsauth.sign-in.cath-web.ithc.platform.hmcts.net` in the **demo** zone (from the wrong `dns_zone_name`).
- `ithc_appgateway` (`aks-fe-00-ithc-agw`): the `cath-web` and `cath-web-b2c-sign-in` listeners, pools, probes and rules.

Approval: CODEOWNERS `* @hmcts/platform-operations`. #1327 also asks for a PIP team review because the profile, firewall origin and B2C tenant are shared with PIP.

### 2.3 PR C: hmcts/azure-public-dns, remove public `cath-web`

**File:** `environments/ithc/ithc.yml`. After PR A, delete the nine lines for `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` that follow `afdverify.cath`. Keep the `# Court and Tribunal Hearings` comment and PR A's entries.

```diff
   - name: "afdverify.cath"
     ttl: 3600
     record: "afdverify.hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net"
-  - name: "cath-web"
-    ttl: 300
-    record: "sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net"
-  - name: "afdverify.cath-web"
-    ttl: 300
-    record: "afdverify.sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net"
-  - name: "sign-in.cath-web"
-    ttl: 300
-    record: "sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net"
   - name: "afdverify.finrem-citizen-ui"
```

`_dnsauth.cath-web` is not in this file (PR B removes it). Expected Ithc plan: `0 to add, 0 to change, 3 to destroy`. If PR A has not merged yet when C is raised, C is the same nine-line deletion directly under the comment.

### 2.4 Step D: PlatOps delete the private-zone copies

Ask PlatOps (DTSPO ticket or Slack, linking #1083) to delete CNAMEs `cath-web`, `afdverify.cath-web`, `sign-in.cath-web` from private zone `ithc.platform.hmcts.net` (DTS-CFTPTL-INTSVC / core-infra-intsvc-rg). Preconditions: C applied (else the nightly sync recreates them) and #1118 applied (else the sync creates a private `cath` that breaks #1118's apply, see section 1). They are not in hmcts/azure-private-dns, so no PR there.

## 3. Error Handling & Edge Cases

1. **Wrong Front Door endpoint.** Copying the aat (`hmcts-aat-dbdveha6dnc7ejdt`), demo (`hmcts-demo-hpfvc6a4frdsdtbc`) or SDS (`sdshmcts-ithc-hjd8acedcyeygkgk`) host sends ITHC users to a profile with no `cath.ithc` domain: TLS error and 404, and #3428's custom domain never sees traffic. The plan applies cleanly, so only review catches it. Check: the diff and the Ithc plan contain `h2aabtenhae2aqda` on both lines and nothing else (T-PR-2).
2. **`afdverify.cath` pointing at the bare endpoint.** It must be `afdverify.` + the endpoint, as in every other `afdverify.*` entry. Front Door Premium does not need it for validation (it uses `_dnsauth`), so a mistake here would not break anything, but keep it consistent with demo/perftest.
3. **`_dnsauth.cath` added by mistake.** Two owners of one TXT record. Whichever apply runs second fails ("already exists - needs to be imported"), or one overwrites the other's validation token and the custom domain drops out of Approved. Prod hit this in azure-platform-terraform#3292. Check: PR A diff has no `txt:` changes (T-PR-1).
4. **PR A applied before #3428.** Harmless but visible: TLS error / Front Door 404 on `cath.ithc` until #3428 applies. No effect on other apps or on #3428's apply. Avoided by holding the merge (T-PRE-2).
5. **Duplicate or conflicting records.** A duplicate `name` in `cname` fails the Ithc plan (`for_each` duplicate key) and blocks the whole pipeline run for every env. Names are lower-cased by the module, so `Cath` would also collide. Checked: no existing `cath` / `afdverify.cath` (T-PRE-1).
6. **CNAME on a name that has other records.** DNS forbids a CNAME next to any other record type at the same name. There is no A, TXT or MX `cath` or `afdverify.cath` in the public zone. `_dnsauth.cath` is a different name, so it does not clash. The private zone is separate; the pipeline's A records are `cath-cath-service-ithc-*`, never `cath`.
7. **Private-zone sync.** See section 1. While the private `cath-web` copies exist, the sync will not copy `cath`. After D, it would, so D waits for #1118.
8. **Removing public `cath-web` before the SDS Front Door entries.** Nothing breaks immediately, but the SDS Front Door is left with a custom domain whose CNAME is gone; managed-certificate renewal for `cath-web.ithc` then fails and the domain shows an error state, as is now the case on demo. `_dnsauth.cath-web` stays until PR B runs. Keep the order B, C, D.
9. **Removing the private copies before the public ones.** The nightly sync recreates them at 03:00. Keep the order C before D.
10. **PR B touching PIP.** The profile, Palo Alto origin and B2C tenant are shared. Removing a `pip-frontend*` entry would break PIP and CaTH sign-in. Check: PR B's plan has destroys keyed only `cath-web` and `cath-web-b2c-sign-in` (T-SDS-1).
11. **B2C sign-in unaffected.** CaTH on CNP uses `B2C_CUSTOM_DOMAIN: sign-in.pip-frontend.<env>.platform.hmcts.net`. None of PR A, B, C or D touches `sign-in.pip-frontend`. `sign-in.cath-web.ithc` has never had a certificate (validation TimedOut), so nobody can be using it. Whether the PIP B2C tenant still lists `sign-in.cath-web.ithc` as a custom domain is PIP's call; leaving it there is harmless.
12. **`cath-web.ithc` as the CNP internal ingress host.** The CNP Flux release uses `ingressHost: cath-web.ithc.platform.hmcts.net` (`apps/web/helm/values.yaml:18`). While the private zone has `cath-web` as a CNAME to SDS Front Door, that name resolves internally to SDS (502), not to CNP Traefik. Nothing in cath-service calls it, and smoke tests use the release-scoped hosts, so this is cosmetic. D frees the name.
13. **Unrelated drift in other stages.** All eight stages plan on every PR. Drift from other teams' manual changes may show; call it out as not ours rather than blocking.

## 4. Acceptance Criteria Mapping

| AC | How it is met | Depends on |
|---|---|---|
| #1067 closed and ITHC infrastructure applied in DCD-CNP-QA | Not this work. Gate on merging PR A (via #3428's own gate) | cath-service#2209, #2210 (#1067) |
| ITHC deployed at least once (#1069, #1082) | Not this work. Gate on merging #3428, and therefore PR A | cnp-flux-config#49973 (#1069), cath-service#2212 (#1082) |
| Release-scoped A records for `cath-web.ithc` and `cath-api.ithc` registered by the pipeline and resolve inside the cluster network | Wording is out of date. Since #996 the pipeline registers `cath-cath-service-ithc-web`, `-api`, `-postgres` (A → Traefik `10.11.223.250` on `cft-ithc-01`). Bare `cath-api` is #1118's CNAME; `cath-web` is currently the SDS CNAME and is removed in D. The ticket says ITHC's cluster is in DCD-CNP-QA; it is in DCD-CFTAPPS-ITHC (DCD-CNP-QA is the infra subscription). Verified by the first #2212 run (T-POST-6) | #2212 (#1082) |
| Front Door endpoint for ITHC identified and confirmed, not the aat value | Done: `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net` from `az afd endpoint list` on `hmcts-ithc` (DCD-CFTAPPS-ITHC) and 70 existing ITHC CNAMEs (`fact`, `caseman-frontend`). Different from aat, demo and SDS | None |
| Front Door origin/routing for ITHC confirmed to exist, or raised with the platform team | Raised as #1117 / azure-platform-terraform#3428 (open, review required). Confirmed after apply by T-POST-3 | #1117 apply (PlatOps) |
| PR raised in `hmcts/azure-public-dns` adding `cath` and `afdverify.cath` to `environments/ithc/ithc.yml` | PR A, section 2.1 | Raise now; merge after #3428 applies |
| `https://cath.ithc.platform.hmcts.net` resolves and serves cath-web | PR A applied + #3428 applied + cath-web running on `cft-ithc-01`. T-POST-1, T-POST-2, T-POST-4 | #1117, #1082, #1069, #1067 |
| (Added by decision) Old SDS `cath-web` records removed | B, C, D in sections 2.2 to 2.4. T-SDS-1 to T-SDS-4 | PlatOps, PIP review, #1118 for D |

## 5. Test Scenarios

| ID | Scenario | How | Expected | Task |
|---|---|---|---|---|
| T-PRE-1 | No existing names to clash with | `az network dns record-set list -g reformmgmtrg -z ithc.platform.hmcts.net --subscription Reform-CFT-Mgmt --query "[?contains(name,'cath')].name" -o tsv` | Only the four `cath-web` names (checked 2026-12-29) | 1.2 |
| T-PRE-2 | #3428 applied | `az afd custom-domain show --profile-name hmcts-ithc -g lz-ithc-rg --custom-domain-name cath --subscription DCD-CFTAPPS-ITHC --query "{v:domainValidationState,p:provisioningState}"` and `az network dns record-set txt show -g reformmgmtrg -z ithc.platform.hmcts.net -n _dnsauth.cath --subscription Reform-CFT-Mgmt` | Custom domain exists (Pending or Approved); TXT exists | 3.3 |
| T-PR-1 | Diff contains only the two additions | `git diff master --stat` and `git diff master` | 1 file, `+7 -0`, inside `cname:` under `# Court and Tribunal Hearings`; no `txt:` change | 2.4 |
| T-PR-2 | Ithc plan shows only the 2 additions | ADO `hmcts.azure-public-dns (Ithc TerraformPlanApply)` log | `2 to add, 0 to change, 0 to destroy`: `this["cath"]` and `this["afdverify.cath"]`, both with `h2aabtenhae2aqda` | 3.1 |
| T-PR-3 | Other stages unaffected | Other seven stage logs | No changes, or only drift that is not ours | 3.2 |
| T-POST-1 | Public CNAME live | `dig +short CNAME cath.ithc.platform.hmcts.net @8.8.8.8` and `dig +short CNAME afdverify.cath.ithc.platform.hmcts.net @8.8.8.8` | `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.` and `afdverify.hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.` | 4.1 |
| T-POST-2 | Site served through Front Door | `curl -sI https://cath.ithc.platform.hmcts.net/` and `curl -s -o /dev/null -w '%{http_code}' https://cath.ithc.platform.hmcts.net/health/liveness` and `curl -sI http://cath.ithc.platform.hmcts.net/` | `200` (or a 302 to the start page), `200`, and `301`/`307` to https; responses carry `x-azure-ref`; valid certificate for `cath.ithc.platform.hmcts.net` | 4.2 |
| T-POST-3 | Front Door custom domain Approved | `az afd custom-domain show ...` as T-PRE-2, plus `az afd route list --profile-name hmcts-ithc -g lz-ithc-rg --endpoint-name hmcts-ithc --subscription DCD-CFTAPPS-ITHC --query "[?starts_with(name,'cath')].{n:name,s:enabledState}" -o table` | `Approved`, `Succeeded`; routes `cath` and `cathHttpsRedirect` Enabled | 4.3 |
| T-POST-4 | OIDC host correct | Open `https://cath.ithc.platform.hmcts.net/sign-in` and start a sign-in | Redirect goes to `sign-in.pip-frontend.ithc.platform.hmcts.net` (B2C) with a `redirect_uri` on `cath.ithc.platform.hmcts.net`. IdP-side registration is out of scope (#551, #553, #554), so the IdP may reject it | 4.4 |
| T-POST-5 | Sync did not copy `cath` to the private zone | `az network private-dns record-set list -g core-infra-intsvc-rg -z ithc.platform.hmcts.net --subscription DTS-CFTPTL-INTSVC --query "[?contains(name,'cath')].{n:name,c:cnameRecord.cname,ttl:ttl}" -o table` after the next 03:00 run | No `cath` unless #1118 created it (TTL 300, trailing dot) | 4.5 |
| T-POST-6 | Pipeline A records (from #2212, not this PR) | Same query as T-POST-5 with `type` | `cath-cath-service-ithc-{web,api,postgres}` A → `10.11.223.250`; no bare `cath`/`cath-api` A records | 4.6 |
| T-SDS-0 | Nothing serves SDS cath-web (pre-check) | `curl -s -o /dev/null -w '%{http_code}' https://cath-web.ithc.platform.hmcts.net/`; `az afd custom-domain list --profile-name sdshmcts-ithc -g lz-ithc-rg --subscription DTS-SHAREDSERVICES-ITHC -o table` | 502; `cath-web` Approved, `cath-web-b2c-sign-in` TimedOut (as on 2026-12-29) | 5.1 |
| T-SDS-1 | PR B plan scope | sds-azure-platform `ithc_frontdoor` and `ithc_appgateway` plans | Destroys keyed only `cath-web` / `cath-web-b2c-sign-in`, plus TXT `_dnsauth.cath-web` (ithc zone) and `_dnsauth.sign-in.cath-web.ithc.platform.hmcts.net` (demo zone). No `pip-frontend*` changes | 5.3 |
| T-SDS-2 | SDS Front Door clean | `az afd custom-domain list` and `az afd route list --endpoint-name sdshmcts-ithc ...` on `sdshmcts-ithc` | No `cath*` items; `pip-frontend*` still Approved | 5.4 |
| T-SDS-3 | PR C plan and result | ADO Ithc plan; then `dig +short CNAME cath-web.ithc.platform.hmcts.net @8.8.8.8` | `3 to destroy`; then empty answer | 5.6, 5.7 |
| T-SDS-4 | Private copies gone and stay gone | T-POST-5 query, run after D and again the next day | No `cath-web*` names; `cath` present only from #1118; sync-created `afdverify.cath` (TTL 3600) expected and left in place | 5.9 |
| T-SDS-5 | CaTH B2C sign-in still works | Repeat T-POST-4 after B, C and D | Same redirect to `sign-in.pip-frontend.ithc`; page loads | 5.10 |

## 6. Decisions (answered 2026-12-29)

1. **#1327 overlap:** remove the SDS `cath-web` ithc records here (steps B, C and D). #1327 no longer needs to cover ithc.
2. **Merging PR A:** hold it until hmcts/azure-platform-terraform#3428 has applied (T-PRE-2).
3. **PIP reviewer for PR B:** the developer will arrange it.
4. **B2C tenant:** keep `sign-in.cath-web.ithc.platform.hmcts.net` in the `hmctspipnonprod` tenant. No change.

## 7. CLARIFICATIONS NEEDED

None.
