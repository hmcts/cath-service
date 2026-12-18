# #1802: Court maintenance: add and update a court or tribunal

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** status:new, type:story
**Created:** 2026-12-01T14:50:16Z
**Updated:** 2026-12-03T15:40:35Z

## Description

## Summary

System Admins need to add one court or tribunal, or change one, without downloading and re-uploading the reference data CSV. This ticket adds an "Add a court or tribunal" journey and an "Update a court or tribunal" journey. Both use the same question pages, then a check your answers page and a confirmation page.

Spike: #1078. The full analysis is in `docs/tickets/1078/report.md` (PR #1530): §4.1 covers the location ID rules, §5 the validation rules, and §7.1 tickets 1–3. **This ticket replaces the spike's single-page form** with the multi-page journey below. Where they differ, this ticket wins.

Bulk add and update stays on the CSV upload; see the CSV summary ticket.

## User story

**As a** System Admin
**I want to** add a new court or tribunal, or change an existing one, through a form
**So that** I do not have to prepare and upload a CSV file to manage a single court

## Journey

All pages are System Admin only (`requireRole([USER_ROLES.SYSTEM_ADMIN])`) and are reached from two new tiles on the `/reference-data` hub: **Add a court or tribunal** and **Update a court or tribunal**. Every page has a back link and supports English and Welsh.

```text
Add:     /reference-data → 1 Court details → 2 Regions → 3 Sub-jurisdictions → 4 Provenance reference → 5 Check your answers → 6 Confirmation
Update:  /reference-data → Find the court → 1 → 2 → 3 → 4 (all pre-filled) → 5 Check your answers → 6 Confirmation
```

### Find the court (update only)

```text
┌────────────────────────────────────────────────────────────────┐
│ < Back                                                         │
│                                                                │
│ Update a court or tribunal                                     │
│ Search for a court or tribunal by name                         │
│ [ Newport Mag▌                                               ] │
│   Newport Magistrates' Court                                   │
│ [ Continue ]                                                   │
└────────────────────────────────────────────────────────────────┘
```

- Uses the location autocomplete, as `location-jurisdiction-search/index.ts` does.
- Loads the court with its regions, sub-jurisdictions and references into the journey session, then goes to page 1.

### Page 1: Court details

```text
┌────────────────────────────────────────────────────────────────┐
│ < Back                                                         │
│                                                                │
│ Add a court or tribunal                                        │
│                                                                │
│ Location ID                                                    │
│ The highest location ID in use is 389                          │
│ [ 390      ]                                                   │
│                                                                │
│ Court or tribunal name                                         │
│ [ Newport Magistrates' Court                                 ] │
│                                                                │
│ Welsh court or tribunal name                                   │
│ [ Llys Ynadon Casnewydd                                      ] │
│                                                                │
│ Email address (optional)                                       │
│ [                                                            ] │
│                                                                │
│ Contact number (optional)                                      │
│ [                                                            ] │
│                                                                │
│ [ Continue ]                                                   │
└────────────────────────────────────────────────────────────────┘
```

- **Location ID (add):** `#locationId`, `inputmode="numeric"`. Required; a whole number from 1 to 2147483647; not already used by a court. The hint shows the highest ID in use (`MAX(location_id)`). There is no reserved range and no sequence (report §4.1, Q13).
- **Location ID (update):** shown as text, not an input. It cannot be changed. The heading is "Update <court name>".
- **Names:** English and Welsh are both required, must contain no HTML tags, and must not be used by another court (case-insensitive). On update, the court's own names are allowed.
- **Email and contact number:** optional. They must contain no HTML tags, and the email must be a valid format. An empty value is stored as null; on update, clearing a value removes it.
- Trim and collapse whitespace on all text fields.

### Page 2: Regions

```text
┌────────────────────────────────────────────────────────────────┐
│ < Back                                                         │
│                                                                │
│ Regions                                                        │
│ Select all that apply                                          │
│ [x] Wales   [ ] South West   [ ] London   ...                  │
│                                                                │
│ [ Continue ]                                                   │
└────────────────────────────────────────────────────────────────┘
```

- Checkboxes from `listRegions()`. At least one is required (fieldset error).
- A single ticked box posts a string, which must be turned into an array. The server rejects unknown region IDs.

### Page 3: Sub-jurisdictions

```text
┌────────────────────────────────────────────────────────────────┐
│ < Back                                                         │
│                                                                │
│ Sub-jurisdictions                                              │
│ Civil       [ ] Civil Court   [ ] County Court                 │
│ Crime       [x] Magistrates Court   [ ] Crown Court            │
│ Family      [ ] Family Court                                   │
│ Tribunal    [ ] Employment Tribunal   ...                      │
│                                                                │
│ [ Continue ]                                                   │
└────────────────────────────────────────────────────────────────┘
```

- Checkboxes grouped by jurisdiction, from `listJurisdictionsWithSubJurisdictions()`. At least one is required, and the server rejects unknown IDs.
- Checkbox IDs must be unique across groups (see the duplicate checkbox ID finding in the accessibility audit).

### Page 4: Provenance reference (optional)

```text
┌────────────────────────────────────────────────────────────────┐
│ < Back                                                         │
│                                                                │
│ ┌─ Provenance reference (optional) ──────────────────────────┐ │
│ │ Provenance                                                 │ │
│ │ ( ) SNL  ( ) COMMON_PLATFORM  ( ) CP_CATH  ( ) PDDA        │ │
│ │ Provenance location ID                                     │ │
│ │ [            ]                                             │ │
│ │ Location type                                              │ │
│ │ ( ) VENUE  ( ) REGION  ( ) OWNING_HEARING_LOCATION         │ │
│ │ ( ) NATIONAL                                               │ │
│ └────────────────────────────────────────────────────────────┘ │
│                                                                │
│ [ Continue ]                                                   │
└────────────────────────────────────────────────────────────────┘
```

- Provenance and location type are **radios**, with values from `LOCATION_REFERENCE_PROVENANCES` and `LOCATION_REFERENCE_TYPES` (Q11). The server rejects values outside these lists.
- The reference is optional: leaving all three fields empty is accepted. A reference that is started needs all three fields, and each missing field gets its own error.
- The `(provenance, provenance location ID)` pair must not already belong to another court. The error links to `#provenanceLocationId`.
- **Update only:** the court's existing references are shown above the fieldset in a table with a **Remove** checkbox on each row. One new reference can be added per save; to add more, the admin goes through the update journey again (Q6).

### Page 5: Check your answers

- A GOV.UK summary list of every answer: location ID, names, email, contact number, regions, sub-jurisdictions, and the provenance reference (or "None"). On update it also lists the references being removed.
- Every row except the update journey's location ID has a **Change** link back to its page. After a change, the journey returns to this page.
- Button: **Add court** (add) or **Save changes** (update).
- On submit, all validation runs again on the server, because another admin may have used the ID, a name or the reference since page 1. A clash sends the admin back to the page with the problem, with the error shown and every answer kept.

### Page 6: Confirmation

```text
┌────────────────────────────────────────────────────────────────┐
│ ┌────────────────────────────────────────────────────────────┐ │
│ │                    Court added                             │ │
│ │          Newport Magistrates' Court                        │ │
│ │              Location ID: 390                              │ │
│ └────────────────────────────────────────────────────────────┘ │
│                                                                │
│ ┃ This court has no provenance reference yet, so lists from    │
│ ┃ upstream systems cannot be matched to it. Add one with       │
│ ┃ "Update a court or tribunal".                                │
│                                                                │
│ Add another court                                              │
│ Back to reference data                                         │
└────────────────────────────────────────────────────────────────┘
```

- A panel with the court name and ID ("Court added" or "Court updated").
- The inset text appears only when the court has no provenance reference after the save.
- The journey session is cleared after the save, and the confirmation is shown with POST-redirect-GET, so refreshing the page does not save the court again. Without a confirmation in the session, the page redirects to `/reference-data`.

## Technical scope

### Service (from spike ticket 1)

- `libs/system-admin-pages/src/court-maintenance/service.ts` exports `validateCourt()`, `createCourt()` and `updateCourt()`, which return field error keys (for example `{ field: "locationId", key: "locationIdInUse" }`). Export them from `libs/system-admin-pages/src/index.ts`.
- `queries.ts`:
  - case-insensitive name lookups that exclude the court's own ID;
  - an ID-in-use lookup, and `findHighestLocationId()` for the page 1 hint;
  - a **create** transaction that writes `location` with the admin's ID, `location_region`, `location_sub_jurisdiction` and zero or one `location_reference`;
  - an **update** transaction that updates `location`, replaces its regions and sub-jurisdictions using `updateLocationJurisdictions()` (`jurisdiction-management/queries.ts`), and removes the ticked references and adds at most one new one. It does **not** delete and re-create every reference, as `upsertLocations()` does.
- Map a P2002 error by `meta.target` to a field error: `location_pkey` → `locationId`; `name`, `welsh_name` and `(provenance, provenance_location_id)` → their fields. A unique clash is never a 500.
- Add `AuditLogAction.ADD_COURT = "Add court"` and `UPDATE_COURT = "Update court"`. Set `req.auditMetadata` with `entityInfo: "Name: …, Location ID: …"`, as `add-region` does.
- No schema change.

### Pages

- In `apps/web/src/pages/(system-admin)/`, following the `configure-list-type-*` multi-step pattern. Suggested names:
  - add: `add-court`, `add-court-regions`, `add-court-sub-jurisdictions`, `add-court-provenance`, `add-court-check`, `add-court-success`;
  - update: `update-court-search`, then the same steps with an `update-court` prefix.
  - The two journeys should share templates, validation and content where possible, and differ only in mode.
- Each page has `index.ts` (`GET`/`POST` `RequestHandler[]`), `index.njk`, `en.ts`, `cy.ts`, `index.test.ts` and `index.njk.test.ts`.
- **Session:** add the journey state (for example `addCourt` and `updateCourt`) and the confirmation key to `apps/web/src/session.ts`. A deep link to page 2 onwards without journey state redirects to the journey's first page.
- Field hints are placeholders until content design checks them (Q11).

### Out of scope

- Seed and deploy guards from spike ticket 1: the `location-data.ts` freeze test, the fail-loudly realign, the `DO` block for reference clashes in `generate-seed-sql.ts`, and the CLAUDE.md item 7 update. These are tracked separately.
- Renumbering the seeded courts to legacy IDs (S4).
- Removing `location-jurisdiction-manage`, which also edits a court's regions and sub-jurisdictions. It stays as it is.
- A draft state: a new court is public as soon as it is saved (Q5).

## Acceptance criteria

### Add

- [ ] The `/reference-data` hub has an "Add a court or tribunal" tile that starts the journey at page 1.
- [ ] Page 1 shows the highest location ID in use in the location ID hint.
- [ ] An ID already in use gives "Location ID <id> is already used by <court name>", linked to `#locationId`, and every other answer is kept.
- [ ] A missing or non-numeric ID, or an ID outside 1–2147483647, gives a field error.
- [ ] A name or Welsh name already used by another court, in any case, gives an error linked to `#name` or `#welshName`.
- [ ] `<script>` or other HTML in any text field gives a field error.
- [ ] Continuing from page 2 or page 3 with nothing ticked gives a fieldset error.
- [ ] On page 4, a provenance with no ID or type gives an error on each missing field. A fully empty reference is accepted.
- [ ] A reference already held by another court (for example `(SNL, "104")`) gives an error linked to `#provenanceLocationId`.
- [ ] Check your answers shows every answer, and each Change link returns to the right page and then back to check your answers.
- [ ] If another admin takes the ID, a name or the reference before submit, the admin is sent back to the page with the problem, the error is shown and nothing is written.
- [ ] Submitting creates the court, its regions, sub-jurisdictions and optional reference in one transaction. If any write fails, no rows remain.
- [ ] The confirmation panel shows the name and ID. The inset text shows only when no reference was added.
- [ ] Refreshing the confirmation page does not add the court again.
- [ ] `ADD_COURT` is recorded in the audit log.
- [ ] The new court appears in the public A–Z in English and Welsh.

### Update

- [ ] The `/reference-data` hub has an "Update a court or tribunal" tile that starts at the court search.
- [ ] After a court is chosen, pages 1–4 are pre-filled with its current details, and the location ID is shown as text, not an input.
- [ ] The court's own names are accepted; another court's name gives an error linked to `#name`.
- [ ] Clearing the email or contact number removes it.
- [ ] Ticking "Remove" on a reference deletes only that reference. Unticked references and the court's metadata are not changed.
- [ ] A new reference that belongs to another court gives an error linked to `#provenanceLocationId`.
- [ ] If the court is deleted during the journey, the admin sees "Court not found" with a link back to the search.
- [ ] Opening an `update-court-*` page without journey state redirects to the search page.
- [ ] `UPDATE_COURT` is recorded in the audit log.

### Both

- [ ] Every page works in Welsh with `?lng=cy`, and the `en` and `cy` keys match.
- [ ] A user without `SYSTEM_ADMIN` is refused on every `GET` and `POST`, and nothing is written.
- [ ] Tampered POSTs (an unknown region or sub-jurisdiction ID, or a provenance or type outside the allowed values) are rejected on the server.
- [ ] Every page passes axe, including in error states, and the journey can be completed using only the keyboard.

## Testing

- Unit tests for the service (validation, P2002 mapping, create and update transactions), the controllers and the templates (`*.njk.test.ts` with `@hmcts/test-support`).
- E2E (`@nightly`), one journey for each mode:
  - **Add:** dashboard → `/reference-data` → add journey. Along the way, submit page 1 empty and check that the error summary links work, enter an ID in use, switch to Welsh on an error, run axe on an error state, use Change from check your answers, and save. Then check the panel, the public A–Z, and `ADD_COURT` in `/audit-log-list`. Use a prefixed name and an unused ID from the CSV E2E range (80000–89999), found the way `location-csv.ts` does, so teardown removes it.
  - **Update:** search, change the contact number, remove a reference, add a reference, check validation and Welsh along the way, run axe, and save. Then check the change on the court and `UPDATE_COURT` in the audit log. Create the court through test-support's generated-ID path.
  - Include the unauthorised-user check in one of these journeys.

## Notes and risks

- A rename of one of the 27 seeded courts is reverted by the deploy seed on the next release. This is accepted (Q14); the names stay editable.
- Admins choose IDs. Legacy courts must be loaded before these forms are used in production, and new IDs must be above the highest legacy ID (report §4.1).
- Moving from the spike's single page to a multi-page journey adds session state, a check your answers page and Change-link handling. Allow for this above the spike's estimate of 2 + 2.5–3.5 days (forms) and 2 days (service).

Part of #1078.


## Comments

No comments on this issue.
