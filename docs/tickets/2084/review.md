# Code Review: Issue #2084

## Summary

The change adds `getProvenanceLabel(provenance, locale)` to `@hmcts/publication` (`libs/publication/src/provenance.ts:19-29`). It returns `PROVENANCE_LABELS` for any locale except `cy`. For `cy` it returns the same map, with only `MANUAL_UPLOAD` replaced by `provenanceLabelsCy.MANUAL_UPLOAD` ("Lanlwytho â Llaw"). The change then routes every broken call site through it:

- `createCauseListRender` and the `createMultiListGuardAndRender` fallback (`apps/web/src/pages/(list-types)/list-type-handler.ts:233`, `:281`). This fixes civil, civil and family, family, COP, ET daily and magistrates public pages.
- 11 page controllers: crown daily, firm and advance; ET fortnightly; the three UT pages; SJP press; and the three magistrates pages.
- 24 PDF generators, plus the shared UT factory. `createUtDailyHearingListPdfGenerator` now receives a label function instead of a map, so `upper-tribunal-common` gains no new dependency.
- The utiac-jr (both generators), utiac statutory appeal and wpafcc PDF generators now pick `provenanceLabelsCy`/`provenanceLabelsEn` by locale. This keeps their existing "ListAssist" label for SNL.
- The six unused UT locale `provenanceLabels` blocks are removed. No template reads them: I grepped all `.njk` files and found none.

The scope is held. I checked every `dataSource` assignment in `apps/web/src/pages/(list-types)` and every changed PDF generator against `master`:

- English output is unchanged everywhere.
- In Welsh, only `MANUAL_UPLOAD` changes.
- SNL stays "SNL" where it was "SNL" (the publication map callers) and "ListAssist" where it was "ListAssist" (the common map callers).

`resolveDataSource` and the pages that already worked are untouched.

The remaining `PROVENANCE_LABELS[` reads are all intentional and harmless:
- `resolveDataSource` (`list-type-handler.ts:165`). Its callers all pass a `t` that has `provenanceLabels`.
- The fallbacks in the rolls building and London admin court controllers (`.../business-and-property-division-rolls-building-daily-cause-list/index.ts:44` and `.../london-administrative-court-daily-cause-list/index.ts:44`). They can't be reached, because `resolveDataSource` already returns a non-empty string.

The three multi-list pages (IAC daily, RCJ, administrative court) take their label from `t.common.provenanceLabels`, which comes from the shared Welsh map. They were already correct.

**Circular import.** `@hmcts/publication` → `@hmcts/list-types-common` already exists at module level (`libs/publication/src/processing/service.ts`). `@hmcts/list-types-common` → `@hmcts/publication` already exists too (`libs/list-types/common/src/sjp/sjp-service.ts:2`, re-exported from `index.ts:95`). The new edge adds no new cycle. `provenanceLabelsCy` is only read inside the function body, so it is never read while modules are still being evaluated, whichever package loads first. Both packages use the same `production` → `dist/*.js` / `default` → `src/*.ts` export conditions, so dev and production have the same ESM graph. It is safe in both.

**Verification I ran:**
- Biome check on all 100 changed files: clean.
- `tsc --noEmit` for `@hmcts/publication`, `@hmcts/upper-tribunal-common` and `@hmcts/crown-daily-list`: clean.
- `tsc --noEmit` for `apps/web`: no errors in changed files. The errors it does report come from the worktree's unbuilt `postgres-prisma` dist and are unrelated.
- Coverage across all 33 changed workspaces: everything passes. See "Note on the coverage run" below for the one timeout.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **Simplify `getProvenanceLabel` so it doesn't build a map on each call** (`libs/publication/src/provenance.ts:24-28`).
   - Each `cy` call spreads a new object, and the code needs a comment to explain why. A direct branch does the same job without allocating, reads more plainly, keeps the lazy access, and makes the comment unnecessary:
     ```ts
     if (locale === "cy" && provenance === Provenance.MANUAL_UPLOAD) {
       return provenanceLabelsCy.MANUAL_UPLOAD;
     }
     return Object.hasOwn(PROVENANCE_LABELS, provenance) ? PROVENANCE_LABELS[provenance] : provenance;
     ```
   - The cost today is negligible: one 5-key object per render. This is about clarity.

2. **PDF generator tests now load the whole real `@hmcts/publication` barrel.**
   - Most `libs/list-types/*/src/pdf/pdf-generator.test.ts` files dropped their `vi.mock("@hmcts/publication", …)`. Some page tests switched to `importOriginal`.
   - Importing the barrel pulls in Prisma, azure-blob, notifications and every list-type package just to run one pure function. Vitest reported "import 1583s" for `@hmcts/web`, and an unrelated guard test hit its timeout under load during the full coverage run (see the note below).
   - This works, and it makes the tests assert the real string, which is what the plan wanted. If import time becomes a problem, a narrow export path such as `@hmcts/publication/provenance` would let tests import the real helper without the barrel. No change is needed for this ticket.

3. **The `createMultiListGuardAndRender` fallback branch has no test.**
   - The fallback is at `list-type-handler.ts:281`.
   - The administrative court and RCJ tests changed from a fake `LIST_ASSIST` code to `SNL` ("ListAssist"), so they now exercise the `t.common.provenanceLabels` branch, not the fallback. That is a fair change: the old fake code only worked because `PROVENANCE_LABELS` was mocked.
   - As a result, nothing exercises `getProvenanceLabel` through this path. In practice the fallback only runs for unknown codes, because all three consumers define `common.provenanceLabels`. One "unknown provenance → raw code" test there would lock that in.

4. **The pages that use `createCauseListRender` have no page-level `cy` test.** The pages are civil, civil and family, family, COP, ET daily and magistrates public. They are covered once, by the shared `it.each` at `list-type-handler.test.ts:184-206`, which is reasonable for a shared factory. This is noted only because the AC wording is "for the affected pages". I would not add six near-identical tests.

5. **`mockArtefact as any`** in the new test (`list-type-handler.test.ts:202`). This follows the existing file's pattern, so it is minor. `as unknown as Artefact` would avoid widening to `any`.

6. **Null provenance now renders `""` rather than `null`/`undefined`.**
   - In page controllers, `PROVENANCE_LABELS[p] || p` used to return the falsy input itself. `getProvenanceLabel` normalises it to `""`.
   - Templates guard on truthiness, so nothing changes visibly, and the new behaviour is more predictable. This is noted as the only behaviour difference outside the Welsh label, and it is not a regression.

7. **The wpafcc and utiac generators still look labels up with `provenanceLabels[p] || p`, without `Object.hasOwn`.** See `libs/list-types/wpafcc-weekly-hearing-list/src/pdf/pdf-generator.ts:41-42` and the matching lines in utiac-jr and utiac statutory appeal. This matches their previous behaviour and is consistent with the plan. A `"toString"` provenance is not a realistic input.

## ✅ Positive Feedback

- The scope is disciplined. Using a Welsh map that overrides only `MANUAL_UPLOAD` guarantees that no other label changes in either language. The decision to leave the "ListAssist" generators on the common map shows the label difference was understood rather than flattened.
- The Welsh string is not copied: it comes from `provenanceLabelsCy`, so there is one source of truth for "Lanlwytho â Llaw".
- `upper-tribunal-common` uses dependency injection (`libs/list-types/upper-tribunal-common/src/pdf-generator.ts:29`, `:43`) instead of adding a dependency on `@hmcts/publication`, as the plan's fallback suggested.
- The removed UT locale blocks contained a divergent "Llwytho â Llaw" spelling and a translated "Platfform Cyffredin". Removing them avoids two conflicting Welsh labels.
- The helper tests (`libs/publication/src/provenance.test.ts:21-88`) cover every case in the plan: cy/en, every other provenance unchanged in both locales, missing or unknown locale, unknown code, null/undefined/empty, and a prototype key.
- The tests assert the real "Lanlwytho â Llaw" string throughout, not a mocked value. Replacing fake codes (`CFT_IDAM`, `CRIME_IDAM`, `LIST_ASSIST`) with real provenances makes the tests reflect production. The "unknown provenance → raw code" and "no provenance → empty" tests were kept where they existed.
- Conventions are followed: `.js` extensions, no new exports added just for tests, no new `any` in production code, no `types.ts` file, and no new dependencies.

## Test Coverage Assessment

- **Unit tests: good.**
  - Each of the 11 fixed page controllers has a `cy` + `MANUAL_UPLOAD` test asserting `dataSource: "Lanlwytho â Llaw"`. For example: `crown-daily-list/index.test.ts:217`, `magistrates-standard-list/index.test.ts:352`, `sjp-press-list/index.test.ts:499` and `ut-lc-daily-hearing-list/index.test.ts:316`.
  - Each of the 30 changed PDF generator test files has a Welsh-label assertion. For example: `crown-daily-list/src/pdf/pdf-generator.test.ts:272`, `magistrates-adult-court-list/src/pdf/pdf-generator.test.ts:105`, `wpafcc-weekly-hearing-list/src/pdf/pdf-generator.test.ts:237` and `upper-tribunal-common/src/pdf-generator.test.ts:86`.
  - The shared render is covered at `list-type-handler.test.ts:184-206`.
- **E2E tests:** none added, which follows the plan's reasoning. The bug is a label lookup spread across about 40 call sites, and no existing journey checks the data source label. The manual check in tasks.md §6 is still open. It is worth doing once against a crown daily list and a magistrates standard list, as a page and as a PDF, before merging.
- **Accessibility tests:** not applicable. This is a text-only change to an existing label, with no markup changes.

**Statement coverage per changed workspace** (`vitest --coverage`, text-summary):

| Workspace | Statements |
|---|---|
| @hmcts/web | 96.62% |
| @hmcts/publication | 98.01% |
| @hmcts/upper-tribunal-common | 100% |
| @hmcts/business-and-property-division-rolls-building-daily-cause-list | 98.7% |
| @hmcts/civil-and-family-daily-cause-list | 95.65% |
| @hmcts/civil-daily-cause-list | 94.87% |
| @hmcts/cop-daily-cause-list | 92.15% |
| @hmcts/court-of-appeal-civil-daily-cause-list | 96.29% |
| @hmcts/crown-advanced-pdda-list | 94.65% |
| @hmcts/crown-daily-list | 97.89% |
| @hmcts/crown-firm-list | 97.34% |
| @hmcts/et-daily-list | 95.12% |
| @hmcts/et-fortnightly-list | 94.33% |
| @hmcts/family-daily-cause-list | 93.54% |
| @hmcts/ftt-lands-registration-tribunal-weekly-hearing-list | 100% |
| @hmcts/ftt-rpt-weekly-hearing-list | 100% |
| @hmcts/ftt-tax-chamber-weekly-hearing-list | 100% |
| @hmcts/iac-daily-list | 92.92% |
| @hmcts/interim-applications-daily-cause-list | 98.21% |
| @hmcts/london-administrative-court-daily-cause-list | 92.85% |
| @hmcts/magistrates-adult-court-list | 95.57% |
| @hmcts/magistrates-public-adult-court-list | 100% |
| @hmcts/magistrates-public-list | 100% |
| @hmcts/magistrates-standard-list | 98.07% |
| @hmcts/rcj-standard-daily-cause-list | 95.23% |
| @hmcts/send-daily-hearing-list | 100% |
| @hmcts/sscs-daily-hearing-list | 100% |
| @hmcts/upper-tribunal-administrative-appeals-chamber-daily-hearing-list | 100% |
| @hmcts/upper-tribunal-lands-chamber-daily-hearing-list | 100% |
| @hmcts/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list | 100% |
| @hmcts/utiac-jr-daily-hearing-list | 92.72% |
| @hmcts/utiac-statutory-appeal-daily-hearing-list | 86.53% |
| @hmcts/wpafcc-weekly-hearing-list | 100% |

Every changed workspace is at or above 80%.

**Note on the coverage run.** In the parallel run across all 33 workspaces, `apps/web/src/admin-english-only.test.ts` timed out once at the 5000 ms default.
- That file is unchanged, and the timeout was caused by load (it scans the filesystem while 33 workspaces run at once).
- It passes when run on its own (3/3).
- A rerun of `@hmcts/web` on its own passed 4859/4859, and that rerun produced the 96.62% figure above.
- `@hmcts/ui-baseline` was not in the changed set.

## Acceptance Criteria Verification

- [x] **A `MANUAL_UPLOAD` publication viewed with `?lng=cy` shows "Lanlwytho â Llaw" on every list type that has a Welsh view.**
  - Shared renders: `list-type-handler.ts:233` and `:281`.
  - Page controllers: `crown-daily-list/index.ts:24`, `crown-firm-list/index.ts:18`, `crown-advance-list/index.ts:24`, `et-fortnightly-list/index.ts:24`, `ut-lc-daily-hearing-list/index.ts:27`, `ut-aac-daily-hearing-list/index.ts:27`, `ut-t-and-cc-daily-hearing-list/index.ts:27`, `sjp-press-list/index.ts:80`, `magistrates-adult-court-list/index.ts:35`, `magistrates-public-adult-court-list/index.ts:26` and `magistrates-standard-list/index.ts:24`.
  - Every other list page already resolves through `t.provenanceLabels`/`t.common.provenanceLabels`, which come from the shared Welsh map. The SJP public and new-cases pages render no data source.
  - Confirmed by unit tests only. The manual browser check is still open (tasks.md §6).
- [x] **Welsh PDFs show the Welsh data source label.**
  - The helper is used in, for example, `libs/list-types/crown-daily-list/src/pdf/pdf-generator.ts:41`, `libs/list-types/magistrates-adult-court-list/src/pdf/pdf-generator.ts:39-40` and `libs/list-types/upper-tribunal-common/src/pdf-generator.ts:43`.
  - The locale-picked common map is used in `libs/list-types/wpafcc-weekly-hearing-list/src/pdf/pdf-generator.ts:41`, and similarly in utiac-jr and utiac statutory appeal.
  - The PDF pipeline already passes `locale` (`libs/publication/src/processing/service.ts`, unchanged).
- [x] **Unit tests cover the `cy` label for the affected pages and PDF generators.**
  - Helper: `libs/publication/src/provenance.test.ts:22`.
  - Shared render: `list-type-handler.test.ts:184-206`.
  - Each fixed page, for example `crown-daily-list/index.test.ts:217`.
  - Each fixed PDF generator, for example `crown-daily-list/src/pdf/pdf-generator.test.ts:272` and `upper-tribunal-common/src/pdf-generator.test.ts:86`.

## Next Steps

- [ ] Do the manual check from tasks.md §6: a Welsh `MANUAL_UPLOAD` crown daily list and magistrates standard list, as a page with `?lng=cy` and as a Welsh PDF
- [ ] Optional: simplify `getProvenanceLabel` to a direct branch (suggestion 1)
- [ ] Optional: add an unknown-provenance test for the `createMultiListGuardAndRender` fallback (suggestion 3)
- [ ] Optional: replace `as any` in the new `list-type-handler.test.ts` test (suggestion 5)
- [ ] Rebase on #2085 if it merges first. The plan flags overlapping test files.

## Overall Assessment: APPROVED

No critical or high-priority issues. All three acceptance criteria are met with file-level evidence. There are no label changes outside the Welsh `MANUAL_UPLOAD` scope. Every changed workspace is above 80% statement coverage. The suggestions are optional refinements.
