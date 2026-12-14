# Code Review: Issue #1958

## Summary

The change fixes the CP_CATH label by giving provenance labels one source of truth. `PROVENANCE_LABELS` in `@hmcts/publication` is now an alias of the shared English map in `@hmcts/list-types-common`, loaded through a new lightweight subpath export (`@hmcts/list-types-common/provenance-labels`). The three unused UT locale `provenanceLabels` blocks are deleted. The literal "CP-CaTH" no longer appears anywhere in `apps`, `libs` or `e2e-tests` except in the negative assertion in `libs/publication/src/provenance.test.ts:40-42`.

What I checked:

- **Every label consumer resolves CP_CATH to "Libra".** I grepped every reader of `PROVENANCE_LABELS`, `provenanceLabels` and `resolveDataSource`. They all read either `PROVENANCE_LABELS` (page controllers, `list-type-handler.ts:165/233/281`, the PDF generators, `queries.ts` `getArtefactMetadata`, the test-data-cleanup dropdown) or the shared `provenanceLabelsEn/Cy` (tribunal locales and their PDFs). No third map is left. The only other `provenanceLabels` is `find-users`, which covers *user* provenance and is a separate domain.
- **No runtime import cycle.** `provenance-labels.ts` imports only the two locale files, and those import nothing. I loaded `@hmcts/publication` and `@hmcts/list-types-common` with tsx in both orders. Both resolved `CP_CATH` to `Libra`, and `PROVENANCE_LABELS === provenanceLabelsEn` was `true`. The package-level cycle that already exists (`publication/processing/service.ts` → `list-types-common` root → `sjp-service.ts` → `publication`) is unchanged and was not made worse.
- **Build and exports.** `tsc` on `libs/list-types/common`, writing to a temp outDir, emits `provenance-labels.js`, `.d.ts` and `.d.ts.map`, which matches the `production` entry `./dist/provenance-labels.js`. The `default` entry points at `./src/provenance-labels.ts`. This follows the existing `./list-type-data` pattern. `tsc --noEmit` passes for `libs/publication` and `apps/web`. `@hmcts/publication` already declares `@hmcts/list-types-common` as a dependency.
- **Lint.** `biome check` passes on all 22 changed or new files.

The open risk is the SNL side effect. With one source, every `PROVENANCE_LABELS` consumer now shows "ListAssist" where it used to show "SNL". That covers crown, magistrates, ET, SJP, UT and the cause-list pages, about 30 PDFs, the blob explorer and the test-data-cleanup dropdown. Several PDF test mocks still hardcode `SNL: "SNL"` and assert it, so the suite hides that change.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **The SNL → "ListAssist" change is visible to users, and there is no record of a decision.**
   - **Where:** `libs/publication/src/provenance.ts:3` (alias) together with `libs/list-types/common/src/locales/en.ts:3` and `cy.ts:3` (`SNL: "ListAssist"`).
   - **Impact:** The ticket lists SNL as "Out of scope / to confirm". `tasks.md` Task 1 is ticked, but nothing in `docs/tickets/1958/` says who confirmed "ListAssist" or when. `provenance.test.ts:18` now pins the value. Every crown, magistrates, ET, SJP and UT page and PDF that shows an SNL publication will change label on deploy. So will the system admin blob explorer and the test-data-cleanup "source system" dropdown (`libs/system-admin-pages/src/test-data-cleanup/service.ts:46`).
   - **Recommendation:** Record the product decision in the ticket or PR description, and call out the SNL label change in the PR summary so reviewers and testers expect it. If the answer is "SNL", change the shared `en.ts`/`cy.ts` and `provenance.test.ts:18` instead.

2. **PDF test mocks still hardcode the old SNL label, so they assert output that no longer happens.**
   - **Where:** 15 test files mock `@hmcts/publication` with `PROVENANCE_LABELS: { …, SNL: "SNL" }`. Three of them assert the rendered `dataSource: "SNL"`:
     - `libs/list-types/rcj-standard-daily-cause-list/src/pdf/pdf-generator.test.ts:288`
     - `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-generator.test.ts:287`
     - `libs/list-types/crown-firm-list/src/pdf/pdf-generator.test.ts:291`
   - The remaining files have the stale mock but no SNL assertion:
     - `libs/api/src/blob-ingestion/repository/service.test.ts:18`
     - `utiac-jr-daily-hearing-list` (both PDF tests)
     - `magistrates-adult-court-list`, `et-fortnightly-list`, `cop-daily-cause-list`, `et-daily-list`, `crown-daily-list`, `grc-weekly-hearing-list`, `utiac-statutory-appeal-daily-hearing-list`, `crown-advanced-pdda-list`, `wpafcc-weekly-hearing-list`
   - **Impact:** These are the kind of mocks that hide real behaviour, and the reason this bug went unnoticed. In production these PDFs now render "ListAssist". The tests still pass and say "SNL".
   - **Recommendation:** Use the pattern this PR already uses in `libs/list-types/magistrates-standard-list/src/pdf/pdf-generator.test.ts:26-29`: the mock returns `PROVENANCE_LABELS: provenanceLabelsEn` from `@hmcts/list-types-common/provenance-labels`. At a minimum, fix the three files that assert `dataSource: "SNL"`, which then assert "ListAssist". The 12 that only carry the stale mock can follow the same pattern, or move to a follow-up issue.

## 💡 SUGGESTIONS

1. **Make the shared maps read-only.** `PROVENANCE_LABELS` (`libs/publication/src/provenance.ts:3`) is now the *same object* as `provenanceLabelsEn`. If any consumer mutated it, the change would leak into every locale-aware page. Declaring the locale maps `as const`, or typing the alias as `Readonly<Record<string, string>>`, makes that impossible at compile time at no cost.
2. **Welsh labels on non-locale-aware pages.** This is already tracked as Task 15. Crown, magistrates (`magistrates-standard-list/index.ts:23` calls `resolveDataSource` without `t`), ET, SJP, UT, `createCauseListRender` (`list-type-handler.ts:233`) and most PDFs still show "Manual Upload" in Welsh. CP_CATH is unaffected because the label is "Libra" in both languages. Raise the follow-up issue before closing #1958.
3. **The fallback tests in `list-type-handler.test.ts` assert their own mock value.** The tests at `list-type-handler.test.ts:190-208` assert "Libra", which is the mock's own value (line 10). They prove the fallback order, but they do not prove the real label. That is acceptable because `provenance.test.ts:22` proves the real alias. Consider spreading the real `PROVENANCE_LABELS` via `importOriginal` so the mock cannot drift again.
4. **The crown CP_CATH test covers English only.** `crown-daily-cause-list/index.test.ts:204` checks only `en`. The magistrates test uses `it.each(["en","cy"])` (`magistrates-standard-list/index.test.ts:375`), and the same `it.each` would cheaply cover Welsh for crown too.
5. **Misleading test name (existed before this PR, in a file this PR touched).** `magistrates-standard-list/src/pdf/pdf-generator.test.ts:113` is named "should use empty string for unknown provenance", but it asserts `"UNKNOWN"`. Rename it to "should use the raw code for unknown provenance".

## ✅ Positive Feedback

- **The fix addresses the root cause.** Deriving `PROVENANCE_LABELS` from the shared map means the two maps cannot drift again. Patching the one literal would not have done that.
- **The subpath export is well chosen.** It avoids pulling the `list-types-common` root index (and `sjp-service.ts`) into `publication`'s module graph, and it follows the existing `./list-type-data` precedent.
- **Dead code was removed rather than patched.** The UT `provenanceLabels` blocks were unused, and their Welsh disagreed with the shared Welsh. Deleting them was the right call. The matching test mocks were updated as well.
- **The tests guard the invariant.**
  - `provenance.test.ts:22` checks that `PROVENANCE_LABELS` equals `provenanceLabelsEn`.
  - `provenance.test.ts:28-37` checks every `Provenance` value has a Welsh label.
  - `provenance-labels.test.ts:5-7` checks en/cy key parity.
  - `provenance.test.ts:40-42` checks no label is "CP-CaTH".
- **Tests use the real map where it matters.** The new page tests use real labels via `importOriginal`. The magistrates PDF test uses the real shared map. Fixtures use `listTypeId: 999`, as CLAUDE.md requires.
- **Coverage includes the admin path.** The admin blob explorer path is covered at `queries.test.ts:1507`.
- **Conventions are followed.** The new tests use the AAA pattern, and `.js` import extensions and kebab-case file names are correct.

## Test Coverage Assessment

- **Unit tests:** Good coverage of the CP_CATH mapping at each layer:
  - shared maps: `provenance-labels.test.ts`
  - alias: `provenance.test.ts`
  - `resolveDataSource`: `list-type-handler.test.ts`
  - magistrates page, en and cy: `magistrates-standard-list/index.test.ts`
  - crown page: `crown-daily-cause-list/index.test.ts`
  - magistrates PDF: `magistrates-standard-list/src/pdf/pdf-generator.test.ts`
  - admin metadata: `queries.test.ts`

  The gap is the stale SNL mocks (HIGH 2).
- **E2E tests:** None added. This is acceptable for a data-mapping fix with no new page or journey, and no existing E2E test asserts a data source label. Task 14 (manual check in en/cy, in the PDF and in the blob explorer) is still open and should be done before merge.
- **Accessibility tests:** Not applicable. No markup or template changes.
- **Test runs:** every changed workspace passes. `apps/web` was run with `src/server.test.ts` excluded. That file fails with `EADDRINUSE :8080`, a known environment issue on this machine that is unrelated to this change.
- **Statement coverage per changed workspace** (`npx vitest run --coverage` in each workspace):
  - libs/list-types/common: 94.08%
  - libs/list-types/magistrates-standard-list: 98.07%
  - libs/list-types/upper-tribunal-administrative-appeals-chamber-daily-hearing-list: 100%
  - libs/list-types/upper-tribunal-lands-chamber-daily-hearing-list: 100%
  - libs/list-types/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list: 100%
  - libs/publication: 97.94%
  - libs/system-admin-pages: 95.52%
  - apps/web: 96.37%

  All are above 80%.

## Acceptance Criteria Verification

- [x] **No user-facing page or PDF shows "CP-CaTH".**
  - The only literal was removed from `libs/publication/src/provenance.ts`. Line 3 now aliases the shared map, and `libs/list-types/common/src/locales/en.ts:5` and `cy.ts:5` give `CP_CATH: "Libra"`.
  - `grep -rn "CP-CaTH" apps libs e2e-tests` (`.ts`, `.njk`, `.json`) finds it only in the negative assertion at `libs/publication/src/provenance.test.ts:40-42`.
- [x] **A `CP_CATH` publication shows "Libra" as the data source for every list type, in English and Welsh.**
  - Every consumer reads either `PROVENANCE_LABELS`, which is now `provenanceLabelsEn` (`provenance.ts:3`, `list-type-handler.ts:165/233/281`, the PDF generators, `queries.ts`), or the shared `provenanceLabelsEn/Cy` (tribunal locales). Both give "Libra".
  - A tsx load check confirmed this at runtime.
  - Tests: `magistrates-standard-list/index.test.ts:375` (en and cy), `crown-daily-cause-list/index.test.ts:204`, `magistrates-standard-list/src/pdf/pdf-generator.test.ts:105`, `queries.test.ts:1507`.
  - The manual end-to-end check (Task 14) is still to do.
- [x] **Unit tests cover the `CP_CATH` → "Libra" mapping.**
  - `libs/publication/src/provenance.test.ts:14`
  - `libs/list-types/common/src/provenance-labels.test.ts:9-15`
  - `apps/web/src/pages/(list-types)/list-type-handler.test.ts:190-208`
  - plus the page, PDF and query tests listed above.

## Next Steps

- [ ] Address critical issues (none)
- [ ] Fix high priority items: record the SNL decision and flag it in the PR; replace or fix the stale `SNL: "SNL"` PDF test mocks, at least the 3 that assert `dataSource: "SNL"`
- [ ] Consider suggestions (read-only maps, crown cy test, test rename, raise the Task 15 follow-up)
- [ ] Complete Task 14 manual check (en, `?lng=cy`, PDF, blob explorer)
- [ ] Re-run tests after fixes

## Overall Assessment

**NEEDS CHANGES**

All acceptance criteria are met and coverage is well above 80% everywhere. The core fix is sound, and the change introduces no new import cycle. I have not approved it yet because of two items, both about the SNL side effect rather than CP_CATH. First, there is no record of a decision on a label change that users will see. Second, the stale test mocks still assert the old "SNL" output. Both are small to resolve.
