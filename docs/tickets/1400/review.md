# Code Review: Issue #1400

## Summary

This change only touches templates. It copies the `addressParts` pattern from #1190 (Family Daily Cause List) into four templates:

- `apps/web/src/pages/(list-types)/civil-daily-cause-list/civil-daily-cause-list.njk`
- `apps/web/src/pages/(list-types)/civil-and-family-daily-cause-list/civil-and-family-daily-cause-list.njk`
- `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk` (added to scope during planning)
- `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk`

The template logic matches the family references line for line:

- `apps/web/src/pages/(list-types)/family-daily-cause-list/family-daily-cause-list.njk:77-90`
- `libs/list-types/family-daily-cause-list/src/pdf/pdf-template.njk:37-50`

As agreed in the clarifications, the web pages use a plain `<p class="govuk-body">` and drop Family's `govuk-!-margin-bottom-2`. All four co-located `*.njk.test.ts` files were updated. They now check the paragraph count, the order of the parts, the `<br>` count (parts minus one), that there is no trailing `<br>`, that an all-empty address renders no container, and (on web) that values are escaped.

No controller, locale, schema or TypeScript runtime code changed. All 32 tasks in `tasks.md` are ticked, and the code matches them.

Verification run for this review:

- `vitest run --coverage` in each of the three affected workspaces. Every #1400 test passes.
- `biome check` on the four changed test files: clean.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **The same address block now exists in six templates, and ET will make eight.**
   - **Where:**
     - `civil-daily-cause-list.njk:71-86`
     - `civil-and-family-daily-cause-list.njk:74-89`
     - `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk:37-50`
     - `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk:39-52`
     - the two family templates
   - **Benefit:** The `(addressParts.push(part), addressParts)` comma-expression trick is not obvious. Every copy is one more place where the next fix has to be repeated. This ticket exists only because #1190 fixed one copy.
   - **Approach:** Add a `courtHouseAddress(address, class)` macro.
     - Web: put it in a shared views directory, such as `libs/web-core/src/views` or a list-types-common views directory.
     - PDF: `configureNunjucks(templateDir)` (`libs/list-types/common/src/pdf/pdf-utilities.ts:22-27`) only loads the lib's own directory, so the PDF loader would need a shared path added.
     - Because the PDF side needs that loader change, keeping copies for this ticket is defensible. Consider doing the refactor in the ET follow-up rather than adding two more copies.

2. **The PDF template tests do not check escaping.**
   - **Where:** `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk.test.ts` and `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk.test.ts`. The web suites have an `"should escape HTML in address values"` case; the PDF suites do not.
   - **Benefit:** Production PDF rendering relies on `autoescape: true` (`pdf-utilities.ts:24`), and `createTestEnvironment` also autoescapes. A one-line test would catch a future `join("<br>") | safe` regression in the PDF, which is exactly the shortcut the ticket warns against.
   - **Approach:** Copy the web W5 case into both PDF suites, selecting on `.court-section .address`.

## ✅ Positive Feedback

- **Values stay autoescaped.** Every part is printed with `{{ part }}`, and the changed blocks contain no `| safe`. The only `| safe` in the PDF templates is the existing `pdfStyles` at line 7, which this change does not touch.
- **Behaviour is kept where it should be.** The `<h2>` still renders whenever `courtHouseAddress` exists. The wrapper `div.govuk-!-margin-bottom-6` is unchanged, so existing selectors and spacing still work.
- **An extra PDF bug is fixed.** The PDFs no longer render an empty `<div class="address">` when every part is empty.
- **The tests follow `.claude/rules/testing.md`:**
  - they use `createTestEnvironment`
  - they make structural assertions with Cheerio and `toHaveLength`
  - they have no AAA comments
  - each trailing-`<br>` case named in the ticket has its own `it`
  - the helper comment explains why the HTML is split on `<br>`
- **The trailing-break check fails safe.** `html()?.trim().endsWith("<br>")` would give `undefined`, not `false`, if the container went missing, so the assertion would still fail.
- **The two web test files now share the same helpers** (`courtHouseBlock`, `courtHouseAddressParts`), which removes the old drift between civil and CAF selectors.

## Test Coverage Assessment

- **Unit / template tests:** Thorough.
  - Each web template covers W1 to W5: full address, no county, town and county only, empty parts skipped, all parts empty, and escaping.
  - Each PDF template covers P1 to P4, plus the three separate trailing-`<br>` cases.
  - Every address test asserts the `<br>` count.
- **E2E:** None added. That is reasonable here: the change is markup-only, the template tests check the exact DOM the acceptance criteria describe, and existing journeys already cover rendering these pages. This follows the "minimise E2E tests" rule.
- **Accessibility:** No new risk. One `<p>` with `<br>` between lines is the standard GOV.UK address markup, and the heading order is unchanged.
- **Statement coverage** (v8, `vitest run --coverage` per workspace):

| Workspace | Statements | Result |
|---|---|---|
| `@hmcts/web` | 95.78% (5448/5688) | OK. 1 unrelated failure, explained below |
| `@hmcts/civil-daily-cause-list` | 94.87% (37/39) | OK. 57/57 tests pass |
| `@hmcts/civil-and-family-daily-cause-list` | 95.65% (44/46) | OK. 68/68 tests pass |

All three changed workspaces are above 80%.

- **Unrelated failure in `@hmcts/web`:** 4381 tests pass, 3 are skipped, and 1 fails. The failure is `src/server.test.ts > should register graceful shutdown for the created server`. I confirmed the cause:
  - `apps/web/certs/localhost.pem` and `localhost-key.pem` exist on this machine.
  - So `src/server.ts:29` (`shouldUseHttps`) takes the real `https.createServer` path instead of the mocked `http` server.
  - That gives `registerGracefulShutdown` a real `Server`, and the test also logs `EADDRINUSE :::8080`.
  - Neither `server.ts` nor `server.test.ts` is changed on this branch, so this is not caused by #1400.

## Acceptance Criteria Verification

- [x] **`civil-daily-cause-list.njk` shows the court house address as a single `<p class="govuk-body">` with the parts separated by `<br>`.**
  - Template: `apps/web/src/pages/(list-types)/civil-daily-cause-list/civil-daily-cause-list.njk:71-86`. One `<p class="govuk-body">` at line 79, with `{% if not loop.last %}<br>{% endif %}` at line 81.
  - Test: `civil-daily-cause-list.njk.test.ts:218-232` asserts one `p.govuk-body` and 4 `br`.
- [x] **`civil-and-family-daily-cause-list.njk` shows the court house address the same way.**
  - Template: `apps/web/src/pages/(list-types)/civil-and-family-daily-cause-list/civil-and-family-daily-cause-list.njk:74-89`. The `<p>` is at line 82 and the separator at line 84.
  - Test: `civil-and-family-daily-cause-list.njk.test.ts:242-256`.
- [x] **The civil-and-family PDF court house address has no trailing `<br>` when `postCode`, `county` or `town` is missing.**
  - Template: `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk:39-52`. `<div class="address">` is at line 47, rendered only when there are parts, with the separator at line 49.
  - Tests in `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk.test.ts`:
    - no postcode: 109-115
    - no county or postcode: 117-123
    - lines only: 125-131
    - town and county only: 133-139
  - Each test asserts the `<br>` count and that the HTML does not end with `<br>`.
- [x] **Template tests cover the address showing as one block, on both web templates and the PDF, and check that the `<br>` count equals the number of parts minus one.**
  - Web, `civil-daily-cause-list.njk.test.ts`: lines 231 (4), 245 (2), 258 (1) and 274 (1).
  - Web, `civil-and-family-daily-cause-list.njk.test.ts`: lines 255 (4), 269 (2), 284 (1) and 298 (1).
  - PDF: `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk.test.ts:106` (4), plus 109-146.
- [x] **(Added in planning) The civil PDF court house address has no trailing `<br>` when later parts are missing.**
  - Template: `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk:37-50`. `<div class="address">` is at line 45 and the separator at line 47.
  - Tests in `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk.test.ts`:
    - full address: 140 (4 `br`)
    - no postcode: 143-149
    - no county or postcode: 151-157
    - lines only: 159-165
    - empty parts skipped: 175-180
    - all parts empty: 182-187
- [x] **(Expected behaviour) Empty address parts are still skipped.**
  - Every template filters with `{% if part | length %}`. On web this is at line 74 (civil) and line 77 (CAF).
  - Tests: civil web 264-275, CAF web 288-299, civil PDF 175-180, CAF PDF 141-146, plus the "all parts empty" cases.

## Next Steps

- [ ] Optional: add an escaping test to both PDF template suites (Suggestion 2).
- [ ] Raise the agreed follow-up ticket for the ET Daily List. It has the same bug in both places:
  - PDF: `libs/list-types/et-daily-list/src/pdf/pdf-template.njk:41-48`
  - web: `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk:49-63`
  - Consider adding the shared macro (Suggestion 1) as part of it.
- [ ] Separately from this PR, make `apps/web/src/server.test.ts` independent of local dev certs, for example by mocking `fs.existsSync`, so it passes on developer machines.
- [ ] Do the manual visual check of a civil and a CAF list and a CAF PDF with no postcode before merging, as listed in `tasks.md`.

## Overall Assessment: APPROVED
