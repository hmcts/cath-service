## Implementation Tasks

### 0. Prerequisite
- [x] Confirm #1349 (PR #1992) status. Branch from `feature/1349-communication-banner`, or from `master` once #1992 has merged (Clarification 10). Check that `libs/user-communication` and the `user_communication` migration are present

### 1. Lib: `@hmcts/user-communication` management functions
- [x] Add `@hmcts/location` and `@hmcts/account` as `workspace:*` dependencies in `libs/user-communication/package.json`
- [x] `model.ts`: add `COMMUNICATION_PROVENANCES`, `MAX_MESSAGE_LENGTH`, `UserCommunicationInput`, `UserCommunicationRecord`, `UserCommunicationSession`
- [x] `management-queries.ts`: `findAllCommunications`, `findCommunicationById`, `createCommunication`, `updateCommunication`, `deleteCommunication` (explicit `select`; P2025 → `null`)
- [x] `management-queries.test.ts`: Prisma call shapes, P2025 handling, other errors rethrown
- [x] `validation.ts`: `parseCommunicationForm` (trim, Welsh blank → null, checkbox normalisation, location ID parsing) and `validateCommunication` (error codes in plan section 3, one batched location existence check, sub-jurisdiction existence)
- [x] `validation.test.ts`: one `it` per error code; other types' inputs ignored and cleared; parsing edge cases
- [x] `management-service.ts`: `listCommunications` (batched location and sub-jurisdiction name resolution, `isFound`), `getCommunication` (UUID guard), `saveCommunication` (create/update; only the chosen type's target array is kept), `removeCommunication`
- [x] `management-service.test.ts`: one location query for many rows, unresolved IDs, non-UUID → no Prisma call, create vs update, validation short-circuit, update/delete of a missing row
- [x] Export the service functions, constants and types from `src/index.ts`. Do not export the raw queries

### 2. Audit log
- [x] Add `CREATE_USER_COMMUNICATION`, `UPDATE_USER_COMMUNICATION`, `DELETE_USER_COMMUNICATION` to `AuditLogAction` in `libs/system-admin-pages/src/audit-log/logger.ts`, in alphabetical order

### 3. System Admin Dashboard tile
- [x] Add the "User Communication Management" tile (`/user-communication-management`) to `system-admin-dashboard/en.ts` and `cy.ts` (Welsh placeholder)
- [x] Update `system-admin-dashboard/index.test.ts` to assert the tile and href

### 4. Page: `/user-communication-management` (list)
- [x] `index.ts`: SYSTEM_ADMIN guard; `listCommunications()`; map role and provenance codes to labels from content
- [x] `index.njk`: heading, "Add communication" button link, `govukTable` (Type, Sent to, Message (English), Message (Welsh), Last updated, Actions with visually hidden context), empty state. No `| safe` on message content
- [x] `en.ts` / `cy.ts`
- [x] `index.test.ts`: role guard, render data, Welsh locale
- [x] `index.njk.test.ts`: rows, empty state, link hrefs and hidden text, "(not found)" target, `<script>` message escaped, Welsh, key parity

### 5. Page: `/user-communication-details` (add / change)
- [x] `index.ts`: GET (no id → empty form; `?id=` → prefill, 404 if missing or invalid); POST → `saveCommunication`; on errors re-render with mapped `t.errors[code]`, `href: "#field"` and kept input; on success set the session operation and `req.auditMetadata`, then redirect to success (keep `?lng=cy`)
- [x] `index.njk`: type radios with conditional reveals (role checkboxes, provenance checkboxes, location IDs input with hint, sub-jurisdiction checkboxes), two `govukCharacterCount` (maxlength 1000), error summary, add/change heading and button text, cancel link
- [x] `en.ts` / `cy.ts`, including all error messages, type/role/provenance labels
- [x] `index.test.ts`: role guard on GET and POST, create vs update, 404 on unknown or invalid id, validation re-render, update of a row deleted meanwhile → 404, audit metadata only on success, `lng=cy` redirect
- [x] `index.njk.test.ts`: reveal markup, checked and prefilled state on change, inline errors and error summary, Welsh, key parity

### 6. Page: `/user-communication-delete`
- [x] `index.ts`: GET with `?id=` (404 if missing or invalid) showing a summary; POST no selection → error; "no" → list; "yes" → `removeCommunication` (404 if already gone), set session operation and audit metadata, redirect to success
- [x] `index.njk`: `govukSummaryList`, H1 question, Yes/No radios with visually hidden legend, error summary
- [x] `en.ts` / `cy.ts`
- [x] `index.test.ts`: role guard, each branch above
- [x] `index.njk.test.ts`: summary content, error state, Welsh, key parity

### 7. Page: `/user-communication-success`
- [x] `index.ts`: read and clear `session.userCommunication.operation`; redirect to the list if absent
- [x] `index.njk`: `govukPanel` per operation, cache-delay note, links to the list and the dashboard
- [x] `en.ts` / `cy.ts`
- [x] `index.test.ts`: each operation, missing session → redirect, session cleared

### 8. E2E (`e2e-tests/tests/system-admin/`)
- [x] Add the new tile to `tileData` in `system-admin-dashboard.spec.ts`
- [x] `user-communication-management.spec.ts` scenario 1: system admin journey (tile → list → add with validation errors → VENUE communication for a test-created court → list and Welsh check → banner on summary-of-publications → change → updated banner → delete with no-selection error and "No" path → "Yes" → row and banner gone), axe checks on the list, form error state and delete page, keyboard activation of Change. Message uses the E2E test prefix for cleanup
- [x] `user-communication-management.spec.ts` scenario 2: CTSC admin sees no tile and is redirected from `/user-communication-management` to `/admin-dashboard`
- [x] Clean up the test court in `afterAll`

### 9. Quality gates
- [x] `yarn lint:fix`, `yarn test`, and `yarn test:e2e:all` for the new spec, all passing from the repo root — lint passes; unit tests pass except the pre-existing, environment-only `apps/web/src/server.test.ts` failure (local `apps/web/certs` switch server.ts to HTTPS); E2E: 4/4 passing for `user-communication-management.spec.ts` and `system-admin-dashboard.spec.ts` (chromium, incl. @nightly). Form-page axe check excludes `aria-allowed-attr` because GOV.UK Frontend's conditional radios set `aria-expanded`
- [ ] Raise the clarifications in plan section 6 with the product owner and content designer. Update the content and validation once answered — needs a human; implemented with the plan's stated assumptions and Welsh placeholders
