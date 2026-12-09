# Code Review: #1916 ET Daily List court house address has extra line breaks

## Summary

This change only touches markup. It replaces the per-part `<p class="govuk-body govuk-!-margin-bottom-2">` court house address on the ET Daily List web page with the `addressParts` pattern already on master in `family-daily-cause-list.njk:78-90` and `libs/list-types/family-daily-cause-list/src/pdf/pdf-template.njk:37-50`. The web page now renders one `<p class="govuk-body">` with `<br>` only between parts. The PDF gets the same change, so `<div class="address">` renders only when it has parts and never ends with a `<br>`. Two new template test files cover both templates. `@hmcts/test-support` is added as a devDependency of `@hmcts/et-daily-list`, and `yarn.lock` changes by that one line only.

Files reviewed:
- `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk` (lines 50-65)
- `libs/list-types/et-daily-list/src/pdf/pdf-template.njk` (lines 40-55)
- `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk.test.ts` (new)
- `libs/list-types/et-daily-list/src/pdf/pdf-template.njk.test.ts` (new)
- `libs/list-types/et-daily-list/package.json`, `yarn.lock`

Checks run:
- `npx vitest run --coverage` in `libs/list-types/et-daily-list`: 7 files, 47 tests, all pass.
- `npx vitest run --coverage --exclude src/server.test.ts` in `apps/web`: 421 files, 4805 tests pass, 3 skipped.
- The ET web template tests alone: 2 files, 19 tests pass.
- `npx biome check` on both changed directories: clean.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **Welsh web test does not assert the address content** (`et-daily-list.njk.test.ts:197-204`)
   - It checks `cy.venue`, one `<p>` and 4 `<br>`, but not the parts. The PDF Welsh test (`pdf-template.njk.test.ts:134-140`) does assert them with `addressEntries`.
   - Approach: add `expect(courtHouseAddressParts($)).toEqual([...])` so both Welsh tests check the same things. This is a nit, because the address values do not depend on the locale.

2. **`should exist` test adds little** (`et-daily-list.njk.test.ts:124-126`)
   - Every other test renders the template, so they would all fail if the file were missing. It is harmless and other template tests in the repo have it, so keep or drop it.

3. **Inconsistent Cheerio type between the two test files** (`pdf-template.njk.test.ts:14`)
   - The PDF test defines `type CheerioApi = ReturnType<typeof render>["$"]`, while the web test imports `CheerioAPI` from `cheerio`. The local alias avoids adding `cheerio` as a direct dependency of `@hmcts/et-daily-list`, so it is reasonable. Leave it as is, or add a one-line comment saying why.

4. **Shared macro (out of scope, agreed)**
   - The same address block now exists in the family and ET web and PDF templates, and in civil and civil & family once PR #1915 merges. Raise the follow-up ticket for a shared macro, as the ticket's implementation notes suggest.

Verified and not raised as issues:
- **Nunjucks idiom.** `(address.line or []).concat([...])` copes with a missing `line`. `{% set addressParts = (addressParts.push(part), addressParts) %}` is the same as the family templates. `push` mutates the outer array, so the result does not depend on how `set` is scoped inside the `for` loop. The tests confirm the order and the `<br>` counts for 1, 2, 3 and 5 parts.
- **Whitespace.** Each `{{ part }}` is followed by a newline and indentation before the next part. Inside a `<p>` or `<div>` that collapses to at most one trailing space before each `<br>`, which is not visible. The family templates do the same.
- **Escaping.** Values are still printed with `{{ part }}` under autoescape, with no `join | safe`. Both test files check for an escaped HTML payload (web `:189-195`, PDF `:127-132`).
- **Spacing.** The plain `govuk-body` margin, without `govuk-!-margin-bottom-2`, is the agreed decision and matches the AC wording.

## ✅ Positive Feedback

- The change follows the established family pattern exactly, so the later move to a shared macro will be mechanical.
- The PDF no longer renders an empty `<div class="address">` when every part is empty. Tests cover this (`pdf-template.njk.test.ts:113-118`).
- The tests follow `.claude/rules/testing.md`:
  - `createTestEnvironment` is used, with no `nunjucks.configure()`.
  - Assertions check structure with Cheerio and use `toHaveLength`.
  - Template tests have no AAA comments.
  - Fixture builders are layered (`buildCase` → `buildSitting` → `buildCourtRoom` → `buildCourtHouse`).
  - Welsh is covered in both files.
  - en/cy locale key parity is checked (`et-daily-list.njk.test.ts:128-130`).
- Both templates are tested for the edge cases: missing `postCode`, missing `county`, lines only, empty strings, every part empty, a missing `courtHouseAddress`, and several court houses.
- The `addressEntries`/`courtHouseAddressParts` helpers carry a comment explaining why they split on `<br>`. That is the kind of "why" comment CLAUDE.md allows.
- The dependency change is minimal: one devDependency and a matching one-line `yarn.lock` change.

## Test Coverage Assessment

- **Unit and template tests:**
  - Web: 10 tests in `et-daily-list.njk.test.ts`, all passing.
  - PDF: 9 tests in `pdf-template.njk.test.ts`, all passing.
  - The existing `index.test.ts`, `pdf-generator.test.ts` and `renderer.test.ts` still pass.
- **E2E:** none added. This was agreed for a markup-only fix, and the existing ET E2E journey still exercises the page.
- **Accessibility:** no automated axe run for this change. The markup is a plain `<p>` with `<br>`, the same accessible structure as the family page. Screen readers read the address as one paragraph, which is better than five separate paragraphs.
- **Statement coverage per changed workspace:**

| Workspace | Statements | Branches | Status |
|---|---|---|---|
| `@hmcts/et-daily-list` (`libs/list-types/et-daily-list`) | 95.12% (39/41) | 66.66% | OK (≥80%) |
| `@hmcts/web` (`apps/web`, `src/server.test.ts` excluded) | 96.1% (5943/6184) | 83.66% | OK (≥80%) |

  Templates are not counted by v8 statement coverage. They are covered by the template tests above.

- **Pre-existing failure (not caused by this change):** `apps/web/src/server.test.ts` "should register graceful shutdown" fails on master too. `server.ts` and `server.test.ts` are not touched here. It was excluded only so the coverage report would print.

## Acceptance Criteria Verification

- [x] **`et-daily-list.njk` shows the court house address as a single `<p class="govuk-body">` with the parts separated by `<br>`.**
  - Met: `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk:51-64`.
  - Tested in `et-daily-list.njk.test.ts:133-142` (one `p.govuk-body`, parts in order, 4 `br`).
- [x] **(Optional) The ET Daily List PDF court house address markup has no trailing `<br>` when `postCode`, `county` or `town` is missing.**
  - Met: `libs/list-types/et-daily-list/src/pdf/pdf-template.njk:41-54`.
  - Tested in `pdf-template.njk.test.ts:82-104` (no postcode; no county or postcode; lines only), each with `endsWith("<br>") === false`.
- [x] **Template tests cover the address showing as one block, on the web template (and the PDF if it is changed), and check that the `<br>` count equals the number of parts minus one.**
  - Web: `et-daily-list.njk.test.ts:133-220`. The `<br>` counts are 4/5 parts, 1/2, 2/3, 1/2, 4/5 in Welsh, and 1/2 per court house.
  - PDF: `pdf-template.njk.test.ts:71-140`. The `<br>` counts are 4/5, 2/3, 1/2, 1/2, 1/2 and 2/3.

## Next Steps

- [ ] Optional: assert the address parts in the Welsh web test (Suggestion 1).
- [ ] Raise a follow-up ticket for a shared court house address macro (Suggestion 4).
- [ ] Commit and open the PR. Mention in the PR that the `server.test.ts` graceful-shutdown failure is already on master.

## Overall Assessment

**APPROVED**

All three acceptance criteria are met and tested. There are no security, accessibility or convention problems. Both changed workspaces are above 80% statement coverage. The remaining points are minor suggestions.
