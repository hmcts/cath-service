# Code Review: Issue #1692

## Summary

This change adds a `tribunal` field to the AST Daily Hearing List (`AST_DAILY_HEARING_LIST`) at every point in the pipeline that lists the AST columns:

- the Excel converter config (`required: true`, no-HTML validator)
- the JSON schema (optional, with the no-HTML pattern)
- the TypeScript type (optional)
- the renderer (legacy artefacts get `""`)
- en/cy `tableHeaders` (`Tribunal` / `Tribiwnlys`)
- the web table, the PDF table and the email case summary
- the reformatted Excel (picked up automatically through `AST_EXCEL_CONFIG.fields` and `t.tableHeaders`)
- the ui-baseline fixture, plus a divergence note
- a new `@nightly` E2E journey

In every list, Tribunal sits between Hearing time and Additional information.

Scope reviewed: the tracked diff (excluding `.devcontainer/devcontainer.json`, `docker-compose.yml`, `docs/demo/`, `docs/tickets/1224/` and `AST.mock.up.docx`) and the untracked `libs/list-types/ast-daily-hearing-list/src/pdf/pdf-template.njk.test.ts`.

**Missed places.** I searched the repo for AST references (`AST_DAILY_HEARING_LIST`, `ast-daily-hearing-list`, `appealReferenceNumber`) and found none that were missed:
- `libs/publication/src/processing/service.ts:246` registers the PDF generator, which goes through `renderAstDailyHearingListData`, so legacy artefacts get `""` in the PDF too.
- `libs/notifications/src/notification/notification-service.ts:184` uses `extractCaseSummary`, which now includes Tribunal.
- The artefact search extractor has no AST-specific config.
- `e2e-tests/utils/publication-payloads.ts` has no AST payload.
- `libs/list-types/common/src/list-type-data.ts:483` needs no change.

**Legacy artefacts:**
- The schema leaves `tribunal` out of `required` (`schemas/ast-daily-hearing-list.json:8`).
- The renderer maps a missing value to `""` (`rendering/renderer.ts:32`).
- The email summary uses `|| ""` (`email-summary/summary-builder.ts:11`).
- The reformatted Excel for a legacy upload has no Tribunal column, because `mapColumnsToFields` skips fields that aren't in the upload. That is the right behaviour.

**Checks I re-ran:**
- AST lib: 7 files and 53 tests pass, 100% statements.
- `apps/web`: 395 files and 4187 tests pass, 95.71% statements.
- `@hmcts/list-types-common` (including the guard test), `@hmcts/publication` and `@hmcts/notifications` all pass.
- `apps/ui-baseline`: the only failure is the known `src/runs.test.ts` timing flake.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **Mock implementations leak in the controller test.** In `apps/web/src/pages/(list-types)/ast-daily-hearing-list/index.test.ts:159-160`, `mockValidate.mockImplementation(...)` and `vi.mocked(renderAstDailyHearingListData).mockImplementation(...)` persist after the test. `clearMocks` / `vi.clearAllMocks()` clear calls, not implementations.
   - **Why it matters:** every later test that reaches `validate` happens to override it with `mockReturnValue`, so nothing fails today. But the 404 and 500 tests now run against the real validator and renderer, and this depends on test order.
   - **Fix:** in this test, use `mockImplementationOnce`, or restore the implementations in an `afterEach`.

2. **One new assertion is tautological.** `index.test.ts:131` asserts that `tribunal` reaches `res.render`, but `renderAstDailyHearingListData` is mocked to return `mockRenderedData`, which already contains `tribunal`. The assertion only proves the mock passes through. The legacy test at lines 134-170 is the meaningful one, because it uses the real schema and renderer.
   - **Fix:** drop the assertion at line 131, or run the happy-path test through the real renderer too.

3. **Converter tests aren't co-located with the converter.** The new conversion tests (`excel/excel-reformatter.test.ts:150-202`: field order, missing Tribunal column, HTML in a cell, empty cell) test `conversion/ast-config.ts`, not the reformatter. SSCS keeps its equivalents in `conversion/sscs-config.test.ts`.
   - **Fix:** move them to `conversion/ast-config.test.ts`, which also makes them easier to find.

4. **The E2E repeats the upload-form fill.** In `e2e-tests/tests/admin/non-strategic-upload.spec.ts:759-771`, STEP 1 repeats the form-fill sequence from `uploadExcelAndConfirm` (`:247-263`).
   - **Fix (DRY):** extract a small `fillUploadForm(page, upload)` helper and use it in both places.

5. **One E2E URL assertion is weak.** `non-strategic-upload.spec.ts:772` uses `toHaveURL(/\/non-strategic-upload/)`, which also matches `/non-strategic-upload-summary?...`. The error-summary assertion on the next line still catches a wrong pass, so this isn't a defect.
   - **Fix:** anchor it, e.g. `/\/non-strategic-upload(\?|$)/`, so the step fails at the right point.

6. **The rendered type is weaker than the data.** `rendering/renderer.ts:18` types `hearings` as `AstDailyHearing[]`, so `tribunal` stays optional even though the renderer always sets it.
   - **Fix:** a `RenderedHearing = AstDailyHearing & { tribunal: string }` would make the guarantee visible to callers.

7. **PDF template test has a redundant case and a non-standard type.** In `pdf/pdf-template.njk.test.ts:77-81`, the separate "Tribiwnlys" test duplicates what the `it.each` at `:60-75` already checks for `cy`. You could keep the literal-string check and fold it into the `cy` case. Separately, `type CheerioApi = ReturnType<typeof render>["$"]` (`:14`) works, but the testing rules' reference pattern imports `CheerioAPI` from `cheerio`.

8. **New `as any` in the legacy test.** `index.test.ts:157` adds another `as any` on the artefact mock. It matches the existing style in the file, but `as Awaited<ReturnType<typeof getArtefactById>>` would avoid a new `any`.

## ✅ Positive Feedback

- **Legacy artefacts are handled correctly end to end:** optional in the schema, `?? ""` in the renderer and `|| ""` in the email summary. The controller has a test that runs a tribunal-less blob through the **real** schema and renderer and gets a 200 (`index.test.ts:134-170`).
- **The old template is rejected on upload, with tests:**
  - the missing-column error (`excel-reformatter.test.ts:166-175`)
  - HTML in a cell, with the row number (`:177-188`)
  - an empty cell (`:190-201`)
  - and through the real upload page in E2E (`non-strategic-upload.spec.ts:757-776`)
- **The validator tests follow the CLAUDE.md rules:** a real schema, `JSON.parse(JSON.stringify())` clones, a legacy-absent test and an HTML-rejection test, with the existing required-field tests kept (`json-validator.test.ts:71-95`).
- **XSS safety:** values are auto-escaped in both Nunjucks templates, and HTML is blocked twice, by the converter validator and by the schema pattern.
- **Accessibility:**
  - the new web header uses `scope="col"` and `govuk-table__header` (`ast-daily-hearing-list.njk:65`)
  - the template test counts 7 `th[scope='col']`
  - an empty cell doesn't collapse the columns, which is tested on both web and PDF
  - the E2E runs axe checks on the error, summary, success, English list and Welsh list pages
- **The template tests follow the testing rules:** Cheerio structural assertions, a `COLUMN` index constant, conditional rendering checked both ways, Welsh coverage, and the existing en/cy key-parity tests (`njk.test.ts:88-96`) cover the new key.
- **Welsh:** "Tribiwnlys" reuses the approved SSCS translation.
- **The ui-baseline fixture was checked:** the `.xlsx` now has `... Hearing time, Tribunal, Additional Information` with values in every row, and `publications.json` records the expected PIP divergence.
- **The E2E journey is a single test that covers the whole journey:**
  - it chooses the list type by name, not a hard-coded ID
  - cleanup relies on the prefixed test location (`createUniqueTestLocation` plus global teardown), as the other tests in the file do
  - the search step checks a value (`... East London`) that matches exactly one row
  - the Excel row assertion expects the normalised `10:30am`

## Test Coverage Assessment

**Unit tests.** New or updated tests cover:
- schema validation, including the legacy case and HTML
- converter field order and rejection paths
- the reformatted Excel in en/cy, with Tribunal in position
- the renderer, both passing `tribunal` through and handling a missing one
- the email summary, including the legacy case
- the web template (header order, cell placement, empty cell, Welsh header)
- the PDF template (en/cy header order, cell placement, empty cell)
- the controller (happy path, and the legacy blob through the real schema)

**E2E.** One `@nightly` journey (`non-strategic-upload.spec.ts:749-811`):
1. old-template rejection
2. upload of the new template, with axe checks
3. public list column order and value
4. search on the tribunal value
5. the Welsh header
6. reformatted Excel headings and first row

I read through the selectors and data and found no correctness problems. **It has not been run.** Locally, Microsoft SSO rejects the redirect URI `https://localhost:8080/sso/return` (AADSTS50011) in the shared `beforeEach`. That is an environment problem, not a code defect, but it must be run in CI or a working environment before merge.

**Accessibility.** Inline axe checks run on the upload error state, summary, success (en and cy), the English list and the Welsh list. They disable `target-size` and `link-name`, consistent with the existing checks in the same file (`:390`).

**Statement coverage per changed workspace:**

| Workspace | Statements | Notes |
|---|---|---|
| `libs/list-types/ast-daily-hearing-list` | **100%** (33/33) | |
| `apps/web` | **95.71%** (5367/5607) | |
| `apps/ui-baseline` (fixture-only change) | **97.99%** (6493/6626) | Run with `reportOnFailure`; the one failure is the known `runs.test.ts` timing flake |
| `e2e-tests` | n/a | Playwright, no unit coverage |

No workspace is below 80%.

## Acceptance Criteria Verification

- [x] **A new column titled "Tribunal" is created in the Excel template for the AST Daily Hearing List.**
  - `libs/list-types/ast-daily-hearing-list/src/conversion/ast-config.ts:35-40` adds `header: "Tribunal"`, `required: true`. Uploads without the column are rejected (`excel-reformatter.test.ts:166-175`; E2E `non-strategic-upload.spec.ts:757-776`).
  - The field is carried through `schemas/ast-daily-hearing-list.json:36-40`, `models/types.ts:7`, `locales/en.ts:28` and `locales/cy.ts:28`.
  - The ui-baseline template fixture `apps/ui-baseline/fixtures/payloads/ast-daily-hearing-list.xlsx` has the column.
  - The template file the uploaders use is outside the repo, as noted in plan section 2.
- [x] **The Tribunal column is positioned between the Hearing Time and Additional Information columns.**
  - Converter field order: `ast-config.ts:35`, after `hearingTime` and before `additionalInformation`. Verified by `excel-reformatter.test.ts:154-164`.
  - Locales: `en.ts:27-29` and `cy.ts:27-29`.
  - Web table: `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk:64-66` and `:76-78`. Verified by `ast-daily-hearing-list.njk.test.ts:212`.
  - PDF: `pdf/pdf-template.njk:38-40` and `:50-52`. Verified by `pdf-template.njk.test.ts:60-75`.
  - Reformatted Excel: verified by `excel-reformatter.test.ts:71-94` (en/cy headings follow `FIELD_ORDER`).
  - Email summary: `summary-builder.ts:10-11`.
  - E2E: `non-strategic-upload.spec.ts:787-811`.
- [x] **(Implicit, from "SO THAT") Tribunal information is displayed in the hearing list.**
  - `rendering/renderer.ts:32`, `ast-daily-hearing-list.njk:77`, `pdf-template.njk:51`.
  - Tested in `ast-daily-hearing-list.njk.test.ts:250` and `pdf-template.njk.test.ts:83-90`.

## Next Steps

- [ ] Run the new `@nightly` E2E journey (`non-strategic-upload.spec.ts:749`) somewhere SSO works, such as CI or a preview environment, and confirm it passes.
- [ ] Finish Task 10's manual check: web, PDF and Excel for a new artefact and a legacy one without `tribunal`, in English and `?lng=cy`.
- [ ] Task 11: in the PR description, state that from deploy, AST uploads without a Tribunal column are rejected.
- [ ] Optionally address suggestions 1-8. Suggestion 1 (mock leakage) is the most worthwhile.

## Overall Assessment: APPROVED

The implementation meets both acceptance criteria and covers every place in the AST pipeline that lists the columns. Legacy artefacts are handled safely, with tests against the real schema. Coverage is well above 80% in every changed workspace. There are no critical or high-priority issues. The remaining items are minor test-hygiene and DRY suggestions, plus the E2E run that is blocked by the environment.
