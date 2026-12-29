# Code Review: #1160 ITHC: publish cath-api through CFT APIM (PR A, publication API)

Branch: `feat/1160-ithc-apim-publication` (uncommitted working tree). Reviewed 2026-12-29.

Scope: PR A only. The OTP API in ithc (PR B) is a planned follow-up and is not flagged as missing.

## Summary

PR A sets `apim_suffix = "ithc"` and adds a temporary `deploy_apim_otp` local that keeps the OTP API and the JWT policy fragment out of ithc. It also adds `ithc` to every non-prod `environment` enum in `docs/api/openapi.yaml`, regenerates the publisher document and updates the drift test.

**The Terraform change is correct.**
- In aat, demo, perftest and prod, `deploy_apim_otp` evaluates the same as `deploy_apim`. The count expressions give the same values and the resource addresses are unchanged, so none of those plans has a diff.
- In ithc, nothing OTP-related is planned. No reference dangles.
- The cath-api policy does not include the fragment.
- A static count of the ithc plan gives exactly 12 additions, which matches plan.md.

**The regenerated `api-swagger.json` is byte-identical to `yarn openapi:publisher` output.**

**The open risks are about process, not code:**
- **Merge order.** ithc is still parked out of CI, so merging this changes nothing in ithc Terraform until #1082 lands. If #1082 lands after this PR, ithc's first apply also has to read secrets from a vault that apply has only just created.
- **Early publication.** The OpenAPI document is published on every master build, so it would advertise ithc hosts before they exist.
- **No plan evidence.** The PR-time plan evidence that tasks.md asks for cannot be produced while ithc is parked.

None of these risks is written down anywhere a PR reviewer would see it. Only plan.md mentions them.

Checks run:

| Check | Result |
|---|---|
| `terraform fmt -check -recursive infrastructure` | Pass |
| `yarn openapi:publisher` then `git diff` | No change. The file hash is the same before and after (`47c9d4b9…`) |
| `yarn workspace @hmcts/blob-ingestion vitest run openapi` | 3 files, 42 tests pass |
| `npx vitest run --coverage` in `libs/api` (report written to /tmp) | 11 files, 199 tests pass, 99.41% statements |
| Biome on the changed test | Clean |
| `terraform validate` | **Not reproduced.** Local Terraform is 1.5.7 and `.terraform-version` pins 1.15.8. The cached postgresql module uses cross-variable validation, which 1.5.7 rejects during init. tasks.md:26 says validate was run; attach its output to the PR |

## 🚨 CRITICAL Issues

There are no code defects at this level. The two items below are unmet acceptance criteria, listed here as the rules require. Both can only be met by deploying.

1. **AC 1: #1067 closed and ITHC deployed at least once. Not met.** (deployment/runtime — not achievable in code)
   - **Problem:** ithc is still excluded from Terraform CI: `.github/workflows/workflow.main.yml:53-57` and `.github/workflows/workflow.preview.yml:53-54` list only `["aat","demo","perftest","prod"]`. `workflow.ithc.yml:7-10` says it is not wired in until #1082. Nothing in the repo shows #1067 closed or a baseline ithc apply.
   - **Impact:** This is the gate for every other AC. See HIGH 1 for what goes wrong if it is skipped.
   - **Solution:** Close #1067, merge #1082, and get a green master `Terraform ithc` apply before this PR merges.

2. **AC 3: Apply succeeds in ITHC. Not met.** (deployment/runtime — not achievable in code)
   - **Problem:** No apply can run for ithc while it is parked (same references as above).
   - **Solution:** Merge after #1082, then confirm the master `Terraform ithc` leg is green and `az apim api list -g cft-ithc-network-rg -n cft-api-mgmt-ithc` shows `cath-api` only.

## ⚠️ HIGH PRIORITY Issues

### Real code and process issues

1. **Merge order is the main risk, and only plan.md documents it.**
   - **Where:** `infrastructure/env-config.tf:40`, `infrastructure/data.tf:8-18`, `.github/workflows/workflow.main.yml:57`, `docs/tickets/1160/plan.md:52-56`.
   - **Problem:** `data.azurerm_key_vault_secret.apim_tenant_id` and `apim_client_id` take `key_vault_id = module.key_vault.key_vault_id`.
     - If `cath-ithc` is already in state, Terraform reads the secrets at plan time. A missing secret then fails the plan cleanly with SecretNotFound, and nothing is half-applied.
     - If this PR merges before #1082, #1082's first ithc run creates the vault and the APIM resources together. The vault ID is unknown at plan time, so the read is deferred to apply. It then fails, because nobody could have added secrets to a vault that did not exist yet.
     - The result is a partial apply and a red master `Terraform ithc` leg. The runtime-only secrets (`cath-service-api-client-secret` and `-scope`, read in `resources/api-policy/api-policy.xml:24-33`) are never checked by Terraform. Missing ones only show up on the first request.
   - **Visibility:** The risk is set out well in plan.md section 1, "Prerequisites and ordering". But plan.md sits under an untracked `docs/tickets/` folder, and neither the `env-config.tf` comment nor any PR text mentions it. A reviewer looking at the 7-line diff would approve something that is a no-op today and a trap later.
   - **Recommendation:**
     - Open the PR as a draft, blocked on #1082.
     - State the three gates at the top of the PR description: ithc baseline apply, the four `cath-service-api-*` secrets plus `app-tenant-id` in `cath-ithc`, and the self-assigned role.
     - Do not add plan-time data sources for `-secret` or `-scope` to make them fail early. That would write the client secret into state.

2. **The PR-time plan check in tasks.md cannot be done, so "12 to add" has only been checked by reading the code.**
   - **Where:** `docs/tickets/1160/tasks.md:27`, `docs/tickets/1160/plan.md` section 4, AC 2 row ("In each PR's `Terraform ithc` job log"), `.github/workflows/workflow.preview.yml:54`.
   - **Problem:** The preview workflow never plans ithc, so this PR will have no `Terraform ithc` job log. My static count of the ithc plan agrees with the 12 in plan.md:
     - `module.apim_product[0]`: product, plus `apim_product_policy[0]`. `access_control_groups` has `for_each` over an empty list, so it adds nothing.
     - `module.apim_api[0]`: the API, plus `link_to_product[0]`.
     - `module.apim_api_policy[0]`.
     - 2 operation policies (`createPublication`, `healthCheck`).
     - `azurerm_application_insights.apim[0]`.
     - `azurerm_api_management_logger.apim[0]`, plus the legacy `logger.cath[0]` (`apim-logger.tf:37`, `!is_prod`).
     - `api_diagnostic.cath[0]`.
     - `key_vault_access_policy.apim[0]`.

     Nothing from `apim-otp.tf`, `apim-policy-fragment.tf` or `apim-testing-support.tf` is included. Even so, nobody will see a real plan before merge.
   - **Recommendation:** Either merge #1082 first, so this PR's preview run includes an ithc plan, or run a manual plan against ithc state (`workflow_dispatch`, or locally with 1.15.8) and paste the address list into the PR. Update tasks.md:27 to match whichever you choose.

3. **The published OpenAPI document would advertise ithc before it exists.**
   - **Where:** `docs/api/openapi.yaml:51`, `:64`, `:81`, `:1185`, and `.github/workflows/workflow.main.yml:138-143`. `publish-openapi` runs on every successful master build and pushes to `hmcts/cnp-api-docs`.
   - **Problem:** Once this merges, the published spec lists three ithc hosts. None of them works until after #1082 and the follow-up apply, and nothing stops that gap lasting weeks:
     - `cath-api.ithc.platform.hmcts.net`, which Flux owns and is only live once ithc is deployed.
     - `cath-cath-service-ithc-api.ithc.platform.hmcts.net`, which is only live after `workflow.ithc.yml` has run.
     - `cft-api-mgmt.ithc.platform.hmcts.net/cath`. The gateway exists, but `/cath` returns 404 until the apply.

     Decision Q2 (plan.md section 6) settles which enums list ithc. It does not settle when they are published.
   - **Recommendation:** Same fix as HIGH 1: merge only after ithc has a baseline. If the gap cannot be avoided, hold the `openapi.yaml` and `api-swagger.json` changes back until after the apply. The Terraform change does not depend on them, because `apim.tf:16-20` strips `servers` on import.

### Partly met acceptance criteria

Each of these is configured in code, but none can be verified until ithc is deployed.

4. **AC 2: `apim_suffix = "ithc"` merged, and the ithc plan shows only the APIM resources. Partly met.** (deployment/runtime — not achievable in code)
   - **Done:** `infrastructure/env-config.tf:40` sets the suffix. `env-config.tf:123` and the gates at `apim-otp.tf:6`, `:34`, `:61`, `:86` and `apim-policy-fragment.tf:4` hold back OTP and the fragment. The static plan count is 12.
   - **Missing:** It is not merged, and no real ithc plan exists (HIGH 2). The ticket's "10 to add" is out of date (tasks.md:28). Correct it in the PR description.

5. **AC 4: POST `/cath/publication` and GET `/cath/` return 401 without a token. Partly met.** (deployment/runtime — not achievable in code)
   - **Done:** `infrastructure/resources/api-policy/api-policy.xml:5-14` (`validate-azure-ad-token`, `failed-validation-httpcode="401"`, required role `api.publisher.user`).
   - **Missing:** Test Scenario 1 (curl checks) against ithc.

6. **AC 5: `/cath/v1/publication` and `/cath/health` return 404. Partly met.** (deployment/runtime — not achievable in code)
   - **Done:** `infrastructure/resources/apim-operations.json:1-4` exposes only `GET /` and `POST /publication`.
   - **Missing:** Test Scenario 2 against ithc.

7. **AC 6: A valid supplier token returns 201, not 502. Partly met.** (deployment/runtime — not achievable in code)
   - **Done:** Token swap at `api-policy.xml:16-55` and the 502 mapping at `api-policy.xml:63-73`, plus Key Vault access at `infrastructure/keyvault-access.tf:2-9`. The ordering is right: `apim.tf:86` has `depends_on = [azurerm_key_vault_access_policy.apim]`.
   - **Missing:** The manual secrets copied into `cath-ithc`, confirmation of the self-assigned role, and the 201 check. The test client for that check is still to be chosen (plan.md, "CLARIFICATIONS NEEDED").

8. **AC 7: Requests appear in `cath-apim-appinsights-ithc`, with no `Authorization` header logged. Partly met.** (deployment/runtime — not achievable in code)
   - **Done:** `infrastructure/apim-logger.tf:3-15` (the App Insights resource, named `${product}-apim-appinsights-${env}`), `:18-30` (the logger) and `:51-114` (the diagnostic). No `headers_to_log` list contains `Authorization` (`apim-logger.tf:71-112`).
   - **Missing:** The KQL checks from Test Scenario 4.

## 💡 SUGGESTIONS

1. **Make the temporary-flag comment readable without the ticket**, at `infrastructure/env-config.tf:120-122`.
   - **Problem:** "PR B" means nothing once this is merged. "the JWT policy fragment only it includes" takes two reads to parse.
   - **Possible wording:** "Temporary: ithc gets cath-api first and the OTP API in a follow-up (#1160), so each can be planned and verified on its own. Gates the OTP API and the JWT fragment, which only the OTP policy includes. Remove once ithc has the OTP API."
   - The comment does explain why rather than what, and it says when the local will be removed, so it follows CLAUDE.md. This is wording only.

2. **Guard consistency across every enum in the source document**, at `libs/api/openapi/committed-publisher-document.test.ts:144-152`.
   - **Problem:** The updated assertion only covers the generated publisher document, which is generated from `x-publisher.servers` (`openapi.yaml:1185`). If someone missed `ithc` in the top-level `servers` entries (`openapi.yaml:51`, `:64`, `:81`), every test would still pass.
   - **Approach:** Add a test that parses `docs/api/openapi.yaml`, collects every `servers[].variables.environment.enum` (top-level and `x-publisher`), and asserts they are all equal. It belongs next to the existing "internal reference document" describe block.

3. **Be honest about what the test guards.**
   - The test change at `committed-publisher-document.test.ts:148` is needed, because the old enum would fail against the regenerated file. It also pins the order.
   - It guards the OpenAPI side only. Nothing automated guards the actual risk in this PR: OTP or the fragment leaking into ithc, or a diff in other environments.
   - A `terraform test` or a plan-JSON check is probably not worth it for a local that PR B deletes. Say so in the PR description, so reviewers know the Terraform half is checked by reading the plan.

4. **Check the backend hostname before the apply.**
   - `apim.tf:58` sets `service_url = "https://cath-api.${local.platform_domain}"`, which is `cath-api.ithc.platform.hmcts.net`.
   - Confirm `cnp-flux-config` has `apps/cath` for ithc and that the private DNS record resolves from `cft-api-mgmt-ithc`. Otherwise the 201 check fails with 500/504, not 502. Compare the CFT to SDS network problem in #1482.

5. **For PR B, inline `local.deploy_apim` back rather than keeping the alias.**
   - This agrees with the plan.md recommendation.
   - The gates in `apim-otp.tf:6`, `:34`, `:61`, `:86` and `apim-policy-fragment.tf:4` return to their master form. Every count stays at `[0]`, so no `moved` blocks are needed.
   - ithc then plans exactly 7 additions. Every reference PR B needs already exists after PR A, and all of them are gated on `deploy_apim`: `module.apim_product[0]`, `azurerm_api_management_logger.apim[0]`, `data.azurerm_api_management.cft[0]` and both secret data sources.

6. **Attach `terraform validate` output (1.15.8) to the PR**, at `docs/tickets/1160/tasks.md:26`. I could not reproduce it locally (see Summary).

## ✅ Positive Feedback

- **Minimal, well-placed gate.** `deploy_apim_otp = local.deploy_apim && var.env != "ithc"` (`env-config.tf:123`) is a strict subset of `deploy_apim`. Every `[0]` that the OTP and fragment resources depend on, such as the secret data sources, `apim_product[0]`, `logger.apim[0]` and `data.azurerm_api_management.cft[0]`, still exists whenever `deploy_apim_otp` is true. Nothing dangles.
- **No diff outside ithc.** For aat, demo, perftest and prod, every changed count and `for_each` condition evaluates to its old value, and no addresses move.
- **The fragment can be removed safely.** The cath-api policy (`resources/api-policy/api-policy.xml`) has no `include-fragment`. The only include is in `resources/otp/api-policy/api-policy.xml:6`, so gating the fragment together with OTP is right. The `depends_on` lists at `apim-otp.tf:51-54` and `:77-80` point at count-0 resources in ithc, which Terraform accepts.
- **Testing support stays out of ithc** through the existing allowlist (`env-config.tf:118`).
- **Consistent OpenAPI enums.** All four non-prod enums list ithc, in the same `aat, demo, ithc, perftest` order (`openapi.yaml:51`, `:64`, `:81`, `:1185`). The generated JSON (`api-swagger.json:25`) is generator output, not a hand edit.
- **Security unchanged.** No token or role change, no `Authorization` added to any `headers_to_log`, and no secrets committed (the subscription ID at `env-config.tf:40` was already there and is not a secret). Non-prod body logging of 8192 bytes is the existing #359 decision (`env-config.tf:62`).
- **The plan.md analysis is thorough.** It catches the out-of-date "10 to add", the legacy logger, the plan-time versus runtime secret split, and the drift test that would otherwise have failed.

## Test Coverage Assessment

| Area | Status |
|---|---|
| Unit tests | `libs/api/openapi/committed-publisher-document.test.ts:148` is updated and the 42 OpenAPI tests pass. The test guards drift in the publisher document, not the top-level enums (Suggestion 2) and not the Terraform gating (Suggestion 3) |
| E2E | N/A. There is no ithc Playwright target, and the gateway is verified manually as in #359 (plan.md section 5) |
| Accessibility | N/A. No UI, templates or user-facing pages changed |
| GOV.UK Design System | N/A. No UI changed |
| Welsh | N/A. No pages changed |
| Statement coverage, `libs/api` (`@hmcts/blob-ingestion`) | **99.41%** (339/341). Branches 92.36%, functions 98.95%, lines 99.36%. Above 80% |
| Other changed workspaces | None. `infrastructure/` and `docs/` are not JS workspaces |

## Acceptance Criteria Verification

- [ ] **#1067 closed and ITHC deployed at least once.** (deployment/runtime — not achievable in code) ithc is still parked: `.github/workflows/workflow.main.yml:53-57`, `workflow.preview.yml:53-54`.
- [~] **`apim_suffix = "ithc"` merged; the ithc plan shows only the APIM resources above.** (deployment/runtime — not achievable in code)
  - **Done:** `infrastructure/env-config.tf:40` (suffix) and `env-config.tf:123` (OTP exclusion), with gates at `apim-otp.tf:6`, `:34`, `:61`, `:86` and `apim-policy-fragment.tf:4`. The static count is 12, which matches plan.md.
  - **Missing:** It is not merged, there is no real ithc plan, and the ticket's "10" is out of date.
- [ ] **Apply succeeds in ITHC.** (deployment/runtime — not achievable in code)
- [~] **`POST …/cath/publication` and `GET …/cath/` return 401 without a token.** (deployment/runtime — not achievable in code)
  - **Done:** `infrastructure/resources/api-policy/api-policy.xml:5-14`.
  - **Missing:** The runtime curl checks.
- [~] **`/cath/v1/publication` and `/cath/health` return 404.** (deployment/runtime — not achievable in code)
  - **Done:** `infrastructure/resources/apim-operations.json:1-4`.
  - **Missing:** The runtime curl checks.
- [~] **A request with a valid supplier token returns 201, not 502.** (deployment/runtime — not achievable in code)
  - **Done:** `api-policy.xml:16-55` and `:63-73`, `infrastructure/keyvault-access.tf:2-9`, `apim.tf:86`.
  - **Missing:** The manual secrets in `cath-ithc`, confirmation of the role, and the 201 check with a chosen test client.
- [~] **Requests appear in `cath-apim-appinsights-ithc`, with no `Authorization` header logged.** (deployment/runtime — not achievable in code)
  - **Done:** `infrastructure/apim-logger.tf:3-15`, `:18-30`, `:51-114`.
  - **Missing:** The KQL verification.

Tally: 0 met, 5 partly met, 2 not met. Every unmet and partly met item is deployment or runtime work.

## Next Steps

- [ ] Open the PR as a draft, blocked on #1082 and a green baseline `Terraform ithc` apply (HIGH 1).
- [ ] Put the ordering gates, the 12/7 split and the "10 to add" correction in the PR description (HIGH 1, AC 2).
- [ ] Get a real ithc plan, from the preview run after #1082 or a manual one, and check the 12 addresses (HIGH 2).
- [ ] Do not let the OpenAPI change reach master before ithc exists, or split it out (HIGH 3).
- [ ] Copy `app-tenant-id` and `cath-service-api-client-id`, `-secret` and `-scope` into `cath-ithc`, and confirm the self-assigned `api.publisher.user` role.
- [ ] Optional: reword the comment (S1), add the enum-consistency test (S2), check Flux and DNS for `cath-api.ithc` (S4), attach the validate output (S6).
- [ ] After the apply, run Test Scenarios 1-5, then re-plan and expect `No changes`.

## Overall Assessment

**NEEDS CHANGES**

The code is correct and ready in substance. The Terraform gating is sound and leaves PR B a clean 7-resource follow-up. The OpenAPI change is consistent and was generated, not hand-edited.

The verdict comes from the rules: every AC is unmet or only partly met, and all of them depend on ithc being deployed. On top of that, the merge-order risk is real and undocumented in the PR (HIGH 1), there is no plan evidence (HIGH 2), and the OpenAPI document would be published too early (HIGH 3). Approve once #1082 has landed, ithc has a baseline, and the PR shows a real 12-resource ithc plan.
