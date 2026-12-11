# Tasks: #1803 Reference data CSV: show new and overwritten courts, and fix upload defects

## Implementation Tasks

### Defect fixes
- [x] Delete the "Parsed data" log at `apps/web/src/pages/(system-admin)/reference-data-upload-summary/index.ts:71`
- [x] Delete the "First 200 chars of CSV" log at `libs/system-admin-pages/src/reference-data-upload/parsers/csv-parser.ts:32`; update `csv-parser.test.ts` if it asserts on it
- [x] Add a parser test: no `console.log` argument contains the row's email or phone (plan scenario 12)
- [x] Wrap `missing` in `escapeHtml()` (from `../../services/formatting.js`) in the `html` at `validation.ts:245` and `:276`
- [x] Add validation tests: markup in region and sub-jurisdiction names is escaped, link still present, `&` becomes `&amp;` (scenarios 10, 11)

### Provenance check
- [x] Add `locationReference.findMany` to the prisma mock in `validation.test.ts`, default `[]`
- [x] In `validateLocationData()`, batch-query well-formed `(provenance, provenanceLocationId)` pairs with one `findMany` and push `Row N: ... is already used by location ID M` when the owner differs from the row's `LOCATION_ID`; one error per pair, against its first row
- [x] Tests: different owner errors; same owner passes; in-file duplicate plus DB clash gives both errors once each; incomplete refs not queried; no query when no refs; single query for many rows (scenarios 5-9)

### Classification
- [x] Create `libs/system-admin-pages/src/reference-data-upload/services/upload-outcome-service.ts` with `classifyUploadRows()` and `UploadOutcome` (one `location.findMany` over distinct IDs, skipped when empty)
- [x] Export it from `libs/system-admin-pages/src/index.ts`
- [x] Create `upload-outcome-service.test.ts` (scenarios 1-4)

### Summary page
- [x] In `reference-data-upload-summary/index.ts`, call `classifyUploadRows()` in `buildPreviewData()`, list overwrite rows first, add `existingName` to each page row, return `newCount` and `overwriteCount` (GET and POST error re-render)
- [x] Add the new keys to `reference-data-upload-summary/en.ts` and placeholders to `cy.ts`
- [x] In `index.njk`, import `govukTag`, add the totals paragraphs (singular/plural, hidden at 0), the "What will happen" column header and the tag cell; keep the caption and scroll region
- [x] Update `index.test.ts`: mock `classifyUploadRows`; GET passes counts and `existingName`; GET never calls `upsertLocations`; GET logs no row email/phone; POST error re-render keeps counts (scenarios 13-16)
- [x] Update `index.njk.test.ts`: new and overwrite tags, plural and singular totals, absent counts both ways, column header and caption, escaped `html` error renders no injected element, en/cy key parity (scenarios 17-22)

### E2E
- [x] Extend `should complete full upload flow from upload to confirmation` in `e2e-tests/tests/system-admin/reference-data-upload.spec.ts`: create a test-owned court, upload 2 new + 1 overwrite rows, assert totals and the `Overwrites <name>` row, run axe on the summary, check the court name is unchanged before Confirm, then confirm (scenario 24)
- [x] Remove the `scrollable-region-focusable` exclusion from the summary axe check if it now passes; otherwise record why it stays (removed; summary axe passes without it)
- [x] Extend `should display validation errors on summary page @nightly` with a provenance-clash upload and assert the row-numbered error (scenario 25)

### Finish
- [x] Run `yarn lint:fix` and `yarn test` from the root; run the reference data upload E2E spec locally
- [x] Resolve or record answers to the plan's clarifications before merge (recorded in plan.md section 6)
- [x] Add upload-page guidance paragraph (`uploadGuidanceText`), template test and E2E assertion
