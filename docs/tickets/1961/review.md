# Code Review: Issue #1961

## Summary

The change adds the OG CaTH "There are no matching results." guidance to `/search` when a POST fails validation. It is small and matches the plan: one flag in the controller failure branch, one conditional block in the template, four new strings in each locale file, plus unit, template and E2E coverage. No new routes, schema, dependencies or user-supplied data rendered into the block.

All `apps/web` unit tests pass (421 files, 4806 tests). Biome reports no issues on the changed files. `apps/web` statement coverage is 96.1%, and the search page folder is at 100% statements.

The plan's CLARIFICATIONS NEEDED are still open. The implementation used the plan defaults: no nested grid wrapper, block shown for empty submissions, Welsh E2E check only in the `@nightly` test, and an unmatched-text E2E step included. None of these block approval, but product should confirm them before merge.

Files reviewed:
- `apps/web/src/pages/(public)/search/index.ts`
- `apps/web/src/pages/(public)/search/index.njk`
- `apps/web/src/pages/(public)/search/en.ts`
- `apps/web/src/pages/(public)/search/cy.ts`
- `apps/web/src/pages/(public)/search/index.test.ts`
- `apps/web/src/pages/(public)/search/index.njk.test.ts`
- `e2e-tests/tests/search.spec.ts`

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **"Double check your spelling" is shown, but the user's text is gone** (`index.njk:41-42`, `index.ts:41-47`)
   - The input value is only filled from `preselectedLocation`, which the POST failure branch never passes. Both with JS (the autocomplete is rebuilt with an empty `defaultValue`) and without JS, whatever the user typed is cleared on re-render. The new guidance tells them to check their spelling, but they can no longer see what they typed. The GOV.UK validation pattern says to keep the user's answer when showing an error.
   - This behaviour existed before this change, but the new guidance makes it more noticeable. Raise a follow-up ticket: pass the submitted display text back (escaped by Nunjucks autoescape, as it is now) and use it as the input `value`.

2. **Error message wording for unmatched text** (`en.ts:5`, `index.ts:44`)
   - When text does not match a court, the error still says "Please enter a court or tribunal name". With the new block, the page now shows both "enter a name" and "no matching results" for the same submission. This ties into Clarification 2. GOV.UK error-message guidance would also drop "Please". This is out of scope here and needs a product decision.

3. **What the E2E unmatched-text step actually covers** (`e2e-tests/tests/search.spec.ts:128-134`)
   - With JS on, `onConfirm` and the `change` handler (`apps/web/src/assets/js/search-autocomplete.ts:107-142`) set the hidden `locationId` to `""` for unmatched text. So this step sends the same empty POST as the first submission, not the `NaN` or unknown-ID path. The step is still useful because it checks the UI. The real proof for the non-numeric and unknown-ID branches is the unit `it.each` at `index.test.ts:116-135`. Consider changing the comment at line 128 so nobody assumes the E2E covers the server-side `NaN` path.

4. **Welsh no-results check only runs nightly** (`e2e-tests/tests/search.spec.ts:150, 195-199`)
   - The Welsh assertions are in the `@nightly` test, so a regression in the Welsh block would not be caught on PR runs. The template test (`index.njk.test.ts:171-183`) partly makes up for this. This is Clarification 3. If PR-time coverage matters, add a short `?lng=cy` empty-submit check to the non-nightly validation test.

5. **The Welsh template test is looser than the English one** (`index.njk.test.ts:171-183`)
   - It does not assert `expect(block).toHaveLength(1)` or `toHaveLength(2)` on the list items, and it uses bare `h2`, `p`, `li` and `a` selectors instead of the class-qualified selectors the English test uses (lines 149-159). It would still fail if the block were missing, because the text would be empty, but matching the English test makes the intent clearer.

6. **Ordering assertion** (`index.njk.test.ts:188-189`)
   - `expect(preceding.find(...).text()).toContain(en.azListLink)` works. Adding `expect(preceding.find('a[href="/courts-tribunals-list"]')).toHaveLength(1)` first would give a clearer failure and follows the rule to prefer `toHaveLength`.

7. **AAA consistency in unit tests** (`index.test.ts:89-102` vs `106-151`)
   - The new GET `it.each` uses Arrange/Act/Assert comments. The existing POST tests extended in this change do not. `.claude/rules/testing.md` requires AAA for all unit tests. This is a minor gap that was already there. Add the comments to the POST tests you touched while you are in the file.

8. **Layout deviates from the ticket snippet** (`index.njk:59-68`)
   - The ticket's snippet nests a `govuk-grid-row` / `govuk-grid-column-full` wrapper. The implementation drops it and keeps the block inside the existing two-thirds column. That is the right call, because a row nested in a column adds nothing here, but it is Clarification 1 and should be confirmed.

9. **Screen-reader discoverability** (`index.njk:13-18, 59-68`)
   - Focus moves to the error summary, which only lists "Please enter a court or tribunal name". The guidance is at the bottom of the column after the form and the A-Z link, so screen-reader users only find it by reading on or browsing headings. The `h2` helps heading navigation, so this is acceptable for WCAG. Optional: put the block nearer the field, or confirm the placement with the content designer. The ticket explicitly asks for it below the A-Z link, so leave it unless research says otherwise.

## ✅ Positive Feedback

- Small, focused change. The flag is set in exactly one place, the single failure branch (`index.ts:40-48`), so GET and a successful redirect cannot show the block by accident.
- Uses GOV.UK classes (`govuk-heading-s`, `govuk-body`, `govuk-list govuk-list--bullet`, `govuk-link`) instead of the pip-frontend `no_padding` markup, as the ticket asked.
- The A-Z link correctly points to `/courts-tribunals-list`, not pip-frontend's `/alphabetical-search`.
- The heading order is correct: an `h2` under the page `h1`. The link text makes sense on its own.
- Works without JS: the block is server-rendered, with no client-side dependency.
- All output goes through Nunjucks autoescaping. No user input is shown in the new block, so there is no new XSS surface.
- The Welsh strings come from the pip-frontend locale, as the ticket required. "Wirio" correctly takes the soft mutation after "Gallwch".
- The template tests use Cheerio structural assertions, `toHaveLength` and no AAA comments, and they check the block both present and absent, including "errors present without the flag" (`index.njk.test.ts:162-169`).
- The E2E changes extend the existing journeys instead of adding new tests. They check that the block is gone after recover-and-Back (`search.spec.ts:147`), and they run the existing axe scans with the block on the page.
- Kept the separate `noResultsFound` key that the autocomplete uses.

## Test Coverage Assessment

- **Unit tests**: `index.test.ts` covers the failure branch with `noResultsError: true` for an empty, an unknown (`999`) and a non-numeric (`invalid`) `locationId` (lines 116-135), and for Welsh (137-151). It covers GET with and without `locationId` leaving the flag out (89-102), and a valid POST redirecting without rendering (106-114). All pass.
- **Template tests**: `index.njk.test.ts` covers the English block structure and href (144-160), absence both with and without errors (162-169), Welsh (171-183), order after the A-Z paragraph (185-191), en/cy key parity (195-197) and the required-keys list (199-216).
- **E2E tests**: `search.spec.ts` extends the validation journey (117-134, 147) and the `@nightly` Welsh journey (195-199). No new `test()` blocks were added.
- **Accessibility tests**: the existing axe scans at `search.spec.ts:125-126` (English, after the block is shown) and `205-206` (Welsh) now include the block. Both disable `target-size` and `link-name`, which was already the case before this change.
- **Statement coverage**:
  - `apps/web`: **96.1%** statements (5943/6184). Branches 83.66%, functions 94.96%, lines 96.26%. The search page folder is at 100% statements and 88.23% branches.
  - `e2e-tests`: not applicable (no coverage instrumentation).
  - Command run: `cd apps/web && npx vitest run --coverage`. 421 test files passed, 4806 tests passed and 3 were skipped.
- Lint: `npx biome check "apps/web/src/pages/(public)/search" e2e-tests/tests/search.spec.ts` found no issues.
- E2E was not run as part of this review.

## Acceptance Criteria Verification

- [x] Pressing Continue with an empty search box shows the error summary, the inline error and the no-results block below the A-Z link
  - `index.ts:40-47` (errors plus `noResultsError: true`), `index.njk:13-18` (summary), `index.njk:31-36` (inline), `index.njk:55-68` (block after the A-Z `<p>`). Verified in `index.njk.test.ts:185-191` and `search.spec.ts:93-122`.
- [x] The same applies when the entered text does not match a court (same failure branch)
  - Single failure condition at `index.ts:40`. Unit test `index.test.ts:116-135` (`999`, `invalid`). E2E `search.spec.ts:128-134` (see Suggestion 3 on what it covers).
- [x] The block is not shown on the first page load or after a successful selection
  - GET render has no flag (`index.ts:25-30`). Valid POST redirects (`index.ts:50`). Tested at `index.test.ts:89-102, 106-114`, `index.njk.test.ts:162-169`, and `search.spec.ts:142-147` (after Back).
- [x] The "Find a court or tribunal using A to Z" link goes to `/courts-tribunals-list`
  - `index.njk:65`. Tested at `index.njk.test.ts:159, 182` and `search.spec.ts:121-122, 198-199`.
- [x] Welsh content is shown with `?lng=cy`
  - `cy.ts:9-12`. Tested at `index.njk.test.ts:171-183` and `search.spec.ts:195-199` (`@nightly`).
- [x] en/cy locale keys match
  - `en.ts:9-12` and `cy.ts:9-12` add the same four keys. Tested at `index.njk.test.ts:195-216`.
- [x] Unit test (`index.test.ts`): the POST failure renders with `noResultsError: true`. GET and a successful POST do not
  - `index.test.ts:116-151` (failure, en and cy), `89-102` (GET), `106-114` (valid POST: redirect, `render` not called).
- [x] Template test (`index.njk.test.ts`): the block renders when `noResultsError` is true and is absent otherwise. It renders Welsh with the `cy` locale. The link href is `/courts-tribunals-list`
  - `index.njk.test.ts:144-160` (renders, href), `162-169` (absent), `171-183` (Welsh and href).
- [x] Extend the existing search E2E journey: press Continue with an empty box, check the no-results block is visible, check it in Welsh, and run an axe check
  - `search.spec.ts:117-126` (empty submit, block, axe), `195-206` (Welsh block and axe). The Welsh part runs only in the `@nightly` test (Suggestion 4).

**Tally: 9 met, 0 partial, 0 unmet (of 9).**

## Next Steps

- [ ] Get answers to the plan's CLARIFICATIONS NEEDED (1-5), especially 1 (grid wrapper) and 2 (showing the block for an empty submission).
- [ ] Optionally tighten the Welsh and ordering template tests (Suggestions 5 and 6) and add AAA comments to the POST unit tests you touched (Suggestion 7).
- [ ] Raise follow-up tickets for keeping the typed text on re-render (Suggestion 1), the error wording (Suggestion 2), and the `parseInt` leniency (Clarification 5).
- [ ] Run the search E2E spec locally, including `@nightly`, before raising the PR: `yarn test:e2e:all -- search.spec.ts`.

## Overall Assessment

**APPROVED**

The implementation meets every acceptance criterion and follows the plan, the GOV.UK patterns and the project testing rules. Coverage is well above the 80% threshold. The suggestions are minor test tidy-ups and existing UX gaps that are better handled as follow-up tickets. Merge only after product confirms the open clarifications.
