# Code Review: Issue #1803

Reference data CSV: show new and overwritten courts, and fix upload defects.

Branch `feature/1803-reference-data-overwrite-summary`, uncommitted working tree (16 modified files, 2 untracked: `upload-outcome-service.ts` and its test). This is a fresh, independent re-review that replaces the earlier one. The earlier review's only CRITICAL item, the missing upload-page guidance, has since been implemented and is verified below.

## Summary

The change does what the ticket asks and stays small:

- `classifyUploadRows()` (`libs/system-admin-pages/src/reference-data-upload/services/upload-outcome-service.ts:4-23`) runs one `location.findMany` over the file's distinct `LOCATION_ID`s, using the select shape the ticket specifies. It skips the query for an empty file.
- The summary controller (`apps/web/src/pages/(system-admin)/reference-data-upload-summary/index.ts:16-46`) runs classification alongside enrichment with `Promise.all`, attaches `existingName` to each row, lists overwrites first so they land on page 1, and returns whole-file totals. GET and the POST error re-render both use it.
- The template adds singular and plural totals, each hidden at 0 (`index.njk:37-42`), and a "What will happen" column with `scope="col"` that renders a `govukTag` whose text carries the meaning (`index.njk:73`, `:90-96`).
- `validateLocationData()` gains one batched `locationReference.findMany` (`validation.ts:147`, `:288-331`). A pair owned by a different court becomes `Row N: ... is already used by location ID M` instead of a P2002 500.
- Defects fixed: the "Parsed data" log is removed from the summary GET, and so is the parser's "First 200 chars of CSV" log, which the ticket did not name but which leaked the first row's email and phone. Region and sub-jurisdiction names are now `escapeHtml`'d in the `html` error (`validation.ts:248`, `:279`).
- The upload page now has guidance (`reference-data-upload/en.ts:6-7`, `cy.ts:6`, `index.njk:43`).

Automated checks run for this review:

- `biome check` on all changed paths: clean (36 files).
- `tsc --noEmit`: clean for `libs/system-admin-pages`, and no errors in the changed `apps/web` files.
- `libs/system-admin-pages` vitest: 55 files, 623 tests, all passing.
- `apps/web` vitest: 4948 passed, 1 failed. The failure is `src/server.test.ts` "should register graceful shutdown", caused by local certs in `apps/web/certs`; it is not related to this change. The 6 test files for the two changed pages pass (56 tests).
- E2E not run in this review.

No correctness bugs found.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **Provenance errors come out in database order, not row order.**
   `validation.ts:313-328` maps over `existingReferences` in whatever order Postgres returns them. A file with several clashes can list "Row 7" before "Row 2". Sorting by `use.rowNumber` before building the errors, or iterating `firstUseByKey` (insertion order is row order) and looking each pair up in a `Map` of DB results, would keep the error summary in file order, matching every other error the function produces.

2. **The controller and the template test "is an overwrite" differently.**
   The controller sorts on `row.existingName !== undefined` (`index.ts:19`); the template branches on truthiness, `{% if row.existingName %}` (`index.njk:91`). A court whose DB name is `""` would sort as an overwrite but render as "New court". That is unlikely, but one consistent predicate, ideally a boolean `isOverwrite` computed once, removes the gap.

3. **`plan.md` still contradicts itself on the guidance.**
   §6 item 6 and `tasks.md` say the guidance was added. Three places still say it was dropped:
   - §2.2 has the struck-through "Dropped by user decision (Clarification 6)" block, with different wording (`uploadGuidance`).
   - The §4 AC mapping row says "Out of scope by user decision (Clarification 6) | n/a".
   - §5 scenario 23 says "Dropped by user decision".

   Update these so the plan matches what shipped: key `uploadGuidanceText`, template test, and E2E assertion.

4. **Upload page: no en/cy key parity test, and no Welsh assertion for the guidance.**
   The summary page gained `expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort())` (`reference-data-upload-summary/index.njk.test.ts:226`), but `reference-data-upload/index.njk.test.ts` has none. Because this page does honour `?lng=cy` (`reference-data-upload/index.ts:21`), it is the one where parity matters at runtime. Add the parity test, and add `#upload-guidance` to one of the existing Welsh render tests (`:140-201`). Parity holds today: `cy.ts:6` has the key with the page's standard "Welsh placeholder".

5. **Guidance wording ends on a dangling "since".**
   "Uploading an old full download will undo changes other admins have made since." conveys the ticket's intent: upload only changed rows, because an old full download reverts other admins' edits. The sentence ends without saying since when. "...will undo changes other admins have made since you downloaded it." is plainer. The placement, directly below the "Download current reference data" link, is the right place for it.

6. **`any` in the new tests.**
   - `upload-outcome-service.test.ts:34`, `:68`, `:95` use `as any` on the `findMany` mock values. `{ locationId, name }` already matches the selected shape, so a narrower cast (`as Awaited<ReturnType<typeof prisma.location.findMany>>`) or none is possible.
   - `reference-data-upload-summary/index.test.ts:97`, `:100`, `:119`, `:162` use `Record<string, any>` and `(row: any)`.
   - `validation.test.ts:354`, `:370`, `:382` use `as any`.

   These follow existing file patterns, but the new code could avoid them.

7. **The overwrite-first ordering is business logic in `apps/`.**
   `index.ts:18-19` joins and orders rows in the controller. It is two lines, but CLAUDE.md puts business logic in libs. Returning ordered, annotated rows from a lib function, or exposing an `orderOverwritesFirst` helper next to `classifyUploadRows`, would let it be unit-tested without the controller harness.

8. **Existing issues, not introduced here, worth a follow-up:**
   - The summary error summary is hand-rolled HTML with `error.html | safe` (`index.njk:16-35`) rather than `govukErrorSummary`. XSS safety depends on every producer of `html` escaping its input. Only the two producers fixed here exist today, but the pattern is fragile.
   - `saveSession(session: any)` with `err: any` in both controllers.
   - On the upload page, an `<h2>Warning</h2>` precedes the `<h1>` (`reference-data-upload/index.njk:27`, `:37`), which inverts the heading order.
   - Between validate and confirm, another admin can still take the same provenance pair and cause a P2002 500. This is out of scope and recorded in plan §3.2.

## ✅ Positive Feedback

- **Single queries, no N+1.** Classification makes one `findMany` over distinct IDs; the provenance check makes one `findMany` with an `OR` over deduplicated, well-formed pairs, skipped when there are none. Tests prove both the single call and the skip (`validation.test.ts:417`, `:430`; `upload-outcome-service.test.ts:46`, `:105`).
- **The provenance check reasons well about edge cases.** It records the first use per pair and allows a pair owned by the same location. A pair duplicated in the file yields the existing in-file error plus exactly one DB error. All three cases are tested (`validation.test.ts:352-392`).
- **The PII fix goes beyond the ticket.** The plan found the parser's "First 200 chars" log, which would have kept the "no emails or phone numbers in logs" AC failing even after the ticket's named line was removed. Both are removed, and both have `console.log` spy tests asserting the fixture email and phone never appear (`csv-parser.test.ts`; `index.test.ts:136`).
- **Escaping is targeted.** `escapeHtml` is applied to the `html` string only, while `text` stays raw because `{{ error.text }}` autoescapes. The `&` to `&amp;` case is tested, and so is the end-to-end template rendering of an escaped error (`index.njk.test.ts:204`).
- **The outcome is carried by text, not colour.** Tag text "New court" / "Overwrites <current name>" is escaped by the `govukTag` macro, so a hostile DB name cannot inject markup.
- **Template tests follow the house pattern.** They use Cheerio structural assertions, a `COLUMN` index constant, both-ways conditional assertions (only-new, only-overwrite, neither), singular and plural wording, the caption and `scope` check, and locale parity.
- **The E2E journey is extended, not duplicated.** The existing full-flow test now uploads 2 new rows and 1 overwrite of a test-owned court. It asserts the totals, that the overwrite row is first, and the `Overwrites <name>` tag. It runs axe on the summary and checks through the test-support API that the court is unchanged before Confirm. The nightly validation test gains the provenance clash. The `scrollable-region-focusable` exclusion is removed from the summary axe checks because the focusable, labelled scroll region now satisfies it.
- **Controller discipline.** `ParsedLocationData[]` replaces `any[]` in `buildPreviewData`, and the classification is a read only. A test asserts `upsertLocations` is never called on GET or on the POST error path.

## Test Coverage Assessment

**Unit tests**
- `upload-outcome-service.test.ts` has 6 tests. They cover mixed new and existing IDs with the exact query shape, a repeated new ID, a repeated existing ID, all new, all existing, and an empty file with no query. These cover plan scenarios 1-4.
- `validation.test.ts` has 9 new tests: escaping for region, sub-jurisdiction and `&`, plus six provenance tests covering a different owner, the same owner, in-file duplicate plus DB clash, incomplete refs filtered out, no query when nothing is complete, and a single batched query. These cover scenarios 5-11. The prisma mock gains `locationReference.findMany`, and `vi.clearAllMocks()` is added to `beforeEach`.
- `csv-parser.test.ts` has 2 new log-leak tests, one with a header row and one without (scenario 12).
- `reference-data-upload-summary/index.test.ts` has 5 new tests: totals and `existingName` with overwrites first, overwrites on page 1 across pagination, no write on GET, no PII in logs on GET, and the POST error re-render keeping counts and tags (scenarios 13-16).

AAA comments are used throughout.

**Template tests**
- `reference-data-upload-summary/index.njk.test.ts` has 9 new tests (scenarios 17-22).
- `reference-data-upload/index.njk.test.ts` has 1 new test asserting `#upload-guidance` text equals `en.uploadGuidanceText`. This is structural: it selects by id and compares trimmed text. It lacks Welsh and parity coverage (Suggestion 4).

**E2E**
- The full-flow journey is extended (`reference-data-upload.spec.ts:1612-1663`), including the guidance assertion at `:1622`.
- The nightly validation test is extended with the provenance clash (`:1940-1954`).
- No new tests were added, which is correct under the "minimum tests" rule. Not run in this review.

**Accessibility**
- Axe runs inline on the summary with the mixed file (`:1656-1657`), and the stand-alone summary axe checks no longer disable `scrollable-region-focusable` (`:2152`, `:2163`).
- The template test asserts the caption and the `scope="col"` outcome header.

**Statement coverage (per changed workspace)**

| Workspace | Statements | Notes |
|---|---|---|
| `libs/system-admin-pages` | 94.64% (1414/1494) | All 623 tests pass |
| `apps/web` | 96.21% (6053/6291) | 1 failure in `src/server.test.ts` from local certs in `apps/web/certs`, unrelated; coverage collected with `--coverage.reportOnFailure` |
| `e2e-tests` | n/a | Playwright, no unit coverage |

Both workspaces are above 80%.

## Acceptance Criteria Verification

- [x] **A file with two new IDs and one existing ID shows "2 new courts" and "1 existing court will be overwritten", and the existing court's row names its current name.**
  - Classification: `upload-outcome-service.ts:4-23`.
  - Wording: `reference-data-upload-summary/en.ts:21-27`.
  - Totals: `index.njk:37-42`.
  - Tag with the DB name: `index.njk:91-92`.
  - Tests: `upload-outcome-service.test.ts:32`, `index.njk.test.ts:143`, `:167`, `:174`, and E2E `reference-data-upload.spec.ts:1649-1653`.
- [x] **A file that only adds courts shows no overwrite count, and a file that only overwrites shows no new count.**
  - Implemented by the `> 0` guards at `index.njk:37` and `:40`.
  - Tests: `index.njk.test.ts:181`, `:188`, `:195`.
- [x] **Nothing is written to the database until the admin confirms on the summary page.**
  - The only write is `upsertLocations` at `index.ts:127`, on the POST success path. The new code is `findMany` only.
  - Tests: `index.test.ts:125` and `:153` (`upsertLocations` not called).
  - E2E DB check before Confirm: `reference-data-upload.spec.ts:1660-1661`.
- [x] **The upload page tells admins to upload only the rows they are adding or changing.**
  - Content: `reference-data-upload/en.ts:6-7` reads "Only upload the rows for courts you are adding or changing. Uploading an old full download will undo changes other admins have made since." It conveys both the instruction and the reason.
  - Welsh parity key: `cy.ts:6`.
  - Rendered at `index.njk:43` via the `...t` spread at `index.ts:28-29`.
  - Tests: template test `index.njk.test.ts:39-45` and E2E `reference-data-upload.spec.ts:1622`.
  - Wording and parity-test nits are in Suggestions 4-5.
- [x] **A provenance reference held by another court gives a row-numbered validation error, not a 500.**
  - Implemented at `validation.ts:147` and `:288-331`.
  - Tests: `validation.test.ts:352-440` and E2E nightly `reference-data-upload.spec.ts:1940-1954`.
- [x] **A region or sub-jurisdiction name in the file that contains markup is shown as text in the error message, not rendered.**
  - Implemented at `validation.ts:248` and `:279`.
  - Tests: `validation.test.ts:306`, `:321`, `:336`, and the template test `index.njk.test.ts:204`.
- [x] **The summary page's logs contain no court email addresses or phone numbers.**
  - The "Parsed data" log is removed from the summary GET (`index.ts`, previously `:71`), and the "First 200 chars" log is removed from `csv-parser.ts` (previously `:32`).
  - The remaining logs on this path cover file size, missing header names, and parser error strings only (`csv-parser.ts:32`, `:57`; `index.ts:65`).
  - Tests: `index.test.ts:136` and `csv-parser.test.ts` (two log-spy tests).
- [x] **The summary table has a caption and passes axe.**
  - Caption at `index.njk:68`; focusable, labelled region at `:66`.
  - Tests: template `index.njk.test.ts:60` and `:134`; E2E axe with no rule exclusions at `reference-data-upload.spec.ts:1656-1657`, `:2152`, `:2163`.

Tally: 8 met, 0 partial, 0 missing.

## Next Steps

- [ ] Optional: sort the provenance DB errors by row number (Suggestion 1).
- [ ] Optional: use one "is overwrite" predicate in the controller and the template (Suggestion 2).
- [ ] Update `plan.md` §2.2, §4 and §5 scenario 23 so they no longer say the guidance was dropped (Suggestion 3).
- [ ] Optional: add an en/cy parity test and a Welsh guidance assertion to `reference-data-upload/index.njk.test.ts` (Suggestion 4), and tighten the guidance wording (Suggestion 5).
- [ ] Run the reference data upload E2E spec, including `@nightly`, before merging.

## Overall Assessment

**APPROVED**

Every acceptance criterion is met with direct test evidence, both changed workspaces are well above 80% statement coverage, lint and typecheck are clean, and no correctness, security or accessibility defects were found. The suggestions are refinements, plus one documentation inconsistency in `plan.md`. This review is advisory.
