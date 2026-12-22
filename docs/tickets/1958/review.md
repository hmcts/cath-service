# Code Review: Issue #1958

> **Revised 2026-12-15 after PR review.** The reviewer asked that only the Libra label change. The single-source-of-truth refactor and the SNL "ListAssist" → "SNL" change were reverted. The fix is now the one-line `CP_CATH` → "Libra" change in `PROVENANCE_LABELS`, plus the Libra tests. Findings below about the subpath export, the alias and the SNL decision refer to the earlier version. See `plan.md` for the current approach.

## Summary

The change gives provenance labels one source of truth. `PROVENANCE_LABELS` in `@hmcts/publication` is now an alias of the shared English map in `@hmcts/list-types-common`, loaded through a new lightweight subpath export, `@hmcts/list-types-common/provenance-labels` (`libs/publication/src/provenance.ts:1-3`). The shared en/cy maps give `CP_CATH: "Libra"` and, following the resolved Clarification 1, `SNL: "SNL"` (`libs/list-types/common/src/locales/en.ts:3-5`, `cy.ts:3-5`). The three unused UT locale `provenanceLabels` blocks are deleted, and the test mocks are aligned with the new values.

What I checked:

- **Every consumer yields "Libra" for CP_CATH and "SNL" for SNL.** There are only two kinds of reader left:
  - readers of `PROVENANCE_LABELS` (99 files): page controllers such as `crown-daily-cause-list/index.ts:24`, `resolveDataSource` at `list-type-handler.ts:165` and its callers (including magistrates at `magistrates-standard-list/index.ts:23`), `list-type-handler.ts:281`, the PDF generators such as `magistrates-standard-list/src/pdf/pdf-generator.ts:38`, and `getArtefactMetadata` at `queries.ts:307`, which feeds the blob explorer
  - readers of the shared `provenanceLabelsEn/Cy`, through the tribunal and RCJ locales and their PDFs

  Both kinds now resolve to the same values. No third display map remains in `apps` or `libs`. `libs/api/src/blob-ingestion/repository/service.ts:16` maps header values to the enum, not to display labels, and `libs/location*` OG data is unrelated.
- **No "CP-CaTH" or "ListAssist" display string remains.** I searched `apps`, `libs` and `e2e-tests` (`.ts`, `.njk`, `.json`, excluding `node_modules`, `dist` and `libs/location*`). The only hits are the negative assertions at `libs/publication/src/provenance.test.ts:40-42`.
- **The subpath export resolves under both conditions.** `package.json` has `production: ./dist/provenance-labels.js` and `default: ./src/provenance-labels.ts`, and `dist/provenance-labels.js` exists. Loading it with `--conditions=production` gives `CP_CATH = Libra`. Loading `@hmcts/publication` and then `@hmcts/list-types-common` under tsx gives `Libra SNL Libra SNL`, and `PROVENANCE_LABELS === provenanceLabelsEn` is `true`.
- **No runtime import cycle.** `provenance-labels.ts` imports only the two locale files, and they import nothing. A package-level cycle already exists (`list-types-common/src/sjp/sjp-service.ts` → `@hmcts/publication`). This change does not touch it, because `publication` imports only the leaf subpath and not the root index.
- **Lint.** `biome check` passes on all 45 changed `.ts`/`.json` files.

The previous review's blocking concern, the SNL label change, now has a recorded decision ("SNL", tasks.md Task 1). Because the value is "SNL", the remaining `SNL: "SNL"` test mocks now match production. The decision has a side effect users will see: tribunal and RCJ pages and PDFs that read the shared map change from "ListAssist" to "SNL". This is intended, but it should be called out in the PR.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **Call out the SNL change in the PR description.**
   - **What changes:** pages and PDFs that use the shared locale map change from "ListAssist" to "SNL". These are IAC, RCJ, Rolls Building, SIAC/POAC/PAAC, UTIAC, interim applications, the FTT and tribunal weekly lists, and the AST, CIC, PHT and SEND PDFs.
   - **Why:** testers will see the change, and `tasks.md` Task 1 records the date of the decision but not who made it.
   - **Tests that may now be wrong:** the AST and CIC PDF tests still say "as legacy does" in their titles (`libs/list-types/ast-daily-hearing-list/src/pdf/pdf-generator.test.ts:108`, `cic-weekly-hearing-list/src/pdf/pdf-generator.test.ts:118`), but they now assert "SNL". Either confirm that legacy shows "SNL" or drop "as legacy does" from the test names.
2. **Make the shared maps read-only** (carried over). `PROVENANCE_LABELS` is the *same object* as `provenanceLabelsEn` (`provenance.ts:3`). Declaring the locale maps `as const`, or typing the alias as `Readonly<Record<string, string>>`, stops any consumer mutating every locale-aware page's labels.
3. **Some fallback tests assert their own mock value** (carried over). The `resolveDataSource` tests at `apps/web/src/pages/(list-types)/list-type-handler.test.ts:192-208` assert "Libra", which comes from the mock at line 10. `provenance.test.ts:22` covers the real alias, so this is acceptable. Spreading the real `PROVENANCE_LABELS` via `importOriginal` would stop the mock drifting. The same applies to the roughly 15 hand-written `PROVENANCE_LABELS` PDF mocks. They are correct today but could drift again, so consider moving them to the `provenanceLabelsEn` pattern used at `libs/list-types/magistrates-standard-list/src/pdf/pdf-generator.test.ts:26-29`.
4. **The crown CP_CATH test covers English only** (carried over). `crown-daily-cause-list/index.test.ts:204` could use the same `it.each(["en","cy"])` as `magistrates-standard-list/index.test.ts:375`.
5. **A test name is misleading** (carried over, and it existed before this PR). `libs/list-types/magistrates-standard-list/src/pdf/pdf-generator.test.ts:113` says "should use empty string for unknown provenance", but it asserts `"UNKNOWN"`.
6. **Raise the Task 15 follow-up** for Welsh labels on non-locale-aware pages and PDFs before closing #1958. CP_CATH and SNL are unaffected because their labels are the same in both languages. MANUAL_UPLOAD still shows in English on Welsh crown, magistrates, ET, SJP and UT pages.
7. **The local `dist` is stale.** `libs/list-types/common/dist/locales/en.js` still has `SNL: "ListAssist"` because it was built before the SNL decision. It is gitignored, so there is no repo impact, but run `yarn build` before any further local checks under the production condition.

## ✅ Positive Feedback

- **The root cause is fixed, not the symptom.** Aliasing `PROVENANCE_LABELS` to the shared map means the two maps cannot drift again.
- **The leaf subpath export is a good choice.** It keeps `list-types-common`'s root index, and so the existing `sjp-service` cycle, out of `publication`'s module graph. It follows the existing `./list-type-data` precedent.
- **Dead UT `provenanceLabels` blocks were deleted** rather than patched. They were unused, and their Welsh disagreed with the shared map.
- **The invariant tests are strong:**
  - `provenance.test.ts:22`: alias equals the shared map
  - `provenance.test.ts:26-37`: every enum value has an en and cy label
  - `provenance-labels.test.ts:5-7`: en/cy key parity
  - `provenance.test.ts:40-42`: no "CP-CaTH"
- **Fixtures follow the conventions.** They use `listTypeId: 999`, the AAA pattern, `.js` import extensions and kebab-case file names.
- **The manual check (Task 14) confirmed the fix end to end.** For MAGISTRATES_STANDARD_LIST and CROWN_DAILY_PDDA_LIST, the page (en and cy), the PDF and the blob explorer all showed "Libra".

## Previous Review Findings

- **HIGH 1, SNL → "ListAssist" change with no recorded decision:** **addressed.** The decision is "SNL" (`tasks.md` Task 1, plan Clarification 1 RESOLVED). The shared maps were changed to "SNL" (`en.ts:3`, `cy.ts:3`), and `provenance.test.ts:18` pins it. The remaining part, flagging the tribunal "ListAssist" → "SNL" change in the PR, is now Suggestion 1.
- **HIGH 2, stale `SNL: "SNL"` PDF mocks asserting output that no longer happens:** **n/a.** Production now renders "SNL", so the mocks, and the three `dataSource: "SNL"` assertions in the rcj-standard, civil-and-family and crown-firm PDF tests, match real behaviour. The drift risk remains and is covered by Suggestion 3.
- **Suggestion 1, read-only maps:** **open** (Suggestion 2).
- **Suggestion 2, Welsh labels on non-locale-aware pages (Task 15):** **open** (Suggestion 6).
- **Suggestion 3, fallback tests assert mock values:** **open** (Suggestion 3).
- **Suggestion 4, crown cy test:** **open** (Suggestion 4).
- **Suggestion 5, misleading test name:** **open** (Suggestion 5).
- **Task 14 manual check, open in the previous review:** **addressed.** It was done, with the results noted above.

## Test Coverage Assessment

- **Unit tests** cover the CP_CATH → "Libra" mapping at every layer:
  - shared maps: `provenance-labels.test.ts:9-15`
  - alias: `provenance.test.ts:14,22`
  - `resolveDataSource`: `list-type-handler.test.ts:180-218`
  - magistrates page, en and cy: `magistrates-standard-list/index.test.ts:375`
  - crown page: `crown-daily-cause-list/index.test.ts:204`
  - magistrates PDF: `magistrates-standard-list/src/pdf/pdf-generator.test.ts:105`
  - admin metadata and blob explorer: `queries.test.ts:1507`

  SNL → "SNL" is pinned at `provenance.test.ts:18`.
- **E2E tests:** none added. This is acceptable for a label-mapping fix with no new page or journey, and no existing E2E test asserts a data source label. The manual check (Task 14) covers this.
- **Accessibility tests:** not applicable. No markup or template changed.
- **Test runs:**
  - `yarn test:coverage` passed 81 of 82 turbo tasks. `@hmcts/web` failed on 2 files:
    - `src/server.test.ts` fails with `EADDRINUSE :8080` because the dev server holds the port. This is a known environment issue.
    - `src/admin-english-only.test.ts` hit the 5 s timeout under full-suite load. It passes in isolation (3/3, 235 ms).

    Neither failure is related to this change.
  - Every changed workspace passes when run on its own with `npx vitest run --coverage`. For `apps/web`, `src/server.test.ts` was excluded.

**Statement coverage per changed workspace:**

| Workspace | Statements |
|---|---|
| apps/web | 96.37% |
| libs/list-types/common | 94.08% |
| libs/publication | 97.94% |
| libs/system-admin-pages | 95.52% |
| libs/list-types/magistrates-standard-list | 98.07% |
| libs/list-types/ast-daily-hearing-list | 100% |
| libs/list-types/care-standards-tribunal-weekly-hearing-list | 97.61% |
| libs/list-types/cic-weekly-hearing-list | 100% |
| libs/list-types/pht-weekly-hearing-list | 100% |
| libs/list-types/send-daily-hearing-list | 100% |
| libs/list-types/siac-poac-paac-weekly-hearing-list | 100% |
| libs/list-types/upper-tribunal-administrative-appeals-chamber-daily-hearing-list | 100% |
| libs/list-types/upper-tribunal-lands-chamber-daily-hearing-list | 100% |
| libs/list-types/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list | 100% |

All are above 80%.

## Acceptance Criteria Verification

- [x] **No user-facing page or PDF shows "CP-CaTH".**
  - The only literal was removed. `libs/publication/src/provenance.ts:3` now aliases the shared map, and `libs/list-types/common/src/locales/en.ts:5` and `cy.ts:5` give `CP_CATH: "Libra"`.
  - A search of `apps`, `libs` and `e2e-tests` finds "CP-CaTH" only in the negative assertion at `libs/publication/src/provenance.test.ts:40-42`, which enforces it.
- [x] **A `CP_CATH` publication shows "Libra" as the data source for every list type, in English and Welsh.**
  - Every reader goes through `PROVENANCE_LABELS` (now `provenanceLabelsEn`, `provenance.ts:3`, for example `list-type-handler.ts:165`, `crown-daily-cause-list/index.ts:24`, `magistrates-standard-list/src/pdf/pdf-generator.ts:38`, `queries.ts:307`) or through the shared `provenanceLabelsEn/Cy`. Both give "Libra" (`en.ts:5`, `cy.ts:5`).
  - The runtime load check resolved "Libra" under both the default and production conditions.
  - Tests: `magistrates-standard-list/index.test.ts:375` (en and cy), `crown-daily-cause-list/index.test.ts:204`, `magistrates-standard-list/src/pdf/pdf-generator.test.ts:105`, `queries.test.ts:1507`.
  - Manual check (Task 14): magistrates and crown pages in en and cy, the PDFs and the blob explorer all showed "Libra".
- [x] **Unit tests cover the `CP_CATH` → "Libra" mapping.**
  - `libs/publication/src/provenance.test.ts:14`
  - `libs/list-types/common/src/provenance-labels.test.ts:9-15`
  - `apps/web/src/pages/(list-types)/list-type-handler.test.ts:192-208`
  - plus the page, PDF and query tests listed above.

## Next Steps

- [ ] Note the tribunal "ListAssist" → "SNL" change and who decided it in the PR description, and confirm or drop the "as legacy does" test titles (Suggestion 1)
- [ ] Optionally apply Suggestions 2-5 (read-only maps, `importOriginal` mocks, crown cy test, test rename)
- [ ] Raise the Task 15 follow-up issue for Welsh labels on non-locale-aware pages and PDFs
- [ ] Run `yarn build` to refresh the local `dist` before any further production-condition checks

## Overall Assessment

**APPROVED**

All three acceptance criteria are met, with code and test evidence, and the manual check confirmed them. Coverage is above 94% in every changed workspace. There is no new import cycle, and the subpath export resolves under both conditions. Both HIGH findings from the previous review are resolved: the SNL decision is recorded, and the mocks now match production. The remaining items are advisory.
