# Technical Plan: #2071 Fortify SAST: OAuth client secret exposure and OpenAPI security findings

TEMPLATE SOURCE: n/a

## 1. Technical Approach

There are two unrelated fixes in this ticket.

### A. OAuth client secret (12 Critical, Privacy Violation)

The scan's line numbers (33, 61, 102 in commit `8f386a1a9`) are the three `res.render` calls in `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts`. On current `HEAD` they are at lines 29, 54 and 89, because #1969 removed `cy` since the scan. Each call puts `clientSecret` into `data`, and `index.njk` writes it out as `value: data.clientSecret` on `govukPasswordInput`. That covers three cases:

- GET with session data: `sessionConfig.clientSecret`, when the user comes back from the summary page with a Change link.
- GET with no session data: the real secret, read from Key Vault with `getSecret(...'client-secret')`.
- POST validation re-render: `clientSecret` from `req.body`.

The rule: **the client secret is write-only. It never goes into a render context, and blank means "keep the secret already held".**

- **Form GET.** Stop reading the secret's value just to show it. Pass a boolean `hasClientSecret` to the template. It is true when the session config for this user holds a secret, or when one is stored in Key Vault. `data` never has a `clientSecret` key. The password input is rendered with no value. When `hasClientSecret` is true, a hint says a secret is already set and that leaving the field blank keeps it.
- **Form POST.** The secret is required only when nothing is held yet. "Held" is worked out **on the server**: a secret in the session config for this user, or a secret stored in Key Vault. We do not trust the `isExisting` hidden field that the client posts.
  - New secret entered: store it, trimmed, in the session as now.
  - Blank, and the session already holds one (the Change-link path): keep the session value.
  - Blank, and Key Vault holds one (editing an existing config): store no `clientSecret` in the session. Summary POST then leaves the Key Vault secret alone.
  - Blank, and nothing held (first-time setup): show the existing "Enter a client secret" error.
  - Validation re-render: `data` holds only the four non-secret fields. Whatever was typed in the secret field is thrown away and has to be typed again. This follows GOV.UK password input guidance.
- **Summary GET.** It currently passes the whole session `config`, including `clientSecret`, to `res.render`. The template does not show it, but it is still a render-context leak that Fortify could flag next. Pass a config object without `clientSecret`.
- **Summary POST.** Call `setSecret(...'client-secret')` only when `config.clientSecret` is present. As a defence, if there is no secret in the session and none in Key Vault, redirect back to the form rather than saving a config with no secret.

The existence check belongs in `@hmcts/third-party-user`, not in the controller. Add `hasOauthClientSecret(name, userId): Promise<boolean>` to `libs/third-party-user/src/oauth-config.ts` and export it. It works on the server side of the existing `getSecret` and returns only a boolean, so the value never reaches the page layer. That breaks the Fortify taint path from `getSecret` to `res.render`.

The secret stays in the Redis-backed server-side session between the form and summary pages. This is unchanged and is what the ticket suggests. The browser only ever holds the session cookie.

### B. OpenAPI findings

What actually happens in the code (checked):

- `docs/api/openapi.yaml` is maintained by hand. It **already has** `components.securitySchemes` (`azureAd` is OAuth2 client credentials, `session` is an `apiKey` cookie, `connect.sid`) and per-operation `security`. The ticket summary is wrong to say there are no schemes. What is missing is a **root-level `security`** requirement (*Missing Global Security Requirement*). Six operations declare `security: []` (*Empty Operation Security Requirement*): `GET /`, `GET /locations`, `GET /health`, `GET /health/liveness` and `GET /health/readiness`.
- `apps/api` enforces auth per route. `/publication`, `/v1/publication` and `/notify/otp` verify an Entra ID bearer token. The download routes authorise against the session user. `GET /`, `GET /locations` and the health probes really are unauthenticated on `cath-api` (`apps/api/src/routes/index.ts`, `locations.ts`, `healthcheck()`). APIM adds a token check for `GET /` at the gateway.
- `infrastructure/resources/swagger/api-swagger.json` is **generated** from `openapi.yaml`, `x-publisher` and `apim-operations.json` by `yarn openapi:publisher` (`libs/api/openapi/generate-publisher-document.ts`). `committed-publisher-document.test.ts` fails if the committed file drifts from the generator output. The generator already writes a root `security: [{ bearerAuth: [] }]` and drops operation-level security. The only fix it needs is error responses, and those come from the source operations. **Fix `openapi.yaml`, then regenerate. Do not hand-edit this file.**
- `infrastructure/resources/otp/swagger/api-swagger.json` and `infrastructure/resources/testing-support/swagger/api-swagger.json` are **maintained by hand**. Terraform reads them directly (`infrastructure/apim-otp.tf`, `apim-testing-support.tf`), and no generator exists. They already have root `security` and `401` responses. They have no 5xx or `default` response.
- `.github/workflows/job.publish-openapi.yml` only converts `openapi.yaml` to JSON (`yarn openapi:json`) and publishes it. No change is needed there.

Changes:

1. **Global security.** Add a root `security: [{ azureAd: [] }]` to `openapi.yaml`. Operations that use the scheme can drop their duplicated `security: [azureAd]` and inherit it. The download operations keep `security: [{ session: [] }]`. The unauthenticated operations keep `security: []` on purpose, because the spec must describe what the API enforces. Claiming auth on health probes would be false. See CLARIFICATIONS on how to close the matching Fortify finding.
2. **Credential Leakage.** The most likely trigger is the `http://localhost:3001` server entry, which would send credentials over plain HTTP. Remove that entry and give the local URL in prose in `info.description` instead. See CLARIFICATIONS: confirm against the FoD trace before treating this as the cause.
3. **Error responses.** Add a shared `components.responses.Error` that uses the existing `ErrorResponse` schema (`{ error: string }`). This matches what the app's global 404 and 500 handlers in `apps/api/src/app.ts` return. Add `default: { $ref: '#/components/responses/Error' }` to every operation in `openapi.yaml` that does not already cover its errors. Then regenerate `swagger/api-swagger.json`; the generator's `pruneComponents` keeps the referenced `Error` and `ErrorResponse`. Add a `default` error response to every operation in the two hand-maintained JSON files, using their own existing `Error` schema in OTP and a new one in testing-support.
4. **Guard test.** Add a vitest test in `libs/api/openapi/` that loads all four spec files and asserts two things. First, every operation declares a `default` response, or both a 4XX and a 5XX response. Second, `openapi.yaml` has a root `security` that references declared schemes. This stops the findings coming back.

## 2. Implementation Details

### Files to change: OAuth secret

| File | Change |
|---|---|
| `libs/third-party-user/src/oauth-config.ts` | Add exported `hasOauthClientSecret(name, userId): Promise<boolean>`, which wraps `getSecret(createKeyVaultSecretName(name, userId, "client-secret"))` and returns `Boolean(value?.trim())` |
| `libs/third-party-user/src/index.ts` | Export `hasOauthClientSecret` |
| `libs/third-party-user/src/oauth-config.test.ts` | Tests for true, false (undefined) and false (whitespace) |
| `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts` | GET: stop fetching the `client-secret` value; use `hasOauthClientSecret` and the session to set `hasClientSecret`; `data` has no secret. POST: required-secret check uses the server-side "held" state; preserve the session secret on blank; re-render without the secret. Make `clientSecret` optional in the session interface |
| `.../oauth-config/index.njk` | Remove `value: data.clientSecret`; add `hint: { text: clientSecretHint } if hasClientSecret`; set `autocomplete: "off"` on the password input |
| `.../oauth-config/en.ts` | Add `clientSecretHint: "A client secret is already set. Leave this blank to keep it, or enter a new one to replace it."` (English only: system admin page, no `cy.ts`) |
| `.../oauth-config/index.test.ts` | Rewrite the "pre-populate ... including actual secret" test; add scenarios (section 5) |
| `.../oauth-config/index.njk.test.ts` (new) | Template tests using `@hmcts/test-support` and Cheerio |
| `.../oauth-config/summary/index.ts` | Render `config` without `clientSecret`; call `setSecret` for the client secret only when the session has one; redirect to the form if no secret is held anywhere. Make `clientSecret` optional in the session interface |
| `.../oauth-config/summary/index.test.ts` | Add tests for: secret omitted from render, `setSecret` skipped when blank, redirect when no secret is held |
| `.../oauth-config/summary/index.njk.test.ts` (new) | Asserts four rows and no client secret row or value |
| `e2e-tests/tests/system-admin/third-party-subscriber.spec.ts` | Extend the existing journey (no new test): see Scenario 7 |

The session interface `ThirdPartyOauthConfigSession` is duplicated in `index.ts` and `summary/index.ts`. Keep the duplication; it already exists and the ticket does not cover it. Change both copies so `clientSecret` is optional: `clientSecret?: string`.

### Files to change: OpenAPI

| File | Change |
|---|---|
| `docs/api/openapi.yaml` | Root `security: [{ azureAd: [] }]`; drop redundant per-operation `azureAd`; remove the `http://localhost:3001` server; add `components.responses.Error`; add a `default` response to every operation that lacks error coverage |
| `infrastructure/resources/swagger/api-swagger.json` | **Regenerate only**, with `yarn openapi:publisher` |
| `infrastructure/resources/otp/swagger/api-swagger.json` | Add a `default` error response to `GET /` and `POST /notify/otp` |
| `infrastructure/resources/testing-support/swagger/api-swagger.json` | Add `components.schemas.Error`, `components.responses.Error`, and a `default` response on all four operations |
| `libs/api/openapi/spec-security.test.ts` (new) | Guard test over all four specs |

No database, Prisma, route or API behaviour changes.

## 3. Error Handling & Edge Cases

- **Key Vault unavailable during the existence check.** `getSecret` swallows errors and returns `undefined`, so `hasOauthClientSecret` returns `false` and the user is asked for the secret. This fails safe: a re-entered secret overwrites the stored one.
- **Tampered `isExisting` hidden field.** It no longer controls whether the secret is required. It still sets the button text only. Optionally derive that on the server too; see CLARIFICATIONS.
- **Session belongs to another subscriber.** `sessionConfig.userId !== id`, so the session secret is ignored and the Key Vault check runs for the current `id`.
- **Whitespace-only secret.** Treated as blank. It is trimmed before the check, as now.
- **Validation error on another field after typing a new secret.** The typed secret is lost. If a stored secret exists, the hint shows, and the user may submit blank without noticing their new secret was dropped. See CLARIFICATIONS.
- **Summary POST with no secret held anywhere.** This is the session-expiry or tampering path. Redirect to the form; never call `setSecret` with `undefined`.
- **Legacy subscribers** (`prisma.legacyThirdPartyUser`). The same name and id path is used for the existence check.
- **OpenAPI regeneration.** If the `default` response refers to a component the generator cannot resolve, `pruneComponents` throws "Unresolved $ref". The committed-document test catches this.

## 4. Acceptance Criteria Mapping

| Acceptance criterion | How it is verified |
|---|---|
| The OAuth config page never includes the client secret in rendered HTML | Controller unit tests: none of the GET (session or Key Vault) or POST re-render calls pass a `clientSecret` key. `getSecret` is never called for `client-secret` from the controller. Template test: `#clientSecret` has no `value` attribute, and the rendered HTML does not contain the fixture secret, even when one is passed in `data`. Summary unit and template tests: no secret in the context or the HTML. E2E: page content is checked after the Change link and after a validation error. |
| The existing secret is kept when the field is left blank, with unit and template tests for both | Unit tests: blank plus a session secret keeps the session value. Blank plus a Key Vault secret means no `clientSecret` in the session, and summary POST skips `setSecret('client-secret')`. Blank plus nothing held gives the required error. Template tests: the hint shows when `hasClientSecret` is true and is absent when it is false. |
| The OpenAPI spec declares its security scheme and global requirement | `openapi.yaml` has root `security` referencing `azureAd`, and the guard test asserts it. The publisher document already has root `security`, which the committed-document test confirms. |
| Error responses are defined in all flagged specs | The guard test checks every operation in all four specs. `committed-publisher-document.test.ts` proves the regenerated file matches. |
| The next Fortify scan shows these findings as Fixed | Manual check after merge, on the nightly FoD scan. Any residual findings that are justified (for example `security: []` on health probes) are audited as "Not an Issue" in FoD with the reason. |

## 5. Test Scenarios

1. **First-time setup, form GET.** No session and no stored secrets. The page renders the Create button, `hasClientSecret: false`, no hint, and an empty password input. There is no `clientSecret` key in `data`, and `getSecret` is not called for `client-secret`.
2. **First-time setup, POST with secret blank.** The "Enter a client secret" error shows. The re-render has no secret.
3. **Validation re-render with a typed secret.** Scope is blank and the secret is filled. The re-render shows the scope error, `data` has no `clientSecret`, and the input is empty in the template.
4. **Edit an existing config, GET.** Key Vault holds values. The four non-secret fields are pre-filled, `hasClientSecret: true` and the hint shows. The secret value is not in the render context.
5. **Edit an existing config, POST blank to summary to confirm.** The session has no `clientSecret`. Summary POST writes the four non-secret values and does not call `setSecret` for `client-secret`.
6. **Edit an existing config, POST with a new secret.** The session holds the new trimmed secret, and summary POST writes it.
7. **Change link from summary (also in E2E).** The session holds a secret. GET shows the hint and an empty input, and the secret is not in the page. POST blank keeps the session secret and redirects to the summary page. The E2E steps sit in the existing journey: after "Change Scope", assert `#clientSecret` has the value `""`, the hint is visible, and the page content does not contain `OAUTH_CONFIG.clientSecret`. After the validation-error step, also assert the secret is not in the page content.
8. **Tampered `isExisting=true` with nothing stored.** The secret is still required.
9. **Session for a different subscriber id.** The session secret is ignored. The secret is required unless Key Vault holds one for this id.
10. **Summary GET.** The render context `config` has no `clientSecret`. The template has four rows and no secret.
11. **Summary POST with no secret held anywhere.** It redirects to the form, and `setSecret` is not called.
12. **`hasOauthClientSecret`.** Returns true for a stored value, false for undefined, and false for whitespace.
13. **OpenAPI guard.** Every operation in the four specs has error coverage, and `openapi.yaml` has a root `security` that resolves to a declared scheme.
14. **Publisher document regeneration.** `committed-publisher-document.test.ts` passes after `yarn openapi:publisher`.

## DECISIONS (resolved clarifications — these override anything above that conflicts)

1. **Open operations.** `GET /`, `GET /locations` and `GET /health*` are unauthenticated on `cath-api` and keep `security: []`. Finding 46920860 will be audited in FoD as "Not an Issue" if it still fires. Do not drop them from the spec.
2. **Credential Leakage (46920747) confirmed.** The FoD trace says operations inherit a global `servers` URL using `http`. The only one is `http://localhost:3001` (`docs/api/openapi.yaml:88`). Remove it and mention the local URL in prose in `info.description`.
3. **Error responses: explicit `4XX` and `5XX`, not `default`.** The finding counts per file (2/2/1/1) fit two separate checks, "no 4xx response" and "no 5xx response". Whether `default` satisfies them is unknown. So, instead of `components.responses.Error` + `default`, every operation that lacks a 4xx code gets `"4XX": { $ref: '#/components/responses/Error' }`, and every operation that lacks a 5xx code gets `"5XX": { $ref: '#/components/responses/Error' }`. Existing specific codes stay. Apply the same in the OTP and testing-support JSON specs. The guard test requires each operation to have at least one 4xx code (specific or `4XX`) AND at least one 5xx code (specific or `5XX`). `default` alone does not pass.
4. **Label keys** (`clientSecretLabel`, `clientSecretRequired`): do not rename them. Audit any residual findings as "Not an Issue".
5. **Lost typed secret.** On a validation re-render when a secret is already held, also show the line "Re-enter the new client secret if you want to replace it." Add it to `en.ts` as `clientSecretReenterHint`. It is shown in the hint instead of `clientSecretHint` on error re-renders where `hasClientSecret` is true. Test it in the unit and template tests.
6. **Summary page:** no client secret row (YAGNI).
7. **Button text is server-derived.** Work out `isExisting` on the server (an existing config is in Key Vault for this subscriber, or the session config is for this `userId` and came from an existing config). Remove the `isExisting` hidden field from the form and stop reading `req.body.isExisting`. Tests cover the Create vs Update text.
