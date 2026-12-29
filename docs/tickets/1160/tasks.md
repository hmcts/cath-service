# #1160: ITHC: publish cath-api through CFT APIM - Tasks

## Implementation Tasks

### Prerequisite gates (check before starting)
- [ ] Confirm #1067 is closed (`gh issue view 1067 --json state`) and the `cath-ithc`, `cath-bootstrap-ithc` and `cath-tp-ithc` names are free
- [ ] Confirm #1082 has re-added `ithc` to `environments` in `workflow.main.yml` and `workflow.preview.yml`, and that a master `Terraform ithc` apply has succeeded at least once (`az keyvault show -n cath-ithc`)
- [ ] Confirm `cft-api-mgmt-ithc` exists in `cft-ithc-network-rg` (DCD-CFTAPPS-ITHC) and has a system-assigned identity (`az apim show ... --query identity`)
- [ ] Confirm the CI principal can write to `cft-api-mgmt-ithc`
- [ ] Confirm which non-prod test client (holding `api.publisher.user` on `cath-service-api`) to use for the 201 check

### Manual Azure steps (before PR A is planned)
- [ ] **MANUAL:** copy `app-tenant-id` from `cath-aat` to `cath-ithc`
- [ ] **MANUAL:** copy `cath-service-api-client-id`, `cath-service-api-client-secret` and `cath-service-api-client-scope` from `cath-aat` to `cath-ithc` (shared non-prod registration)
- [ ] **MANUAL:** check that the `cath-service-api` registration still has `api.publisher.user` assigned to itself
- Supplier credentials: deferred, not in this ticket

### PR A: publication API
- [x] `infrastructure/env-config.tf`: set `ithc.apim_suffix = "ithc"`
- [x] `infrastructure/env-config.tf`: add `deploy_apim_otp = local.deploy_apim && var.env != "ithc"`, with a comment pointing to #1160 PR B
- [x] `infrastructure/apim-otp.tf`: gate `apim_api_otp`, `apim_api_otp_policy`, `apim_otp_operation_policies` and `azurerm_api_management_api_diagnostic.otp` on `local.deploy_apim_otp`
- [x] `infrastructure/apim-policy-fragment.tf`: gate `jwt_validation` on `local.deploy_apim_otp`
- [x] `docs/api/openapi.yaml`: add `ithc` (order `aat, demo, ithc, perftest`) to every non-prod `environment` enum: `cath-api.{environment}`, the APIM gateway, the release-scoped hostname, and `x-publisher.servers`. Grep for any other `- perftest` entries
- [x] Run `yarn openapi:publisher` and commit the regenerated `infrastructure/resources/swagger/api-swagger.json`. Only the servers enum should change
- [x] `libs/api/openapi/committed-publisher-document.test.ts`: update the enum to `["aat", "demo", "ithc", "perftest"]` (Test Scenario 6)
- [x] Run `yarn test` for `libs/api`, `terraform fmt -check -recursive infrastructure` and `terraform validate`
- [ ] PR plan check (Test Scenario 5): the ithc job log shows `12 to add, 0 to change, 0 to destroy`, and the addresses match rows 1-12 of `plan.md` (no OTP, no fragment, no testing-support). aat, demo, perftest and prod show `No changes`
- [ ] PR description: note the 12/7 split and the ticket's out-of-date "10 to add"

### PR A post-merge verification (ITHC)
- [ ] Master `Terraform ithc` apply succeeds. `az apim api list` shows `cath-api` only (no `cath-otp-api`), with operations `createPublication` and `healthCheck`
- [ ] Test Scenario 1: POST `/cath/publication` and GET `/cath/` with no token, a tampered token, and a token without the role all give 401
- [ ] Test Scenario 2: `POST /cath/v1/publication` and `GET /cath/health` give 404
- [ ] Test Scenario 3: a non-prod test-client token on `POST /cath/publication` (valid body, `x-court-id` that exists in ithc) gives 201, and `GET /cath/` gives 200. If you get 502, check the self-assigned role and scope. If you get 500, check the `-secret` and `-scope` secrets and the APIM KV access policy
- [ ] Test Scenario 4: KQL in `cath-apim-appinsights-ithc` shows the requests and `Request-x-provenance`, and the `Authorization` search returns 0 rows
- [ ] Re-run the ithc plan and confirm `No changes`
- [ ] After `publish-openapi` runs, confirm the published `cath-service.json` servers enum includes `ithc`

### PR B: OTP API
- [ ] `infrastructure/env-config.tf`: remove `deploy_apim_otp`
- [ ] `infrastructure/apim-otp.tf` and `infrastructure/apim-policy-fragment.tf`: switch the gates back to `local.deploy_apim`
- [ ] `terraform fmt` and `terraform validate`
- [ ] PR plan check (Test Scenario 5): the ithc job log shows `7 to add, 0 to change, 0 to destroy` (the fragment, `cath-otp-api` and its product link, the OTP API policy, the `sendOtpEmail` and `welcome` operation policies, and the OTP diagnostic). The other environments show `No changes`

### PR B post-merge verification (ITHC)
- [ ] Master `Terraform ithc` apply succeeds. `az apim api list` shows `cath-otp-api` at path `cath/otp`, with operations `sendOtpEmail` and `welcome`
- [ ] Test Scenario 7: OTP operations without a token give 401. Requests appear in `cath-apim-appinsights-ithc` with no body and no `Authorization`
- [ ] Re-run the ithc plan and confirm `No changes`
- [ ] Re-check Test Scenario 3 (publication 201) to confirm PR B didn't break it
