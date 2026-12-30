# Code Review: Issue #1642

## Summary

The plan splits #1642 into two PRs:

- **PR 1, in this working tree:** Welsh month names on the SJP press list web page. This covers the date-of-birth row, the "List for" date and the "Published" date.
- **PR 2, deliberately not implemented:** a `dd/MM/yyyy` pattern on `dateOfBirth` in the schema. It is blocked until the SJP feed owner confirms the format, or a read-only check over real OG and STG payloads comes back clean (plan section 6, Clarification 1).

PR 1 is small and correct. The controller formats the three dates with the existing `formatDisplayDate(date, locale)` from `@hmcts/list-types-common`, so there is no new formatter. It passes the flat strings `cases[].formattedDateOfBirth`, `list.contentDateText` and `list.publishedDateText` to the template. The template no longer uses the English-only global `date` filter. The #1366 fallback to the value as sent still works, and that value is still escaped. Unit tests, template tests and the Welsh E2E journey were all extended. Every PR 1 task in `tasks.md` is done.

Files changed (uncommitted):

- `apps/web/src/pages/(list-types)/sjp-press-list/index.ts`
- `apps/web/src/pages/(list-types)/sjp-press-list/sjp-press-list.njk`
- `apps/web/src/pages/(list-types)/sjp-press-list/index.test.ts`
- `apps/web/src/pages/(list-types)/sjp-press-list/sjp-press-list.njk.test.ts`
- `e2e-tests/tests/sjp-press-list.spec.ts`

`sjp-delta-press-list/index.ts` re-exports this controller, so the delta page gets the same behaviour without any change.

Checks run:

- **Targeted Vitest:** `sjp-press-list` and `sjp-delta-press-list`, 8 files and 173 tests, all passed.
- **Biome:** `biome check` on the changed files reported no issues.
- **Typecheck:** `tsc --noEmit -p apps/web` reported no errors.
- **Full `@hmcts/web` coverage:** see the Test Coverage Assessment below.

I found no real defects in PR 1. The only CRITICAL items are the five validation acceptance criteria, which the Acceptance Criteria rule requires me to list. **All five are blocked PR 2 scope, not defects in this change.**

## 🚨 CRITICAL Issues

Every item below is an unmet validation AC. **Each one is PR 2 scope, deliberately deferred and blocked on Clarification 1 in `plan.md` (the feed owner confirming the format, or a clean OG/STG payload check). None is a defect in the PR 1 code.** They must not be fixed in this PR. They stay open on #1642 until PR 2 is raised.

1. **AC: a `dd/MM/yyyy` `dateOfBirth` (e.g. `13/01/1990`) passes validation.** No evidence.
   - **Status:** blocked PR 2 scope, not a PR 1 defect.
   - **Where:** `libs/list-types/sjp-press-list/src/schemas/sjp-press-list.json` (about line 207) is unchanged. `dateOfBirth` has only the no-markup pattern, so `13/01/1990` passes today, but there is no test pinning it against the new rule.
   - **Impact:** none yet. This AC only means something once the pattern is added.
   - **Solution (PR 2):** add the `allOf` with `^(\d{2}/\d{2}/\d{4})?$` as planned. Add a valid-case `it` for `13/01/1990` in `json-validator.test.ts`.

2. **AC: `unknown`, `01/02/90`, `01-02-1990` or a date-time is rejected with a validation error.** No evidence.
   - **Status:** blocked PR 2 scope, not a PR 1 defect.
   - **Where:** the schema is unchanged, so all of these still pass validation today.
   - **Impact:** bad dates of birth still reach the press list. The #1366 display fallback mitigates this by showing them as sent.
   - **Solution (PR 2):** the same `allOf` pattern. Add one rejected-case `it` each for `unknown`, `01/02/90`, `01-02-1990`, `1990-01-13T00:00:00Z`, `1990-01-13`, `" "` and `<b>01/01/1990</b>`.

3. **AC: a missing `dateOfBirth` is still accepted (the field is optional).** No evidence of a test against the new rule.
   - **Status:** blocked PR 2 scope, not a PR 1 defect.
   - **Where:** the field is optional today, but this AC is about not regressing once the pattern is added.
   - **Solution (PR 2):** add valid-case tests for a missing `dateOfBirth` and for `""`. The pattern's `?` allows the empty string.

4. **AC: the schema example is `01/01/1901`.** No evidence.
   - **Status:** blocked PR 2 scope, not a PR 1 defect.
   - **Where:** `libs/list-types/sjp-press-list/src/schemas/sjp-press-list.json` still has `"examples": ["01-01-1901"]`.
   - **Solution (PR 2):** change it to `["01/01/1901"]`. The plan bundles this with the pattern change. It is harmless on its own, but keeping it in PR 2 keeps the schema diff in one place.

5. **AC: `json-validator.test.ts` covers the valid and rejected cases.** No evidence.
   - **Status:** blocked PR 2 scope, not a PR 1 defect.
   - **Where:** `libs/list-types/sjp-press-list/src/validation/json-validator.test.ts` is unchanged.
   - **Solution (PR 2):** add the tests listed in `tasks.md` (PR 2), one `it` per value, each cloned with `JSON.parse(JSON.stringify(VALID_DATA))`.

## ⚠️ HIGH PRIORITY Issues

None.

- **Partial ACs:** none. Every Welsh display AC is fully met.
- **Coverage:** `@hmcts/web` statement coverage is 96.21%, above the 80% bar.
- **Security, accessibility and type safety:** I found no problems.

## 💡 SUGGESTIONS

1. **Use `SjpCasePress` instead of the narrow local `PressCase` interface** (`apps/web/src/pages/(list-types)/sjp-press-list/index.ts:216-222`).
   - **Problem:** this change adds `dateOfBirth: Date | null` to a local interface that copies part of `SjpCasePress` (`libs/list-types/common/src/sjp/sjp-service.ts:32`). That type is already exported through `export * from "./sjp/sjp-service.js"` in `@hmcts/list-types-common`.
   - **Effect:** because `paginateCases` returns `PressCase[]`, the type of the mapped case at `index.ts:53-56` loses `rawDateOfBirth`, `age`, `address` and `offences`. They are still there at runtime thanks to the spread, but the compiler can't see them.
   - **Approach:** replace `PressCase` with `SjpCasePress`. The plan already mentions this option ("or use `SjpCasePress`"). This is pre-existing duplication, but the change makes it wider.

2. **Make the E2E expected date independent of the test runner's timezone** (`e2e-tests/tests/sjp-press-list.spec.ts:218`).
   - **Problem:** `new Date(new Date().toISOString().split("T")[0])` is UTC midnight of today's UTC date. Without `timeZone` it is then formatted in the runner's local timezone. The server formats the stored `@db.Date` `contentDate` in its own process timezone.
   - **When it fails:** on a runner west of UTC (e.g. a US-hosted agent), the expected value would be yesterday and the test would fail. It works today because CI and the pods are UTC or Europe/London.
   - **Approach:** pass `timeZone: "UTC"` to `toLocaleDateString`, or just build the string from the UTC year, month and day. The "Cyhoeddwyd" assertion at line 221 is safe either way, because `publicationDate` is 09:00Z.

3. **Assert the English header dates in the E2E English journey** (`e2e-tests/tests/sjp-press-list.spec.ts:161-173`).
   - **Gap:** the English test checks the dates of birth but not the "List for <date>" / "Published <date>" line. The unit and template tests cover it, but an English assertion next to the Welsh one would prove at the browser level that the English output hasn't changed.

4. **The "at <time>" part is still English-style on Welsh pages** (`sjp-press-list.njk:37`, `list.publishedAt | time12`).
   - **Behaviour:** it renders `9am` on the Welsh page. The Welsh convention is `9yb` / `2yp`.
   - **Scope:** this is out of scope for #1642, as the plan says ("keeps the `time12` filter… outside this ticket"), and other list types do the same. It may be worth raising a follow-up so the Welsh page really is "fully in Welsh" (ticket section 2).

5. **Timezone behaviour, no action needed.**
   - **English output is unchanged:** the old global `date` filter (`libs/web-core/src/middleware/govuk-frontend/filters/date.ts:13-17`) and `formatDisplayDate` (`libs/list-types/common/src/rendering/date-formatting.ts:8-15`) both call `toLocaleDateString(<locale>, { day: "numeric", month: "long", year: "numeric" })` with no `timeZone`. For `en`, the output is byte-for-byte the same as before for the date of birth (local midnight, from `parseDateOfBirth`), `contentDate` and `publishedAt`.
   - **`time12` is still consistent:** it also formats in the process timezone, so "Published <date> at <time>" can't disagree with itself.
   - **Existing edge case, not a regression:** with a UTC pod, a `publicationDate` between 23:00Z and 00:00Z during BST shows the UTC date. That was true before this change. The plan was right to leave out `timeZone: "UTC"`.

6. **Welsh output checked.** On Node v24.22.3 with ICU 79.1 (matching `.nvmrc`), `cy-GB` gives the correct names for all 12 months: Ionawr, Chwefror, Mawrth, Ebrill, Mai, Mehefin, Gorffennaf, Awst, Medi, Hydref, Tachwedd and Rhagfyr. It adds no ordinal suffix or mutation after the day number, so the output matches the ticket's `1 Ionawr 1990`.

7. **Housekeeping.** `Screenshot 2026-12-14 at 09.53.14.png` is untracked in the repository root. Make sure it doesn't get staged with this change.

8. **Minor test duplication** (`index.test.ts:450-480`). `renderForLocale` rebuilds the full mock setup for each call. That's fine for five tests. If more locale-dependent controller tests are added, consider moving the artefact, JSON and pagination mocks into a `beforeEach` inside the `date formatting` block.

## ✅ Positive Feedback

- **Reuses the existing formatter.** It uses `formatDisplayDate`, which IAC, UTIAC JR, RCJ, SIAC, B&PD and the magistrates renderers already use, rather than adding a new one. This follows the ticket's instruction to "check first whether a locale-aware date formatter already exists".
- **Right design choice.** It formats in the controller rather than adding a locale argument to the global `date` filter, which 25 templates use. This keeps the change local and matches how other list types format `contentDate`.
- **Flat props.** Following the frontend conventions, the controller passes flat strings to the template, not nested locale objects.
- **The template test now proves something.** Removing the English-only `date` stub from `sjp-press-list.njk.test.ts` (it was at lines 102-106) means that test would fail if `| date` crept back into the template. No `| date` usages remain in `sjp-press-list.njk`.
- **Escaping is kept.** The value shown as sent still goes through `govukSummaryList`'s `text:`, and the existing `<b>x</b>` escaping test still passes.
- **Formatting is cheap.** It runs after pagination (`index.ts:53-56`), so at most 1000 cases are formatted, not the whole list.
- **Small cleanup:** `buildListMetadata` now builds `publishedAt` once instead of calling `new Date(...)` twice (`index.ts:186`).
- **Good tests:**
  - The controller tests use the real `formatDisplayDate` and assert on what `res.render` receives, in both languages.
  - The template tests assert on structure (`caseSummaryValues($)[ROW.dob]`, the filtered `p.govuk-body`) and cover Welsh variants of the date of birth, the fallback and the age-only case.
  - The E2E additions fit into the existing Welsh journey, with the axe check kept, instead of adding a new test.

## Test Coverage Assessment

**Unit tests**

- **Controller:** `index.test.ts:444-524` adds five tests:
  - `en` and `cy` date of birth (`1 January 1990`, `1 Ionawr 1990`)
  - `null` `formattedDateOfBirth` when the date doesn't parse, with `rawDateOfBirth` kept
  - `contentDateText` and `publishedDateText` in both languages
- **Style:** they follow AAA. Arrange is in the shared `renderForLocale` helper, and the tests are labelled Act/Assert.
- **Template:** `sjp-press-list.njk.test.ts` gained:
  - header-date assertions in English (161) and Welsh (676-684)
  - Welsh date of birth with age (686)
  - Welsh fallback (695)
  - Welsh age only (704)
- **Template style:** they assert on structure with Cheerio, not raw HTML, and have no AAA comments, as `testing.md` requires.

**E2E tests**

- `e2e-tests/tests/sjp-press-list.spec.ts:217-226` extends the existing `@nightly` Welsh journey to check:
  - Welsh header dates
  - `22 Awst 1990 (34)`
  - `unknown (29)`
- The English journey (lines 166-169) already checks `15 May 1985 (40)`, `22 August 1990 (34)` and `unknown (29)`.
- See suggestions 2 and 3 for the timezone hardening and the missing English header-date assertion.

**Accessibility tests**

- Axe runs in both the English (171-172) and Welsh (229-230) journeys. Only the known site-wide `region` rule is disabled.
- The markup change is text only, so I expect no new a11y risk. The Welsh dates appear on a Welsh page, so they don't need a `lang` attribute override.

**Statement coverage per changed workspace**

`yarn test:coverage` (`turbo test -- --coverage`) did not produce a report for `@hmcts/web` because of one failing test, `src/server.test.ts > should register graceful shutdown for the created server`. I checked that this failure is environmental and has nothing to do with this diff:

- It fails with `listen EADDRINUSE :::8080`, because another local dev server is listening on 8080 (`lsof` shows a node process).
- The test builds a real TLS `Server` from the local certificates instead of the mock.
- `src/server.ts` and `src/server.test.ts` are not in the diff.

So I ran coverage from `apps/web` with `npx vitest run --coverage --coverage.reportOnFailure`. Result: 431 test files, 4952 passed, 1 failed (the environmental one above), 3 skipped.

| Workspace | Statements | Notes |
|---|---|---|
| `@hmcts/web` (`apps/web`) | **96.21%** (6051/6289) | Above 80%. The `sjp-press-list` folder is at 92.3% and `sjp-press-list/index.ts` at 89.79%. The uncovered lines (107, 145, 157, 162, …) are older error-logging and filter branches, not the lines this change adds. |
| `e2e-tests` | n/a | Playwright only. No unit coverage applies. |

No changed workspace is below 80%.

## Acceptance Criteria Verification

Tally: 4 met, 0 partial, 5 unmet. All 5 unmet criteria are blocked PR 2 scope.

**Validation** (all PR 2 scope, blocked on Clarification 1, not implemented in this change)

- [ ] A press list whose `dateOfBirth` is `dd/MM/yyyy` (e.g. `13/01/1990`) passes validation. No evidence. Blocked PR 2 scope.
- [ ] A press list whose `dateOfBirth` is `unknown`, `01/02/90`, `01-02-1990` or a date-time is rejected with a validation error. No evidence. Blocked PR 2 scope.
- [ ] A missing `dateOfBirth` is still accepted (the field is optional). No evidence: no test against the new pattern. Blocked PR 2 scope.
- [ ] The schema example is `01/01/1901`. No evidence: `sjp-press-list.json` still has `01-01-1901`. Blocked PR 2 scope.
- [ ] `json-validator.test.ts` covers the valid and rejected cases. No evidence. Blocked PR 2 scope.

**Welsh display**

- [x] On an English page, a date of birth shows as `1 January 1990 (35)`, as now.
  - Controller: `formatDisplayDate(c.dateOfBirth, locale)` at `apps/web/src/pages/(list-types)/sjp-press-list/index.ts:55`.
  - `index.test.ts:482-488` asserts `1 January 1990`.
  - Template join: `sjp-press-list.njk:198`, with the template test at `sjp-press-list.njk.test.ts:539` (`15 March 1985 (39)`).
  - E2E: `e2e-tests/tests/sjp-press-list.spec.ts:167-168`.
  - The English output matches the old `date` filter exactly.
- [x] On a Welsh page (`?lng=cy`), the same date of birth shows as `1 Ionawr 1990 (35)`.
  - Controller: `index.ts:55`.
  - `index.test.ts:490-496` asserts `1 Ionawr 1990`.
  - `sjp-press-list.njk.test.ts:686-693` asserts `1 Ionawr 1990 (35)`.
  - E2E: `sjp-press-list.spec.ts:225` asserts `22 Awst 1990 (34)`.
- [x] A date of birth that can't be parsed is still shown as sent on both languages.
  - `formattedDateOfBirth: null` at `index.ts:55`.
  - Fallback at `sjp-press-list.njk:198`.
  - `index.test.ts:498-505`.
  - Template tests: English at `sjp-press-list.njk.test.ts:542-546`, Welsh at `:695-702`.
  - E2E: `sjp-press-list.spec.ts:169` (English) and `:226` (Welsh) assert `unknown (29)`.
- [x] The template test covers the Welsh case.
  - `sjp-press-list.njk.test.ts:676-710` (`Welsh rendering`) covers the Welsh header dates, the Welsh date of birth with age, the Welsh fallback and the Welsh age-only case.

**Added scope from the plan** (not a ticket AC, recorded for completeness)

- The "List for" and "Published" dates use Welsh month names. Evidence:
  - `index.ts:192,194`
  - `sjp-press-list.njk:36-37`
  - `index.test.ts:507-524`
  - `sjp-press-list.njk.test.ts:161-167, 676-684`
  - `sjp-press-list.spec.ts:217-221`

## Next Steps

- [ ] Address critical issues. All five are blocked PR 2 scope: raise PR 2 against master once Clarification 1 is resolved. No action is needed in this PR.
- [ ] Fix high priority items. There are none.
- [ ] Consider suggestions, mainly:
  - `SjpCasePress` instead of `PressCase` (S1)
  - the E2E timezone fix (S2)
  - an English header-date E2E assertion (S3)
  - leaving the untracked screenshot out of the commit (S7)
- [ ] Re-run tests after fixes:
  - `yarn test`
  - `yarn lint:fix`
  - the `sjp-press-list` E2E spec with `@nightly` included

## Overall Assessment

**NEEDS CHANGES (advisory, required by the Acceptance Criteria rule).**

The rating is driven entirely by the five validation ACs. They are deliberately deferred to PR 2 and blocked on confirming the feed format, so they are not defects in this change.

Judged on its own merits, the PR 1 code (Welsh month names) has no critical or high priority issues:

- It meets all four Welsh display ACs.
- It keeps English output identical.
- It doesn't change timezone behaviour.
- It has statement coverage well above the bar.

It is fit to merge as PR 1, with #1642 left open (or the validation ACs moved to a follow-up) until PR 2 lands.
