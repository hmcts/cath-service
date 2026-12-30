# Tasks: #2071 Fortify SAST: OAuth client secret exposure and OpenAPI security findings

> Read the DECISIONS section at the end of plan.md first. It overrides the plan body where they conflict (explicit 4XX/5XX instead of `default`, re-enter hint, server-derived `isExisting`).

## Implementation Tasks

### OAuth client secret

- [x] Task 1: Add `hasOauthClientSecret(name, userId): Promise<boolean>` to `libs/third-party-user/src/oauth-config.ts`. Export it from `libs/third-party-user/src/index.ts`. Add AAA tests in `oauth-config.test.ts` for a stored value (true), undefined (false) and whitespace (false). Covers Scenario 12.
- [x] Task 2: Change the oauth-config form GET in `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts`:
  - stop fetching the `client-secret` value
  - work out `hasClientSecret` from the session secret for the same `userId`, or from `hasOauthClientSecret`
  - leave `clientSecret` out of `data` in both render paths
  - make `clientSecret` optional in the session interface
- [x] Task 3: Change the oauth-config form POST in the same file:
  - work out "secret held" on the server (session secret for this id, or `hasOauthClientSecret`), never from the `isExisting` body field
  - require the secret only when none is held
  - when blank and the session holds one, keep the session value
  - when blank and only Key Vault holds one, store no `clientSecret` in the session
  - the validation re-render `data` holds only the four non-secret fields
  - when a secret is held, the error re-render shows `clientSecretReenterHint` (Decision 5)
  - work out `isExisting` (Create/Update button) on the server; remove the hidden field and stop reading `req.body.isExisting` (Decision 7)
- [x] Task 4: Update `oauth-config/index.njk`. Remove `value: data.clientSecret`, add `hint: { text: clientSecretHint }` when `hasClientSecret`, and set `autocomplete: "off"`. Remove the `isExisting` hidden field. Add `clientSecretHint` and `clientSecretReenterHint` to `oauth-config/en.ts`. English only, no `cy.ts`.
- [x] Task 5: Update the summary controller `oauth-config/summary/index.ts`:
  - GET renders `config` without `clientSecret`
  - POST calls `setSecret(...'client-secret')` only when `config.clientSecret` is present
  - POST redirects to the form when there is no secret in the session and none in Key Vault
  - make `clientSecret` optional in the session interface
- [x] Task 6: Rewrite and extend `oauth-config/index.test.ts`. Replace the "including actual secret" test. Add Scenarios 1, 2, 3, 4, 6, 7 (unit part), 8 and 9. For every render call, assert there is no `clientSecret` key and that `getSecret` is not called for `client-secret`.
- [x] Task 7: Extend `oauth-config/summary/index.test.ts` with Scenarios 5, 10 (controller part) and 11. Scenario 5: `setSecret` is skipped for `client-secret` when the session has none, and the other four are still written.
- [x] Task 8: Add `oauth-config/index.njk.test.ts`, using `createTestEnvironment` and `render` from `@hmcts/test-support`. Assert:
  - `#clientSecret` has no `value` attribute, even when `data.clientSecret` is passed
  - the fixture secret is absent from the output
  - the hint is present when `hasClientSecret` is true and absent when it is false
  - the error summary and the inline secret error show
- [x] Task 9: Add `oauth-config/summary/index.njk.test.ts`. It should find four summary rows, no client secret row, and no secret in the output, even when `config.clientSecret` is passed. Covers Scenario 10.
- [x] Task 10: Extend the existing journey in `e2e-tests/tests/system-admin/third-party-subscriber.spec.ts`; do not add a new test. After the validation-error step, assert the page does not contain `OAUTH_CONFIG.clientSecret`. After "Change Scope", assert:
  - `#clientSecret` has the value `""`
  - the hint is visible
  - the page does not contain the secret
  - submitting with the secret blank reaches the summary page

  Covers Scenario 7.

### OpenAPI

- [x] Task 11: In `docs/api/openapi.yaml`:
  - add a root `security: [{ azureAd: [] }]`
  - drop the per-operation `azureAd` entries that are now redundant
  - keep `session` on the download routes and `security: []` on the open routes
  - remove the `http://localhost:3001` server and give the local URL in `info.description`
- [x] Task 12: In `docs/api/openapi.yaml`, add `components.responses.Error`, which refers to `ErrorResponse`. Add `"4XX"` to every operation with no 4xx code, and `"5XX"` to every operation with no 5xx code, both referring to `Error`. Do not use `default` (Decision 3).
- [x] Task 13: Run `yarn openapi:publisher` and commit the regenerated `infrastructure/resources/swagger/api-swagger.json`; no hand edits. Confirm `committed-publisher-document.test.ts` and `publisher-document.test.ts` pass. Covers Scenario 14.
- [x] Task 14: Add `4XX`/`5XX` responses where missing (Decision 3) to both operations in `infrastructure/resources/otp/swagger/api-swagger.json`, using the existing `Error` schema.
- [x] Task 15: In `infrastructure/resources/testing-support/swagger/api-swagger.json`, add `Error` to both `components.schemas` and `components.responses`, and add a `5XX` response (plus `4XX` where missing) to all four operations (Decision 3).
- [x] Task 16: Add the guard test `libs/api/openapi/spec-security.test.ts`. It loads all four specs and asserts two things: every operation has at least one 4xx code (specific or `4XX`) and at least one 5xx code (specific or `5XX`); `default` alone fails, and `openapi.yaml` has a root `security` that resolves to a declared `securitySchemes` entry. Covers Scenario 13.

### Verification

- [x] Task 17: Run `yarn lint:fix` and `yarn test` from the repo root. Run the third-party subscriber E2E spec locally. (E2E not run: Docker daemon down and no local Redis, so the web app cannot start.)
- [ ] Task 18: After merge, check the next nightly FoD scan. Audit any justified residual findings as "Not an Issue" in FoD, with the reasons from the plan's CLARIFICATIONS: `security: []` on health probes, and label-key sources.
