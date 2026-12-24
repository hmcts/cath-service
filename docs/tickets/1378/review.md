# Code Review: Issue #1378

## Summary

The change fixes the custody asterisk on the Crown Advance List and closes the masked-name leak on all three PDDA crown lists. It matches the agreed scope (D1 to D5).

- **Custody marker.** `CustodyStatus` now sits on `PddaDefendant`, which is where the schema puts it (`libs/list-types/crown-advanced-pdda-list/src/models/types.ts:19`; schema `src/schemas/crown-advanced-pdda-list.json:308,569`, under `Defendants[]` next to `PersonalDetails`). The new formatter `formatCrownAdvanceDefendantNames` (`libs/list-types/crown-advanced-pdda-list/src/rendering/defendant-formatting.ts:6-16`) adds `*` per defendant when the name is non-empty and the status is `"In custody"`. It then drops empty names and joins the rest with `", "`. This is the same logic as pip-frontend's `formatCrownAdvanceDefendantName`. The renderer (`renderer.ts:107`) and the email summary (`summary-builder.ts:13`) both use it. The web template (`crown-advance-list.njk:117`) and the PDF template (`pdf-template.njk:94`) now render `{{ case.defendants }}` as plain text. `isInCustody` and the `aria-hidden` span have been removed.
- **Masking.** `formatPddaDefendantName` (`libs/list-types/common/src/rendering/crown-utilities.ts:71-76`) checks `IsMasked === "yes"` and returns `MaskedName ?? ""`. It never falls back to the real name, which matches pip's `useMaskedNameIfRequested`. Person solicitors on the Crown Firm List now go through the same function (`libs/list-types/crown-firm-list/src/rendering/renderer.ts:109`).
- **Email.** The Crown Advance summary always includes `Defendant Name(s)`, even when it is empty (`summary-builder.ts:13`). All three email summaries keep their original capitalised labels.

What I checked myself:
- **`formatPddaCitizenName` callers.** I grepped the whole repo. Outside its definition and its own test, it is only called for judiciary: `crown-daily-list/src/rendering/renderer.ts:135,138` and `crown-firm-list/src/rendering/renderer.ts:88,91`. The schemas define `Judiciary.Judge` and `Justice` as bare `CitizenName` with no `IsMasked` (`crown-firm-list.json:127-143`, `crown-daily-list.json:160-176`), so those calls are correct.
- **Direct reads of `PersonalDetails.Name`.** The only one is the existence guard at `crown-firm-list/src/rendering/renderer.ts:108`. The value itself goes through `formatPddaDefendantName`.
- **Fields not rendered.** `Prosecution.Advocate.PersonalDetails` (which has `IsMasked`) and Crown Advance `Counsel` are not read by any renderer, template or summary. No `.njk` reads `PersonalDetails` or `CitizenName*`.
- **No masked real name can reach any output.** Every output goes through the renderer or `extractPddaSittingsSummary`: web, PDF and Excel for all three lists (`libs/publication/src/processing/service.ts:278-279,463-464`), and email (`libs/notifications/src/notification/notification-service.ts:30-31,218-222`).
- **Mask value casing.** `"YES"`/`"NO"` appears nowhere in apps, libs or e2e-tests. All 86 `IsMasked` values in fixtures and tests are lowercase (56 `"no"`, 30 `"yes"`).
- **No leftovers.** I found no remaining `isInCustody` or `CUSTODY_STATUSES` references.
- **Email labels.** No email summary labels are changed by this ticket. The pip casing was tried and then reverted at the user's request on 2026-12-11.
- **Lint and types.** Biome is clean on all 19 changed files. `tsc --noEmit` is clean for all four libs.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **The PDF template change has no test.** The change is at `libs/list-types/crown-advanced-pdda-list/src/pdf/pdf-template.njk:94`.
   - **Problem:** `pdf-generator.test.ts:10-25` mocks `configureNunjucks` and the renderer, so `pdf-template.njk` is never rendered. If someone reintroduced a `{% if ... %}*{% endif %}` prefix, no test would fail. The web template does have a structural test (`crown-advance-list.njk.test.ts:267`).
   - **Approach:** add a `pdf-template.njk.test.ts` using `createTestEnvironment`/`render` from `@hmcts/test-support`. It should assert that the defendant cell reads `John Smith*` and that the `headingP3` legend is present.

2. **The new renderer test builder does not type-check, and its fixture is missing a required schema field.** See `libs/list-types/crown-advanced-pdda-list/src/rendering/renderer.test.ts:44-62`.
   - **Problem:** `buildInputWithDefendants` builds `CourtLists[]` entries with no `CourtHouse`. The schema requires that field (`crown-advanced-pdda-list.json`, `CourtLists.items.required: ["CourtHouse"]`), and so does `CrownAdvanceListData`. The fixture is then forced through `as Parameters<typeof renderCrownAdvanceListData>[0]`. Running `tsc` over the test files gives TS2352 at `renderer.test.ts:44`. CI doesn't catch this because the lib `tsconfig.json` excludes `*.test.ts`. The older fixtures in this file and in `summary-builder.test.ts` already lack `CourtHouse`, so this is a pre-existing pattern, but the new builder repeats it and hides it behind an `as` assertion.
   - **Approach:** add a minimal `CourtHouse` to the builder's court list entry. Then the `as` cast can be dropped, or replaced with a `satisfies` check.
   - **Resolved (2026-12-11):** a shared `COURT_HOUSE` constant has been added to every court list fixture in `renderer.test.ts` and `summary-builder.test.ts`. `buildInputWithDefendants` and `buildDefendant` now return `CrownAdvanceListData` and `PddaDefendant` with no cast. The deliberately mis-nested regression fixture keeps one explained `as PddaDefendant` cast, and two `as any` casts in `summary-builder.test.ts` that are no longer needed have been removed. Type-checking the lib with test files included goes from 25 errors to 0.

3. **`CustodyStatus` is typed as a plain `string`.** See `libs/list-types/crown-advanced-pdda-list/src/models/types.ts:19`.
   - **Benefit:** the schema enum is `"On bail" | "On remand" | "In care" | "In custody" | "Not applicable"` (`crown-advanced-pdda-list.json:310`). With a union type, the compiler would catch a typo in `IN_CUSTODY` (`defendant-formatting.ts:4`). Today such a typo would silently remove every asterisk.

4. **`plan.md` no longer matches the agreed decisions.**
   - **Problem:** `docs/tickets/1378/plan.md:64` says "Keep the 'only push the field when it is non-empty' check", and `plan.md:107` says the email "leaves out the field". Both contradict D4 and the code (`summary-builder.ts:13`). The D5 label change in `crown-utilities.ts:111-114` is not mentioned in the plan, and section 6 (`plan.md:152-157`) lists only four decisions.
   - **Approach:** update section 2, the section 3 table and section 6 so the plan records D4 and D5.

5. **`formatPddaDefendantName` is now also used for solicitors, so its name is misleading.** See `libs/list-types/crown-firm-list/src/rendering/renderer.ts:109`.
   - **Benefit:** a name such as `formatPddaPersonName` or `formatPddaMaskableName` would make it clear that any `PersonalDetails` with `IsMasked` has to go through it. That lowers the chance that a future change formats a maskable person with `formatPddaCitizenName`. This is optional because it renames a public export of `@hmcts/list-types-common`.

6. **The new email summary tests have no AAA comments.** See `libs/list-types/crown-advanced-pdda-list/src/email-summary/summary-builder.test.ts:95,130`.
   - **Problem:** `.claude/rules/testing.md` asks for Arrange-Act-Assert. The new renderer tests mark the sections (`renderer.test.ts:734-856`), but these two follow the file's older unmarked style. This is minor.

## ✅ Positive Feedback

- **The fix addresses the root cause.** The old tests passed only because they used the same wrong fixture shape as the code. The new regression test, "should not append an asterisk when CustodyStatus is nested under PersonalDetails" (`renderer.test.ts:781`), will catch it if anyone moves the field back.
- **It matches legacy pip exactly.** `name && CustodyStatus === "In custody" ? name + "*" : name` is at `defendant-formatting.ts:15`, and `IsMasked === "yes" ? MaskedName ?? ""` is at `crown-utilities.ts:72-73`.
- **One formatter feeds every Crown Advance output** (DRY). It is not exported from `src/index.ts`, so the "no exports added only for tests" rule holds. The new file follows the module-ordering rule (constant, then the exported function, then the helper), uses `.js` imports and has no needless comments.
- **Accessibility improved.** The custody marker is no longer hidden from screen readers by `aria-hidden` (WCAG 1.3.1). The existing en and cy legend explains it (`crown-advance-list.njk:57`, `pdf-template.njk:51`, `locales/en.ts:11`, `locales/cy.ts:11`).
- **Excel stays safe.** The `*` is a suffix, so it does not change how formula characters are sanitised. The defendant cell is still written from `row.defendants` (`excel-generator.ts:41`), with no legend row.
- **The masking tests check that the real name is absent,** not only that the masked value is present. They use `.not.toContain("Real")` / `.not.toContain("Smith")` / `.not.toContain("Bob")`, for example at `summary-builder.test.ts:194,228` and in `crown-daily-list/src/rendering/renderer.test.ts:282`.

## Test Coverage Assessment

**Unit tests.** Every required scenario is covered:

| Scenario | Test |
|---|---|
| Single defendant `In custody` gives `John Smith*` | `crown-advanced-pdda-list/src/rendering/renderer.test.ts:734` |
| Mixed defendants give `John Smith*, Jane Doe` | `renderer.test.ts:745` |
| Each of `On bail`, `On remand`, `In care`, `Not applicable` (`it.each`) | `renderer.test.ts:759` |
| `CustodyStatus` missing | `renderer.test.ts:770` |
| Mis-nesting regression | `renderer.test.ts:781` |
| `WithoutFixedDate` (to be allocated) | `renderer.test.ts:800` |
| Empty name, no stray `*` | `renderer.test.ts:812` |
| Masked with `MaskedName`, in custody, gives `Restricted*` | `renderer.test.ts:823` |
| Masked without `MaskedName` gives `""` | `renderer.test.ts:843`, `pdda-name-formatting.test.ts:47,65`, `crown-daily-list/src/rendering/renderer.test.ts:285` |
| `IsMasked` `"no"` or missing gives the real name | `pdda-name-formatting.test.ts:56,74` |
| Web template plain-text `*`, no `aria-hidden` | `apps/web/src/pages/(list-types)/crown-advance-list/crown-advance-list.njk.test.ts:267` |
| Excel cell carries `*`, no legend row | `crown-advanced-pdda-list/src/excel/excel-generator.test.ts:164,173` |
| Email: `Tom Hardy*`; `On remand` gives no `*` | `summary-builder.test.ts:95,58` |
| Email: empty defendant field always present | `summary-builder.test.ts:130` (asserts `"Defendant Name(s) - \n"`), `:197` |
| Crown Firm masked person solicitor, with and without `MaskedName` | `crown-firm-list/src/rendering/renderer.test.ts:525,537` |

Custody fixtures put `CustodyStatus` on the defendant, and every `IsMasked` value is lowercase. The gaps are the missing `CourtHouse` in the fixtures and the untested PDF template (Suggestions 1 and 2).

**E2E.** No Crown Advance Playwright spec exists and none was added. The change is a rendering fix that the unit and template tests cover. The manual check in Task 13 against `apps/ui-baseline/fixtures/payloads/crown-advance-pdda-list.json` can't be confirmed from code. That fixture does contain the cases to look at: `In custody` at line 279 on a masked defendant (`IsMasked: "yes"`, `MaskedName: "TestMaskedName2"` at lines 260-261).

**Accessibility.** There is no automated axe test for this page. The change adds no interactive elements and removes an `aria-hidden` misuse.

**Statement coverage.** `yarn test:coverage` from the root finished with 79 of 80 tasks passing. The only failure was `@hmcts/web#test`, caused by the known `src/server.test.ts` EADDRINUSE 8080 error (4836 passed, 1 failed, 3 skipped). ui-baseline passed on this run. Figures per workspace:

| Workspace | Statements | Tests |
|---|---|---|
| @hmcts/list-types-common | 94.08% (732/778) | 508 passed |
| @hmcts/crown-advanced-pdda-list | 94.4% (118/125) | 120 passed |
| @hmcts/crown-daily-list | 97.89% (93/95) | 89 passed |
| @hmcts/crown-firm-list | 97.34% (110/113) | 101 passed |
| apps/web (without `server.test.ts`) | 96.1% (5943/6184) | 4832 passed, 3 skipped |

No workspace is below 80%. `defendant-formatting.ts` has full coverage: it does not appear in the uncovered-lines report.

## Acceptance Criteria Verification

- [x] **Ticket AC:** "An Asterix is displayed after the defendant's name on the crown advance list when it is indicated that a defendant is in custody."
  - Code: `libs/list-types/crown-advanced-pdda-list/src/rendering/defendant-formatting.ts:15`, `renderer.ts:107`, `apps/web/src/pages/(list-types)/crown-advance-list/crown-advance-list.njk:117`
  - Tests: `renderer.test.ts:734`, `crown-advance-list.njk.test.ts:267`
- [x] **D1:** only `CustodyStatus === "In custody"`, read from the defendant, adds `*`. It is applied per defendant, empty names are dropped and the rest joined with `", "`.
  - Code: `defendant-formatting.ts:4,7-10,15`, `models/types.ts:19`
  - Tests: `renderer.test.ts:745,759,770,781,812`
- [x] **D2:** the asterisk appears on the web page, the PDF, Excel (no legend row) and the email. `aria-hidden` is removed.
  - Code: `crown-advance-list.njk:117`, `pdf-template.njk:94`, `excel/excel-generator.ts:41`, `email-summary/summary-builder.ts:13`
  - Tests: `crown-advance-list.njk.test.ts:267`, `excel-generator.test.ts:164,173`, `summary-builder.test.ts:95`
  - The PDF has no rendered test (Suggestion 1).
- [x] **D3:** for `IsMasked === "yes"`, show `MaskedName` or `""`, never the real name. This covers Crown Advance, Crown Daily and Crown Firm, including Crown Firm person solicitors. The types are `"yes" | "no"`.
  - Code: `libs/list-types/common/src/rendering/crown-utilities.ts:71-76,93`, `crown-advanced-pdda-list/src/models/types.ts:11`, `crown-daily-list/src/models/types.ts:12`, `crown-firm-list/src/models/types.ts:12,23`, `crown-firm-list/src/rendering/renderer.ts:109`
  - Tests: `pdda-name-formatting.test.ts:27-80`, `crown-utilities.test.ts:229-308`, `crown-daily-list/src/rendering/renderer.test.ts:285`, `crown-firm-list/src/rendering/renderer.test.ts:525,537,660`, `crown-advanced-pdda-list/src/rendering/renderer.test.ts:823,843`
- [x] **D4:** the Crown Advance email summary always includes the defendant field, even when it is empty.
  - Code: `crown-advanced-pdda-list/src/email-summary/summary-builder.ts:13`
  - Tests: `summary-builder.test.ts:130,197`
- [x] **D5 (revised 2026-12-11):** the email labels stay capitalised on all three lists (`Case Reference`, `Defendant Name(s)`, `Prosecuting Authority`, `Hearing Type`). The pip casing was reverted at the user's request (`crown-utilities.ts:111-114`, Crown Advance `summary-builder.ts:11-14`).
  - Code: `libs/list-types/common/src/rendering/crown-utilities.ts:111-114`, `crown-advanced-pdda-list/src/email-summary/summary-builder.ts:11-14`
  - Tests: `crown-utilities.test.ts:166-169`, `crown-daily-list/src/email-summary/summary-builder.test.ts:49-52`, `crown-firm-list/src/email-summary/summary-builder.test.ts:53-56`
  - Note: Crown Advance keeping `Case Reference` / `Defendant Name(s)` / `Prosecuting Authority` differs from the other two lists by decision.

Tally: 6 met, 0 partial, 0 unmet.

## Next Steps

- [ ] Optional: add a `pdf-template.njk` render test (Suggestion 1).
- [ ] Optional: add `CourtHouse` to `buildInputWithDefendants` and drop the `as` cast (Suggestion 2).
- [ ] Optional: narrow `CustodyStatus` to the schema enum (Suggestion 3).
- [ ] Update `plan.md` to record D4 and D5 (Suggestion 4).
- [ ] Do the Task 13 manual check on the web page (en and `?lng=cy`), the PDF and Excel against the ui-baseline Crown Advance fixture.

## Overall Assessment

**APPROVED**

All acceptance criteria and agreed decisions (D1 to D5) are met, with no critical or high-priority issues. No path remains where a masked person's real name reaches any output. Every changed workspace has statement coverage of 94% or more. The suggestions are optional hardening and a documentation fix.
