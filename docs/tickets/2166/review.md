# Code Review: Issue #2166

## Summary

#2166 aligns `/accessibility-statement` with pip-frontend. It fixes the empty `<h1>`, removes the resolved WCAG 2.4.2 page-titles item, and updates the "last reviewed" date in English and Welsh. The change is small and correct:

- One line of the template changed: `{{ title }}` instead of `{{ cy.title if locale == "cy" else en.title }}`.
- Two locale files changed.
- The template test was reworked so it renders the page the way the middleware does.
- One new E2E journey was added.

Biome reports no issues on the six changed files. The template, controller and web-core unit tests all pass.

The only gap is evidence that the new E2E spec passes. I tried to run it and it did not start: Playwright's `webServer` timed out after 120 s on this heavily loaded machine. There is no earlier run artefact. `tasks.md` says `yarn test:e2e` was run, but no output was kept. Until there is a green E2E run, two acceptance criteria are only partly evidenced: "E2E tests pass" and "Axe check passes". The code does not need to change. A passing E2E run (local or CI) is all that stands between this and approval.

Files reviewed:
- `apps/web/src/pages/(core)/accessibility-statement/index.njk`
- `apps/web/src/pages/(core)/accessibility-statement/index.njk.test.ts`
- `libs/web-core/src/locales/accessibility-statement/en.ts`
- `libs/web-core/src/locales/accessibility-statement/cy.ts`
- `e2e-tests/tests/accessibility-statement.spec.ts` (new)

## 🚨 CRITICAL Issues

None.

Security check: the template does not use `| safe` anywhere (`index.njk:1-82`). Every locale string, including link text and URLs, is output through Nunjucks autoescaping, and the locale strings contain no HTML. External links keep `rel="noopener noreferrer"`. This change adds no XSS risk.

## ⚠️ HIGH PRIORITY Issues

1. **No evidence that the new E2E spec passes** (`e2e-tests/tests/accessibility-statement.spec.ts:8-27`)
   - **Impact**: AC 7 ("E2E tests pass") and AC 8 ("Axe check on the page passes") rest on this spec. The template tests prove the h1 renders. Only the E2E run proves the real middleware chain and axe (including `empty-heading`) pass on the live page.
   - **What happened**: `npx playwright test tests/accessibility-statement.spec.ts` built the assets, then failed with `Timed out waiting 120000ms from config.webServer` (load on this machine). `e2e-tests/test-results/.last-run.json` holds no earlier result.
   - **Recommendation**: run `yarn test:e2e --grep "accessibility statement"` against a running dev server (`reuseExistingServer` is on locally), or rely on the PR's CI E2E job, and record the result in the PR. If the spec is green, nothing else needs to change.

## 💡 SUGGESTIONS

1. **Footer selector**, `e2e-tests/tests/accessibility-statement.spec.ts:10`. `page.locator(".govuk-footer")` is a CSS class locator. `page.getByRole("contentinfo")` follows the role-first selector priority in `.claude/rules/e2e-testing.md`. The current form matches `page-structure.spec.ts:48`, so this is optional.
2. **Language toggle scope**, `e2e-tests/tests/accessibility-statement.spec.ts:19`. `getByRole("link", { name: "Cymraeg", exact: true })` is page-wide. It is unambiguous today because `exact: true` excludes the landing page's "Welsh (Cymraeg)" link, and this test is not on `/` when it clicks. Scoping it to the phase banner, as `page-structure.spec.ts:41` does, would protect it if another "Cymraeg" link ever appears.
3. **Absence assertions are text-wide**, spec `:15` and `:24`, and template test `:103`, `:112`, `:120`, `:128`. `getByText("2.4.2")` / `not.toContain("2.4.2")` check the whole page. They are only reliable because each one runs after a positive assertion that waits for the page (the h1 check). That ordering is correct now, so keep it if you edit these lines.
4. **Template test does not include `res.locals` or `pageTitle`**, `index.njk.test.ts:23-25`. `renderInterceptorMiddleware` (`libs/web-core/src/middleware/i18n/locale-middleware.ts:127-137`) builds `{ ...res.locals, ...selectedContent, ...otherContent }`. The helper reproduces the important part: the selected locale's keys at the top level, with no `en`/`cy`. Reverting line 5 to `en.title` would now fail `:45` and `:140`. The helper leaves out `pageTitle` and the globals, so the browser `<title>` is not covered by template tests. That is out of scope for this ticket, but you could pass `pageTitle: content.title` to make the mirror closer.
5. **Shallow locale parity**, `index.njk.test.ts:171-185`. Parity is checked on the top-level keys, the `sections` keys and two array lengths. A recursive key-parity check would catch nested drift, for example a missing `contentSuffix` in Welsh. This gap existed before the change.
6. **Optional controller coverage**, `apps/web/src/pages/(core)/accessibility-statement/index.test.ts`. The plan offered an optional `pageTitle` assertion for `res.locals.locale = "cy"`. This is why branch coverage for the page is 75% (`res.locals.locale || "en"` and the `cy` ternary). It is low value, so it is optional.
7. **Untagged E2E test**. The spec runs on every PR. This is deliberate, as a regression guard for the h1, and it is a single short journey. Note that the team has recently moved some journeys to `@nightly` (a7a835601), in case PR run time is a concern.

## ✅ Positive Feedback

- The root cause is fixed with the smallest correct change. `index.njk:5` now uses the same `{{ title }}` pattern as `cookie-policy` / `cookie-preferences`. The controller (`index.ts:7-11`) already passes the shape the interceptor expects, so leaving it unchanged was right.
- The template test now catches the original bug. `renderPage` (`index.njk.test.ts:23-25`) never passes `en`/`cy`, and the h1 assertions use exact `.trim()` + `toBe` (`:45`, `:140`) instead of `toContain`, which an empty h1 would have passed.
- `nonComplianceItems` (`:27-32`) scopes the count to the `ul` after the non-compliance `h4`. A plain `ul.govuk-list--bullet li` selector would count 5 items. The tests use `toHaveLength`, structural Cheerio queries, and no AAA comments, as `.claude/rules/testing.md` asks.
- Hardcoded expected values (`WCAG_22_URL`, the literal date sentences at `:118`, `:126`) mean a wrong edit to the locale file is caught, rather than the test agreeing with itself.
- The E2E spec follows the one-journey rule. It reaches the page through the footer link and switches language with the real Cymraeg toggle (not `?lng=cy`). It checks the h1, date, absence of 2.4.2 and WCAG22 href in both languages, and runs axe inline after each language.
- The targeted `withRules(["empty-heading", "page-has-heading-one"])` scan (`spec:35`) correctly covers the gap in the WCAG-tag-only `axeCheck` helper (`e2e-tests/utils/axe-helper.ts:9`), without changing the shared helper. The comment at `:34` explains why, which is the kind of comment CLAUDE.md allows.
- The Welsh content keeps "â Chanllawiau" and the `WCAG22` URL, as the ticket asks. The removed item and the date change are the same in en and cy.
- `.js` imports, constant ordering (constants at the top, helper after the describe), no `any`, and Biome is clean.

## Test Coverage Assessment

- **Unit tests**: `apps/web/src/pages/(core)/accessibility-statement`. There are 2 files and 19 tests, all passing (`index.njk.test.ts` and the unchanged `index.test.ts`). `libs/web-core` has 46 files and 452 tests, all passing.
- **Template tests**: good. Every rendering test uses the middleware-shaped context. There are exact h1 checks in EN and CY, checks that exactly one non-compliance item is shown, review-date checks (new date present, old date absent), and a WCAG22 href check in both languages. The issues-length parity test is new.
- **E2E tests**: there is one well-structured journey (EN, then the Cymraeg toggle, then CY). I could not run it: Playwright's `webServer` timed out at 120 s. There is no evidence that it passes.
- **Accessibility tests**: inline axe runs twice (EN and CY), with the WCAG tag set plus the targeted `empty-heading` / `page-has-heading-one` rules. They are sound in design but have not been run.
- **Statement coverage** (measured here):
  - `libs/web-core` (whole workspace, `npx vitest run --coverage`): **94.41%** statements (389/412). The locale files are plain data.
  - `apps/web`, **this page only** (`npx vitest run --coverage "src/pages/(core)/accessibility-statement"`): **100%** statements (4/4), 75% branches. This is a per-page figure, not the workspace figure. I did not run whole-workspace coverage for `apps/web` because it is impractically slow here.
  - Neither is below 80%.

**Unrelated suite failures**: the implementer reports that the full `yarn test` run failed in `ui-baseline` (timeouts) and in `apps/web` (timeouts, and the `tlsClientError` assertion in `server.test.ts`). They say these also fail without the change. None of those files is touched by this change. I did not re-run the full suite to confirm they fail on a clean tree, so treat "pre-existing" as the implementer's claim.

## Acceptance Criteria Verification

- [x] `/accessibility-statement` shows an h1 "Accessibility statement": `apps/web/src/pages/(core)/accessibility-statement/index.njk:5`, `libs/web-core/src/locales/accessibility-statement/en.ts:2`, asserted exactly in `index.njk.test.ts:45` (passing). The E2E check is at `accessibility-statement.spec.ts:13`.
- [x] `/accessibility-statement?lng=cy` shows an h1 "Datganiad hygyrchedd": `index.njk:5`, `cy.ts:2`, asserted exactly in `index.njk.test.ts:140` (passing). The E2E check is at `spec:22`.
- [x] The WCAG 2.4.2 page-titles item is gone in both languages: `en.ts:82-84` and `cy.ts:83-85` each have one item. Asserted by `index.njk.test.ts:97-113` (one `li`, no "2.4.2") and the parity check at `:183-185`. The E2E checks are at `spec:15` and `spec:24`.
- [x] English shows "It was last reviewed on 26 February 2026.": `en.ts:98`, asserted (with the old date absent) in `index.njk.test.ts:115-121`. The E2E check is at `spec:14`.
- [x] Welsh shows "Fe'i hadolygwyd ddiwethaf ar 26 Chwefror 2026.": `cy.ts:99`, asserted (with the old date absent) in `index.njk.test.ts:123-129`. The E2E check is at `spec:23`.
- [x] The WCAG link still points to `https://www.w3.org/TR/WCAG22/`: `en.ts:74`, `cy.ts:75`, asserted against a literal in `index.njk.test.ts:88` and `:94`. The E2E checks are at `spec:16` and `spec:25`.
- [~] en/cy key parity is kept; unit, template and E2E tests pass.
  - **Done**: the parity tests pass (`index.njk.test.ts:171-185`). The unit and template tests pass (19/19 for the page and 452/452 for web-core).
  - **Missing**: no evidence that the new E2E spec passes. My run failed to start (webServer timeout), and no earlier result exists. The unrelated full-suite failures in `ui-baseline` and `apps/web` `server.test.ts` are said to pre-exist, but I did not confirm that on a clean tree.
- [~] Axe check on the page passes (an empty h1 fails "empty heading" checks).
  - **Done**: the empty h1 is fixed (`index.njk:5`). The spec runs the WCAG scan plus the targeted `empty-heading` / `page-has-heading-one` rules in both languages (`spec:30-37`).
  - **Missing**: the scan has not been run successfully, so a pass is not demonstrated.

## Next Steps

- [ ] Run `e2e-tests/tests/accessibility-statement.spec.ts` against a running server (or let CI run it) and record the green result. This closes AC 7 and AC 8.
- [ ] Optional: confirm the `ui-baseline` / `server.test.ts` failures on a clean `master` checkout, so the "pre-existing" claim is verified.
- [ ] Optional: suggestions 1, 2 and 4 to 6.

## Overall Assessment

**NEEDS CHANGES**

The implementation is correct and complete, and I found no code defects. It is held at NEEDS CHANGES only because two acceptance criteria (E2E pass, axe pass) are not yet evidenced. A green run of the new spec is enough to move this to **APPROVED** with no code changes.

## Addendum (2026-12-23): E2E evidence

The high-priority item has been resolved without code changes. With `yarn dev` running, the server returned `<h1 class="govuk-heading-l">Accessibility statement</h1>`, and `node run-with-credentials.js tests/accessibility-statement.spec.ts --project=chromium` (run from `e2e-tests/`) reported **1 passed (21.4s)**. This covers the `axeCheck` scan and the targeted `empty-heading` / `page-has-heading-one` scan in English and Welsh. ACs 7 and 8 are now met for the tests this change touches. The unrelated `ui-baseline` and `apps/web` suite failures noted above still stand and have not been confirmed on a clean checkout.

**Revised Overall Assessment: APPROVED**
