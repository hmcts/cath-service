# Tasks: #1802 Court maintenance: add and update a court or tribunal

## Implementation Tasks

### Lib: service layer (`libs/system-admin-pages/src/court-maintenance/`)
- [x] Add `ADD_COURT = "Add court"` and `UPDATE_COURT = "Update court"` to `AuditLogAction` in `libs/system-admin-pages/src/audit-log/logger.ts`, in alphabetical order. Update `logger.test.ts` if it lists the enum values.
- [x] Extract `replaceLocationJurisdictions(tx, locationId, subJurisdictionIds, regionIds)` from `updateLocationJurisdictions()` in `jurisdiction-management/queries.ts`. Keep the wrapper's behaviour the same, and add tests for both.
- [x] `journey.ts`: modes, step order, `COURT_JOURNEY_PATHS`, `FIELD_STEP`, the `CourtJourneyState` and `CourtSaveResult` types, `getJourneyGuardRedirect`, `markStepComplete`, `getNextStepPath` (change-aware), `buildChangeHref` and `getFirstErrorStep`. Add `journey.test.ts`.
- [x] `form-input.ts`: `normaliseText`, `toIdArray` (single string to array, de-duplicated, keeps `NaN`), `parseCourtDetailsForm` (ignores `locationId` in update mode), `parseProvenanceForm` and `parseRemoveReferenceIds`. Add `form-input.test.ts`.
- [x] `validation.ts`: the `CourtFieldError` type, and pure rules for the location ID (required, whole number, 1–2147483647), names, HTML in every text field, email format, regions, sub-jurisdictions, and the provenance reference (the Yes/No answer is required; "No" discards the fields; "Yes" needs all three fields, each with its own error; closed vocabularies). Add `validation.test.ts` covering the boundaries.
- [x] `queries.ts`:
  - `findLocationById`;
  - case-insensitive name and Welsh name lookups that exclude an ID;
  - `findHighestLocationId`;
  - `findLocationReference`;
  - `findCourtForUpdate`;
  - `findExistingRegionIds` and `findExistingSubJurisdictionIds`;
  - the `createCourtRecord` transaction;
  - the `updateCourtRecord` transaction: update the location, `replaceLocationJurisdictions`, a `deleteMany` scoped to the court, then create at most one new reference.

  Add `queries.test.ts`.
- [x] `unique-constraint.ts`: `mapUniqueConstraintError`. Read the adapter's `driverAdapterError.cause.constraint.fields` first, with `meta.target` as a fallback, and map the `location_pkey`, `location_name_key`, `location_welsh_name_key` and `location_reference_provenance_provenance_location_id_key` clashes to field errors. Add `unique-constraint.test.ts`.
- [x] `service.ts`:
  - `getHighestLocationId`;
  - the per-step validators;
  - `validateCourt`: all the database rules, including the reference held by another court, the reference already on this court, and the court not found;
  - `createCourt` and `updateCourt`: validate, run the transaction, and map P2002, P2025 and P2003;
  - `loadCourtForUpdate`.

  Add `service.test.ts`.
- [x] `view-models.ts`: `buildCourtRegionItems`, `buildCourtSubJurisdictionGroups` (a unique `idPrefix` per jurisdiction, Welsh labels), the provenance and type radios, `buildCheckAnswerRows` (per mode, "None", the removal row, no Change link on the update ID) and `buildErrorSummary`. Add `view-models.test.ts`.
- [x] `locales/en.ts` and `cy.ts`: shared step content and error messages, using functions for the parameterised messages, with matching keys. Every Welsh string is a `[WELSH TRANSLATION REQUIRED: '…']` placeholder, including the page-level `cy.ts` files.
- [x] Add named exports from `libs/system-admin-pages/src/index.ts`, without `export *`, to avoid the `ValidationError` name clash.

### Web: session and hub
- [x] Add `addCourt`, `updateCourt`, `addCourtSuccess` and `updateCourtSuccess` to `SessionData` in `apps/web/src/session.ts`.
- [x] Add the "Add a court or tribunal" (`/add-court-details?new=true`) and "Update a court or tribunal" (`/update-court-search`) options to `reference-data/en.ts` and `cy.ts`, and update `reference-data/index.test.ts`.

### Web: add journey pages (each page has `index.ts`, `index.njk`, `en.ts`, `cy.ts`, `index.test.ts` and `index.njk.test.ts`; `requireRole` comes first in every `GET` and `POST`)
- [x] `add-court-details`: `?new=true` resets the state and redirects; the highest-ID hint; the template covers add and update modes.
- [x] `add-court-regions`: the checkboxes and the fieldset error.
- [x] `add-court-sub-jurisdictions`: an outer fieldset containing per-jurisdiction checkbox groups with unique IDs.
- [x] `add-court-provenance`: the "Do you want to add a provenance reference?" Yes/No radios, with the provenance radios, ID input and type radios in the "Yes" conditional; in update mode, the existing-references table with Remove checkboxes.
- [x] `add-court-check`: the summary list and Change links; on `POST`, re-validate, redirect to the problem step with `pendingErrors` on a clash, and on success set the audit metadata and success key, clear the journey and redirect 303.
- [x] `add-court-success`: the panel; the inset text only when there is no reference; no-store headers; redirect to `/reference-data` without the key.

### Web: update journey pages (`index.ts`, `en.ts`, `cy.ts`, `index.test.ts`; they render the shared `add-court-*` templates with `mode: "update"`)
- [x] `update-court-search`: autocomplete search as in `location-jurisdiction-search`, with errors flashed through `updateCourtSearchErrors`. `loadCourtForUpdate` then fills the `updateCourt` state. Includes `index.njk`, `court-not-found.njk` and `index.njk.test.ts`.
- [x] `update-court-details`, `update-court-regions`, `update-court-sub-jurisdictions`, `update-court-provenance`: the guard redirects to the search; pages are pre-filled; the court-not-found 404 is handled.
- [x] `update-court-check`: Save changes, the `UPDATE_COURT` audit entry, the clash redirect and court not found.
- [x] `update-court-success`: the "Court updated" panel.

### E2E
- [x] Export `findUnusedCsvLocationId()` from `e2e-tests/utils/location-csv.ts`, using the 80000–89999 range.
- [x] `e2e-tests/tests/system-admin/court-maintenance.spec.ts`, journey 1: "A System Admin adds a court or tribunal @nightly". It covers the empty submit and summary links, the ID in use, Welsh on an error, axe on error states, keyboard entry, the empty checkbox errors, a partial reference, Change from check your answers, the save, the panel and a reload, the public A–Z in English and Welsh, `ADD_COURT` in the audit log, and the local admin being refused on `GET` and `POST`.
- [x] Journey 2 in the same spec: "A System Admin updates a court or tribunal @nightly". It uses a court from `createUniqueTestLocation` with a prefixed SNL reference. It covers the deep-link redirect, the search, the pre-filled pages, another court's name error, Welsh, changing the contact number, removing a reference, adding the (SNL, "104") clash and then a valid reference, axe, the save, checking the change, and `UPDATE_COURT` in the audit log.

### Finish
- [x] Run `yarn lint:fix`, `yarn test` and the new E2E spec locally. Check every page with `?lng=cy` and with only the keyboard.
- [x] Resolve the CLARIFICATIONS NEEDED in `plan.md` §6 before build, or record the decisions. Clarifications 2, 5 and 7 are resolved (see Decisions in `plan.md` §6).

## Implementation notes (2026-12-04)

Defaults taken for the open clarifications in plan.md §6:
- 1: page 1 is `/add-court-details` and `/update-court-details`, so step failures log as `ADD_COURT_DETAILS` etc. and only the save logs `ADD_COURT` / `UPDATE_COURT`.
- 3: the P2002 mapping lives in `court-maintenance/unique-constraint.ts` (adapter `fields` first, `target` as a fallback); the test-support helper is not shared.
- 4: case-insensitive uniqueness is checked in the application only; no `lower(name)` index (no schema change).
- 6: one template per step, owned by the `add-court-*` page; the `update-court-*` pages have no `index.njk`.
- 8: contact number is free text (no HTML); provenance location ID is capped at 255 (the column length).
- 9: removing every reference is allowed; the confirmation shows the no-reference inset text.
- 10: the confirmation key is kept after reading and cleared when the next journey of that mode starts.
- 11: the search matches `location-jurisdiction-search` (no no-JS exact-name fallback).
- 13: step validation failures are audited like other system-admin forms.

Deviations from the plan:
- The per-step GET/POST logic lives in handler factories in `apps/web/src/pages/(system-admin)/court-maintenance/` (the `(list-types)/list-type-handler.ts` pattern), so each `add-court-*` / `update-court-*` `index.ts` is one line choosing the mode.
- `loadCourtForUpdate` marks details, regions and sub-jurisdictions complete but not provenance, because the Yes/No question must be answered on every update.
- No seeded court has an (SNL, "104") reference, so the update E2E creates a second prefixed court whose SNL reference is the clash.
- Provenance-page axe checks disable `aria-allowed-attr`: GOV.UK Frontend's conditional reveal puts `aria-expanded` on the radio input.

