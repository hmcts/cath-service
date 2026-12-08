# Technical Plan: #1692 Tribunal column to be added to the AST Daily Hearing List

## 1. Technical Approach

The AST Daily Hearing List (`AST_DAILY_HEARING_LIST`) is an existing non-strategic list type. Admins upload an Excel file, `createConverter(AST_EXCEL_CONFIG)` turns it into a flat JSON array, and the JSON is validated against the schema, rendered as a web page and a PDF, reformatted into a downloadable Excel, and summarised in subscription emails.

Adding "Tribunal" means adding one field, `tribunal`, all the way through that pipeline. It sits between `hearingTime` and `additionalInformation` everywhere it is listed in order: converter field config, schema properties, TypeScript type, locale `tableHeaders`, web table, PDF table and reformatted Excel.

### Key decisions

1. **The column is mandatory in new uploads; the field is optional in the JSON schema.**
   - `validateHeaders` in `libs/list-types/common/src/conversion/excel-to-json.ts` treats every configured field header as a required column, whatever the `required` flag says. Once `tribunal` is in `AST_EXCEL_CONFIG`, uploads without a "Tribunal" column are rejected with `Excel file must contain columns: ... Missing: Tribunal`. That is how the "new template" is enforced.
   - The web controller (`apps/web/src/pages/(list-types)/ast-daily-hearing-list/index.ts`) checks the stored JSON blob against the schema **every time the page is viewed**. If `tribunal` were added to the schema's `required` array, every AST artefact published before this change would start returning 400. So `tribunal` goes into `properties` (with the same no-HTML `pattern` as the other text fields) but **not** into `required`.
2. **Tribunal follows the SSCS `tribunal` field: free text, a value required in every row, and no HTML.** SSCS is the only other list type with a Tribunal column (`libs/list-types/sscs-daily-hearing-list/src/conversion/sscs-config.ts`). It uses `header: "Tribunal"`, `required: true` and `validateNoHtmlTags`, with no enumeration or format check, and its schema has `tribunal` as a plain string with the no-HTML pattern. AST copies the converter config exactly. The mock-up (`AST.mock.up.docx`) shows the Tribunal cells empty, but it shows Additional information empty too, and that is already `required: true` in `AST_EXCEL_CONFIG`. So the empty cells are illustrative and not a requirement that blanks be allowed. The schema still leaves `tribunal` out of `required`, for the legacy reason in decision 1.
   - **Changed 2026-12-08:** #1658 (on master from 4 Dec, via #1651) made only date and time fields need a value in every non-strategic upload, as PIP does, and set SSCS `tribunal` and AST `additionalInformation` to `required: false`. A shared test in `libs/list-types/common/src/conversion/non-strategic-list-registry.test.ts` enforces it, and `required: true` here failed it on master. Tribunal is now `required: false`: a blank cell is stored as `""`, and a missing Tribunal column is still rejected. The ticket only asks for the column and its position.
3. **Column position is a display concern.** The converter and `reformatUploadedWorkbook` match headers by name, not by position. "Between Hearing time and Additional information" is achieved by:
   - the order of `AST_EXCEL_CONFIG.fields` and `tableHeaders`
   - the `<th>`/`<td>` order in the web and PDF templates
   - the column order of the reformatted Excel, which follows the uploaded column order, so the template file must have Tribunal in that position.

   An upload with the columns in a different order still converts. We do not enforce column position (YAGNI, and consistent with every other list type).
4. **Welsh header: "Tribiwnlys" (confirmed).** This reuses the approved translation already in `libs/list-types/sscs-daily-hearing-list/src/locales/cy.ts`.
5. **Tribunal appears on the web page, in the PDF and in the subscription email summary (confirmed).** In `extractCaseSummary`, add `{ label: "Tribunal", value: hearing.tribunal || "" }` after Hearing time. The `|| ""` covers legacy artefacts.
6. **No database, API or reference-data changes.** `list-type-data.ts`, the Prisma schema and the routes are not touched.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

### Files to change

**`libs/list-types/ast-daily-hearing-list/src/`**

| File | Change |
|---|---|
| `conversion/ast-config.ts` | Insert `{ header: "Tribunal", fieldName: "tribunal", required: true, validators: [(value, rowNumber) => validateNoHtmlTags(value, "Tribunal", rowNumber)] }` between the `hearingTime` and `additionalInformation` entries |
| `schemas/ast-daily-hearing-list.json` | Add a `tribunal` property (`title: "Tribunal"`, `type: "string"`, the same no-HTML `pattern`) between `hearingTime` and `additionalInformation`. Do **not** add it to `required` |
| `models/types.ts` | Add `tribunal?: string;` to `AstDailyHearing`. It is optional to match the schema and legacy artefacts |
| `rendering/renderer.ts` | Map `tribunal: hearing.tribunal ?? ""` so legacy artefacts render an empty cell rather than `undefined` |
| `locales/en.ts` | `tableHeaders.tribunal: "Tribunal"`, placed between `hearingTime` and `additionalInformation` |
| `locales/cy.ts` | `tableHeaders.tribunal: "Tribiwnlys"`, same position |
| `pdf/pdf-template.njk` | Add `<th>{{ t.tableHeaders.tribunal }}</th>` and `<td>{{ hearing.tribunal }}</td>` after the hearing-time cells |
| `excel/excel-reformatter.ts` | No code change. `headers: t.tableHeaders` and `AST_EXCEL_CONFIG.fields` pick up the new field automatically |
| `email-summary/summary-builder.ts` | Add `{ label: "Tribunal", value: hearing.tribunal \|\| "" }` after the Hearing time entry |

**`apps/web/src/pages/(list-types)/ast-daily-hearing-list/`**

| File | Change |
|---|---|
| `ast-daily-hearing-list.njk` | Add `<th scope="col" class="govuk-table__header">{{ t.tableHeaders.tribunal }}</th>` and `<td class="govuk-table__cell">{{ hearing.tribunal }}</td>` between hearing time and additional information. The client-side case search reads table rows, so the new column becomes searchable automatically. Check this during E2E |
| `index.ts` | No change |

**Fixtures and E2E**

| File | Change |
|---|---|
| `e2e-tests/tests/admin/non-strategic-upload.spec.ts` | Add one AST journey (see Test Scenarios) with an `AST_UPLOADED_HEADER` that includes "Tribunal" |
| `apps/ui-baseline/fixtures/payloads/ast-daily-hearing-list.xlsx` | Today this has no Tribunal column, so CaTH conversion will reject it after the change. Add a Tribunal column (with a value in every row) between Hearing time and Additional Information. PIP still accepts it. Its AST schema (`pip-data-management` `schemas/non-strategic/ast_daily_hearing_list.json`) does not set `additionalProperties: false`, and `ExcelConversionService.buildRowMap` maps every column, so PIP stores an extra `tribunal` key and its page ignores it |
| `apps/ui-baseline/fixtures/publications.json` | On the `ast-daily-hearing-list` entry, add a note: `"payload adds a Tribunal column (#1692); PIP has no Tribunal column, so CaTH shows one extra column"`. That makes the one-column difference expected in the comparison report |

### Downloadable Excel template

The repo has no admin-facing downloadable AST template file (the non-strategic upload page does not link to one). The "Excel template" in the AC is the template owned by the service or tribunal team.

No earlier CaTH ticket has added or removed a column in an existing upload template, so there is no precedent to follow:
- #1184 changed date formats in generated Excel downloads only.
- #1382 renamed the ET lists.

The only mechanism is the converter config, which makes the change a hard cutover: from release, uploads using the old template are rejected with the "Missing: Tribunal" error. The request came from the AST uploaders, so they already have the new template and no transition period is needed.

### API endpoints / DB schema

None.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| New upload is missing the "Tribunal" column (old template) | Rejected on the non-strategic upload page with the existing converter error `Excel file must contain columns: Appellant, ..., Tribunal, Additional information. Missing: Tribunal`. No new error message is needed |
| Tribunal header has different case or spacing ("tribunal ", "TRIBUNAL") | Accepted. `findFieldForHeader` lower-cases and trims the header |
| Tribunal cell empty | With `required: true`: rejected with the existing required-field row error. With `required: false`: accepted, and an empty cell renders without shifting the other columns |
| Tribunal cell contains HTML (`<script>`) | Rejected by `validateNoHtmlTags` in the converter (row-numbered message). Also rejected by the schema `pattern` if the JSON arrives another way |
| Tribunal column in a different position | Accepted. The web and PDF still show it between Hearing time and Additional information. The reformatted Excel keeps the uploaded column order |
| Previously published artefact without `tribunal` | Still passes schema validation and renders with an empty Tribunal cell on web and PDF. No 400 |
| Nunjucks output | Values are auto-escaped, so there is no XSS risk from the new cell |

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | How it is verified |
|---|---|---|
| A new column titled "Tribunal" is created in the Excel template for the AST Daily Hearing List | `AST_EXCEL_CONFIG` requires a "Tribunal" header, the schema and type carry `tribunal`, and en/cy headers are added. The AST uploaders, who requested the change, own the template | `excel-reformatter.test.ts` round-trips an upload containing Tribunal. A converter test rejects a workbook without it. The E2E upload journey uses a workbook with Tribunal |
| The Tribunal column is positioned between the Hearing Time and Additional Information columns | Field, locale-key, web `<th>/<td>`, PDF `<th>/<td>` and reformatted-Excel order all place `tribunal` after `hearingTime` and before `additionalInformation` | The `njk.test.ts` `COLUMN` constant and header-order test, `excel-reformatter.test.ts` `FIELD_ORDER`/headings, and the E2E check of the table header order |
| (Implicit) the tribunal information is displayed in the hearing list (from "SO THAT") | The renderer passes `tribunal` through and the web and PDF templates render it | `renderer.test.ts`, `njk.test.ts` cell-placement test, E2E check of the rendered value |

## 5. Test Scenarios

Unit and template tests (Vitest, AAA, co-located):

- **TS1 Schema validation** (`validation/json-validator.test.ts`, task 2): add `tribunal` to `VALID_DATA`. Add `it("should return valid when tribunal is absent")` to prove legacy artefacts still validate, and `it("should return invalid when tribunal contains HTML tags")`. `tribunal` is not in `required`, so it gets no "missing" test. The existing six per-required-field tests stay.
- **TS2 Excel conversion and reformat** (`excel/excel-reformatter.test.ts`, task 3): add "Tribunal" to `FIELD_ORDER`, `UPLOADED_HEADER` and `HEARING_ROWS`. The existing English/Welsh heading tests now assert "Tribunal"/"Tribiwnlys" in 6th position. Add a conversion test that a workbook without the Tribunal column is rejected by `convertExcelForListTypeName` with `Missing: Tribunal`. Add a test that a Tribunal cell containing HTML is rejected with the row number. If `required: true`, add a test that an empty Tribunal cell is rejected.
- **TS3 Rendering** (`rendering/renderer.test.ts`, task 4): `tribunal` passes through unchanged, and a hearing without `tribunal` maps to `""`.
- **TS4 Web template** (`ast-daily-hearing-list.njk.test.ts`, task 5): add `tribunal` to `HearingOverrides`/`buildHearing`. Update `COLUMN` so `tribunal: 5` and `additionalInformation: 6`. Rename the header test to "all seven column headers in order". Assert the value sits in the Tribunal column, an empty tribunal does not collapse columns, and the Welsh header "Tribiwnlys" renders. The existing en/cy `tableHeaders` key-parity test covers the new key.
- **TS5 Controller** (`apps/web/.../index.test.ts`, task 5): include `tribunal` in the mock JSON and assert it reaches `res.render` in `hearings`. Add a case where a legacy blob without `tribunal` still renders (200, not 400). This exercises the real schema path if the test uses the real validator; otherwise it is covered by TS1.
- **TS6a Email summary** (`email-summary/summary-builder.test.ts`, task 7): the summary includes `Tribunal` after Hearing time, and a hearing without `tribunal` gives an empty value.
- **TS6 PDF** (`pdf/pdf-generator.test.ts`, task 6): `generateListPdf` is mocked, so add a small render assertion of `pdf-template.njk` (via `createTestEnvironment`) that the Tribunal `<th>` sits between Hearing time and Additional information, in both en and cy.

E2E (Playwright, one journey):

- **TS7 Admin uploads an AST list with Tribunal and the public views it** (`e2e-tests/tests/admin/non-strategic-upload.spec.ts`, task 8), as one journey in the PR E2E suite (not `@nightly`, so it runs on every PR):
  1. Admin selects AST Daily Hearing List and uploads a workbook **without** a Tribunal column. The error summary shows the missing-column message (error path not named in the AC).
  2. Admin re-uploads a workbook with Tribunal, then goes through summary and success, running an axe check.
  3. Open `/ast-daily-hearing-list?artefactId=...`. The table headers are in order with "Tribunal" between "Hearing time" and "Additional information", and the uploaded tribunal value appears in that column. Typing the tribunal value into the case search filters to that row.
  4. Switch to Welsh. The header shows "Tribiwnlys". Run an axe check.
  5. Download the reformatted Excel. Row 1 headings include Tribunal in position.

## 6. Resolved questions

| Question | Answer |
|---|---|
| Header text | "Tribunal", from `AST.mock.up.docx` (repo root, untracked): "'Tribunal' is added after 'Hearing time'" |
| Is a value mandatory? Free text or fixed values? | Follow the SSCS `tribunal` field: free text, required in every row, no HTML (decision 2) |
| Precedent for an Excel template change | None. This is the first ticket to change an existing upload template's columns (see Downloadable Excel template) |
| Tribunal in the PDF and email summary | Yes, both |
| Welsh header "Tribiwnlys" | Confirmed |
| Template rollout and hard cutover | **Reject old-template uploads (chosen).** From deploy, any AST upload without a Tribunal column fails with the existing "Missing: Tribunal" error. There is no transition period and no optional-header change to `list-types-common`. The AST uploaders requested the change, so they already have the new template |
| PIP parity | PIP does not have this change. `master` of pip-frontend and pip-data-management has no AST Tribunal field, and no PR or branch adds one. The ui-baseline fixture gets the column plus a note on the divergence (see Fixtures and E2E) |

## 7. CLARIFICATIONS NEEDED

None. Every question is resolved (see section 6).
