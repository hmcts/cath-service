# Code Review: Issue #2071

## Summary

Reviewed the uncommitted working tree on `feat/2071-fortify-oauth-secret-openapi`: 14 modified files and 3 new test files. It covers both halves of the ticket.

**OAuth client secret.** The secret is now write-only:
- `readStoredConfig` no longer reads the `client-secret` value. It calls `hasOauthClientSecret`, which returns only a boolean, so the `getSecret` to `res.render` taint path that Fortify reported is gone.
- None of the three form render paths, and not the summary GET, puts `clientSecret` in the render context.
- Whether a secret is "held" is decided on the server from the session (for the same subscriber id) or Key Vault.
- The `isExisting` hidden field has been removed, and the button text is decided on the server.

**OpenAPI.**
- `openapi.yaml` now has a root `security`.
- The plain-HTTP `localhost` server has been removed.
- `4XX`/`5XX` responses have been added to all four specs.
- The regenerated publisher document is **byte-identical** to the generator output. I checked this by running `buildPublisherDocument` into a temp file and comparing with `cmp`.
- The new guard test runs against all four files: 18 tests, which is 4 specs × 4 checks plus 2 helper cases.

Checks run:
- Biome is clean on every changed path.
- `tsc --noEmit` is clean for `system-admin-pages` and `third-party-user`.
- Unit tests pass in all three changed workspaces.
- E2E was **not** run (Docker is down).

I found no correctness bugs in the requested edge cases:
- **Change link with no secret in the session but one in Key Vault.** The hint shows (`index.ts:113`). Posting blank stores no secret in the session (`index.ts:83-88`). Summary POST checks Key Vault and skips `setSecret('client-secret')` (`summary/index.ts:41-50`).
- **`isExisting`.** It comes from Key Vault (`index.ts:127`) or from the session that the server wrote itself (`index.ts:114`, `index.ts:89`). `req.body.isExisting` is never read.
- **Hint on error re-renders.** It shows `clientSecretReenterHint` only when `hasClientSecret` is true and there are errors (`index.njk:61`).
- **Summary POST with no secret held anywhere.** It redirects to the form without writing anything and without audit metadata (`summary/index.ts:41-43`).
- **Session for another subscriber.** It is ignored, because `findSessionConfig` matches on `userId` (`index.ts:102-105`).

The verdict is NEEDS CHANGES. The rules force this: the Fortify re-scan criterion can only be checked after merge, and the E2E changes have not been run. The code itself is in good shape.

## 🚨 CRITICAL Issues

1. **Acceptance criterion "Next Fortify scan shows these findings as Fixed" is not verifiable before merge (post-merge verification item).**
   - **Problem:** This criterion can only be checked on the nightly FoD scan after merge (Task 18). It is marked `[ ]` for that reason, not because of a defect.
   - **Impact:** If the scan still flags something, the findings stay open. Finding 46920860 (*Empty Operation Security Requirement*) will probably still fire, because `security: []` is deliberately kept on `GET /`, `GET /locations` and `GET /health*` (`docs/api/openapi.yaml:115`, `:162`, `:545`, `:563`, `:581`), as Decision 1 says.
   - **Solution:** After merge, check the next nightly FoD scan. Audit 46920860 and any finding sourced from a label key (Decision 4) as "Not an Issue", giving the reasons in the plan. Close #2071 only after that.

No code-level critical issues found.

## ⚠️ HIGH PRIORITY Issues

1. **The E2E journey changes have not been run.** `e2e-tests/tests/system-admin/third-party-subscriber.spec.ts:159-191`
   - **Impact:** The new steps have never been run against a real browser. They are: scope left blank on the validation re-render, `#clientSecret` empty, the hint visible after "Change Scope", and a blank submit reaching the summary page. Task 17 says Docker and Redis were unavailable. Selector or text mismatches only show up in CI.
   - **Recommendation:** Make sure the E2E job passes on the PR before merge. Do not merge on unit tests alone.

## 💡 SUGGESTIONS

1. **A stale session secret is now invisible and can silently overwrite Key Vault.** `index.ts:17-19`, `index.ts:83`
   - **Scenario:** An admin types a secret, reaches the summary page and abandons the journey. The secret stays in the session. Later, in the same session, they open the form from Manage. GET uses the stale session config. The hint says "A client secret is already set. Leave this blank to keep it". If they submit blank and confirm, the unsaved session secret replaces the stored one in Key Vault. This path existed before, but the masked value used to be on the page and could be revealed with "Show". Now nothing on the form or the summary page shows that a replacement is pending.
   - **Approach:** Clear `thirdPartyOauthConfig` when the form is reached from the Manage page, for example by a query flag or by clearing it in the Manage controller. Or add a non-secret summary row such as "Client secret: will be replaced" or "unchanged". Decision 6 declined a summary row, so this is a trade-off for the team to revisit, not a defect.

2. **The hint wording is misleading on first-time setup after the Change link.** `en.ts:8`, `index.ts:113`
   - **Benefit:** After first-time setup (button "Create"), `hasClientSecret` is true only because the session holds the typed secret. "A client secret is already set" suggests it has been saved. Something like "You have entered a client secret. Leave this blank to keep it…" would be accurate in both cases. Alternatively, choose the text by whether the secret is in the session or in Key Vault.

3. **The summary POST bounce gives no explanation.** `summary/index.ts:41-43`
   - **Benefit:** If no secret is held anywhere, the admin lands back on the form with no error message and no hint. A flash error or a `?error=` that renders "Enter a client secret" would tell them why. This path is rare: it needs tampering or a Key Vault delete in between.

4. **The form POST now makes up to 5 Key Vault calls where it made none before.** `index.ts:63`, `index.ts:107-111`
   - **Benefit:** With no session config, `resolveExistingState` calls `readStoredConfig`. That fetches the four non-secret values only to compute `isExisting`, then throws them away. Form GET is unchanged at 5 calls. Summary POST adds at most 1. The volume is low because this is an admin page, but each call is a network round trip to Key Vault.
   - **Approach:** Acceptable as it is. If it matters, store `isExisting` from the GET in the session, or compute it from `hasOauthClientSecret` plus one other secret.

5. **The controller test assertion on the hint proves nothing.** `index.test.ts:273`
   - **Problem:** `clientSecretReenterHint` is always in the render context because `...en` is spread in. The assertion would pass even if the hint logic were removed. The real coverage is in `index.njk.test.ts:71-76`.
   - **Approach:** Drop the assertion, or keep it only alongside `hasClientSecret: true` and `errors`, which are what drive the template.

6. **`any` used in a test.** `summary/index.test.ts:179` adds a new `(req.session as any)`. Line 192 is an existing one.
   - **Approach:** Cast to `{ thirdPartyOauthConfig?: unknown }` or `Record<string, unknown>`, as `index.test.ts` does.

7. **Subscriber lookup is still duplicated (DRY).** `summary/index.ts:36` repeats the `findThirdPartyUserById ?? legacyThirdPartyUser.findUnique` lookup. `index.ts:98-100` now has it as `findSubscriber`. Consider moving it into `@hmcts/third-party-user`, for example as `findSubscriberIdentity(id)`, so both controllers share it. The plan kept the duplicated session interface, so this is optional.

8. **Form body type is assumed, not checked (existing issue).** `index.ts:53-60`
   - **Problem:** `apps/web/src/app.ts:96` uses `express.urlencoded({ extended: true })`. A posted `clientSecret[]=a` arrives as an array, and `.trim()` then throws a `TypeError`, which gives a 500.
   - **Approach:** Use a `typeof value === "string"` guard, or a small `asString(body.x)` helper. Admin-only and existing behaviour, so low risk.

9. **`autocomplete: "off"` on a password field.** `index.njk:62`
   - **Problem:** Most browsers ignore `off` on `type="password"` and may still autofill a saved site password into "Client secret".
   - **Approach:** Use `"new-password"`, which browsers respect for suppressing autofill of existing credentials. If you change it, update `index.njk.test.ts:54`.

10. **Some error schemas do not match what the API returns.**
    - `docs/api/openapi.yaml:553-592`: the health probes now document `4XX`/`5XX` with `ErrorResponse` (`{ error }`). The `@hmcts-cft/cloud-native-platform` health middleware returns `HealthResponse` (`{ status: "DOWN", ... }`) when unhealthy, not `ErrorResponse`.
    - The same applies to `GET /` in the publisher document. There, gateway-generated 4xx errors come from APIM, not from the app's `{ error }` handlers.
    - **Approach:** For health, reference `HealthResponse` in the `5XX`. Otherwise widen the `Error` response description (`docs/api/openapi.yaml:774`) to say the body shape may vary for gateway errors. Fortify only needs the codes to exist, so this is about the spec being accurate.

11. **No accessibility check on the hint state in E2E.** `e2e-tests/tests/system-admin/third-party-subscriber.spec.ts:186-188`
    - **Approach:** Add `axeCheck` after the Change-link assertions, so the form with the hint (`aria-describedby` on the password input) is scanned in the journey. It costs one line in the existing test.

12. **Legacy subscriber path not tested in the form controller.** `index.test.ts` covers `legacyThirdPartyUser.findUnique` only when it returns `null`. Add one GET test where the legacy lookup returns a subscriber. Branch coverage of `index.ts` is 93.22%.

## ✅ Positive Feedback

- The Fortify taint source is fixed at its root. `hasOauthClientSecret` (`libs/third-party-user/src/oauth-config.ts:19-22`) returns only a boolean, and the controller never calls `getSecret` for `client-secret`. The tests enforce this: `expectNoSecretInRender` in `index.test.ts:401-411` asserts that no `getSecret` call targets `client-secret`.
- "Held" and `isExisting` are both decided on the server. The tampered-field test is at `index.test.ts:280-296`.
- The session config is scoped by subscriber id in both read paths, and tests cover it for GET and POST, including the case where another subscriber's session exists but Key Vault holds a secret for this one.
- The summary POST check (`summary/index.ts:41-43`) means `setSecret` is never called with `undefined`. The test also asserts that no audit metadata is written on the bounce.
- The template tests follow the project rules. They use `createTestEnvironment`/`render` from `@hmcts/test-support`, assert with Cheerio, use `toHaveLength`, and have no AAA comments. They pass a secret in `data` and at the top level and assert it is absent from the HTML (`index.njk.test.ts:47-56`, `summary/index.njk.test.ts:47-53`).
- Secrets in tests are made with `randomBytes` at runtime, as the security requirements say. Fixtures use `example.com` hosts.
- There are no `cy.ts` files, Welsh content or Welsh tests in the System Admin pages.
- Module order follows CLAUDE.md: a constant first, then exports, then helpers in the order they are used, with interfaces at the bottom (`index.ts`). Relative imports use `.js`.
- The publisher document was regenerated, not edited by hand, and it is byte-identical to the generator output.
- The guard test (`libs/api/openapi/spec-security.test.ts`) checks all four files. It rejects `default` as 4xx/5xx coverage (Decision 3) and also guards against a plain-HTTP server coming back.
- The E2E journey was extended in place rather than given a new test, as CLAUDE.md asks.

## Test Coverage Assessment

**Unit tests** (all passing):

| Workspace | Test files / tests | Statements | Branches |
|---|---|---|---|
| `@hmcts/system-admin-pages` | 60 / 652 | **95.57%** | 88.68% |
| `@hmcts/third-party-user` | 6 / 111 | **99.03%** | 98.36% |
| `@hmcts/blob-ingestion` (libs/api) | 12 / 217 | **99.41%** | 92.36% |

All three changed workspaces are above 80%. The changed oauth-config controllers (`index.ts`, `summary/index.ts`) have 100% statement coverage. Branch coverage is 93.22% and 94.44%; the uncovered branches are the `?? ""` defaults at `index.ts:55-58` and one branch at `summary/index.ts:37`.

Unit and template scenarios covered: 1, 2, 3, 4, 5, 6, 7 (unit), 8, 9, 10, 11, 12, 13 and 14 (`committed-publisher-document.test.ts` passes).

**E2E:** the journey is extended at `e2e-tests/tests/system-admin/third-party-subscriber.spec.ts:159-191`. The secret is absent after the validation re-render, the input is empty and the hint shows after "Change Scope", and a blank submit reaches the summary page. **Not run locally** (Docker is down), so it must pass in CI. The journey stops before Confirm by design, so the "Key Vault holds the secret, submit blank" path is covered by unit tests only.

**Accessibility:**
- The existing axe checks cover the empty form, the error re-render and the summary page.
- The state with the hint showing is not scanned (Suggestion 11).
- The template test checks that `aria-describedby` includes `clientSecret-hint` (`index.njk.test.ts:62`), and the error summary links to `#clientSecret`.

Not counted: `@hmcts/web` and `@hmcts/ui-baseline` fail because of unrelated local untracked folders (`apps/web/certs`, `libs/list-types/.claude`).

## Acceptance Criteria Verification

- [x] **OAuth config page never includes the client secret in rendered HTML; existing secret is retained when the field is left blank; unit and template tests cover both**
  - No secret in any render context:
    - `index.ts:20-31`: GET from the session.
    - `index.ts:36-42` with `index.ts:117-136`: GET from Key Vault, with no `client-secret` value read.
    - `index.ts:73-80`: POST re-render.
    - `summary/index.ts:16-25`: summary GET.
  - Template: `index.njk:57-64`, with no `value`.
  - Kept when blank:
    - `index.ts:70`: required only when nothing is held.
    - `index.ts:83-88`: the session secret is kept.
    - `summary/index.ts:41-50`: Key Vault is left alone when no new secret is entered.
  - Unit tests:
    - `index.test.ts:124-148`, `239-256`, `333-366`, plus `expectNoSecretInRender` at `401-411`.
    - `summary/index.test.ts`: "should never pass the client secret to the template", "should keep the stored client secret when the session holds none".
  - Template tests: `index.njk.test.ts:47-94` and `summary/index.njk.test.ts:47-53`.
- [x] **OpenAPI spec declares its security scheme and global requirement**
  - `docs/api/openapi.yaml:93-94` has a root `security: [{ azureAd: [] }]`. The schemes are declared at `docs/api/openapi.yaml:595-618`.
  - The publisher document already had a root `bearerAuth`.
  - The OTP and testing-support specs already had a root `security`.
  - The guard test checks this for all four specs: `libs/api/openapi/spec-security.test.ts:40-50`.
  - The plain-HTTP server has been removed (Credential Leakage, Decision 2): `docs/api/openapi.yaml:33-35`, checked by `spec-security.test.ts:52-58`.
- [x] **Error responses defined in all flagged specs**
  - `docs/api/openapi.yaml`: `146-149`, `196-197`, `477-478`, `536-537`, `553-592`, and the `Error` component at `774-784`.
  - `infrastructure/resources/swagger/api-swagger.json`: regenerated, with `GET /` now having `4XX`/`5XX`.
  - `infrastructure/resources/otp/swagger/api-swagger.json:36-38` and `Error` at `127-135`. `POST /notify/otp` already had 4xx and 5xx codes.
  - `infrastructure/resources/testing-support/swagger/api-swagger.json`: `5XX` on all four operations.
  - The guard test requires a 4xx and a 5xx on every operation and rejects `default` on its own: `spec-security.test.ts:20-38`, `61-67`.
- [ ] **Next Fortify scan shows these findings as Fixed**: can only be checked after merge, on the nightly FoD scan (Task 18). It is listed under CRITICAL as a post-merge verification item. Expect 46920860 to need a "Not an Issue" audit, because of `security: []` on the deliberately open operations.

**Tally:** 3 `[x]`, 0 `[~]`, 1 `[ ]` (post-merge only).

## Next Steps

- [ ] Get the E2E job (`third-party-subscriber.spec.ts`) passing in CI before merge (HIGH 1)
- [ ] Optionally address Suggestions 1–3. The stale-session secret and the hint wording are the ones most worth a decision.
- [ ] Optionally tidy the tests: Suggestions 5, 6, 11 and 12
- [ ] Commit the changes, including the untracked test files and `docs/tickets/2071/`, and raise the PR
- [ ] After merge: check the nightly FoD scan, and audit the residual findings (46920860, label-key sources) as "Not an Issue" with reasons (CRITICAL 1, Task 18)

## Overall Assessment

**NEEDS CHANGES**

This verdict comes from the review rules, not from defects in the code: one criterion can only be verified after merge, and the E2E changes have not been run. The implementation fixes both Fortify finding groups correctly and follows every DECISION in the plan. I found no correctness, security or accessibility bugs in the edge cases I was asked to check. Once the E2E job passes in CI, this is fit to merge. Track the Fortify re-scan as a post-merge step.

## Follow-up fixes (after review)

- **Suggestion 1 (stale session secret):** fixed. The summary page's Change and Back links go to `oauth-config?change=true`. Form GET only uses the session config when `change=true`. Any other way in (for example from Manage) deletes `thirdPartyOauthConfig` and reads Key Vault, so an abandoned unsaved secret can no longer be saved without the admin seeing it.
- **Suggestion 2 (misleading hint):** fixed. When the secret is only in the session, the hint reads "You have entered a client secret. Leave this blank to keep it, or enter a new one to replace it." (`clientSecretEnteredHint`). "A client secret is already set…" is kept for a secret stored in Key Vault.
- **Suggestion 5:** removed the assertion that could never fail. A POST test now checks the hint choice through the `clientSecretHint` override.
- **Suggestion 6:** replaced `as any` in `summary/index.test.ts` with `{ thirdPartyOauthConfig?: unknown }`.
- **Suggestion 9:** set `autocomplete: "new-password"`.
- **Suggestion 11:** the E2E journey runs `axeCheck` on the form with the hint showing.
- **Suggestion 12:** added a GET test for a legacy subscriber.
- Suggestions 3, 4, 7, 8 and 10 are not addressed.
