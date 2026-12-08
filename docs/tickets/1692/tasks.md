# Tasks: #1692 Tribunal column to be added to the AST Daily Hearing List

## Implementation Tasks

- [x] **Task 1: Data model and converter.** In `libs/list-types/ast-daily-hearing-list/src/`:
  - Add the `tribunal` field (header "Tribunal", `validateNoHtmlTags`, `required: true`, matching SSCS) to `conversion/ast-config.ts`, between `hearingTime` and `additionalInformation`.
  - Add the optional `tribunal` property (no-HTML pattern, **not** in `required`) to `schemas/ast-daily-hearing-list.json`.
  - Add `tribunal?: string` to `models/types.ts`.
- [x] **Task 2: Validator tests (TS1).** In `validation/json-validator.test.ts`:
  - Add `tribunal` to `VALID_DATA`.
  - Add "valid when tribunal is absent" (legacy artefact) and "invalid when tribunal contains HTML tags".
  - Keep the existing per-required-field tests.
- [x] **Task 3: Excel conversion and reformat tests (TS2).** In `excel/excel-reformatter.test.ts`:
  - Add Tribunal to `FIELD_ORDER`, `UPLOADED_HEADER` and `HEARING_ROWS`.
  - Assert en/cy headings in order.
  - Add tests for: rejection when the Tribunal column is missing (`Missing: Tribunal`), rejection of HTML in a Tribunal cell, and (if required) rejection of an empty Tribunal cell.
- [x] **Task 4: Renderer (TS3).** Map `tribunal: hearing.tribunal ?? ""` in `rendering/renderer.ts`. Extend `rendering/renderer.test.ts` with a pass-through case and a missing-tribunal case.
- [x] **Task 5: Locales, web template and controller tests (TS4, TS5).**
  - Add `tableHeaders.tribunal` to `locales/en.ts` ("Tribunal") and `locales/cy.ts` ("Tribiwnlys"), in the correct position.
  - Add the `<th scope="col">`/`<td>` to `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk`.
  - Update `ast-daily-hearing-list.njk.test.ts`: `COLUMN` constant, seven-header order test, cell placement, empty tribunal, Welsh header.
  - Update `index.test.ts`: tribunal reaches `hearings`, and a legacy blob without tribunal still renders.
- [x] **Task 6: PDF (TS6).**
  - Add the Tribunal `<th>`/`<td>` to `libs/list-types/ast-daily-hearing-list/src/pdf/pdf-template.njk`.
  - Add a template render test asserting the column order in en and cy.
- [x] **Task 7: Email summary (TS6a).** Add a `{ label: "Tribunal", value: hearing.tribunal || "" }` entry to `email-summary/summary-builder.ts` and its test.
- [x] **Task 8: E2E journey (TS7).** Add one AST journey (runs in the PR E2E job, not `@nightly`) to `e2e-tests/tests/admin/non-strategic-upload.spec.ts`:
  - Rejected upload without Tribunal.
  - Successful upload with Tribunal, with an axe check.
  - Public list page shows the column order, the tribunal value and search on that value.
  - Welsh header "Tribiwnlys", with an axe check.
  - Reformatted Excel headings.
- [x] **Task 9: ui-baseline fixture.** Add a Tribunal column with values to `apps/ui-baseline/fixtures/payloads/ast-daily-hearing-list.xlsx`, between Hearing time and Additional Information. Add a divergence note to the AST entry in `apps/ui-baseline/fixtures/publications.json`.
- [ ] **Task 10: Verify.** From the repo root, run:
  - `yarn test` for `@hmcts/ast-daily-hearing-list`, `@hmcts/web`, `@hmcts/list-types-common` (the guard test) and `@hmcts/publication`
  - `yarn lint:fix`
  - the E2E journey locally.

  Then manually check web, PDF and Excel output for a new artefact and a pre-existing artefact without tribunal, in both `?lng=cy` and English.
- [x] **Task 11: Release note.** In the PR description, state that from deploy AST uploads without a Tribunal column are rejected. The AST uploaders requested the change and already have the template.
