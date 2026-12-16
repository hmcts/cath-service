# Plan: #1676 Blob Explorer shows Publication Type "JSON" for non-strategic Excel uploads

> **Decisions.** Assumed at implementation, then recorded on the issue for sign-off: https://github.com/hmcts/cath-service/issues/1676#issuecomment-7728287158
> - **Option A.** The Publication Type row stays and its value is derived with no schema change: flat file is `Flat File`; `MANUAL_UPLOAD` provenance with a `source_artefact_id` ending `.xlsx` (any case) is `Excel`; everything else is `JSON`.
> - The `source_artefact_id` derivation is accepted (no `upload_format` column, Option A2 not done).
> - The label is plain `Excel`.
> - The row is not repurposed to show the artefact `type` field.
> - These are System Admin pages and are English only: no `cy.ts` and no Welsh tests.
>
> **Page names.** Since this plan was written, #1808 (VIBE-743) renamed the pages. `blob-explorer-json-file` is now `blob-view-publication`, `blob-explorer-flat-file` is now `blob-view-publication-download` and `blob-explorer-confirm-resubmission` is now `blob-view-subscription-resubmit-confirmation`. The changes were made on the renamed pages.

## 1. Technical Approach

### What the code does today

- The cause is confirmed. It is at `libs/publication/src/repository/queries.ts` line 305 (the ticket says ~277; the file has grown), inside `getArtefactMetadata`:
  ```ts
  publicationType: artefact.isFlatFile ? "Flat File" : "JSON",
  ```
- `apps/web/src/pages/(admin)/non-strategic-upload-summary/index.ts` hardcodes `isFlatFile = false`, converts the `.xlsx` to JSON, and stores the converted JSON as the blob. So every Excel upload reads as `JSON`.
- `publicationType` is used in three places, all System Admin pages:
  - `apps/web/src/pages/(system-admin)/blob-explorer-json-file/index.njk` (summary list row)
  - `apps/web/src/pages/(system-admin)/blob-explorer-flat-file/index.njk` (summary list row)
  - `apps/web/src/pages/(system-admin)/blob-explorer-confirm-resubmission/index.njk` (table row)
  - Each page has `metadataPublicationType: "Publication Type"` in its `en.ts`.
  - Fixtures: `blob-explorer-json-file/index.njk.test.ts`, `blob-explorer-flat-file/index.njk.test.ts` and `blob-explorer-confirm-resubmission/index.njk.test.ts` use `"LIST"`; `blob-explorer-confirm-resubmission/index.test.ts` uses `"JSON"`; `libs/publication/src/repository/queries.test.ts` asserts `"Flat File"`.
  - No controller branches on `publicationType`. Routing to the JSON or flat-file page uses `isFlatFile` (`blob-explorer-publications/index.ts`) and `getArtefactType` (`blob-explorer-confirm-resubmission/index.ts`), so changing the displayed value does not affect navigation.
  - No E2E test asserts on the value. `e2e-tests/tests/system-admin/blob-explorer.spec.ts` only checks that the summary list is visible.

### Welsh does not apply

All three pages are under `apps/web/src/pages/(system-admin)/`. Since #1946 (commit 5043bd887), Admin and System Admin pages are English only. None of these pages has a `cy.ts`, and `apps/web/src/admin-english-only.test.ts` fails the build if one is added. So the AC wording "English and Welsh labels are correct" only applies to English here. This plan has no Welsh tasks. It adds no `cy.ts`, no Welsh tests and no en/cy parity checks.

### Can the upload format be worked out without a schema change?

- **`list_types.is_non_strategic` alone is wrong.** Non-strategic list types also take JSON through the API:
  - `CST_WEEKLY_HEARING_LIST` has `provenance: ["CFT_IDAM"]` in `libs/list-types/common/src/list-type-data.ts`.
  - `libs/api/src/blob-ingestion/validation.ts` accepts any list type name and never checks `isNonStrategic`.
  - `e2e-tests/tests/api/subscription-notifications.spec.ts` already publishes `CST_WEEKLY_HEARING_LIST` as JSON over the API.
  - If the label came from `is_non_strategic`, those API JSON publications would be labelled "Excel".
- **`provenance` alone is not enough.** Strategic JSON manual uploads (`/manual-upload`) and non-strategic Excel uploads (`/non-strategic-upload`) both store `MANUAL_UPLOAD`.
- **`source_artefact_id` keeps the original file name for manual uploads.**
  - The non-strategic summary calls `updateSourceArtefactId(artefactId, uploadData.fileName)` with the comment "Track the original uploaded Excel file name".
  - `/non-strategic-upload` only accepts `.xlsx` (`validateNonStrategicUploadForm` uses `/\.xlsx$/i`, and the input has `accept=".xlsx"`).
  - `/manual-upload` only offers strategic list types (`findStrategicListTypes`) and accepts `csv|doc|docx|htm|html|json|pdf`, never `.xlsx`.
  - So for a `MANUAL_UPLOAD` artefact that is not a flat file, a `source_artefact_id` ending in `.xlsx` means it came from the non-strategic Excel upload.
  - A superseding upload calls `updateSourceArtefactId` again, so the value always reflects the latest upload. Existing artefacts already carry the file name, so no backfill is needed.
- **Known limitation.** The API accepts `x-provenance: MANUAL_UPLOAD` and a free-text `x-source-artefact-id`. An API caller who sends both `MANUAL_UPLOAD` and a source ID ending `.xlsx` would see "Excel". That is a made-up case. No real upstream system does it, and the only effect is one label on an internal page.

### Options

| | A. Keep the row with correct values (recommended) | A2. Keep the row and store the format in a new column | B. Remove the row |
|---|---|---|---|
| Values | `JSON`, `Excel`, `Flat File` | `JSON`, `Excel`, `Flat File` | n/a |
| Source of truth | `is_flat_file`, `provenance` and the `source_artefact_id` extension | New `artefact.upload_format` column | n/a |
| Schema change | None | New nullable column, migration, backfill from `source_artefact_id` | None |
| Files touched | `queries.ts`, `queries.test.ts`, two E2E specs, template-test fixtures | All of A, plus `base.prisma`, a migration, `Artefact` model, `createArtefact` (create and update paths), three writers (manual summary, non-strategic summary, API service), the test-support artefact route, ui-baseline records | Three `.njk`, three `en.ts`, `ArtefactMetadata` and the query, four page test files, `queries.test.ts` |
| Cost | About half a day | 1.5 to 2 days | About half a day |
| Risk | Low. Depends on the file-name convention, plus the spoof case above | Low at runtime. Higher change risk: the update path must also set the column, or a superseded artefact keeps the old format | Very low technically. Product risk: admins lose the only place that shows a publication came from Excel |

**Recommendation: Option A.**
- The bug is a wrong value, not a row nobody wants. "Excel" is the only thing this row says that the page heading does not already say (the JSON page heading says JSON and the flat-file page heading says Flat file).
- For support staff, Excel is the useful signal. It explains why a "JSON file" publication has a reformatted Excel download and where to look when the conversion looks wrong.
- Option A fixes this with one function and no migration. It uses data every existing artefact already has.
- Option A2 only gets more robust against an API caller pretending to be a manual upload. That does not justify a schema change and changes to four writers.
- If the team decides the row adds nothing, Option B costs about the same as A and is equally safe.

### Key considerations

- The derivation belongs in `libs/publication` next to `getArtefactMetadata`, not in a controller. Pages still just render `metadata.publicationType`.
- The label strings stay where they are today: English constants in the publication repository, the same way as `PROVENANCE_LABELS`. These pages are English only, so no locale switch is needed.
- The `.xlsx` check must ignore case. `validateNonStrategicUploadForm` uses `/i`, so `LIST.XLSX` is accepted on upload.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

### Files to change (Option A)

```
libs/publication/src/repository/
├── queries.ts          # select sourceArtefactId; derive publicationType
└── queries.test.ts     # JSON / Excel / Flat File / edge-case unit tests

apps/web/src/pages/(system-admin)/
├── blob-explorer-json-file/index.njk.test.ts            # realistic fixture value + row assertion
├── blob-explorer-flat-file/index.njk.test.ts            # realistic fixture value
└── blob-explorer-confirm-resubmission/index.njk.test.ts # realistic fixture value

e2e-tests/tests/
├── admin/non-strategic-upload.spec.ts        # extend main journey: Blob Explorer shows "Excel"
└── system-admin/blob-explorer.spec.ts        # extend journey: API JSON shows "JSON"
```

No template, `en.ts` or controller changes. No `cy.ts` files.

### `libs/publication/src/repository/queries.ts`

- Add a module-level constant at the top of the file, after the existing `SJP_LIST_TYPE_NAMES`, to follow the module-ordering rule:
  ```ts
  const PUBLICATION_TYPE_LABELS = { json: "JSON", excel: "Excel", flatFile: "Flat File" } as const;
  ```
- In `getArtefactMetadata`, add `sourceArtefactId: true` to the `select`.
- Replace the ternary with `publicationType: describePublicationType(artefact)`.
- Add a non-exported `describePublicationType` below the exported functions that use it:
  ```ts
  function describePublicationType(artefact: { isFlatFile: boolean; provenance: string; sourceArtefactId: string | null }): string {
    if (artefact.isFlatFile) return PUBLICATION_TYPE_LABELS.flatFile;
    if (artefact.provenance === Provenance.MANUAL_UPLOAD && /\.xlsx$/i.test(artefact.sourceArtefactId ?? "")) {
      return PUBLICATION_TYPE_LABELS.excel;
    }
    return PUBLICATION_TYPE_LABELS.json;
  }
  ```
  Compare against the `Provenance` enum, not a literal string. Add `Provenance` to the existing `../provenance.js` import, which already brings in `PROVENANCE_LABELS`. This creates no new dependency.
- `ArtefactMetadata.publicationType` stays typed as `string`. The interface does not change, so callers do not change.

### API / DB schema changes

- **Option A: none.** No Prisma change and no migration.
- **Option A2 only (not planned).** Add `uploadFormat String? @map("upload_format") @db.VarChar(20)` to `Artefact` in `libs/postgres-prisma/prisma/schema/base.prisma`.
  - Add a migration under `apps/postgres/prisma/migrations/<timestamp>_add_artefact_upload_format/`. It backfills `'EXCEL'` where `provenance = 'MANUAL_UPLOAD' AND is_flat_file = false AND source_artefact_id ILIKE '%.xlsx'`, `'FLAT_FILE'` where `is_flat_file`, and `'JSON'` otherwise.
  - Set the column in both branches of `createArtefact`.

## 3. Error Handling & Edge Cases

| Case | Stored data | Shown |
|---|---|---|
| Non-strategic Excel upload (the bug) | `MANUAL_UPLOAD`, not flat, `source_artefact_id = "cstWeeklyHearingList.xlsx"` | Excel |
| Upper-case extension (`LIST.XLSX`) | as above | Excel (case-insensitive match) |
| Existing Excel artefacts uploaded before the fix | the file name is already stored | Excel, no backfill needed |
| Excel upload that supersedes an earlier one | `updateSourceArtefactId` rewrites the file name | Excel |
| Strategic JSON via `/manual-upload` | `MANUAL_UPLOAD`, `source_artefact_id = "x.json"` | JSON |
| Flat file via `/manual-upload` or the API | `is_flat_file = true` | Flat File (checked first, whatever the extension) |
| JSON via the API for a non-strategic list type (e.g. CST with `CFT_IDAM`) | provenance not `MANUAL_UPLOAD` | JSON. This is why `is_non_strategic` is not used |
| API JSON with no `x-source-artefact-id` | `source_artefact_id = null` | JSON |
| API call with `x-provenance: MANUAL_UPLOAD` and a source ID ending `.xlsx` | spoofed | Excel. Accepted limitation (see section 1) |
| Excel upload for a list type with no converter | the summary page stores no blob and no `source_artefact_id` (existing behaviour, out of scope) | JSON |
| Artefact not found | `getArtefactMetadata` returns `null` | Unchanged: the existing error and redirect paths on each page |

## 4. Acceptance Criteria Mapping

| AC | How it is met | How it is checked |
|---|---|---|
| Decision recorded on whether Publication Type is shown | The recommendation is in this plan. The team's decision is recorded in `docs/tickets/1676/` and on the issue before implementation starts (task 1) | The decision comment on the issue |
| If shown: Excel uploads no longer show `JSON`, and the English and Welsh labels are correct | `describePublicationType` returns `Excel` for non-strategic Excel uploads. The English label "Publication Type" is unchanged. Welsh does not apply: these pages are English only under #1946, and `admin-english-only.test.ts` blocks Welsh content | Unit tests in `queries.test.ts`; the E2E non-strategic journey checks for `Excel`; the E2E blob explorer journey checks for `JSON` |
| If removed: the row is gone, and the locale keys and tests are updated | Option B only (see the alternative tasks in `tasks.md`). Only `en.ts` keys are removed. There are no `cy.ts` files to update | Template tests assert the row is absent; E2E asserts the row is absent |

## 5. Test Scenarios

There is one scenario per user journey. Validations and edge cases are covered as unit tests inside each journey, not as separate E2E tests. Admin pages are English only, so there are no Welsh scenarios.

1. **A system admin uploads a non-strategic Excel file and checks it in Blob Explorer** (E2E, extends `complete non-strategic upload journey…` in `e2e-tests/tests/admin/non-strategic-upload.spec.ts`).
   - After the success page, get the `artefactId` with `getLatestArtefactByLocationAndListType`.
   - Go to `/blob-explorer-json-file?artefactId=…`.
   - Assert that the Metadata row "Publication Type" shows `Excel`.
   - Run an axe check on the page.
2. **A system admin looks at a JSON publication that came in through the API** (E2E, extends `System admin can browse blob explorer locations and publications` in `e2e-tests/tests/system-admin/blob-explorer.spec.ts`).
   - At step 7, assert that "Publication Type" shows `JSON`. This proves that JSON from the API is not mislabelled.
3. **Working out the publication type from stored data** (unit, `libs/publication/src/repository/queries.test.ts`, `getArtefactMetadata`). This covers the edge cases the AC does not name:
   - Flat file, including a flat file whose `sourceArtefactId` ends `.xlsx`: `Flat File`
   - `MANUAL_UPLOAD` with `.xlsx`: `Excel`
   - `MANUAL_UPLOAD` with `.XLSX`: `Excel`
   - `MANUAL_UPLOAD` with `.json`: `JSON`
   - `MANUAL_UPLOAD` with null `sourceArtefactId`: `JSON`
   - Non-manual provenance (e.g. `CFT_IDAM`) with `.xlsx`: `JSON`
   - The Prisma `select` includes `sourceArtefactId`
4. **The metadata pages render the value they are given** (template, the three `index.njk.test.ts` files).
   - Replace the unrealistic `"LIST"` fixture with real values (`"Excel"` on the JSON page, `"Flat File"` on the flat-file page, `"JSON"` on the confirm page).
   - Assert that the Publication Type row key and value render, found by row structure rather than raw HTML.

## 6. Open Questions

### CLARIFICATIONS NEEDED

> Resolved as recommended (Option A, `source_artefact_id` derivation, label `Excel`, `type` not shown) and recorded on the issue: https://github.com/hmcts/cath-service/issues/1676#issuecomment-7728287158. The API `MANUAL_UPLOAD` gap in item 2 is recorded there as a known limitation. Reopen if the issue thread disagrees.

1. **Decision: keep the row with correct values (Option A, recommended) or remove it (Option B)?**
   - This needs product or system-admin sign-off before implementation.
   - If B is chosen, does the row also go from the flat-file and confirm-resubmission pages? The recommendation for B is yes, all three pages, for consistency.
2. **Is deriving the format from the `source_artefact_id` file name acceptable, or does the team want a stored `upload_format` column (Option A2)?**
   - The derivation is wrong only for an API caller who sends `x-provenance: MANUAL_UPLOAD` with a `.xlsx` source ID.
3. **Label wording.** Is `Excel` enough, or should it be `Excel (converted to JSON)`, so it is clear why it appears on the "JSON file" page?
4. **Was "Publication Type" meant to be the artefact `type` (`LIST` etc.)?**
   - The existing template-test fixtures use `publicationType: "LIST"`, and the artefact has a `type` column set from `x-type`. This suggests the original (OG CaTH) field may have been the artefact type, not the file format.
   - If so, a third option is to show `artefact.type`. That would be a different fix and would need its own decision.
