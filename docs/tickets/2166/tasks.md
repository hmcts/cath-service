# Tasks: #2166 Align accessibility statement with pip-frontend

## Implementation Tasks

- [x] `apps/web/src/pages/(core)/accessibility-statement/index.njk` line 5: replace `{{ cy.title if locale == "cy" else en.title }}` with `{{ title }}`
- [x] `libs/web-core/src/locales/accessibility-statement/en.ts`: remove the WCAG 2.4.2 page-titles item from `sections.nonAccessible.nonCompliance.issues`
- [x] `libs/web-core/src/locales/accessibility-statement/en.ts`: change "6 March 2025" to "26 February 2026" in `preparation.content[0]`
- [x] `libs/web-core/src/locales/accessibility-statement/cy.ts`: remove the WCAG 2.4.2 page-titles item from `sections.nonAccessible.nonCompliance.issues`
- [x] `libs/web-core/src/locales/accessibility-statement/cy.ts`: change "6 Mawrth 2025" to "26 Chwefror 2026" in `preparation.content[0]`
- [x] `index.njk.test.ts`: add a `renderPage(content, locale)` helper that renders `{ ...content, locale }` with no `en`/`cy` keys, and use it in every rendering test (scenario 3)
- [x] `index.njk.test.ts`: assert the h1 text exactly (`.trim()` + `toBe`) for `en.title` and `cy.title` (scenarios 1, 2)
- [x] `index.njk.test.ts`: assert the non-compliance list (scoped to the `ul` after the `nonCompliance.heading` h4) has one `li` with the 1.3.1 text, and that `2.4.2` is absent, in EN and CY (scenarios 1, 2)
- [x] `index.njk.test.ts`: assert the new review date is present and the old date absent, in EN and CY (scenarios 1, 2)
- [x] `index.njk.test.ts`: assert `a[href="https://www.w3.org/TR/WCAG22/"]` exists, in EN and CY (scenarios 1, 2)
- [x] `index.njk.test.ts`: add an `issues` length parity test next to the existing key-parity tests (scenario 4)
- [x] Confirm `index.test.ts` passes unchanged (scenario 5)
- [x] ~~Create `e2e-tests/tests/accessibility-statement.spec.ts` with one journey test: footer link, exact h1, new date, no `2.4.2`, WCAG22 href, `axeCheck` and the targeted `withRules(["empty-heading", "page-has-heading-one"])` scan, then repeat in Welsh (scenarios 6, 7)~~ Removed after PR review: no E2E test for a static page
- [x] Run `yarn lint:fix`, `yarn test` and `yarn test:e2e` from the repo root, and fix any failures
