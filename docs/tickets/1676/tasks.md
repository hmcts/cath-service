# Tasks: #1676 Blob Explorer Publication Type for non-strategic Excel uploads

These tasks are for the recommended Option A (keep the row and derive JSON, Excel or Flat File with no schema change). The changes for the alternatives are listed at the end.

## Implementation Tasks

- [x] 1. Record the decision (show the row with correct values, or remove it), the label wording, and whether the `source_artefact_id` derivation is accepted. Record it on issue #1676 and in `docs/tickets/1676/`. Do not start task 2 until this is agreed. (Recorded in `plan.md` and on the issue: https://github.com/hmcts/cath-service/issues/1676#issuecomment-7728287158)
- [x] 2. In `libs/publication/src/repository/queries.ts`:
  - Add the `PUBLICATION_TYPE_LABELS` constant at the top of the module.
  - Add `sourceArtefactId: true` to the `getArtefactMetadata` select.
  - Add `Provenance` to the existing `../provenance.js` import.
  - Add a non-exported `describePublicationType`: flat file first, then `MANUAL_UPLOAD` with a case-insensitive `.xlsx` match, otherwise JSON.
  - Use it for `publicationType`.
- [x] 3. In `libs/publication/src/repository/queries.test.ts` (test scenario 3), add `getArtefactMetadata` cases using the AAA pattern:
  - flat file, including a flat file with an `.xlsx` source: `Flat File`
  - `MANUAL_UPLOAD` with `.xlsx`: `Excel`
  - `MANUAL_UPLOAD` with `.XLSX`: `Excel`
  - `MANUAL_UPLOAD` with `.json`: `JSON`
  - `MANUAL_UPLOAD` with null `sourceArtefactId`: `JSON`
  - `CFT_IDAM` with `.xlsx`: `JSON`
  - the select includes `sourceArtefactId`

  Add `sourceArtefactId` to the existing mock artefacts.
- [x] 4. Template tests (test scenario 4). In the three `index.njk.test.ts` files, replace the `publicationType: "LIST"` fixture with real values:
  - `blob-explorer-json-file`: `"Excel"`
  - `blob-explorer-flat-file`: `"Flat File"`
  - `blob-explorer-confirm-resubmission`: `"JSON"`

  Assert the Publication Type row key and value by structure. Add no Welsh cases.
- [x] 5. E2E (test scenario 1). In `e2e-tests/tests/admin/non-strategic-upload.spec.ts`, extend the main CST journey:
  - After the success page, get the artefact.
  - Open `/blob-explorer-json-file?artefactId=…`.
  - Assert that "Publication Type" shows `Excel`.
  - Run an axe check.
- [x] 6. E2E (test scenario 2). In `e2e-tests/tests/system-admin/blob-explorer.spec.ts`, at step 7 assert that "Publication Type" shows `JSON` for the API-uploaded publication.
- [x] 7. Run `yarn lint:fix`, `yarn test` (including `apps/web/src/admin-english-only.test.ts`) and the two E2E specs. Then check by hand using the ticket's reproduction steps with `cstWeeklyHearingList.xlsx`.

## Changes under the alternatives

Not applicable: Option A was implemented, so none of the Option B or Option A2 changes below were made.

**Option B (remove the row):** tasks 2 to 6 are replaced by these. Task 1 and task 7 stay.
- Remove the Publication Type row from `blob-explorer-json-file/index.njk`, `blob-explorer-flat-file/index.njk` and `blob-explorer-confirm-resubmission/index.njk`.
- Remove `metadataPublicationType` from the three `en.ts` files. There are no `cy.ts` files, because these pages are English only.
- Remove `publicationType` from `ArtefactMetadata` and from `getArtefactMetadata` in `queries.ts`. Update `queries.test.ts`.
- Remove `publicationType` from the fixtures in the three `index.njk.test.ts` files and in `blob-explorer-confirm-resubmission/index.test.ts`. Add template assertions that the row is absent.
- In `blob-explorer.spec.ts`, assert that the metadata list has no "Publication Type" row. The non-strategic E2E change is not needed.

**Option A2 (stored `upload_format` column):** these steps are added before task 2. Task 2 then reads the column instead of the file name.
- Add `uploadFormat String? @map("upload_format") @db.VarChar(20)` to `Artefact` in `libs/postgres-prisma/prisma/schema/base.prisma`.
- Add a migration in `apps/postgres/prisma/migrations/` with a backfill from `is_flat_file`, `provenance` and `source_artefact_id`. Run `yarn db:generate`.
- Add `uploadFormat` to the `Artefact` model, and set it in both the create and update branches of `createArtefact`.
- Set it in the three writers:
  - `apps/web/src/pages/(admin)/manual-upload-summary/index.ts`
  - `apps/web/src/pages/(admin)/non-strategic-upload-summary/index.ts`
  - `libs/api/src/blob-ingestion/repository/service.ts`
- Set it in the test-support artefact route and in ui-baseline records.
- Add unit tests for each writer.
