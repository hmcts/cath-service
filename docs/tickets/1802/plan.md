# Technical plan: #1802 Court maintenance: add and update a court or tribunal

Spike: #1078 (`docs/tickets/1078/report.md` on branch `feature/1078-court-maintenance-spike`, PR #1530; it is not on this branch). Where the spike and the ticket differ, the ticket wins. The main difference is that the ticket uses a multi-page journey instead of the spike's single-page form.

## 1. Technical Approach

### Strategy

Build one six-step journey that runs in two modes, `"add"` and `"update"`. The update mode has an extra search page in front. Each step has one template, one validator, one set of shared content and one set of view-model builders, all parameterised by `mode`. Business logic (parsing, validation, uniqueness checks, transactions, P2002 mapping, step navigation) goes in a new `libs/system-admin-pages/src/court-maintenance/` folder. The page controllers in `apps/web/src/pages/(system-admin)/` stay thin and follow the `configure-list-type-*` pattern: `GET`/`POST` exported as `RequestHandler[]` behind `requireRole([USER_ROLES.SYSTEM_ADMIN])`, journey state in the session, and a redirect after each step.

### Architecture decisions

**One template per step, shared by both modes.** The add page owns the template. For example, `add-court-regions/index.njk` is the regions template, and `update-court-regions/index.ts` renders `"add-court-regions/index"` with `mode: "update"`. Existing controllers already render templates from other page directories (`configure-list-type-preview/index` is rendered by its own route, and `configureGovuk` adds every pages directory to the Nunjucks search path in `libs/web-core/src/middleware/govuk-frontend/configure-govuk.ts:103`). So the update page directories have `index.ts`, `en.ts`, `cy.ts` and `index.test.ts`, but no `index.njk`. The template tests render each shared template in both modes. The ticket asks for an `index.njk` per page, which this departs from; see the clarifications.

**The controllers differ only in a `MODE` constant.** Each controller calls the same lib functions: `parseCourtDetailsForm`, `validateCourtDetails`, `buildRegionItems`, `getNextStepPath` and so on. `.claude/rules/frontend.md` says "Controllers live in apps/web/src/pages/ – NOT in libs", so the lib does not provide handler factories. The add and update controllers for a step are near-identical files of about 30 lines that delegate everything.

> **As built (2026-12-04):** to avoid those near-identical files, the per-step `GET`/`POST` logic is written once as handler factories in `apps/web/src/pages/(system-admin)/court-maintenance/` (`createCourtDetailsHandlers(mode, content)` and so on, plus `court-journey-session.ts`). They are still in `apps/web`, not the lib, so the frontend rule holds. Each `add-court-*` / `update-court-*` `index.ts` is one line that picks the mode. The directory has no `GET`/`POST` exports, so the simple-router mounts nothing there.

**Content.**
- Step content shared by both modes lives in `libs/system-admin-pages/src/court-maintenance/locales/en.ts` and `cy.ts`: field labels, hints, error messages and summary-list keys. They are exported as `courtMaintenanceEn` and `courtMaintenanceCy`. This follows CLAUDE.md's exception for content reused by several pages.
- Each page's own `en.ts`/`cy.ts` spreads the shared step section and adds the mode-specific strings: title, heading, back link and button text. Examples are "Add a court or tribunal" vs "Update <court name>", and "Add court" vs "Save changes".
- Error messages are keyed by error key. Parameterised messages are functions, for example `locationIdInUse: (id, courtName) => \`Location ID ${id} is already used by ${courtName}\``, as `.claude/rules/frontend.md` allows.

**Session shape.** Add the following to the `SessionData` augmentation in `apps/web/src/session.ts`, as the ticket asks. The types are defined next to the journey code in the lib, as `UploadSessionData` is.

```ts
// libs/system-admin-pages/src/court-maintenance/journey.ts
export type CourtJourneyMode = "add" | "update";
export type CourtJourneyStep = "details" | "regions" | "subJurisdictions" | "provenance" | "check";

export interface CourtJourneyState {
  locationId?: number;                 // add: entered on page 1; update: fixed by the search
  locationIdInput?: string;            // add only: the raw input, re-shown when it is invalid
  name?: string;
  welshName?: string;
  email?: string;                      // "" means none / remove
  contactNo?: string;
  regionIds?: number[];
  subJurisdictionIds?: number[];
  addReference?: boolean;              // page 4 Yes/No answer
  newReference?: CourtReferenceInput | null; // null when addReference is false
  removeReferenceIds?: string[];       // update only
  completedSteps: CourtJourneyStep[];
  pendingErrors?: CourtFieldError[];   // set by the check page when a re-validation clash sends the admin back
}

export interface CourtSaveResult { mode: CourtJourneyMode; locationId: number; name: string; welshName: string; hasReference: boolean }
```

```ts
// apps/web/src/session.ts (additions)
addCourt?: CourtJourneyState;
updateCourt?: CourtJourneyState;
addCourtSuccess?: CourtSaveResult;
updateCourtSuccess?: CourtSaveResult;
```

`pendingErrors` is nested inside the journey object on purpose. `determineRedirectOutcome()` in `libs/system-admin-pages/src/audit-log/middleware.ts` treats any top-level session key ending in `Errors` as a validation failure. Do not add one unless that is the intent.

**Starting a journey and gating deep links.**
- **Add:** the hub tile links to `/add-court-details?new=true`. That `GET` deletes `addCourt` and `addCourtSuccess`, creates `{ completedSteps: [] }`, and redirects to `/add-court-details`, so a refresh does not wipe the answers. A plain `GET /add-court-details` with no state also creates one. The page 1 back link, Change links and returns from the check page leave the state alone.
- **Update:** `POST /update-court-search` replaces `updateCourt` with the court loaded from the database and clears `updateCourtSuccess`.
- **Gating:** `getJourneyGuardRedirect(mode, state, step)` (lib, `journey.ts`) runs at the top of every step's `GET` and `POST`:
  - With no state, it returns the journey's first page: `/add-court-details` for add, `/update-court-search` for update.
  - When a step is reached before an earlier step is complete, it returns the first incomplete step.
  - This covers both acceptance criteria about deep links without journey state.

**Change links that return to the check page.**
- Change links are `/<mode>-court-<step>?change=true`. They are built by `buildChangeHref(mode, step)` and use `visuallyHiddenText` on each row.
- A step `POST` with `change=true` (read from `req.query`, and from a hidden `change` input so it survives the post) redirects to `getNextStepPath(mode, step, { isChanging })`. That function returns the check page only when every step is in `completedSteps`, and otherwise returns the next step.
- `change` is read as a boolean flag only, never as a URL, so there is no open redirect.
- On a change visit the back link points to the check page.
- After a clash on the check page, `pendingErrors` sends the admin to a step with `change` set, so fixing the error returns them to the check page.

**Post-redirect-get on confirmation.**
- `POST /<mode>-court-check` re-validates, saves, and sets `req.auditMetadata`. It then stores `<mode>CourtSuccess`, deletes `<mode>Court`, and redirects with 303 to `/<mode>-court-success`.
- The success `GET` is behind `requireRole`. Note that `add-region-success` has no `requireRole` today; do not copy that. It sets the `no-store` cache headers as `configure-list-type-success` does.
- The success page renders from the session. If the success key is missing, it redirects to `/reference-data`.
- The success key is kept, not deleted, when the page is read. A refresh or a language switch therefore shows the same panel and never writes again. The key is cleared when the next journey of that mode starts.

### Key considerations

- **Check again on submit.** The step pages validate as the admin goes. The check page `POST` calls `validateCourt(state, mode)`, which runs every rule including all database checks. The transaction is still the final guard: any P2002 is mapped to a field error.
- **Don't trust IDs across steps.** Region and sub-jurisdiction IDs are checked against the database on the step `POST` and again on submit, so a region deleted mid-journey is caught.
- **Region and sub-jurisdiction names in Welsh:** show `welshName` when the locale is `cy`, as `configure-list-type-select-sub-jurisdictions` does. `location-jurisdiction-update` always shows English. Use `jurisdiction.welshName` for the group legends.
- **Language on redirects:** keep `?lng=cy` on redirects when the locale is Welsh, as `add-region/index.ts` does.
- **Audit middleware.** It logs any `SYSTEM_ADMIN` `POST` that renders with `errors`. It names the action from the path (`generateActionName()`), unless `req.auditMetadata.action` is set. A page 1 at `/add-court` would therefore log validation failures as `ADD_COURT`, the same name as the real save. This plan names page 1 `add-court-details` and `update-court-details`, so failures log as `ADD_COURT_DETAILS`. Only the check page `POST` sets `ADD_COURT` or `UPDATE_COURT`. See the clarifications.

## 2. Implementation Details

TEMPLATE SOURCE: write fresh

(hmcts/pip-frontend has no add or update court form. Its `LocationMetadata*` system-admin pages only manage location caution messages, and its reference data pages are CSV upload and download.)

### File structure

```text
libs/system-admin-pages/src/court-maintenance/
├── journey.ts              # modes, step order, paths, state types, guard, next-step and change-href helpers, FIELD_STEP map
├── journey.test.ts
├── form-input.ts           # normaliseText, toIdArray, parseCourtDetailsForm, parseProvenanceForm, parseRemoveReferenceIds
├── form-input.test.ts
├── validation.ts           # pure field rules (no DB): details, regions, sub-jurisdictions, provenance
├── validation.test.ts
├── service.ts              # validateCourt, createCourt, updateCourt, loadCourtForUpdate, getHighestLocationId
├── service.test.ts
├── queries.ts              # Prisma reads and both transactions
├── queries.test.ts
├── unique-constraint.ts    # mapUniqueConstraintError (P2002 → CourtFieldError)
├── unique-constraint.test.ts
├── view-models.ts          # buildCourtRegionItems, buildCourtSubJurisdictionGroups, buildProvenanceRadios, buildCheckAnswerRows, buildErrorSummary
├── view-models.test.ts
└── locales/
    ├── en.ts               # shared step content and error messages
    └── cy.ts

apps/web/src/pages/(system-admin)/
├── add-court-details/            index.ts, index.njk, en.ts, cy.ts, index.test.ts, index.njk.test.ts
├── add-court-regions/            (same)
├── add-court-sub-jurisdictions/  (same)
├── add-court-provenance/         (same)
├── add-court-check/              (same)
├── add-court-success/            (same)
├── update-court-search/          index.ts, index.njk, court-not-found.njk, en.ts, cy.ts, index.test.ts, index.njk.test.ts
├── update-court-details/         index.ts, en.ts, cy.ts, index.test.ts   (renders add-court-details/index)
├── update-court-regions/         (same pattern)
├── update-court-sub-jurisdictions/
├── update-court-provenance/
├── update-court-check/
└── update-court-success/
```

`court-not-found.njk` has no `index.ts`, so it is not a route. Any update step renders it as `"update-court-search/court-not-found"` with status 404. This follows the precedent of the extra `.njk` files in the `(list-types)` page directories.

### Modules and functions

**`journey.ts`**
- Constants: `COURT_JOURNEY_STEPS` (the step order), `COURT_JOURNEY_PATHS` (`{ add: { details: "/add-court-details", … }, update: { search: "/update-court-search", … } }`), and `FIELD_STEP` (`locationId | name | welshName | email | contactNo → details`, `regionIds → regions`, `subJurisdictionIds → subJurisdictions`, `addReference | provenance | provenanceLocationId | provenanceLocationType → provenance`).
- Functions: `getJourneyGuardRedirect`, `markStepComplete` (returns new state and does not mutate), `getNextStepPath`, `buildChangeHref`, `getFirstErrorStep`.
- Types: `CourtJourneyMode`, `CourtJourneyStep`, `CourtJourneyState`, `CourtSaveResult`.

**`form-input.ts`**
- `normaliseText(v)` = `String(v ?? "").trim().replace(/\s+/g, " ")`, applied to every text field.
- `toIdArray(v)` turns `undefined`, a single string or a string array into a de-duplicated array of whole numbers. A non-numeric value is kept as `NaN`, so the server rejects it rather than dropping it silently.
- `parseCourtDetailsForm(body, mode)`: in update mode it ignores any posted `locationId`.
- `parseProvenanceForm(body)`: reads `addReference` (`"yes"` / `"no"`) and the three reference fields. When the answer is `"no"` the reference fields are discarded, so stale values hidden inside the collapsed conditional are never saved.
- `parseRemoveReferenceIds(body)`.

**`validation.ts`** (pure; returns `CourtFieldError[]`)
- `CourtFieldError = { field: CourtField; key: CourtErrorKey; params?: Record<string, string | number> }`, defined in `validation.ts`.
- `validateCourtDetails(input, mode)`:
  - Location ID (add only), checked on the trimmed raw string: `locationIdRequired`, `locationIdNotWholeNumber` (`/^\d+$/`, so no signs, decimals or exponents), `locationIdOutOfRange` (1–2147483647).
  - Names: `nameRequired` / `welshNameRequired`, then `nameHtml` / `welshNameHtml`.
  - `emailHtml`, `emailInvalid` (format checked only when the email is not empty), `contactNoHtml`.
  - Uses the same `HTML_TAG_REGEX = /<[^<>]*>/` as `reference-data-upload/validation/validation.ts:5`.
- `validateRegionSelection(ids, knownIds)`: `regionsRequired`, `regionUnknown`.
- `validateSubJurisdictionSelection(ids, knownIds)`: `subJurisdictionsRequired`, `subJurisdictionUnknown`.
- `validateProvenanceReference(input)` (decision: page 4 starts with a Yes/No question):
  - `addReference` missing gives `addReferenceRequired`; a value other than `yes`/`no` gives `addReferenceInvalid` (tampered POST).
  - `no` returns `[]` and the reference is stored as `null`, whatever was typed in the hidden fields.
  - `yes` requires all three fields, and each missing field gets its own error: `provenanceRequired`, `provenanceLocationIdRequired`, `provenanceLocationTypeRequired`.
  - It also checks `provenanceInvalid` / `provenanceLocationTypeInvalid` against `LOCATION_REFERENCE_PROVENANCES` / `LOCATION_REFERENCE_TYPES` from `@hmcts/location`, plus `provenanceLocationIdHtml`.

**`queries.ts`**
- `findLocationById(locationId)` returns `{ locationId, name }`. It is used for "in use by <court name>" and for court-not-found checks.
- `findLocationByNameInsensitive(name, excludeLocationId?)` and `findLocationByWelshNameInsensitive(...)` use `{ equals, mode: "insensitive" }` and `NOT: { locationId }`, as `jurisdiction-management/service.ts` `checkUniqueness` does.
- `findHighestLocationId()` uses `prisma.location.aggregate({ _max: { locationId: true } })`.
- `findLocationReference(provenance, provenanceLocationId)` returns `{ locationReferenceId, locationId, location: { name } }`.
- `findCourtForUpdate(locationId)` returns the location with `email`, `contactNo`, `locationRegions.regionId`, `locationSubJurisdictions.subJurisdictionId` and `locationReferences`. `getLocationWithDetails()` in `libs/location` does not select email, contact number, references or the IDs, so it cannot be reused here.
- `findExistingRegionIds(ids)` and `findExistingSubJurisdictionIds(ids)` support the tamper and deleted-row checks.
- `createCourtRecord(data)`: one `prisma.location.create` with nested `locationRegions.create`, `locationSubJurisdictions.create` and an optional `locationReferences.create`. A single nested create is one statement and atomic. It runs inside `prisma.$transaction(async (tx) => …)` so that the atomicity is explicit and tested.
- `updateCourtRecord(locationId, data)`, one interactive transaction:
  1. `tx.location.update({ where: { locationId }, data: { name, welshName, email: email || null, contactNo: contactNo || null } })`. A P2025 here means the court has gone.
  2. `replaceLocationJurisdictions(tx, locationId, subJurisdictionIds, regionIds)`.
  3. `tx.locationReference.deleteMany({ where: { locationId, locationReferenceId: { in: removeReferenceIds } } })`. The `locationId` scope stops a tampered ID from deleting another court's reference.
  4. If there is a new reference, `tx.locationReference.create(...)`. Deleting before creating lets an admin remove (SNL, "X") and add (SNL, "X") with a different type in one save.

**Refactor in `jurisdiction-management/queries.ts`.** The ticket says to use `updateLocationJurisdictions()`. That function opens its own `prisma.$transaction` (line 179 onwards), and Prisma interactive transactions cannot be nested. Calling it alongside the location update would split the save into two transactions. So:
- extract its body into an exported `replaceLocationJurisdictions(tx, locationId, subJurisdictionIds, regionIds)`;
- have `updateLocationJurisdictions` call `prisma.$transaction((tx) => replaceLocationJurisdictions(tx, …))`.

The behaviour of `location-jurisdiction-update` does not change.

**`unique-constraint.ts`: `mapUniqueConstraintError(error): CourtFieldError | null`**
- Return `null` unless `error.code === "P2002"`.
- This stack uses Prisma 7.8 with `@prisma/adapter-pg`. That adapter reports the clashing **columns** under `meta.driverAdapterError.cause.constraint.fields`, not constraint names in `meta.target`. See `libs/test-support/src/prisma-errors.ts` and its tests. Read `fields ?? target`, and accept `target` as either a string or an array.
- Use `meta.modelName` (`Location` / `LocationReference`) to tell the tables apart.
- Map columns or constraint names to fields:

| Columns (adapter) | Constraint (from the migrations) | Field / key |
|---|---|---|
| `["location_id"]` on `Location` | `location_pkey` | `locationId` / `locationIdInUse` |
| `["name"]` | `location_name_key` | `name` / `nameInUse` |
| `["welsh_name"]` | `location_welsh_name_key` | `welshName` / `welshNameInUse` |
| `["provenance","provenance_location_id"]` | `location_reference_provenance_provenance_location_id_key` | `provenanceLocationId` / `referenceInUse` |

- The constraint names were checked in `apps/postgres/prisma/migrations/20251117172706_add_location_reference_data_tables/migration.sql` and `20260520113517_add_location_reference/migration.sql`.
- A P2002 on `location_region_pkey` or `location_sub_jurisdiction_pkey` cannot happen because `toIdArray` de-duplicates. If one does, it maps to the generic `saveFailed`.

**`service.ts`**
- `getHighestLocationId()`.
- `validateCourt(state, mode)`: runs every pure rule and every database rule, and returns `CourtFieldError[]`. The database rules are:
  - ID in use (add), with `params: { locationId, courtName }`;
  - names in use, case-insensitive, excluding the court's own ID on update;
  - region and sub-jurisdiction IDs that do not exist;
  - a reference held by another court gives `referenceInUse` with the court name;
  - on update, a new reference that equals one of the court's own references that is not being removed gives `referenceAlreadyOnCourt` (spike §5 rule 15);
  - on update, a missing court gives `{ field: "court", key: "courtNotFound" }`.

  The step `POST`s use the per-step subsets: `validateCourtDetailsStep`, `validateRegionsStep`, `validateSubJurisdictionsStep` and `validateProvenanceStep`. Each combines the pure rules with that step's database checks.
- `createCourt(state)` and `updateCourt(state)` return `{ ok: true, result: CourtSaveResult } | { ok: false, errors: CourtFieldError[] }`. Each one:
  1. calls `validateCourt` first;
  2. runs the transaction;
  3. turns a P2002 into a field error with `mapUniqueConstraintError`;
  4. turns P2025 (update) into `courtNotFound`;
  5. turns P2003 (a region or sub-jurisdiction deleted between validation and the write) into `regionUnknown` / `subJurisdictionUnknown`, using the FK name in `meta`.

  Any other error is rethrown and the controller renders `saveFailed`. `hasReference` is `newReference != null` for add. For update it is (existing references − removed + new) > 0.
- `loadCourtForUpdate(locationId)` maps `findCourtForUpdate` to a fresh `CourtJourneyState` with every step marked complete, or returns `null`.

**`view-models.ts`**
- `buildCourtRegionItems(regions, selectedIds, locale)`.
- `buildCourtSubJurisdictionGroups(jurisdictions, selectedIds, locale)`. Each group has `idPrefix: "subJurisdictionIds-" + jurisdictionId`, so checkbox IDs are unique across groups. `location-jurisdiction-update/index-dropdowns.njk` repeats `name: "subJurisdictionIds"` without an `idPrefix`, which is the duplicate-ID defect to avoid.
- `buildProvenanceRadios(selected)` and `buildLocationTypeRadios(selected)`.
- `buildCheckAnswerRows(state, mode, lookups, t)` builds the GOV.UK summary list rows. It shows "None" for an empty email, contact number or reference. On update it adds a "References to remove" row, and the location ID row has no Change link.
- `buildErrorSummary(errors, t, hrefs)` returns `{ errorList, fieldErrors }`. The `href` values are `#locationId`, `#name`, `#welshName`, `#email`, `#contactNo`, `#regionIds` (the first checkbox), `#subJurisdictionIds-<firstJurisdictionId>`, `#addReference`, `#provenance`, `#provenanceLocationId` and `#provenanceLocationType`.

`.claude/rules/frontend.md` says to name functions specifically. `libs/location` already exports a `buildRegionItems`, so these are prefixed `Court`.

**`libs/system-admin-pages/src/index.ts`.** Use named exports (no `export *`), because `ValidationError` and `UserContext` already come from `jurisdiction-management/service.ts`:
- `validateCourt`, `createCourt`, `updateCourt`, `loadCourtForUpdate`, `getHighestLocationId`;
- the per-step validators, form-input parsers, journey helpers and view models;
- `courtMaintenanceEn` and `courtMaintenanceCy`;
- the types `CourtJourneyMode`, `CourtJourneyState`, `CourtSaveResult` and `CourtFieldError`.

**`audit-log/logger.ts`.** Add `ADD_COURT = "Add court"` (alphabetically before `ADD_JURISDICTION`) and `UPDATE_COURT = "Update court"` (before `UPDATE_LOCATION_JURISDICTION`). The check page sets `req.auditMetadata = { shouldLog: true, action, entityInfo: \`Name: ${name}, Location ID: ${locationId}\` }` only on a successful save.

**Hub.** Add two `options` entries to `reference-data/en.ts` and `cy.ts`:
- `add-court`, labelled "Add a court or tribunal", with `href: "/add-court-details?new=true"`;
- `update-court`, labelled "Update a court or tribunal", with `href: "/update-court-search"`.

Both the tiles and the radio fallback render from `options`, so no template change is needed.

### Templates (shared; `mode` switches the details)

All templates use `layouts/base-template.njk`, `page_content`, a `backLink` block, an error summary before the h1, and `novalidate`. Each template has a hidden `change` input when `isChanging` is true.

- **`add-court-details`**:
  - Add mode: `govukInput` `#locationId`, with `inputmode: "numeric"`, `spellcheck: false` and the hint `t.locationIdHint(highestId)`.
  - Update mode: a summary of the location ID shown as text, and the h1 `t.updateHeading(name)`.
  - Then `#name`, `#welshName`, `#email` (`type: "email"`, `autocomplete: "email"`, `spellcheck: false`) and `#contactNo` (`type: "tel"`, `autocomplete: "tel"`).
- **`add-court-regions`**: one `govukCheckboxes`, with `name: "regionIds"`, `idPrefix: "regionIds"`, the legend as the page heading, the hint "Select all that apply" and a fieldset `errorMessage`.
- **`add-court-sub-jurisdictions`**: an outer `govukFieldset` with the h1 legend "Sub-jurisdictions", wrapped in `govuk-form-group--error` with a `govukErrorMessage` when there is an error. Inside it, one `govukCheckboxes` per jurisdiction (legend `--s`, unique `idPrefix`, the same `name: "subJurisdictionIds"`).
- **`add-court-provenance`**:
  - Update mode: an h1 and a `govuk-table` of existing references, with a "Remove" checkbox per row (`name: "removeReferenceIds"`, `value: locationReferenceId`, a unique `id`, and a visually hidden label that names the reference).
  - `govukRadios` `addReference` (`idPrefix: "addReference"`, inline-free Yes/No) with the legend "Do you want to add a provenance reference?" (update: "Do you want to add a new provenance reference?"). The legend is the h1 in add mode and an h2-sized legend in update mode.
  - The "Yes" item has `conditional.html` containing: `govukRadios` `provenance` (`idPrefix: "provenance"`), `govukInput` `#provenanceLocationId`, and `govukRadios` `provenanceLocationType`. Build the conditional HTML with a `{% set %}` block so the nested macros render.
  - Without JavaScript GOV.UK shows the conditional content expanded; "No" still discards it on the server, so the page works without JS.
  - Pre-fill: `addReference` is checked from the session on return visits and Change links. On first entry to the update journey nothing is checked, because the court's existing references are shown in the table, not in these fields.
- **`add-court-check`**: `govukSummaryList`, then a `govukButton` labelled `t.submitButton` ("Add court" / "Save changes").
- **`add-court-success`**: `govukPanel` with the title "Court added" / "Court updated" and the HTML-escaped name and "Location ID: <id>". `govukInsetText` appears only when `!hasReference`. Then the links "Add another court" (`/add-court-details?new=true`) or "Update another court" (`/update-court-search`), and "Back to reference data".
- **`update-court-search`**: copy `location-jurisdiction-search/index.njk`: `#location-search`, `data-autocomplete`, `name: "locationId"`. Errors are shown with the same post-redirect-get as there, stored in the namespaced key `updateCourtSearchErrors`. That key ends in `Errors`, which the audit middleware correctly reads as a validation failure.
- **`court-not-found`**: h1 "Court not found", body text, and a link to `/update-court-search`.

### Routes

| Path | GET | POST |
|---|---|---|
| `/add-court-details` | `?new=true` resets and redirects; renders page 1 with `findHighestLocationId()` | parse, `validateCourtDetailsStep`, then save to the session and go to the next step, or re-render |
| `/add-court-regions` | guard; render from `listRegions()` | `toIdArray`, validate against the DB, then next or re-render |
| `/add-court-sub-jurisdictions` | guard; render from `listJurisdictionsWithSubJurisdictions()` | the same |
| `/add-court-provenance` | guard; render | validate, including the reference DB check (only when `yes`); `null` when `no` |
| `/add-court-check` | guard (all steps complete); show `pendingErrors` if any | `createCourt` → on errors set `pendingErrors` and redirect to `getFirstErrorStep(...)?change=true`; on success set audit metadata and success key, clear the journey, and redirect 303 to the success page |
| `/add-court-success` | render from `addCourtSuccess`, or redirect to `/reference-data` | — |
| `/update-court-search` | render, popping the flashed errors | resolve the ID as `location-jurisdiction-search` does → `loadCourtForUpdate` → `updateCourt` state → `/update-court-details` |
| `/update-court-*` | as above in update mode; each DB-backed check that finds the court gone renders `court-not-found` (404) and deletes `updateCourt` | as above |

`listRegions()` and `listJurisdictionsWithSubJurisdictions()` are in `libs/system-admin-pages/src/jurisdiction-management/queries.ts` and are already exported from `@hmcts/system-admin-pages`. They are not in `libs/location`.

A step that re-renders because of an error keeps the posted values. The session is only updated on a valid `POST`, so Back after an error shows the last valid answers.

### Database changes

None. The `Location`, `LocationReference`, `LocationRegion` and `LocationSubJurisdiction` models in `libs/postgres-prisma/prisma/schema/location.prisma` already support every write. There is no migration. The only data-layer code change is the `replaceLocationJurisdictions` extraction, which keeps the existing behaviour.

## 3. Error Handling & Edge Cases

| Case | Handling |
|---|---|
| Location ID empty, not a whole number (`"12a"`, `"1.5"`, `"-3"`, `"1e3"`), or outside 1–2147483647 | A pure error on `#locationId`. The raw value is re-shown from `locationIdInput` |
| ID in use | Checked with `findLocationById` on page 1 `POST` and on submit. Message `locationIdInUse(id, courtName)`. Every other answer is kept because the session is untouched |
| Name or Welsh name in use, in any case | Checked case-insensitively and excluding the court's own ID on update. Errors link to `#name` / `#welshName` |
| HTML in any text field, including the provenance location ID | `HTML_TAG_REGEX` → a field error on that field |
| Email in a bad format | `emailInvalid`, only when the email is not empty |
| Email or contact number cleared on update | Normalised to `""` and written as `null` |
| Single ticked checkbox | `toIdArray` turns the string into `[n]` |
| Tampered POST: an unknown or non-numeric region or sub-jurisdiction ID, or a provenance or type outside the lists | `regionUnknown`, `subJurisdictionUnknown`, `provenanceInvalid` or `provenanceLocationTypeInvalid`, rendered as field errors (status 200, nothing saved). Also checked again on submit |
| Tampered `removeReferenceIds` (another court's reference ID) | Limited to the court's own references when validating. `deleteMany` is also scoped by `locationId`, so nothing else can be deleted |
| Tampered `locationId` posted to update pages | Ignored: in update mode the ID comes only from the session |
| No answer to "Do you want to add a provenance reference?" | `addReferenceRequired` on `#addReference` |
| "Yes" with the reference only partly filled | One error per missing field |
| "No" with values left in the hidden fields | Values discarded; reference stored as `null` |
| A reference held by another court | `referenceInUse` on `#provenanceLocationId`, on page 4 and on submit |
| A new reference equal to one of the court's own references that is not being removed | `referenceAlreadyOnCourt` on `#provenanceLocationId` |
| Another admin takes the ID, a name or the reference before submit | `validateCourt` on the check page `POST` finds it. If the race is closer than that, the transaction's P2002 is mapped by `mapUniqueConstraintError`. Errors go into `pendingErrors` and the admin is redirected to the first step with an error, with `change=true`. That step renders the errors and the stored answers. The transaction rolls back, so nothing is written |
| A region or sub-jurisdiction deleted mid-journey | Unknown-ID error on submit, or P2003 in the transaction, mapped to the step |
| Court deleted mid-journey (update) | Detected by `validateCourt` (`courtNotFound`), by P2025 from `tx.location.update`, and by the update provenance and check `GET`s. Renders `update-court-search/court-not-found` (404) with a link to the search, and deletes `updateCourt` |
| A write fails part-way | Both writes are single transactions; a test asserts that nothing is left on failure. Errors that are not unique-clash errors are logged without personal data (court ID only) and render a `saveFailed` error summary on the check page. That is never a 500 for a unique clash |
| Deep link without state, or skipping a step | `getJourneyGuardRedirect` redirects to the first page or the first incomplete step |
| User without `SYSTEM_ADMIN` | `requireRole` comes first in every `GET` and `POST` array, including the success pages. A local or CTSC admin is redirected to `/admin-dashboard`; an unauthenticated user goes to sign-in |
| Refresh, or a second `POST` to check after a save | The journey state has been deleted, so the guard redirects to the first page and nothing is written. The success page renders from the session only |
| Search: text typed but nothing picked, empty search, or a court that is not found | Same rules and messages as `location-jurisdiction-search/index.ts` |
| Without JavaScript the search autocomplete does not work | The input posts free text as `locationId`, which fails to parse and gives "not found". This is the existing behaviour of `location-jurisdiction-search`; see the clarifications |

## 4. Acceptance Criteria Mapping

| AC | Satisfied by | Verified by |
|---|---|---|
| Hub "Add a court or tribunal" tile starts at page 1 | New `options` entry → `/add-court-details?new=true` | `reference-data/index.test.ts` (option count and href); add E2E |
| Page 1 hint shows the highest ID | `findHighestLocationId()` → `t.locationIdHint(max)` | `queries.test.ts`, `add-court-details/index.test.ts`, template test; E2E checks the hint |
| ID in use message linked to `#locationId`, answers kept | `validateCourtDetailsStep` + `locationIdInUse` | `service.test.ts`, controller test (render keeps `data`); E2E |
| Missing, non-numeric or out-of-range ID | `validateCourtDetails` | `validation.test.ts` (boundary values 0, 1, 2147483647, 2147483648) |
| Duplicate name or Welsh name, in any case | Case-insensitive queries | `queries.test.ts` (`mode: "insensitive"`, `NOT`), `service.test.ts` |
| HTML in text fields | `HTML_TAG_REGEX` per field | `validation.test.ts` |
| Nothing ticked on page 2 or 3 | `regionsRequired` / `subJurisdictionsRequired` fieldset errors | `validation.test.ts`, template tests (error class and message present) |
| Partial reference errors; empty reference accepted | `validateProvenanceReference` | `validation.test.ts` |
| Reference held by another court (SNL, "104") | `referenceInUse` | `service.test.ts`; E2E (update journey) |
| Check answers shows every answer; Change goes there and back | `buildCheckAnswerRows`, `buildChangeHref`, `getNextStepPath` | `view-models.test.ts`, `journey.test.ts`, controller tests; E2E |
| Clash before submit sends the admin back, nothing written | `validateCourt` and P2002 mapping → `pendingErrors` redirect | `service.test.ts`, `unique-constraint.test.ts`, `add-court-check/index.test.ts` |
| One transaction; no rows if any write fails | `createCourtRecord` | `queries.test.ts` (one `$transaction`, rejection propagates); `service.test.ts` |
| Panel shows name and ID; inset only with no reference | `CourtSaveResult.hasReference` | `add-court-success/index.njk.test.ts`, both ways |
| Refresh does not add again | PRG with 303, journey cleared, success read from the session | Controller tests; E2E reloads |
| `ADD_COURT` audited | `req.auditMetadata` on a successful check `POST` | Controller test; E2E `/audit-log-list` |
| New court in the public A–Z in English and Welsh | DB-backed `/courts-tribunals-list`, no cache | E2E (`?lng=cy` shows the Welsh name) |
| Hub "Update" tile starts at the search | `options` entry → `/update-court-search` | Hub unit test; update E2E |
| Pages pre-filled; ID shown as text | `loadCourtForUpdate`; details template in update mode | `service.test.ts`, template test (no `#locationId` input in update mode) |
| Own names accepted; another court's name links to `#name` | `excludeLocationId` | `service.test.ts`; E2E |
| Clearing email or contact number removes it | `""` → `null` in `updateCourtRecord` | `queries.test.ts` |
| Remove deletes only the ticked reference; metadata untouched | Scoped `deleteMany`; the location update touches four columns only | `queries.test.ts` (no `locationMetadata` call; exact `where`); E2E |
| New reference held by another court links to `#provenanceLocationId` | `referenceInUse` | `service.test.ts`; E2E |
| Court deleted during the journey → "Court not found" and a link | `courtNotFound` + `court-not-found.njk` | `service.test.ts`, `update-court-check/index.test.ts`, template test |
| `update-court-*` without state → search | `getJourneyGuardRedirect` | `journey.test.ts`, each update controller test; E2E deep link |
| `UPDATE_COURT` audited | As for add | Controller test; E2E |
| Welsh on every page; `en`/`cy` keys match | Shared and page locales | Locale-key parity test in every `index.njk.test.ts` and for `courtMaintenanceEn`/`Cy`; E2E Welsh on error |
| Non-`SYSTEM_ADMIN` refused on every `GET`/`POST`, nothing written | `requireRole` first in every array | Each controller test asserts `GET[0]`/`POST[0]` is the role guard (mock `requireRole` as other system-admin tests do); E2E with a local admin |
| Tampered POSTs rejected | Unknown ID and vocabulary checks | `validation.test.ts`, `service.test.ts`, controller tests |
| axe passes including error states; keyboard only | GOV.UK components, unique IDs, labelled remove checkboxes | E2E axe on page 1 error, page 3 error, page 4 (update table), check, success; the add journey is filled with the keyboard |

## 5. Test Scenarios

### E2E (`e2e-tests/tests/system-admin/court-maintenance.spec.ts`), two journeys, both `@nightly`

**1. A System Admin adds a court or tribunal @nightly**
1. Dashboard → `/reference-data` → "Add a court or tribunal" tile. Assert the page 1 hint shows a highest-ID number.
2. Submit page 1 empty. Assert the error summary has the ID and both name errors, and that each summary link moves focus to its field.
3. Enter the ID of an existing court, taken from `getTestLocations()`. Assert "Location ID <id> is already used by <name>" and that the names entered are kept.
4. Switch to Welsh on the error state and assert Welsh error text. Run axe on the error state, then switch back.
5. Fill page 1 using only the keyboard. Use an unused ID from 80000–89999, found with the same approach as `location-csv.ts`. `findUnusedLocationIds` is private there, so export a single `findUnusedCsvLocationId()` from `e2e-tests/utils/location-csv.ts` for the spec. Use `prefixName()` names.
6. Page 2: Continue with nothing ticked and assert the fieldset error. Tick one region (the single-value path).
7. Page 3: Continue with nothing ticked, assert the error, and run axe. Tick one sub-jurisdiction.
8. Page 4: Continue with no answer and assert `addReferenceRequired`. Choose "Yes", fill only the provenance location ID, and assert errors on both radios. Change the answer to "No" and continue; the reference is not saved.
9. Check your answers: assert every row and "None" for the reference. Use Change on the name, edit it, and assert you land back on the check page with the new name. Run axe.
10. Click "Add court". Assert the panel shows the name and ID and that the inset text is shown. Reload and assert the same panel, and that only one court has this name (via test-support).
11. `/courts-tribunals-list` shows the name. `/courts-tribunals-list?lng=cy` shows the Welsh name.
12. `/audit-log-list` has an `ADD_COURT` entry with "Location ID: <id>".
13. Unauthorised check: in a new browser context signed in with `SSO_TEST_LOCAL_ADMIN_*`, `GET /add-court-details` redirects to `/admin-dashboard`. A `context.request.post("/add-court-check")` does not create a court (test-support lookup finds no new court).

**2. A System Admin updates a court or tribunal @nightly**
1. Arrange: `createUniqueTestLocation({ locationReferences: [{ provenance: "SNL", provenanceLocationId: prefixName("SNL-upd-…") }] })`. This uses test-support's generated-ID path, `randomInt(90000, 100000)` with retry. The provenance ID is prefixed so it cannot clash with the test-support default.
2. Deep link to `/update-court-check` with no state and assert a redirect to `/update-court-search`.
3. Hub → "Update a court or tribunal" → search with the autocomplete (`selectAutocompleteOption`) → page 1 is pre-filled, the ID is shown as text, and there is no ID input.
4. Enter another (seeded) court's name and assert the error links to `#name`. Switch to Welsh, assert, and switch back. Restore the court's own name. Change the contact number.
5. Pages 2 and 3 are pre-filled; continue.
6. Page 4: the existing reference is in the table. Tick "Remove". Choose "Yes" and add the new reference (SNL, "104") and assert `referenceInUse` linked to `#provenanceLocationId`. Run axe on this error state. Replace it with a prefixed unique ID and the VENUE type.
7. Check your answers lists the new contact number, the reference being removed and the new reference. Click "Save changes" and assert the "Court updated" panel with no inset text.
8. Search for the court again: page 1 shows the new contact number, and page 4 shows only the new reference.
9. `/audit-log-list` has an `UPDATE_COURT` entry.

### Unit tests (Vitest, AAA, co-located)

- `journey.test.ts`: guard redirects per mode (no state, a skipped step, complete); `getNextStepPath` with and without `isChanging`, and when changing with steps still incomplete; `buildChangeHref`; `getFirstErrorStep` picks the earliest step; `markStepComplete` does not mutate.
- `form-input.test.ts`: whitespace collapsing; `toIdArray` with undefined, a string, an array, duplicates and non-numeric values; `parseCourtDetailsForm` ignores `locationId` in update mode.
- `validation.test.ts`: every rule and boundary, including the empty reference and each partial-reference combination.
- `queries.test.ts`: the insensitive lookups with `NOT`; the `_max` aggregate; the create data shape (with and without a reference); the order inside the update transaction and its `where` scoping; `null` for cleared contact fields; a rejection inside the transaction propagates.
- `unique-constraint.test.ts`: the adapter `fields` shape and the `target` shape (string and array) for each of the four constraints; a non-P2002 error; an unknown constraint.
- `service.test.ts`: `validateCourt` for each database rule and mode; `createCourt` and `updateCourt` success and `hasReference`; P2002, P2025 and P2003 mapping; other errors rethrown; nothing is written when validation fails.
- `view-models.test.ts`: unique `idPrefix` per group; Welsh labels for `cy`; check rows per mode (no Change on the update ID, "None", the removal row); the error summary `href` per field.
- `jurisdiction-management/queries.test.ts`: `replaceLocationJurisdictions` uses the passed `tx`, and `updateLocationJurisdictions` behaves as before.
- `audit-log/logger.test.ts`, if it lists enum values: the new members.
- Controller tests, one `index.test.ts` per page:
  - the role guard is first in each array;
  - the guard redirects;
  - a valid `POST` updates the session and redirects, including the `?change=true` return;
  - an invalid `POST` re-renders with `errors` and the posted `data`;
  - the check `POST` covers the clash redirect with `pendingErrors`, success (audit metadata, success key, journey deleted, 303), and `saveFailed`;
  - the success page with and without the key;
  - the search page's error flashes and successful load;
  - court not found (404 and template).
- `reference-data/index.test.ts`: the six options and their hrefs.

### Template tests (`*.njk.test.ts` with `@hmcts/test-support` `createTestEnvironment` and `render`; structural Cheerio assertions; no AAA comments)

- Details:
  - add mode has the `#locationId` input with `inputmode="numeric"` and the hint with the number;
  - update mode has no input, shows the ID as text and has the "Update <name>" h1;
  - the error summary and field errors are present and absent;
  - values are kept;
  - Welsh renders.
- Regions: the checked state; the fieldset error both ways.
- Sub-jurisdictions: one fieldset per jurisdiction; all checkbox IDs on the page are unique; the error both ways.
- Provenance: the Yes/No question with the reference fields inside the "Yes" conditional; the question's error both ways; the radios from both lists; the existing-references table and Remove checkboxes only in update mode; the legend is the h1 in add mode only.
- Check: rows and Change link hrefs; the button text per mode; the removal row only in update mode.
- Success: the panel title per mode; the inset text both ways; the links.
- Search: the autocomplete attributes; errors.
- Court not found: the h1 and the search link.
- Every template: `Object.keys(en).sort()` equals `Object.keys(cy).sort()` for the page and shared locales.

## 6. Open Questions

### DECISIONS (confirmed 2026-12-03)

- **Update transaction (was 2):** extract `replaceLocationJurisdictions(tx, …)` from `updateLocationJurisdictions()` so the whole update saves in one transaction. `updateLocationJurisdictions` stays as a wrapper with unchanged behaviour.
- **Optional provenance reference (was 5):** page 4 starts with "Do you want to add a provenance reference? Yes / No"; the three fields are revealed under "Yes". This replaces the ticket's "a fully empty reference is accepted" — the equivalent is answering "No".
- **Welsh content (was 7):** use `[WELSH TRANSLATION REQUIRED: '…']` placeholders in every `cy.ts` until translation is supplied. Field hints remain placeholders until content design reviews them (Q11).

### CLARIFICATIONS NEEDED

1. **Page 1 route name vs the audit log.** The ticket suggests `/add-court` and `/update-court`. The audit middleware names validation failures from the path, so a failed `POST /add-court` would log as `ADD_COURT`, the same name as the real save, and pollute the audit log search the E2E relies on. This plan uses `add-court-details` / `update-court-details`. Is that acceptable?
2. ~~Resolved — see Decisions.~~
3. **P2002 mapping by `meta.target`.** With `@prisma/adapter-pg` (Prisma 7.8), P2002 reports columns in `meta.driverAdapterError.cause.constraint.fields`, not constraint names like `location_pkey` in `meta.target` (see `libs/test-support/src/prisma-errors.ts`). The plan maps the column sets and uses `target` as a fallback. Should the helper in `libs/test-support` be moved to a shared lib so it isn't duplicated? `system-admin-pages` must not depend on `test-support` at runtime.
4. **Case-insensitive uniqueness vs the case-sensitive DB index.** `location_name_key` / `location_welsh_name_key` are case-sensitive. Two admins saving "Newport Court" and "newport court" at the same moment can both pass the application check. The spike accepted this risk. Do we keep accepting it, or add `lower(name)` unique indexes? The ticket says "No schema change".
5. ~~Resolved — see Decisions.~~
6. **Shared templates vs an `index.njk` in every page.** The ticket lists `index.njk` and `index.njk.test.ts` for every page, and also says to share templates. This plan has one template per step, owned by the `add-court-*` page and rendered by the `update-court-*` controller, so the update directories have no `index.njk`. Is that acceptable, or should each update page have a one-line `{% extends %}` file?
7. ~~Resolved — see Decisions.~~
8. **Contact number rules.** The ticket asks only for "no HTML". The spike (§5 rule 6) also mentioned a character-set check. Is a free-text contact number acceptable? Should email and contact number have maximum lengths? The columns are unbounded `text`.
9. **Removing every reference on update.** May an admin remove all references and add none? The plan allows it and shows the "no provenance reference" inset text on the confirmation page. Should it be blocked instead?
10. **Confirmation key lifetime.** The plan keeps `addCourtSuccess` / `updateCourtSuccess` after reading, so a refresh or a switch to Welsh shows the panel again. It clears the key when the next journey starts. `add-region-success` deletes on read instead. Confirm which is wanted.
11. **Search without JavaScript.** The court search relies on the autocomplete, as `location-jurisdiction-search` does. Without JS the typed text is posted as `locationId` and gives "not found". Is a fallback by exact name needed for progressive enhancement, or is matching the existing search page enough?
12. **Ticket references that do not match the code:**
    - `listRegions()` and `listJurisdictionsWithSubJurisdictions()` are in `libs/system-admin-pages/src/jurisdiction-management/queries.ts`, not `libs/location`.
    - `upsertLocations()` is in `libs/system-admin-pages/src/reference-data-upload/repository/upload-repository.ts`.
    - `getLocationWithDetails()`, used by `location-jurisdiction-search`, does not return email, contact number, references or region and sub-jurisdiction IDs, so a new query is needed.
    - The `configure-list-type-*` journey keeps its state type in `libs/system-admin-pages` (`ListTypeSession`) rather than `apps/web/src/session.ts`. The plan follows the ticket and uses `session.ts`.
    - I could not find the "accessibility audit" document that mentions duplicate checkbox IDs. The defect is visible in `location-jurisdiction-update/index-dropdowns.njk`, which has no `idPrefix` per group. Please link the audit if it exists, so its other findings can be checked against these pages.
13. **Generic audit entries for intermediate steps.** Every failed step `POST` (for example `ADD_COURT_REGIONS` validation failed) creates a generic audit entry, as for other system-admin forms. Is that noise acceptable, or should the step pages opt out with `shouldLog: false`?
