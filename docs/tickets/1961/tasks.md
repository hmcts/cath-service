## Implementation Tasks

- [x] Add `noResultsHeader`, `noResultsText`, `noResultsSpellingText`, `noResultsAzLinkText` to `apps/web/src/pages/(public)/search/en.ts` (strings from plan section 2)
- [x] Add the same keys with the pip-frontend Welsh strings to `apps/web/src/pages/(public)/search/cy.ts`
- [x] In `apps/web/src/pages/(public)/search/index.ts`, pass `noResultsError: true` in the POST failure-branch render only
- [x] In `apps/web/src/pages/(public)/search/index.njk`, add the `{% if noResultsError %}` block (`id="no-results"`, `h2.govuk-heading-s`, `p.govuk-body`, `ul.govuk-list.govuk-list--bullet`, link to `/courts-tribunals-list`) straight after the A-Z link paragraph
- [x] Unit U1/U2: extend the POST failure `it.each` and the Welsh failure test in `index.test.ts` to expect `noResultsError: true`
- [x] Unit U3/U4: assert GET (with and without `locationId`) leaves out `noResultsError`, and a valid POST redirects without rendering
- [x] Template T1: the block renders English header, text, spelling item and A-Z link with `href="/courts-tribunals-list"` when `noResultsError` is true
- [x] Template T2: the block is absent when `noResultsError` is not set, including when `errors` is present
- [x] Template T3: the block renders Welsh strings with the `cy` locale
- [x] Template T4: the block comes after the A-Z link paragraph
- [x] Template T5: add the 4 new keys to the `requiredKeys` list (the en/cy parity test already exists)
- [x] E2E E1: extend "user sees validation error when submitting without selecting a location" to assert the no-results heading, spelling text and A-Z link href before the existing axe check, and assert the block is hidden after the recover-and-Back step
- [x] E2E E2: extend the "@nightly" Welsh test to assert the Welsh no-results heading and link before the existing Welsh axe check
- [x] E2E E3: in E1, add a step that types unmatched text, presses Continue and asserts the block is visible (drop it if clarification 4 says unit coverage is enough)
- [x] Run `yarn lint:fix`, then `yarn test` for `apps/web`, then the search E2E spec, and fix any failures
