# #1118: ITHC: add `cath` and `cath-api` private DNS records in azure-private-dns. Technical plan

## 1. Technical Approach

This is DNS configuration only. There are no cath-service code, page, Welsh, database, API or E2E changes. The only change is one YAML file in **hmcts/azure-private-dns**.

Two CNAMEs go into the Terraform-managed private zone `ithc.platform.hmcts.net`:

| Name | Target | Why |
|---|---|---|
| `cath` | `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.` (CFT ITHC Front Door) | VPN users and in-VNet callers reach cath-web through Front Door, as `fact` and the other ITHC CFT apps do |
| `cath-api` | `cath-api-ithc.service.core-compute-ithc.internal.` (backend app gateway) | Same pattern as `fact-data-api` and `snl-backend`. It does not depend on the Traefik IP |

This matches the aat, demo and perftest precedents (hmcts/azure-private-dns#1085 and #1090) exactly.

### Where this ticket fits

| Piece | Repo | Ticket / PR | State (2026-12-29) |
|---|---|---|---|
| ITHC infra | cath-service | #1067 / #2209, #2210 | OPEN (#2210 draft) |
| Flux release on `cft-ithc-01` | cnp-flux-config | #1069 / #49973 | OPEN, draft |
| Pipeline deploy to ITHC | cath-service | #1082 / #2212 | OPEN |
| Front Door `cath` frontend and backend gateway `cath-api` | azure-platform-terraform | #1117 / #3428 | OPEN, REVIEW_REQUIRED, all checks green |
| Public `cath` and `afdverify.cath`, and removal of public `cath-web*` | azure-public-dns | #1083 / #2621 | OPEN, draft |
| Removal of the SDS Front Door `cath-web*` | sds-azure-platform | #1083 / #1219 | OPEN, draft |
| PlatOps delete of the private `cath-web*` copies (step D) | none (manual) | #1083 | Waits for #2621 **and this ticket** |
| **Private `cath` and `cath-api`** | **azure-private-dns** | **#1118 (this plan)** | Not raised |

### What I verified (2026-12-29, read-only)

| Check | Result |
|---|---|
| azure-private-dns clone `/tmp/apd-priv-1118` | At `fe8848d` (2026-12-17), equal to `origin/master` (`git ls-remote`) |
| Target file | `environments/ithc/ithc-platform-hmcts-net.yml` exists (311 lines). It is loaded by `components/ithc/ithc-platform.tf` as `module "ithc-platform"`. Top-level keys in order: `name`, `vnet_links`, `A` (line 28), `cname` (line 113). `cname` is the last key and runs to the end of the file (line 311, `amp-marketplace-web`, trailing newline). The `cname` list has 66 entries |
| Ordering convention | Append. The last entries (`pt`, `civil-citizen-ui`, `finrem-citizen-ui`, `snl-backend`, `snl-ui`, `amp-marketplace-web`) were each appended at the end of `cname` by different PRs. No grouping comments are used in this file |
| Record format in this repo | ITHC `fact` (198-200) and `fact-data-api` (210-212), aat `cath` / `cath-api` (`environments/staging/aat-platform-hmcts-net.yml:486-491`) and perftest `cath` / `cath-api` (`environments/test/perftest-platform-hmcts-net.yml:268-273`) are all unquoted, in field order `name`, `record`, `ttl`, with a trailing dot on the target and TTL 300. Demo `cath` uses order `name`, `ttl`, `record`. The ticket's YAML matches aat/perftest and the ITHC file's own style |
| Module | `modules/azure-private-dns/cname_record.tf`: `for_each` keyed on `record.name`, `lower()` on name and record. A duplicate name fails the plan. There is no import or adopt logic. A record that already exists in Azure fails apply with "already exists - to be managed via Terraform this resource needs to be imported" |
| Import precedent | `components/staging/imports.tf` and `components/demo/imports.tf` use Terraform `import {}` blocks for records made by hand (`amp-marketplace-web`). `components/ithc/` has no `imports.tf` yet |
| Pipeline | ADO `azure-pipelines.yml`: `Precheck`, then a `TerraformPlanApply` job for `demo`, `dev`, `ithc`, `test`, `privatelink`, `prod`, `sandbox` and `staging` (all plan on every PR, no path filter). `tfcmt` posts each stage's plan as a PR comment (seen on #1085 and #1090). Apply runs on the master build after merge |
| Approval | CODEOWNERS is `* @hmcts/platform-operations`. Precedents #1085, #1090 and #1126 were approved by PlatOps members. Precedent branch names: `add-cath-front-door-cname`, `cath-aat-and-cath-api-private-dns`, `feat/cath-prod-private-dns` |
| Open PRs touching the ITHC file | Only #585 (stale since 2023-06). No conflict expected |
| Live private zone `ithc.platform.hmcts.net` (DTS-CFTPTL-INTSVC / core-infra-intsvc-rg), names containing `cath` | Only CNAMEs `cath-web`, `afdverify.cath-web`, `sign-in.cath-web` to the SDS Front Door (TTL 3600, no trailing dot, so made by the nightly sync). **No `cath`, `cath-api`, `afdverify.cath` or `cath-cath-service-ithc-*` records, and no A records with `cath` in the name** |
| ITHC CFT Front Door endpoint | `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net`. ITHC `fact` uses it in this file (line 199), and `dig @10.11.75.4 fact...` is consistent |
| What creates `cath-api-ithc.service.core-compute-ithc.internal` | **azure-platform-terraform**, not azure-private-dns. The `cftapps_private_dns` component (stage `ithc_private_dns`, `azure_pipeline.yaml:190-197`) builds one A record per `app_configuration` entry in `environments/ithc/backend_lb_config.yaml`, named `${product}-${component}-ithc` and pointing at that gateway's `private_ip_address`, in private zone `service.core-compute-ithc.internal` (core-infra-intsvc-rg). #3428 adds `product: cath, component: api, ssl_enabled: true` under the **second** gateway (`private_ip_address: 10.11.225.115`, line 297). So #3428 will create A `cath-api-ithc` → `10.11.225.115`, alongside the existing `snl-backend-ithc` (10.11.225.115) |
| `cath-api-ithc` today | Absent from `service.core-compute-ithc.internal` and does not resolve on VPN. `fact-data-api-ithc` (10.11.225.111) and `snl-backend-ithc` (10.11.225.115) exist |
| Backend gateway pool | `azure-platform-terraform` `environments/ithc/ithc.tfvars:31` `cft_apps_cluster_ips = ["10.11.223.250"]`, the Traefik ILB on `cft-ithc-01` (private A `traefik-cft-01` = 10.11.223.250). If Traefik's IP changes, PlatOps update this one list and `cath-api` keeps working |
| Pipeline "Register DNS" (`.github/workflows/job.helm-deploy.yml:305-362` on master) | Registers A records only for the ingress hosts of the CI release (and its `-ui-baseline` release), against the Traefik IP. It skips any name that is already a CNAME (335-339). The CI release's hosts are `cath-${release}-{web,api,postgres}` (`helm/cath-service/values.template.yaml:41,66,87`), and `additionalIngressHosts: []` (line 47) stops it claiming `cath`. On perftest this gives `cath-cath-service-perftest-{web,api,postgres}` A → 10.48.79.250, next to Terraform's `cath` / `cath-api` CNAMEs. So on ITHC it will create `cath-cath-service-ithc-{web,api,postgres}` → 10.11.223.250, never bare `cath` or `cath-api`. #2212 (cluster-suffix `"01"`) does not change this step |
| Flux releases | `cath-web` (`apps/web/helm/values.yaml:18-20`) has `ingressHost: cath-web.ithc...` plus `additionalIngressHosts: [cath.ithc...]`. `cath-api` (`apps/api/helm/values.yaml:5`) has `ingressHost: cath-api.ithc...`. Flux creates no DNS. cnp-flux-config#49973 overrides only `ENABLE_TEST_SUPPORT` |
| Who calls `cath-api.ithc` | The Flux cath-web pods: `CATH_API_URL: https://cath-api.ithc.platform.hmcts.net` (`apps/web/helm/values.yaml:69`). So the `cath-api` CNAME matters inside the cluster too, not only on VPN. The CI release uses its own API host (values template line 55) |
| Nightly sync (hmcts/azure-public-dns `d10f7d9`) | `scripts/sync-to-private-dns-zone.sh:38` lists private CNAME names only. Line 81 skips a public record if `grep -q "$recordName"` matches any of them (substring match). `sync-zones-pipeline.yml:19` cron `0 3 * * *`. ITHC entry at line 82 points at `environments/ithc.yml` (wrong path, harmless today) |
| B2C domain for ITHC | `apps/web/helm/values.yaml:80` maps only aat→staging and perftest→test, so ITHC uses `sign-in.pip-frontend.ithc.platform.hmcts.net`. That is in the **same** zone, `ithc.platform.hmcts.net`, not `test.platform.hmcts.net` |
| Can `cft-ithc-vnet` resolve it? | Yes. The private zone has `sign-in.pip-frontend` → `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.` (TTL 300, Terraform-managed, `ithc-platform-hmcts-net.yml:135-137`). The zone has a live VNet link `cftithc` → `cft-ithc-vnet` (state Completed). `cft-ithc-vnet` uses Azure-provided DNS (no custom DNS servers), so linked private zones apply. That link is not in the YAML `vnet_links`, so it is managed outside this file. It already exists |
| Does the private B2C CNAME work, given it points at the CFT Front Door while the domain is on the SDS Front Door? | Yes. `sign-in.pip-frontend.ithc` is Approved on `sdshmcts-ithc` and not on `hmcts-ithc`, and its public CNAME goes to SDS. But Front Door routes on Host/SNI across anycast IPs. `curl --resolve` to the OIDC discovery document on the CFT endpoint IP (150.171.109.215) and on the SDS endpoint IP (150.171.109.214) both returned **200** with a valid certificate |
| Perftest's B2C failure | It is not reproducible for ITHC. `test.platform.hmcts.net` now has a `cft-perftest-vnet` link (it has been fixed), and ITHC's B2C name lives in a zone that `cft-ithc-vnet` is already linked to |
| VPN resolver | `scutil --dns` sends `platform.hmcts.net` and `internal` to `10.11.75.4`. Plain `dig` without `@10.11.75.4` uses the public resolver on macOS and gives misleading results. Use `dig @10.11.75.4` in every check |

What I could not check: Azure DevOps run history. That covers the claim that #1085's apply hit `409 Conflict` (its GitHub plan comments show clean `1 to add` plans, so any failure was at apply in ADO) and the exact sync logs.

### Where the ticket is out of date

1. **"Conflicting records ... The pipeline's Register DNS step created them [bare `cath` / `cath-api` A records]".** This no longer applies. On master, Register DNS creates only `cath-cath-service-<env>-{web,api,postgres}` and skips existing CNAMEs. No ITHC deploy has run yet, and the live zone has no `cath` or `cath-api` record of any type. The real "already exists" risk for this PR is the nightly public→private **sync**, which can create a private `cath` CNAME (section 3.2).
2. **"Without it, VPN users skip Front Door and get a 404 from traefik".** That was true on demo and perftest, where a pipeline A record sent `cath` to Traefik. On ITHC there is no such record. Without this PR, `cath.ithc` and `cath-api.ithc` return **NXDOMAIN** on VPN and inside `cft-ithc-vnet`, because the private zone is authoritative. The exception is after PlatOps step D: the sync would then copy the public `cath` in.
3. **B2C: "cft-perftest-vnet wasn't linked to test.platform.hmcts.net".** For ITHC the B2C name is in `ithc.platform.hmcts.net`, `cft-ithc-vnet` is linked, and the record resolves and serves (section 1 table). This needs a post-apply check only, not a change.
4. **"Do not start before 2026-12-21".** That date has passed. The real gate is still #1067 (#2209 open) and #1117 (#3428 open), because the `cath-api` target only exists after #3428's `ithc_private_dns` stage applies.
5. **AC 1 implies #1117 makes `cath-api-ithc...` resolve.** That is correct, but the mechanism is worth stating: the `cftapps_private_dns` component in azure-platform-terraform creates an A record → 10.11.225.115 in `service.core-compute-ithc.internal`. It is not something in azure-private-dns.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No database, API or cath-service code changes. One file in hmcts/azure-private-dns.

### 2.1 Branch

From up-to-date `master` of hmcts/azure-private-dns: `cath-ithc-private-dns`. This follows the precedent `cath-aat-and-cath-api-private-dns`.

### 2.2 Change

**File:** `environments/ithc/ithc-platform-hmcts-net.yml`

**Where:** append to the end of the `cname:` list, after line 311 (the `ttl: 300` of `amp-marketplace-web`). The new entries become lines 312-317. `cname` is the last key in the file, so this is also the end of the file. Keep the trailing newline.

```diff
@@ -309,3 +309,9 @@
   - name: amp-marketplace-web
     record: hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.
     ttl: 300
+  - name: cath
+    record: hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.
+    ttl: 300
+  - name: cath-api
+    record: cath-api-ithc.service.core-compute-ithc.internal.
+    ttl: 300
```

Format notes:

- Two-space list indent, unquoted, field order `name`, `record`, `ttl`, trailing dots, TTL 300. This matches aat and perftest `cath` / `cath-api` and ITHC `fact` / `fact-data-api`.
- Do **not** add `afdverify.cath`. No other environment manages it here. On perftest it was created by the sync (TTL 3600, no trailing dot), and ITHC will be the same after step D. Adding it here would race the sync in the same way as `cath` (section 3.2).
- Do not add `cath-web`. That name is the sync-made SDS copy, and step D removes it.
- No `imports.tf` unless pre-check T-PRE-1 finds an existing `cath` or `cath-api` (section 3.1).

**Commit message:**

```
feat(cath): add cath and cath-api to the ithc private platform.hmcts.net zone

cath -> ITHC CFT Front Door (hmcts-ithc-h2aabtenhae2aqda), cath-api -> the
backend app gateway record cath-api-ithc.service.core-compute-ithc.internal
created by hmcts/azure-platform-terraform#3428. Same as aat, demo and perftest.

Refs hmcts/cath-service#1118
```

### 2.3 PR body (points to include)

- What: two CNAMEs in the ITHC private `platform.hmcts.net` zone for CaTH. These are the same as aat, demo and perftest (#1085, #1090) and prod (#1126).
- `cath` → `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.`, the CFT ITHC Front Door, which `fact` and the other ITHC CFT apps use. Not the aat, demo or SDS endpoint.
- `cath-api` → `cath-api-ithc.service.core-compute-ithc.internal.`, the A record that hmcts/azure-platform-terraform#3428 creates in its `ithc_private_dns` stage (→ 10.11.225.115, the second ITHC backend gateway).
- **Merge gate:** do not merge until azure-platform-terraform#3428 has applied (`cath-api-ithc` resolves, and the `cath` Front Door custom domain exists).
- **Merge before** PlatOps delete the private `cath-web*` copies (cath-service#1083, step D). Otherwise the nightly sync creates a private `cath` and this apply fails with "already exists".
- Expected plan: `ithc` stage `Plan: 2 to add, 0 to change, 0 to destroy`, and no changes from this PR in other stages.
- The live zone was checked on 2026-12-29: no existing `cath` / `cath-api`.
- `afdverify.cath` is deliberately not managed here (consistent with other environments).
- Links: hmcts/cath-service#1118, #1117, #1083; hmcts/azure-platform-terraform#3428; hmcts/azure-public-dns#2621.

### 2.4 Expected plan (ithc stage)

```
+ module.ithc-platform.azurerm_private_dns_cname_record.this["cath"]
    name   = "cath"
    record = "hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net."
    ttl    = 300
    zone_name = "ithc.platform.hmcts.net"
+ module.ithc-platform.azurerm_private_dns_cname_record.this["cath-api"]
    name   = "cath-api"
    record = "cath-api-ithc.service.core-compute-ithc.internal."
    ttl    = 300
Plan: 2 to add, 0 to change, 0 to destroy.
```

Other seven stages: `No changes` (as on #1085), or drift that is not ours and is noted as such.

### 2.5 Required order

```
#2209/#2210 (#1067) → cnp-flux-config#49973 (#1069) → #2212 (#1082, first deploy on cft-ithc-01)
  → azure-platform-terraform#3428 applied (#1117): Front Door `cath` + A cath-api-ithc
     → THIS PR merged and applied (#1118)      ┐ any order between these two
     → azure-public-dns#2621 applied (#1083)    ┘ (needs sds-azure-platform#1219 first)
        → PlatOps step D: delete private cath-web, afdverify.cath-web, sign-in.cath-web
          (only after #2621 AND #1118 have applied)
```

This PR does not technically need #2212 or Flux to apply. The plan applies with any target. But the post-apply checks (T-POST-3 to T-POST-5) need cath-web and cath-api running on `cft-ithc-01`.

## 3. Error Handling & Edge Cases

### 3.1 `409 Conflict` / "already exists - needs to be imported"

- **Cause:** a `cath` or `cath-api` record set already exists in the live zone and is not in Terraform state. DNS also forbids a CNAME next to any other record type at the same name. So an A `cath` (the demo/perftest history) blocks the CNAME as well.
- **Today:** none exists (T-PRE-1). The pipeline cannot create one (section 1). The only plausible source is the sync (3.2).
- **Detection:** the plan does not catch it, because the plan only reads state. It fails at **apply** on the master build. Re-run T-PRE-1 on the day of merge.
- **Recovery, by type:**
  - Existing **CNAME** with the same target (for example sync-made, TTL 3600): add `components/ithc/imports.tf` with an `import {}` block in the `components/staging/imports.tf` style:
    ```hcl
    import {
      to = module.ithc-platform.azurerm_private_dns_cname_record.this["cath"]
      id = "/subscriptions/1baf5470-1c3e-40d3-a6f7-74bfbce4b348/resourceGroups/core-infra-intsvc-rg/providers/Microsoft.Network/privateDnsZones/ithc.platform.hmcts.net/CNAME/cath"
    }
    ```
    The plan then shows `1 to import, 1 to change` (TTL 3600→300, trailing dot) for `cath`. Get the subscription ID from `az network private-dns zone show ... --query id` rather than trusting this snippet.
  - Existing **A** record at `cath` or `cath-api`: import is not possible (wrong type). Ask PlatOps to delete it (DTSPO request), then re-run the pipeline.

### 3.2 Sync race and merge ordering against #2621 and PlatOps step D

- The sync copies any public CNAME whose name is not a **substring** of an existing private CNAME name (`sync-to-private-dns-zone.sh:81`).
- **While the private `cath-web` copies exist**, `cath` and `afdverify.cath` are masked (both are substrings of `cath-web` / `afdverify.cath-web`). So #2621 can apply before or after this PR without the sync creating a private `cath`.
- **After step D**, nothing masks them. If this PR has not applied by the next 03:00 run, the sync creates private `cath` → `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net` (TTL 3600), and this PR's apply fails as in 3.1. That is why **step D must wait for this PR**. It is already written into `docs/tickets/1083/platops-request.md` ("Preconditions" 2), and the PR body repeats it.
- **After this PR applies**, the private `cath` exists, so the sync skips `cath`. It will still copy `afdverify.cath` after step D (not masked by `cath` or `cath-api`). That is expected, harmless, and the same as perftest. Leave it.
- `cath-api` is never in the public zone, so the sync never touches it.
- The sync never deletes, so it will not remove this PR's records.

### 3.3 Front Door / backend gateway not yet applied (#3428)

- Azure does not validate CNAME targets, so this PR applies cleanly even if #3428 has not.
- If merged early:
  - `cath-api.ithc` → CNAME to an NXDOMAIN target, so it fails to resolve. That is the same as today, but the web pods' `CATH_API_URL` calls stay broken until #3428 applies.
  - `cath.ithc` → Front Door with no `cath.ithc` custom domain on any profile: TLS error (`*.azureedge.net`) and HTTP 404 on VPN. Today it is NXDOMAIN.
- Neither affects other apps, and #3428's later apply does not care that the CNAMEs exist. Front Door validation uses the public `_dnsauth.cath` TXT, and the A record lives in a different zone.
- Still hold the merge until T-PRE-2 passes, so that post-apply checks are meaningful and nobody sees a broken `cath.ithc`.

### 3.4 Traefik IP

- Neither record references Traefik. `cath-api` goes via the backend gateway, whose pool is `cft_apps_cluster_ips = ["10.11.223.250"]` in azure-platform-terraform. If `cft-ithc-01` is rebuilt or replaced by `00`, PlatOps change that list. These CNAMEs do not change. This is the aat lesson the ticket mentions.
- The pipeline's `cath-cath-service-ithc-*` A records do point at Traefik, but the pipeline refreshes them on each deploy (update branch, `job.helm-deploy.yml:352-357`).
- Note: the private zone still has `traefik-cft-00` → 10.11.207.250, although `cft-ithc-00` does not exist. Nothing here uses it.

### 3.5 Wrong target or typo

- Copying the aat (`hmcts-aat-dbdveha6dnc7ejdt`), demo, perftest or SDS endpoint, or `cath-api-aat...`, applies cleanly. Only review catches it. T-PR-1 and T-PR-2 check for `h2aabtenhae2aqda` and `cath-api-ithc.service.core-compute-ithc.internal.`.
- A missing trailing dot on `cath-api` would make Azure treat the target as relative. Copy the dot as in `fact-data-api`.
- A duplicate `name` fails every stage's plan (`for_each` key collision). The YAML is checked for duplicates before pushing (T-PR-1).

### 3.6 B2C token exchange

- This PR does not touch `sign-in.pip-frontend`. It already resolves from `cft-ithc-vnet` and serves via Front Door host routing (section 1).
- An `auth_failed` on ITHC after this PR would more likely come from:
  - the B2C app registration missing the `https://cath.ithc.platform.hmcts.net/...` redirect URI (PIP B2C tenant, outside this repo), or
  - the `b2c-ithc-client-*` Key Vault secrets (#1067).
- T-POST-5 checks DNS from inside the cluster first, so a DNS cause can be ruled in or out quickly.

### 3.7 Unrelated drift

All eight stages plan on every PR. Drift from other teams' changes may appear. Call it out in the PR as not ours rather than blocking.

## 4. Acceptance Criteria Mapping

| AC (verbatim) | How it is satisfied | How it is verified | Depends on |
|---|---|---|---|
| #1117 applied, and `cath-api-ithc.service.core-compute-ithc.internal` resolves | Not this PR. azure-platform-terraform#3428's `ithc_private_dns` stage creates A `cath-api-ithc` → 10.11.225.115 from `backend_lb_config.yaml` | T-PRE-2 | #3428 review and apply (PlatOps) |
| No conflicting `cath` / `cath-api` records left in `ithc.platform.hmcts.net` | None exist today (verified 2026-12-29). The pipeline cannot create them. The sync can create `cath` only after step D, which is ordered after this PR | T-PRE-1 (before merge), T-POST-6 (after apply and after the next 03:00 sync) | Step D ordering (#1083) |
| PR raised in `hmcts/azure-private-dns` with the two CNAMEs above, and applied | Section 2. Raised as a draft, merged after T-PRE-2 | T-PR-1, T-PR-2, T-PR-3, T-POST-1 | PlatOps approval |
| On VPN, `https://cath.ithc.platform.hmcts.net` loads through Front Door and `https://cath-api.ithc.platform.hmcts.net/health` returns 200 | `cath` → CFT Front Door → Palo Alto → Traefik `cft-ithc-01` → Flux cath-web (`additionalIngressHosts`). `cath-api` → backend gateway 10.11.225.115 → Traefik → Flux cath-api | T-POST-2, T-POST-3, T-POST-4 | #3428 applied, Flux release running (#1069), Front Door custom domain Approved |
| B2C sign-in completes on ITHC (no `/sign-in?error=auth_failed`) | No change needed for DNS: `sign-in.pip-frontend.ithc` already resolves from `cft-ithc-vnet` and serves 200. The CNAME makes `cath.ithc` (the `BASE_URL` / redirect host) reachable on VPN | T-POST-5 (DNS and HTTPS from inside the cluster), T-POST-7 (browser sign-in) | B2C redirect URI registration and Key Vault secrets (outside this PR) |

## 5. Test Scenarios

Use `dig @10.11.75.4` (VPN resolver) for private-zone checks. Plain `dig` on macOS goes to the public resolver.

| ID | Scenario | How | Expected | Task |
|---|---|---|---|---|
| T-PRE-1 | No existing `cath` / `cath-api` in the private zone | `az network private-dns record-set list --subscription DTS-CFTPTL-INTSVC -g core-infra-intsvc-rg -z ithc.platform.hmcts.net --query "[?contains(name,'cath')].{n:name,t:type,c:cnameRecord.cname,a:aRecords[0].ipv4Address,ttl:ttl}" -o table` | Only `cath-web`, `afdverify.cath-web`, `sign-in.cath-web` (CNAMEs to SDS), plus any `cath-cath-service-ithc-*` A records from #2212. No `cath` or `cath-api` of any type. Checked 2026-12-29: only the three `cath-web*` | 1.2, 3.3 |
| T-PRE-2 | #3428 applied | (a) `az network private-dns record-set a show --subscription DTS-CFTPTL-INTSVC -g core-infra-intsvc-rg -z service.core-compute-ithc.internal -n cath-api-ithc --query "aRecords[].ipv4Address" -o tsv`; (b) `dig +short cath-api-ithc.service.core-compute-ithc.internal @10.11.75.4`; (c) `az afd custom-domain list --profile-name hmcts-ithc -g lz-ithc-rg --subscription DCD-CFTAPPS-ITHC --query "[?hostName=='cath.ithc.platform.hmcts.net'].{v:domainValidationState,p:provisioningState}" -o table`; (d) `gh pr view 3428 -R hmcts/azure-platform-terraform --json state,mergedAt` | (a)/(b) `10.11.225.115`; (c) custom domain present (Pending or Approved); (d) MERGED. Today: absent, absent, absent, OPEN | 1.3, 3.2 |
| T-PR-1 | Diff is exactly the two entries | `git diff origin/master --stat`, `git diff origin/master`, and a YAML parse that checks for duplicate names (Section 2) | 1 file, `+6 -0`, appended to `cname` after `amp-marketplace-web`. `cname` count 66 → 68, no duplicates (case-insensitive). Targets contain `h2aabtenhae2aqda` and `cath-api-ithc.service.core-compute-ithc.internal.` | 2.4 |
| T-PR-2 | ithc stage plan | `tfcmt` comment "Plan Result (… ithc - TerraformPlanApply)" on the PR | `Plan: 2 to add, 0 to change, 0 to destroy.` creating `module.ithc-platform.azurerm_private_dns_cname_record.this["cath"]` and `["cath-api"]` with the targets in section 2.4 | 3.1 |
| T-PR-3 | Other stages unaffected | The other seven `tfcmt` comments | `No changes`, or drift that is not ours (noted in the PR) | 3.1 |
| T-POST-1 | Records live with Terraform's fingerprint | T-PRE-1 query after the master build | `cath` → `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.` and `cath-api` → `cath-api-ithc.service.core-compute-ithc.internal.`, both TTL 300 with trailing dot | 4.1 |
| T-POST-2 | VPN resolution | `dig cath.ithc.platform.hmcts.net @10.11.75.4 +noall +answer` and `dig cath-api.ithc.platform.hmcts.net @10.11.75.4 +noall +answer` | `cath` → CNAME `hmcts-ithc-h2aabtenhae2aqda.z01.azurefd.net.` → `mr-z01.tm-azurefd.net.` → AFD anycast IP. `cath-api` → CNAME `cath-api-ithc.service.core-compute-ithc.internal.` → `10.11.225.115` | 4.2 |
| T-POST-3 | `cath` loads through Front Door on VPN | `curl -sI https://cath.ithc.platform.hmcts.net/` and `curl -s -o /dev/null -w '%{http_code}\n' https://cath.ithc.platform.hmcts.net/health/liveness` | `200` (or 302 to the start page) with an `x-azure-ref` header and a valid certificate for `cath.ithc.platform.hmcts.net`. Liveness `200`. Not a Traefik `404 page not found` | 4.3 |
| T-POST-4 | `cath-api` health on VPN | `curl -s -o /dev/null -w '%{http_code}\n' https://cath-api.ithc.platform.hmcts.net/health` | `200` with a valid `*.ithc.platform.hmcts.net` certificate (served by the backend gateway, no `x-azure-ref`) | 4.4 |
| T-POST-5 | In-cluster resolution (web→API and B2C) | On `cft-ithc-01` (namespace `cath`), from a cath-web pod: `getent hosts cath-api.ithc.platform.hmcts.net`, `getent hosts sign-in.pip-frontend.ithc.platform.hmcts.net`, and `node -e "fetch('https://sign-in.pip-frontend.ithc.platform.hmcts.net/pip-frontend.ithc.platform.hmcts.net/v2.0/.well-known/openid-configuration?p=B2C_1_SignInUserFlow').then(r=>console.log(r.status))"` | `cath-api` → 10.11.225.115. `sign-in.pip-frontend` → an AFD IP. OIDC discovery `200`. Checked from a laptop on 2026-12-29 via both Front Door IPs: 200 | 4.5 |
| T-POST-6 | No conflicting records afterwards, including after the sync | T-PRE-1 query after apply, and again after the next 03:00 sync. Repeat after PlatOps step D and its next sync | Only one record at `cath` (Terraform, TTL 300) and one at `cath-api`. After step D: no `cath-web*`, and a sync-made `afdverify.cath` (TTL 3600) is expected and left alone | 4.6, 5.2 |
| T-POST-7 | B2C sign-in completes | On VPN, open `https://cath.ithc.platform.hmcts.net/sign-in`, choose the B2C (CaTH account) option, and sign in with an ITHC test account | Redirect to `sign-in.pip-frontend.ithc.platform.hmcts.net` with `redirect_uri` on `cath.ithc.platform.hmcts.net`, then back to the signed-in landing page. The URL never contains `/sign-in?error=auth_failed`. If it fails, check T-POST-5 first (DNS), then the cath-web logs and the B2C redirect URI | 4.7 |

## 6. Open Questions

Decisions already settled by the ticket, the #1083 plan and precedent:

- File, format and position (append, aat/perftest style) follow precedent.
- `afdverify.cath` is not managed here. This is consistent with every other environment.
- Merge gate: after #3428 has applied, and before PlatOps step D.
- No `imports.tf` unless T-PRE-1 finds a record on merge day (section 3.1 has the recovery).

Outside this PR, worth noting but not blocking:

- The sync pipeline's ITHC path bug (`environments/ithc.yml`) is already in `docs/tickets/1083/platops-request.md`.
- B2C redirect URI registration for `cath.ithc` belongs to the PIP B2C tenant owners. It is covered by T-POST-7, not changed here.

### CLARIFICATIONS NEEDED

None.
