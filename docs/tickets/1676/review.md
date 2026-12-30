# Code Review: Issue #1676

## Summary

The fix keeps the Publication Type row and works out its value with no schema change (Option A in the plan). `getArtefactMetadata` now also selects `sourceArtefactId`. A new private `describePublicationType` returns:

- `Flat File` when `isFlatFile` is true.
- `Excel` when provenance is `MANUAL_UPLOAD` and `sourceArtefactId` ends in `.xlsx` (any case).
- `JSON` otherwise.

The only source change is in `libs/publication/src/repository/queries.ts`. The tests cover the new logic as unit tests, structural template tests on the three System Admin pages, and assertions added to two existing E2E journeys.

I checked the plan's claims against the code. They hold:

- `/manual-upload` cannot take `.xlsx`. `validateManualUploadForm` uses `/\.(csv|doc|docx|htm|html|json|pdf)$/i` (`libs/admin-pages/src/manual-upload/validation.ts:206`), and it only offers strategic list types.
- `/non-strategic-upload` only takes `.xlsx`. `validateNonStrategicUploadForm` uses `/\.xlsx$/i` (`validation.ts:210`) and the input has `accept=".xlsx"` (`apps/web/src/pages/(admin)/non-strategic-upload/index.njk:64`).
- The non-strategic summary creates the artefact with `isFlatFile = false` and `Provenance.MANUAL_UPLOAD` (`apps/web/src/pages/(admin)/non-strategic-upload-summary/index.ts:96,114`). It then stores the original file name with `updateSourceArtefactId(artefactId, uploadData.fileName)`, on both the convert branch (`:135`) and the raw-save branch (`:149`).
- Both upload paths store `MANUAL_UPLOAD`. They offer separate sets of list types (strategic and non-strategic), so a manual JSON upload can never supersede an Excel artefact. Superseding is keyed on provenance (`queries.ts:44-52`).
- On the API path, provenance comes from `x-provenance`. `MANUAL_UPLOAD` is an allowed value (`libs/api/src/blob-ingestion/validation.ts:10`), and `sourceArtefactId` comes from `x-source-artefact-id` (`libs/api/src/blob-ingestion/repository/service.ts:45,85`). So the spoof case the plan describes is real, but it only changes one label on an internal page.

There are no blocking defects. The one real gap is procedural: no human has signed off the "decision" the first acceptance criterion asks for.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **AC 1 is only partly met: the decision was assumed, not agreed** (`docs/tickets/1676/plan.md:3-8`, `docs/tickets/1676/tasks.md:191`)
   - **Problem:** The ticket asks for the team to decide whether the row stays. The plan records Option A as an "assumed" decision. It was not posted on the issue (tasks.md:191 says so) and no product or system-admin owner signed it off. Section 6 of the plan (`plan.md:172-184`) still lists all four clarifications as open. Clarification 4 matters most: the original fixtures used `publicationType: "LIST"`, which hints that OG CaTH meant this row to show the artefact `type`. That would make this whole fix the wrong one.
   - **Impact:** If the team picks Option B, or decides the row should show the artefact type, this work gets thrown away.
   - **Solution:**
     - Post the assumed decisions on #1676 and get them acknowledged before merging. Clarification 4 needs an explicit answer.
     - Then update `plan.md` section 6 to show the clarifications are resolved, so it no longer reads as open.

## 💡 SUGGESTIONS

1. **Use a real provenance value in the "API publication" unit case** (`libs/publication/src/repository/queries.test.ts:1445`)
   - `CFT_IDAM` is a provenance value from the list type config (`libs/list-types/common/src/list-type-data.ts:19`). An artefact can never have it: the API only accepts `MANUAL_UPLOAD | SNL | COMMON_PLATFORM | CP_CATH | PDDA` (`libs/api/src/blob-ingestion/validation.ts:10`).
   - Use `Provenance.SNL` (or another real external value) so the test shows a case that can actually happen.
   - While you are there, the new `it.each` casts its mock to `as any` (around line 1458). That matches the rest of this file, but the fixture is small enough to type properly.

2. **The derivation relies on a rule enforced in a different library** (`libs/publication/src/repository/queries.ts:418-428`)
   - The comment correctly records that `/manual-upload never accepts .xlsx`. But nothing ties `libs/publication` to the regex in `libs/admin-pages/src/manual-upload/validation.ts:206`.
   - If `.xlsx` is ever added to manual upload, or the API starts sending `MANUAL_UPLOAD` with a `.xlsx` source ID, the label will be wrong and nothing will flag it.
   - This is acceptable for an internal label. It is still worth recording as a known limitation on the issue alongside the decision in HIGH 1. If it ever matters, the stored `upload_format` column (Option A2) is the robust fix.

## ✅ Positive Feedback

- The change is small and in the right layer. The derivation sits in the repository next to `getArtefactMetadata`, so the controllers and templates did not need to change.
- It follows the CLAUDE.md conventions:
  - The constants `PUBLICATION_TYPE_LABELS` and `EXCEL_FILE_NAME` are at the top of the module (`queries.ts:10-11`).
  - The helper is not exported, and it sits in first-use order after `deleteDerivedFiles` and `describeError`.
  - It compares against the `Provenance` enum, not a string literal (`queries.ts:424`).
  - The one comment explains why, not what.
- The `.xlsx` match ignores case, matching the upload validator. Flat files are checked first, so a flat file whose name ends in `.xlsx` is labelled correctly.
- The unit cases cover the edge cases that matter: upper-case `.XLSX`, a null source ID, a non-manual provenance, and `list.xlsx.json` (`.xlsx` that is not the file extension). The test also checks that the Prisma `select` now includes `sourceArtefactId` (`queries.test.ts:1346`).
- The template tests find the row by structure, using the summary list key and value and the table cells. They use realistic values in place of the old `"LIST"` fixture, and add no Welsh cases, which is correct for System Admin pages.
- The E2E changes extend existing journeys rather than adding new tests. The non-strategic journey is not tagged `@nightly`, so it runs on every PR and reproduces the ticket's exact steps, including an axe check on the Blob Explorer page. The nightly Blob Explorer journey covers the `MANUAL_UPLOAD`-with-no-`.xlsx` branch, because the upload helper defaults to `x-provenance: MANUAL_UPLOAD` (`e2e-tests/utils/publication-upload.ts:56`).
- No security concerns. The query uses Prisma with an existing `findUnique`. The one extra column is selected but not returned to the template. Nothing new is logged, and Nunjucks escapes the value through `text:`.
- No performance impact. It adds one column to an existing single-row lookup.

## Test Coverage Assessment

- **Unit (libs/publication):**
  - I re-ran `npx vitest run --coverage`: 27 files and 828 tests passed.
  - Statements: 97.96% overall and 98.59% for `queries.ts` (branches 90.19%; the only uncovered line, 409, predates this change). This is above 80%.
  - All three return paths of `describePublicationType` are covered.
- **Template tests (apps/web):**
  - One structural row assertion was added to each of `blob-view-publication`, `blob-view-publication-download` and `blob-view-subscription-resubmit-confirmation`.
  - I did not run apps/web coverage. Only test files changed in that workspace, so its source coverage cannot have gone down.
- **E2E:**
  - `e2e-tests/tests/admin/non-strategic-upload.spec.ts:536-556` checks that the page shows `Excel`, then runs axe.
  - `e2e-tests/tests/system-admin/blob-explorer.spec.ts:113-117` checks that the page shows `JSON` (`@nightly`).
  - The orchestrator reports both pass locally.
- **Accessibility:**
  - The non-strategic journey adds an axe scan of `/blob-view-publication`. It disables `region`, the same as the existing Blob Explorer scans.
  - There are no template or markup changes, so there is no new accessibility risk.

## Acceptance Criteria Verification

- [~] **Decision recorded on whether Publication Type is shown.**
  - The decision is recorded as an "assumed" Option A in `docs/tickets/1676/plan.md:3-8`.
  - It has not been agreed or posted on the issue (`tasks.md:191`), and the clarifications are still open (`plan.md:172-184`). See HIGH 1.
- [x] **If shown: Excel uploads no longer show `JSON`, and the English and Welsh labels are correct.**
  - `libs/publication/src/repository/queries.ts:308,424-426` returns `Excel` for `MANUAL_UPLOAD` artefacts with a `.xlsx` source.
  - The unit tests at `queries.test.ts:1408-1466` and the E2E check at `non-strategic-upload.spec.ts:550-553` cover it.
  - The English label is still "Publication Type" (`apps/web/src/pages/(system-admin)/blob-view-publication/en.ts:21`).
  - Welsh does not apply: these are System Admin pages and are English only, which `apps/web/src/admin-english-only.test.ts` enforces.
- [x] **If removed: the row is gone from the page, and the locale keys and tests are updated.**
  - N/A: the row was kept (`apps/web/src/pages/(system-admin)/blob-view-publication/index.njk:51-52`), so the condition does not apply.

## Next Steps

- [ ] Post the assumed decisions on #1676, especially the answer to clarification 4 (file format versus artefact `type`), and get them acknowledged. Then mark `plan.md` section 6 as resolved.
- [ ] Optional: change the `CFT_IDAM` unit case to a real provenance such as `Provenance.SNL`.
- [ ] Optional: record the spoof and cross-library limitation on the issue.

## Overall Assessment: NEEDS CHANGES

The code is correct, well tested and follows the conventions. It needs changes only because acceptance criterion 1 is partly met: no human has signed off the decision. Once the decision is acknowledged on the issue, this can be approved with no code changes.
