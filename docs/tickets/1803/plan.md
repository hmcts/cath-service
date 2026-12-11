# Technical Plan: #1803 Reference data CSV: show new and overwritten courts, and fix upload defects

Spike: #1078, `docs/tickets/1078/report.md` §4.3 and §7.1 ticket 4 (only on PR #1530, read via `gh pr diff 1530`).

## 1. Technical Approach

### 1.1 Strategy

Small, contained change to two existing System Admin pages and one lib. No new page, no schema change, no API route.

1. A new lib function classifies every distinct `LOCATION_ID` in the file as new or existing with one `location.findMany`, and returns the totals plus each existing court's current name.
2. The summary controller passes the classification to the template. The template adds a "What will happen" column with a `govukTag`, and the two totals above the table.
3. `validateLocationData()` gains one batched database check on `(provenance, provenanceLocationId)` pairs, so a pair owned by another court becomes a row-numbered error instead of a P2002 500 in `upsertLocations()`.
4. The defects are one-line fixes: delete the PII logging, and wrap `missing` in the existing `escapeHtml()`.

### 1.2 Verified current behaviour (origin/master, no diff against this branch for these files)

| Ticket reference | Actual location | Status |
|---|---|---|
| `index.ts:71` logs the whole parsed file | `apps/web/src/pages/(system-admin)/reference-data-upload-summary/index.ts:71` `console.log("Parsed data:", JSON.stringify(parseResult.data, null, 2))` | Matches |
| `index.ts:125` 500 on provenance clash | Same file `:125` `await upsertLocations(parseResult.data)`, no try/catch. The P2002 comes from `@@unique([provenance, provenanceLocationId])` (`libs/postgres-prisma/prisma/schema/location.prisma:95`) hit inside `writeLocation()` (`libs/location/src/repository/location-write.ts:24-33`) | Matches |
| `validation.ts:245` unescaped sub-jurisdiction | `libs/system-admin-pages/src/reference-data-upload/validation/validation.ts:245` | Matches |
| `validation.ts:276` unescaped region | Same file `:276` | Matches |

The template renders `error.html | safe` (`reference-data-upload-summary/index.njk:23-24`), which is why the unescaped name is rendered as markup.

**Additional PII log found, not named in the ticket:** `libs/system-admin-pages/src/reference-data-upload/parsers/csv-parser.ts:32` logs `"First 200 chars of CSV:"`. The header line is about 150 characters, so this logs the first row's email and phone number. `parseCsv()` runs on every summary GET and POST, so the AC "the summary page's logs contain no court email addresses or phone numbers" fails unless this line is removed too. Line `:61` of the summary (`"Parse errors:"`) logs Papa Parse messages and `Row N: LOCATION_ID ...` strings only, so it is safe to keep.

### 1.3 Data flow, and "nothing written before confirm"

- `POST /reference-data-upload` stores only `{ fileBuffer, fileName, mimeType }` in `req.session.uploadData` (`reference-data-upload/index.ts:76-80`).
- `GET /reference-data-upload-summary` re-parses the buffer, enriches it (read-only `findMany`s in `enrichment-service.ts`) and renders. No validation, no writes.
- `POST /reference-data-upload-summary` re-parses, validates, then calls `upsertLocations()` (the only write, one `$transaction`).

So "nothing written before confirm" already holds. The new classification and provenance check are reads only (`findMany`), and must stay that way. The plan adds a controller test asserting `upsertLocations` is not called on GET.

### 1.4 Key decisions

- **Classify distinct IDs, not rows.** A court with several provenance references is several CSV rows with the same `LOCATION_ID`; `mergeByLocationId()` (`upload-repository.ts:16-29`) merges them before writing. Totals count distinct IDs; every row of the same ID shows the same tag.
- **Totals cover the whole file, not the current page.** The summary paginates at 10 rows (`index.ts:18`). The counts are computed from all parsed rows; the tags are attached to the page's rows.
- **Keep the existing 11-column preview table and pagination**, and add the outcome column after "Location ID" and "Location Name". The wireframe's 3-column table is read as illustrative (see Clarifications).
- **Keep the page heading "Reference data upload summary"** rather than the wireframe's "Check your reference data", to avoid breaking existing E2E assertions for no stated reason (see Clarifications).
- **Tag text in sentence case** ("New court", "Overwrites Royal Courts of Justice"). govuk-frontend 6.2.0 no longer uppercases tags, so the wireframe's capitals are not what GOV.UK renders. Tag colours: `govuk-tag--green` for new, `govuk-tag--yellow` for overwrite; the meaning is carried by the text.
- **Provenance check is a single query**, `locationReference.findMany({ where: { OR: pairs }, select: { provenance, provenanceLocationId, locationId } })`, run only when there are well-formed pairs.
- **English-only stays.** The summary hard-codes `locale = "en"` (`index.ts:45`, `:111`) and `cy.ts` is all "Welsh placeholder". New keys go into both `en.ts` and `cy.ts` for parity, with the existing placeholder in `cy.ts`. The upload page does honour `?lng=cy`, so its new guidance key also goes into both files with a placeholder.
- **Business logic in the lib.** Classification lives in `libs/system-admin-pages`; the controller only passes values through.

## 2. Implementation Details

TEMPLATE SOURCE: n/a (modifies existing cath-service pages; no migration)

### 2.1 Files to create

**`libs/system-admin-pages/src/reference-data-upload/services/upload-outcome-service.ts`**

```typescript
export async function classifyUploadRows(data: ParsedLocationData[]): Promise<UploadOutcome>
// - ids = distinct row.locationId values
// - one prisma.location.findMany({ where: { locationId: { in: ids } }, select: { locationId: true, name: true } })
// - returns { newCount, overwriteCount, existingNames: Record<number, string> }

export interface UploadOutcome {
  newCount: number;
  overwriteCount: number;
  existingNames: Record<number, string>;
}
```

Skip the query when `ids` is empty.

**`libs/system-admin-pages/src/reference-data-upload/services/upload-outcome-service.test.ts`**: unit tests (section 5).

### 2.2 Files to change

**`libs/system-admin-pages/src/index.ts`**: `export * from "./reference-data-upload/services/upload-outcome-service.js";` (and `UploadOutcome` type is covered by the `export *`).

**`libs/system-admin-pages/src/reference-data-upload/validation/validation.ts`**
- Import `escapeHtml` from `../../services/formatting.js`.
- `:245` and `:276`: use `escapeHtml(missing)` in the `html` string only. `text` stays raw because the template autoescapes `{{ error.text }}`.
- New block after the in-file duplicate check (before the name checks): collect `{ provenance, provenanceLocationId, rowNumber, locationId }` for refs with both values present, dedupe by key, run one `prisma.locationReference.findMany` with `OR`, and for each DB hit whose `locationId` differs from the row's `locationId` push:
  `Row ${rowNumber}: PROVENANCE, PROVENANCE_LOCATION_ID "${provenance}, ${provenanceLocationId}" is already used by location ID ${dbLocationId}` with `href: "#file"`.
  Text only, no `html`, so no escaping concern.
- Report a DB clash against the first row that uses the pair only, so a pair repeated in the file produces one DB error (see 3.2).

**`libs/system-admin-pages/src/reference-data-upload/validation/validation.test.ts`**: add `locationReference: { findMany: vi.fn() }` to the prisma mock (default `[]` in `beforeEach`), plus new tests.

**`libs/system-admin-pages/src/reference-data-upload/parsers/csv-parser.ts`**: delete the `:32` "First 200 chars of CSV" log. Update `csv-parser.test.ts` if it asserts on that log.

**`apps/web/src/pages/(system-admin)/reference-data-upload-summary/index.ts`**
- Delete `:71`.
- `buildPreviewData(data, page)`: call `classifyUploadRows(data)` alongside `enrichLocationData(data)`; map the page's rows to add `existingName: outcome.existingNames[row.locationId]` (undefined means new); return `newCount` and `overwriteCount` too. Used by both GET and the POST error re-render, so totals and tags stay visible when validation fails.

**`apps/web/src/pages/(system-admin)/reference-data-upload-summary/index.njk`**
- Import `govukTag`.
- Above the file summary list:
  ```njk
  {% if newCount > 0 %}<p class="govuk-body govuk-!-font-weight-bold" id="new-count">{{ (newCourtSingular if newCount == 1 else newCourtsPlural) | replace("{count}", newCount) }}</p>{% endif %}
  {% if overwriteCount > 0 %}<p class="govuk-body govuk-!-font-weight-bold" id="overwrite-count">{{ (overwriteCourtSingular if overwriteCount == 1 else overwriteCourtsPlural) | replace("{count}", overwriteCount) }}</p>{% endif %}
  ```
- Add `<th scope="col">{{ outcomeHeader }}</th>` after "Location Name", and the matching cell:
  `govukTag({ text: overwritesTagPrefix + " " + row.existingName, classes: "govuk-tag--yellow" })` when `row.existingName`, else `govukTag({ text: newCourtTag, classes: "govuk-tag--green" })`.
- Keep the existing `<caption>` (`:60`) and the focusable labelled scroll region (`:58`).

**`apps/web/src/pages/(system-admin)/reference-data-upload-summary/en.ts`** and **`cy.ts`** (placeholder in cy):
```typescript
outcomeHeader: "What will happen",
newCourtTag: "New court",
overwritesTagPrefix: "Overwrites",
newCourtSingular: "1 new court",
newCourtsPlural: "{count} new courts",
overwriteCourtSingular: "1 existing court will be overwritten",
overwriteCourtsPlural: "{count} existing courts will be overwritten"
```

`apps/web/src/pages/(system-admin)/reference-data-upload/index.njk` and `en.ts` / `cy.ts`: add a paragraph after the download link:
`uploadGuidanceText: "Only upload the rows for courts you are adding or changing. Uploading an old full download will undo changes other admins have made since you downloaded it."`
Rendered as `<p class="govuk-body" id="upload-guidance">` below the download link.

**Tests to change**: `reference-data-upload-summary/index.test.ts`, `reference-data-upload-summary/index.njk.test.ts`, `reference-data-upload/index.njk.test.ts`, `e2e-tests/tests/system-admin/reference-data-upload.spec.ts` (section 5).

### 2.3 API endpoints

None.

### 2.4 Database schema changes

None. Uses the existing `location.location_id` primary key and the existing `location_reference (provenance, provenance_location_id)` unique index for both lookups.

## 3. Error Handling & Edge Cases

### 3.1 Classification

| Case | Behaviour |
|---|---|
| Several rows share a `LOCATION_ID` (multiple references) | Counted once. All rows of that ID show the same tag |
| Rows of one existing ID carry different names | Tag shows the DB name; "Name in file" column shows each row's name. Writing uses the first row's name (existing `mergeByLocationId` behaviour, unchanged) |
| Overwrite with a changed name | Shown: file name in "Location Name", DB name in the tag. This is the exact case the ticket exists for (ID 16 reused) |
| Overwrite with an identical name | Still "Overwrites <name>"; no special "unchanged" state (YAGNI) |
| Only new courts | Overwrite paragraph not rendered |
| Only overwrites | New paragraph not rendered |
| Count is exactly 1 | Singular key used |
| Empty file / header only | `parseCsv` returns `success: true, data: []`; classification skips the query and returns zero counts; neither paragraph renders. Existing behaviour on confirm is unchanged (`upsertLocations([])` is a no-op). See Clarifications |
| Parse failure | Unchanged: redirect to upload with errors; classification never runs |
| Pagination | Counts reflect the whole file; overwrite rows are listed first so they appear on page 1; tags reflect the current page's rows |
| Court deleted between GET and POST | The classification is advisory and re-computed on the POST error re-render. A confirm that succeeds writes whatever is in the file (unchanged) |

### 3.2 Provenance check

| Case | Behaviour |
|---|---|
| Pair in DB belongs to the same `LOCATION_ID` as the row | Allowed (re-uploading a court's own reference) |
| Pair in DB belongs to a different court | `Row N: ... is already used by location ID M` |
| Pair duplicated within the file | Existing in-file duplicate error (`validation.ts:136`) unchanged |
| Pair duplicated within the file and owned by a different court in the DB | Both errors: the existing in-file error, and one DB error against the first row using the pair |
| Pair owned in DB by court X, and the file also re-uploads X without that pair | Rejected. Whether the write would succeed depends on row order inside the transaction, so rejecting is the only deterministic answer. The admin uploads X's change first, then the new court (see Clarifications) |
| Ref missing provenance or provenance location ID | Not looked up; the existing "required" errors already fire |
| No well-formed refs | Query skipped |
| Another admin creates the same pair between validate and confirm | Still a P2002 500 in `upsertLocations`. Out of scope; noted only |

### 3.3 Escaping and logging

- Names such as `<script>alert(1)</script>` or `<b>North</b>` in `REGION_NAME` / `SUB_JURISDICTION_NAME` render as literal text in the `html` error; the trailing `<a>` link still renders as a link.
- `&` in a legitimate name (for example "Tyne & Wear") becomes `&amp;` in the html string and shows as "&" on screen.
- After the change, no `console.*` call on the summary GET/POST path logs row content: summary `:61` logs only parser messages; csv-parser `:54-55`, `:60` log header names only.

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | Verified by |
|---|---|---|
| Two new IDs and one existing ID show "2 new courts" and "1 existing court will be overwritten", and the existing row names its current name | `classifyUploadRows` + template paragraphs + `Overwrites <db name>` tag | Service unit test; template test; E2E journey |
| Only-adds shows no overwrite count; only-overwrites shows no new count | `{% if count > 0 %}` guards | Template tests (both ways) |
| Nothing written until confirm | Only POST calls `upsertLocations`; new code is `findMany` only | Controller test: GET never calls `upsertLocations`; E2E checks the overwritten court's name is unchanged in the DB (via test-support API) before Confirm |
| Upload page tells admins to upload only changed rows | `uploadGuidanceText` paragraph on `reference-data-upload` | Template test on `#upload-guidance`; E2E checks the text on the upload page |
| Provenance held by another court gives a row-numbered error, not a 500 | New batched check in `validateLocationData` | Validation unit tests; E2E nightly error test |
| Region or sub-jurisdiction name with markup shown as text | `escapeHtml(missing)` in `html` | Validation unit tests assert `&lt;` and no raw `<script>`; summary template test renders an escaped `html` error and asserts no injected element |
| Summary logs contain no emails or phone numbers | Remove summary `:71` and csv-parser `:32` | Controller test spies on `console.log` and asserts no call contains the row's email/phone; parser test likewise |
| Summary table has a caption and passes axe | Existing caption kept; outcome column uses `scope="col"` | Template test asserts caption; E2E axe on summary with the mixed file, with the `scrollable-region-focusable` exclusion removed if it now passes |

## 5. Test Scenarios

### Unit: `upload-outcome-service.test.ts`
1. Two new IDs and one existing ID: `newCount` 2, `overwriteCount` 1, `existingNames` maps the existing ID to its DB name; `findMany` called once with `{ locationId: { in: [...] } }` and `select: { locationId: true, name: true }`.
2. Repeated `LOCATION_ID` rows counted once (new and existing variants).
3. All new: `overwriteCount` 0. All existing: `newCount` 0.
4. Empty data: zero counts and no query.

### Unit: `validation.test.ts`
5. Pair owned by a different court in the DB: row-numbered error naming the pair and the owning location ID.
6. Pair owned by the same `LOCATION_ID`: no error.
7. Pair in DB, and duplicated in the file: in-file error plus exactly one DB error.
8. Refs with missing provenance or ID are not queried; no refs means `locationReference.findMany` is not called.
9. `findMany` is called once for many rows (batched).
10. Region name `<script>alert(1)</script>`: `html` contains `&lt;script&gt;`, not `<script>`; link still present. Same for sub-jurisdiction.
11. Name with `&` is escaped to `&amp;` in `html`.

### Unit: `csv-parser.test.ts`
12. Parsing a file with an email and phone does not pass either value to `console.log`.

### Controller: `reference-data-upload-summary/index.test.ts`
13. GET passes `newCount`, `overwriteCount` and per-row `existingName` to the render; `upsertLocations` not called.
14. GET does not log any parsed row content (spy on `console.log`, assert no argument contains the fixture email or phone).
15. POST with validation errors still passes counts and tags to the re-render.
16. Existing tests updated to mock `classifyUploadRows`.

### Template: `reference-data-upload-summary/index.njk.test.ts`
17. New row renders a "New court" tag; overwrite row renders "Overwrites <current name>" tag, and the "Location Name" cell shows the file's name.
18. Totals: plural for 2 new and 3 overwrites; singular for 1 and 1.
19. New-only renders no overwrite paragraph; overwrite-only renders no new paragraph; zero/zero renders neither.
20. Outcome column header is present with `scope="col"`; caption still present.
21. An error with escaped `html` (`&lt;b&gt;North&lt;/b&gt;`) renders no `<b>` element inside the error summary.
22. Welsh: `cy` keys have parity with `en` (`Object.keys` sorted equality).

### Template: `reference-data-upload/index.njk.test.ts`
23. **Upload guidance:** the upload page shows the guidance paragraph (template test, and an E2E assertion in the main journey).

### E2E: extend `should complete full upload flow from upload to confirmation` (no new test)
24. Before upload, create a test-owned court with `createUniqueTestLocation()`. Build a 3-row CSV with `buildLocationCsv(3, [{}, {}, { LOCATION_ID: String(court.locationId), LOCATION_NAME: prefixName("Renamed ...") }])`. On the summary assert "2 new courts", "1 existing court will be overwritten", and a row with `Overwrites <court.name>`; run axe on the summary; confirm the court's name is still unchanged via the test-support API before clicking Confirm; then confirm and reach the success page.

### E2E nightly: extend `should display validation errors on summary page @nightly`
25. Not a new test: add a second upload in the same test with a row whose provenance pair belongs to a test-owned court created with `createUniqueTestLocation({ locationReferences: [...] })`; after Confirm assert the error summary contains "Row 1" and "already used by location ID", and the page did not 500.

## 6. Clarifications (resolved)

All resolved by the user on 2026-12-11:

1. **Heading and table shape.** Accepted: keep the heading "Reference data upload summary" and the existing 11-column table, adding the "What will happen" column.
2. **Pagination.** Yes: keep pagination, but list overwrite rows first (stable order otherwise) so they appear on page 1. Totals still cover the whole file. Ordering is preview-only; the write order is unchanged.
3. **Tag case.** Accepted: sentence case ("New court", "Overwrites <name>").
4. **Provenance pair moved between courts in one file.** Accepted: rejected; admins upload X's change first, then Y.
5. **Empty or header-only file.** Accepted: behaviour unchanged.
6. **Upload page guidance.** Wording and placement left to the implementer. Added as a `govuk-body` paragraph (`#upload-guidance`) below the download link, key `uploadGuidanceText` in `en.ts` and `cy.ts` (Welsh placeholder).
