# Plan: #2166 Align accessibility statement with pip-frontend

## 1. Technical Approach

This is a content and bug fix for an existing page. There is no new view, route or lib.

- **Empty h1:** the template reads `en.title` / `cy.title`. At runtime `renderInterceptorMiddleware` (`libs/web-core/src/middleware/i18n/locale-middleware.ts`, lines 127-137) sees both `en` and `cy` in the render options. It removes them and spreads the selected locale's keys to the top level, so `en` and `cy` are undefined in the template and the h1 renders empty. Switch to `{{ title }}`, which is what `cookie-policy/index.njk:29` and `cookie-preferences/index.njk:38` do. `translationMiddleware` strips `title` from the *global* translations, but the interceptor then spreads the *page* locale object, so the page's `title` is available at the top level.
- **Content:** remove `sections.nonAccessible.nonCompliance.issues[1]` (WCAG 2.4.2 page titles) and change the "last reviewed" date in `libs/web-core/src/locales/accessibility-statement/{en,cy}.ts`.
- **Tests:** change the template test so it renders with the context the middleware actually produces (locale keys at the top level, no `en`/`cy` objects). The current test passes `{ ...en, en, cy, locale }`, which hides the bug. Add one E2E journey, because no existing E2E test visits this page.

Verified against the code:
- Line 5 is the only `en.` / `cy.` / `locale` reference in `index.njk`. Every other binding already uses top-level `sections.*` / `backToTop`, which is why the rest of the page renders.
- The controller (`index.ts`) passes `en`, `cy` and `pageTitle: t.title`. That is the right shape for the interceptor, so the controller does not change.
- Issues are rendered with `{% for issue in sections.nonAccessible.nonCompliance.issues %}<li>…</li>` inside a `govuk-list--bullet`. With one item it renders a single-item bullet list, which is valid and matches pip's single entry.
- Only line 5 of the template, the two locale files and the tests need to change.

## 2. Implementation Details

**TEMPLATE SOURCE:** n/a — existing page `apps/web/src/pages/(core)/accessibility-statement/`; this is a content-alignment and bug fix, no new view. The upstream reference for content is pip-frontend `src/main/resources/locales/{en,cy}/accessibility-statement.json` (already compared by the ticket author).

### `apps/web/src/pages/(core)/accessibility-statement/index.njk`
Line 5:
```njk
<h1 class="govuk-heading-l">{{ title }}</h1>
```

### `libs/web-core/src/locales/accessibility-statement/en.ts`
- Delete line 84, the "Page titles are not specific … end of April 2025." item, so `issues` has only the 1.3.1 item.
- Line 99: change `"… It was last reviewed on 6 March 2025."` to `"… It was last reviewed on 26 February 2026."`.

### `libs/web-core/src/locales/accessibility-statement/cy.ts`
- Delete line 85, the "Nid yw teitlau tudalennau … Ebrill 2025." item.
- Line 100: change `"… Fe'i hadolygwyd ddiwethaf ar 6 Mawrth 2025."` to `"… Fe'i hadolygwyd ddiwethaf ar 26 Chwefror 2026."`.
- Leave `wcagUrl` (`WCAG22`), "â Chanllawiau" and the straight apostrophes unchanged, as the ticket says.

### `apps/web/src/pages/(core)/accessibility-statement/index.njk.test.ts`
- Add a helper that matches the interceptor's output: `renderPage(content, locale)` returns `render(env, TEMPLATE, { ...content, locale })`. It must never pass `en` or `cy` keys. Use it in every rendering test. Change the two tests that currently pass `{ ...en, en, cy, locale }` / `{ ...cy, en, cy, locale }`.
- Assert the h1 with an exact match, not `toContain` (`toContain("")` would pass on an empty h1). Use `expect($("h1").text().trim()).toBe(en.title)` and the same for `cy.title`.
- Add a test that the "non-compliance" list has exactly one `li` (`toHaveLength(1)`) with the 1.3.1 text, and that no text contains `2.4.2` (EN and CY). To scope it, select the `ul` that follows the `h4` whose text is `nonCompliance.heading` (cheerio: `$("h4").filter(...).next("ul").find("li")`).
- Add a test that the preparation paragraph shows the new date (EN: `26 February 2026`, CY: `26 Chwefror 2026`) and not the old one.
- Strengthen the WCAG link assertion: `a[href="https://www.w3.org/TR/WCAG22/"]` exists in both languages. Use a literal so that changing the locale value is caught.
- Keep the existing locale-parity tests. Add `expect(en.sections.nonAccessible.nonCompliance.issues).toHaveLength(cy.sections.nonAccessible.nonCompliance.issues.length)`.

### `apps/web/src/pages/(core)/accessibility-statement/index.test.ts`
No change needed. It asserts `en.title` / `cy.title` on the controller's render args, which stays correct. Optionally add `pageTitle: "Accessibility statement"` / `"Datganiad hygyrchedd"` (with `res.locals.locale = "cy"`) to cover the `t` branch. This is not needed for the AC.

### E2E: `e2e-tests/tests/accessibility-statement.spec.ts` (new, one test)
> **Dropped after PR review (#2190):** the reviewer asked for no E2E test, because this is a static page and the template tests already check its content, including the exact h1 in both languages. The steps below are kept for the record only.

No existing E2E test visits `/accessibility-statement`. `page-structure.spec.ts:60` only checks that the footer link `href` exists. Add a single journey test, untagged so it runs on PRs as a regression guard for the h1:
1. `goto("/")`, click the footer link "Accessibility statement", and expect the URL `/accessibility-statement`.
2. `getByRole("heading", { level: 1 })` has the exact text "Accessibility statement".
3. Expect the text "It was last reviewed on 26 February 2026." to be visible. Expect the text `2.4.2` to have count 0. Expect the WCAG link (`getByRole("link", { name: /Web Content Accessibility Guidelines version 2.2/ })`) to have `href` `https://www.w3.org/TR/WCAG22/`.
4. Run `axeCheck(page).analyze()` and expect no violations.
5. Run a targeted best-practice scan: `new AxeBuilder({ page }).withRules(["empty-heading", "page-has-heading-one"]).analyze()` and expect no violations (see section 3).
6. Click the "Cymraeg" toggle (or `goto("/accessibility-statement?lng=cy")`). The h1 is "Datganiad hygyrchedd", "Fe'i hadolygwyd ddiwethaf ar 26 Chwefror 2026." is visible, and `2.4.2` has count 0. Repeat both axe scans.

## 3. Error Handling & Edge Cases

- **Axe does not catch the empty h1 by default (discrepancy with the AC).** In axe-core, `empty-heading` is tagged `best-practice` only (`node_modules/axe-core/axe.js:32760`). The shared `axeCheck` helper (`e2e-tests/utils/axe-helper.ts`) filters on WCAG tags only, so the current broken page would *pass* `axeCheck`. The E2E test must also assert the h1 text exactly and run the targeted `withRules(["empty-heading", "page-has-heading-one"])` scan. Do not change the shared helper: adding `best-practice` globally could break other suites, which is out of scope.
- **Middleware context shape in tests:** the template test must not pass `en`/`cy`. If it does, a regression back to `en.title` would pass again. The helper in section 2 enforces this.
- **Single-item list:** a `for` loop over a one-element array renders one `<li>`. There is no `loop.first`/`loop.last` logic on this list, so nothing changes. The preparation section uses `loop.last` on its own array, which is unaffected.
- **Bullet selector overlap:** the existing tests use `ul.govuk-list--bullet li`, which matches both the features list and the issues list. The new issue-count assertion must be scoped to the non-compliance list, not this broad selector. Otherwise the count is 5, not 1.
- **Browser `<title>`:** this is already correct through `pageTitle: t.title`. It is untouched.

## 4. Acceptance Criteria Mapping

| AC | How satisfied | Verified by |
|----|---------------|-------------|
| `/accessibility-statement` h1 "Accessibility statement" | `{{ title }}` in template | Template test (exact h1, middleware-shaped context), E2E step 2 |
| `?lng=cy` h1 "Datganiad hygyrchedd" | Same, interceptor selects `cy` | Template test (cy), E2E step 6 |
| 2.4.2 page-titles item gone in both languages | Remove `issues[1]` from en.ts and cy.ts | Template test (one `li`, no `2.4.2`), parity length test, E2E steps 3 and 6 |
| EN "It was last reviewed on 26 February 2026." | en.ts `preparation.content[0]` | Template test, E2E step 3 |
| CY "Fe'i hadolygwyd ddiwethaf ar 26 Chwefror 2026." | cy.ts `preparation.content[0]` | Template test, E2E step 6 |
| WCAG link still `https://www.w3.org/TR/WCAG22/` | No change to `wcagUrl` | Template test (literal href, both locales), E2E step 3 |
| en/cy parity; unit, template, E2E pass | Same keys removed from both files | Existing parity tests, issues-length parity, `yarn test`, `yarn test:e2e` |
| Axe passes (empty h1) | Non-empty h1 | E2E steps 4-5 (WCAG scan plus the targeted `empty-heading` rule, because the default helper does not run it) |

## 5. Test Scenarios

1. **Template, English (middleware-shaped context):** the h1 is exactly `en.title`. The non-compliance list has one item (1.3.1). There is no `2.4.2`. The new review date is present and the old one is absent. The WCAG22 href is present.
2. **Template, Welsh (middleware-shaped context):** the same as 1 with `cy`.
3. **Template, regression guard:** every rendering test uses the helper with no `en`/`cy` keys, so reverting line 5 to `en.title` fails the h1 tests.
4. **Locale parity:** the existing key-parity tests still pass, and the `issues` arrays have equal length.
5. **Controller unit test:** the existing `index.test.ts` still passes unchanged.
6. **E2E journey (EN, then CY):** footer link, page, h1, date, no 2.4.2, WCAG link, axe (WCAG plus `empty-heading`), then the same in Welsh.
7. **Error path (not named in the AC):** the axe `empty-heading` rule is run explicitly, because the default helper would let an empty heading through.

## CLARIFICATIONS NEEDED

None. Resolved in review: the E2E spec was removed (see section 2). Original note: the E2E test is a new single-journey spec, because no existing journey visits the page. It is untagged, so it runs on PRs rather than nightly only. If the team prefers, the same steps could be appended to the first test in `page-structure.spec.ts`, which already ends at the footer links.
