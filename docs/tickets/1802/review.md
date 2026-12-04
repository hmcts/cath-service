# Code Review: Issue #1802

Court maintenance: add and update a court or tribunal. This is the second review of the uncommitted work on branch `vibe-1802`. It was done against the code as it stands on 2026-12-04, after the fixes for the first review.

## Summary

The change adds two six-step System Admin journeys, "Add a court or tribunal" and "Update a court or tribunal". Both use one set of templates, validators, content and view models, and `mode` decides which journey you are in. The code is split like this:

- **Business rules** are in `libs/system-admin-pages/src/court-maintenance/`. That covers parsing, pure validation, database uniqueness checks, the create and update transactions, the P2002, P2003 and P2025 mapping, and step navigation.
- **Per-step GET/POST handler factories** are in `apps/web/src/pages/(system-admin)/court-maintenance/`. Each `add-court-*` or `update-court-*` `index.ts` is one line that picks the mode.

The three confirmed decisions in plan §6 are all implemented:

- **One update transaction.** `replaceLocationJurisdictions(tx, …)` is extracted (`jurisdiction-management/queries.ts:183-204`), and `updateLocationJurisdictions` wraps it with the same behaviour as before.
- **Yes/No on page 4.** Page 4 asks a Yes/No question first. Answering "No" discards the conditional fields (`form-input.ts:28-42`), and the save checks `addReference` again (`service.ts:194`).
- **Welsh placeholders.** Every Welsh string is a `[WELSH TRANSLATION REQUIRED: '…']` placeholder.

Every task in `tasks.md` is ticked, and the code backs that up.

**What I checked myself**

| Check | Result |
|---|---|
| Lint (`biome check` on every changed path, 633 files) | Clean |
| Typecheck (`tsc --noEmit` on `libs/system-admin-pages`) | Clean |
| Unit tests, `@hmcts/system-admin-pages` | 738 passed in 60 files |
| Unit tests, `@hmcts/web` | 4475 passed, 3 skipped, in 424 files |
| E2E (added 2026-12-04, after this review) | `court-maintenance.spec.ts`: **2 passed** against a local stack (SSO test users from `cath-bootstrap-aat`). Run again after the Suggestion 1 fix: 2 passed. |

**Earlier findings**

- **HIGH 1 (P2002 errors showing "undefined") is resolved.**
  - `mapSaveError` (`service.ts:198-212`) now re-runs `validateCourt` after a P2002. The re-validation finds the clash along with the court name and ID the message needs.
  - Both parameterised messages also have a fallback that needs no parameters (`locales/en.ts:7-10,33-36`, with the same keys in `cy.ts`).
  - Tests now assert on the rendered text (`service.test.ts:345-487`, including `not.toContain("undefined")`).
- **HIGH 2 (axe and keyboard evidence) is resolved.** `court-maintenance.spec.ts` now does two things:
  - It runs axe on every page in both journeys, including the error states, the search error and court-not-found.
  - It drives add pages 1–5 by keyboard only, including:
    - the conditional reveal on page 4
    - a Change link
    - the save
  - It also drives the update search by keyboard: typing, arrow key, Enter.
- The `aria-allowed-attr` exemption applies only on the provenance page (`spec.ts:22-27`) and has a comment explaining why.

**Earlier suggestions:** several are still open. They are listed again below where they still apply.

I found no correctness bug that blocks release. What is left is suggestions. The edge case without JavaScript (Suggestion 1) has since been fixed.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. ✅ **RESOLVED (2026-12-04).** **A double submit without JS can tell the admin their own save failed.**
   - **Resolution:** `createCourt` (`service.ts`, `toAddFailureUnlessAlreadySaved`) now treats a `locationIdInUse` clash as already saved when the court holding the ID has the same name and Welsh name as the state. This applies whether validation or the transaction's P2002 finds it. The outcome carries `isAlreadySaved: true`, and `check-handlers.ts` then shows the confirmation without a second `ADD_COURT` audit entry. The duplicate request also writes `addCourtSuccess`, so the panel is no longer lost. `findLocationById` now selects `welshName`. Tests: three in `service.test.ts` and one in `check-handlers.test.ts`.
   - **Where:** `check-handlers.ts:42-74` and `service.ts:198-205`.
   - **How it happens:** `preventDoubleClick` (`add-court-check/index.njk:25`) needs JS. Without it, two quick POSTs both load the session while it still holds `addCourt`.
     - The first request saves the court and clears the journey.
     - The second fails with P2002, and re-validation (correctly) finds "Location ID 390 is already used by Newport Magistrates' Court", which is the court the admin has just added.
     - The second request then writes `addCourt` back with `pendingErrors`. With express-session's last-write-wins, it can also lose `addCourtSuccess`.
   - **Impact:** the admin is shown an error about their own court and may think the add failed. No data is wrong.
   - **Fix:** in add mode, if the P2002 clash is on `locationId` and the court that now holds the ID has the same name and Welsh name as the state, treat it as success. Otherwise, accept the risk and record it.
2. ✅ **RESOLVED (2026-12-04).** The shared content key is now `errorMessages` (`locales/en.ts`, `cy.ts`, `view-models.ts` and the tests). `locales.test.ts` asserts that neither locale has an `errors` key. **The content key `errors` still collided with the template variable `errors`.** This was Suggestion 1 in the first review and is not fixed.
   - **Where:** `locales/en.ts:102` and `cy.ts`, which are spread into every step's `en.ts`/`cy.ts`.
   - **Why it matters:**
     - `renderInterceptorMiddleware` (`libs/web-core/src/middleware/i18n/locale-middleware.ts:110-117`) spreads the selected locale into the template context.
     - The audit middleware (`audit-log/middleware.ts:93`) treats any truthy `options.errors` as a validation failure.
     - Today this only works because every `renderPage` passes `errors: … | undefined` explicitly.
   - **Fix:** rename the key to `errorMessages`.
3. ✅ **RESOLVED (2026-12-04).** The page now has one fieldset, with the h1 legend, hint and error. Each jurisdiction is an `<h2 class="govuk-heading-s">` above a `govukCheckboxes` group without its own fieldset. The template test asserts a single fieldset and no nested fieldset. **Nested fieldsets on the sub-jurisdictions page** (`add-court-sub-jurisdictions/index.njk:32-54`).
   - **Problem:** one outer `<fieldset>` wraps a `govukCheckboxes` fieldset for each jurisdiction. Screen readers announce both legends on every checkbox, and the Design System advises against nesting fieldsets.
   - **Fix:** use one fieldset with an `<h2>` or `<p class="govuk-fieldset__legend--s">` for each group, or get an accessibility specialist to sign it off.
4. ✅ **RESOLVED** (already `autocomplete: "off"` on the branch, checked 2026-12-04). **`autocomplete="email"` and `autocomplete="tel"` on the court's contact fields** (`add-court-details/index.njk:69,80`).
   - **Problem:** these tokens mean the user's own email and phone (WCAG 1.3.5). Browsers will offer to fill in the admin's personal details for a court's contact fields.
   - **Fix:** remove `autocomplete`, or set it to `off`.
5. **The court lookup runs twice on update** (`service.ts:89` and then `service.ts:35`).
   - **Problem:** `validateCourt` checks that the court exists, then `validateCourtDetailsStep` runs the same check again.
   - **Fix:** run the check once, for example with an "already checked" argument.
6. **Non-null assertion `state.locationId!`** (`service.ts:187`).
   - **Why it matters:** it is safe today, because validation runs first, but nothing in the type system enforces that order.
   - **Fix:** narrow the type before calling `toRecordData`, or return `saveFailed` when `locationId` is undefined.
7. **P2003 mapping matches substrings of `JSON.stringify(meta)`** (`unique-constraint.ts:39-45`).
   - **Problem:** `"region"` also matches `location_region_location_id_fkey`.
   - **Fix:** match on the adapter's constraint name or fields, as the P2002 path does.
8. ✅ **RESOLVED (2026-12-04).** The check page `GET` now clears `pendingErrors` (`check-handlers.ts`), with a test in `check-handlers.test.ts`. **Stale `pendingErrors`.**
   - **How it happens:** an admin is sent to a step with a clash error, then goes back to check your answers without resubmitting. If they then use a different Change link, `getNextStepPath` (`journey.ts:77-81`) sends them to the old error step.
   - **Impact:** none on data, because the submit re-validates, but it is confusing.
   - **Fix:** clear `pendingErrors` on `GET` of the check page.
9. **Exports nothing outside the lib uses** (`libs/system-admin-pages/src/index.ts`).
   - **What:** `SubJurisdictionGroup`, `CourtErrorKey`, `CourtField`, `CourtQuestionStep`, `CourtJourneyStep` and `CourtReferenceInput` are exported, but nothing in `apps/` or `e2e-tests/` imports them.
   - **Fix:** drop them (YAGNI). `validateCourt` is also unused outside the lib, but the ticket asks for it to be exported, so keep that one.
10. **Page title and heading differ in update mode.**
    - **Where:** `update-court-details/en.ts`. The `<title>` is "Update a court or tribunal" but the h1 is "Update Newport …". There is also no "Error: " title prefix when the error summary shows.
    - Both are GOV.UK recommendations. Most pages in this repo do not follow them either.
11. ✅ **CHANGED (2026-12-04), names pending content design.** The radios now show a readable name with the code as hint text. The hint is left out where the name and code are the same (SNL, PDDA). The names are in `provenanceNames` and `locationTypeNames` in the court maintenance `en.ts`/`cy.ts`, and are also used on check your answers and in the existing references table. They are placeholders: the codebase disagrees on some names (`CP_CATH` is "CP-CaTH" in `PROVENANCE_LABELS` but "Libra" on the public list pages, and `SNL` is "SNL" there but "ListAssist"), so content design must confirm them. **Raw enum values as radio labels** (`view-models.ts:46-52`).
    - **Problem:** screen readers read out `OWNING_HEARING_LOCATION` and `COMMON_PLATFORM` with their underscores.
    - **Fix:** raise friendlier labels with content design along with the Q11 hints, and keep the enum as the `value`.
12. **The search does not work without JavaScript** (plan clarification 11). A default was taken here, not a product decision. Without JS, a typed name is posted as `locationId` and gives "There are no matching results".
    - **Fix:** an exact-name fallback in `update-court-search/index.ts:33` costs little. Otherwise, get the existing behaviour signed off.
13. **The HTML check may be too broad, and names have no length limit.**
    - `HTML_TAG_REGEX` (`validation.ts:9`) rejects any `<…>`, so a legitimate name such as "Court <Annex>" is refused. That is safe, but tell content design.
    - The name, email and contact number columns are unbounded `text` with no maximum length (plan clarification 8).
14. **Two small E2E clean-ups.** In `expectNoAxeViolationsOnProvenancePage` (`spec.ts:25`):
    - `target-size` is disabled again, but `axeCheck` already disables it.
    - Consider moving this helper into `e2e-tests/utils/axe-helper.ts` as a named, scoped exemption for conditional radios, so other pages can reuse it.

## ✅ Positive Feedback

- **The P2002 fix is the right one.** Re-validating after the clash shows the same message as the normal path. The fallback text is only used if the clash has gone again by then, and tests assert on the rendered text.
- **The update transaction is correctly scoped** (`queries.ts:88-109`):
  - `deleteMany` filters on both `locationId` and the ticked IDs.
  - Removals run before the create, so a reference can be replaced in one save.
  - The returned count drives the inset text.
  - `selectOwnReferenceIds` (`form-input.ts:48-51`) drops any tampered remove IDs that do not belong to this court.
- **Create is a single nested write inside `$transaction`** (`queries.ts:70-85`), so a failed create leaves no rows behind.
- **Tampered input is handled carefully:**
  - `toIdArray` keeps non-numeric IDs as `NaN`, so validation rejects them instead of dropping them.
  - The allowed values come from `LOCATION_REFERENCE_PROVENANCES` and `LOCATION_REFERENCE_TYPES`.
  - Update mode ignores a posted `locationId`.
  - `addReference` must be exactly `yes` or `no`.
- **Journey control is solid:**
  - The deep-link guard sends you to the first incomplete step (`journey.ts:48-57`).
  - Change links are aware of pending errors.
  - The check page re-validates and sends a clash back to the step with the problem, keeping every answer.
  - Confirmation uses PRG with a 303, no-store headers, and a redirect to `/reference-data` when there is no result.
  - Clearing the journey makes a resubmitted check POST harmless (`check-handlers.test.ts:156`).
- **"Court not found" is handled on details POST, provenance GET/POST, check GET/POST and P2025.** It clears the update state before showing the page (`court-journey-session.ts:42-50`).
- **Every GET and POST has `requireRole([USER_ROLES.SYSTEM_ADMIN])` first**, and each page test asserts this.
- **Accessibility details are right:**
  - Sub-jurisdiction checkbox IDs are unique for each jurisdiction.
  - Every error summary href resolves to a real element ID.
  - The Remove checkboxes have visually hidden labels that name the reference.
  - The panel content is autoescaped inside `{% set %}`.
- **The E2E follows the one-test-per-journey rule.** Along the way it covers:
  - error-summary link focus
  - Welsh on errors
  - court-not-found during the journey
  - a reload of the confirmation
  - the A–Z in both languages
  - the audit entries
  - the local admin being refused, with a row-count check

  All names carry the run prefix, so teardown removes them.
- **Template tests are structural.** They use `@hmcts/test-support` and Cheerio, assert conditional rendering both ways, cover Welsh, and check `en`/`cy` key parity (20 page test files).

## Test Coverage Assessment

**Unit tests**

- Every lib module has a co-located test: `form-input`, `journey`, `validation`, `queries`, `service`, `unique-constraint`, `view-models` and `locales`.
- So does every web handler factory: `check`, `details`, `provenance`, `selection` (regions and sub-jurisdictions), `success` and `court-journey-session`.
- Each page has an `index.test.ts`, which checks the role guard and the mode wiring.
- Each owned template has an `index.njk.test.ts`. These cover both modes, apart from sub-jurisdictions, whose template does not depend on mode.

**E2E**

- There are two `@nightly` journeys in `e2e-tests/tests/system-admin/court-maintenance.spec.ts`, as the ticket asks.
- "Clearing email/contact removes it" is only unit-tested (`queries.test.ts`, asserts `email: null`). That is acceptable.

**Accessibility**

- Axe runs on every page in both journeys, including the error states.
- Keyboard-only use is shown for add pages 1–5, a Change link, the save and the update search.
- The update-only Remove checkboxes are not driven by keyboard. They are plain GOV.UK checkboxes, so the risk is low.

**Statement coverage** (`vitest run --coverage` per workspace, 2026-12-04):

| Workspace | Statements | Notes |
|---|---|---|
| `@hmcts/system-admin-pages` | **95.05%** (1654/1740) | The `court-maintenance/` files are 98.5–100% |
| `@hmcts/web` | **95.89%** (5702/5946) | `(system-admin)/court-maintenance/` is 99% |
| `e2e-tests` | n/a | No unit coverage is configured. The change is one helper in `utils/location-csv.ts` plus the spec. |

Every changed workspace is above 80%.

## Acceptance Criteria Verification

The plan §6 decisions apply. "A fully empty reference is accepted" is replaced by answering "No".

### Add

- [x] **The `/reference-data` hub has an "Add a court or tribunal" tile that starts the journey at page 1.**
  - `reference-data/en.ts:30-33` (href `/add-court-details?new=true`)
  - `details-handlers.ts:25-29`
  - `court-maintenance.spec.ts:97-100`
- [x] **Page 1 shows the highest location ID in use in the location ID hint.**
  - `queries.ts:26-29`
  - `details-handlers.ts:74,83`
  - `court-maintenance.spec.ts:101`
- [x] **An ID already in use gives "Location ID <id> is already used by <court name>", linked to `#locationId`, and every other answer is kept.**
  - `service.ts:52-54`
  - `locales/en.ts:7-10`
  - `view-models.ts:9`
  - `court-maintenance.spec.ts:112-118`
- [x] **A missing or non-numeric ID, or an ID outside 1–2147483647, gives a field error.**
  - `validation.ts:63-71`
  - `validation.test.ts`
  - `court-maintenance.spec.ts:106`
- [x] **A name or Welsh name already used by another court, in any case, gives an error linked to `#name` or `#welshName`.**
  - `queries.ts:12-24` (`mode: "insensitive"`)
  - `service.ts:46-47,55-56`
  - `view-models.ts:10-11`
- [x] **`<script>` or other HTML in any text field gives a field error.**
  - `validation.ts:9,19,77,84,101`
  - `validation.test.ts`
- [x] **Continuing from page 2 or page 3 with nothing ticked gives a fieldset error.**
  - `validation.ts:31-43`
  - `add-court-regions/index.njk:26-35`
  - `add-court-sub-jurisdictions/index.njk:32-41`
  - `court-maintenance.spec.ts:148-149,160-161`
- [x] **On page 4, a provenance with no ID or type gives an error on each missing field. A fully empty reference is accepted.** Per plan §6, answering "No" replaces the empty reference.
  - `validation.ts:45-61`
  - `form-input.ts:28-42`
  - `court-maintenance.spec.ts:176-189`
- [x] **A reference already held by another court (for example `(SNL, "104")`) gives an error linked to `#provenanceLocationId`.**
  - `service.ts:78-83`
  - `view-models.ts:18`
  - `court-maintenance.spec.ts:339-344`, which uses a prefixed clashing court because no seeded court holds `(SNL, "104")`
- [x] **Check your answers shows every answer, and each Change link returns to the right page and then back to check your answers.**
  - `view-models.ts:54-88`
  - `journey.ts:76-88,102-104`
  - `court-maintenance.spec.ts:193-208`
- [x] **If another admin takes the ID, a name or the reference before submit, the admin is sent back to the page with the problem, the error is shown and nothing is written.**
  - `service.ts:104-108,198-205`
  - `check-handlers.ts:52-61`
  - `check-handlers.test.ts:123,242`
  - `service.test.ts:345-487`
- [x] **Submitting creates the court, its regions, sub-jurisdictions and optional reference in one transaction. If any write fails, no rows remain.**
  - `queries.ts:70-85` (a single nested create inside `$transaction`)
  - `queries.test.ts`
- [x] **The confirmation panel shows the name and ID. The inset text shows only when no reference was added.**
  - `add-court-success/index.njk:11-20`
  - `success-handlers.ts:28-30`
  - `court-maintenance.spec.ts:213-217,360`
- [x] **Refreshing the confirmation page does not add the court again.**
  - `check-handlers.ts:70-73` (state cleared, then a 303)
  - `check-handlers.test.ts:156`
  - `court-maintenance.spec.ts:219-221`
- [x] **`ADD_COURT` is recorded in the audit log.**
  - `audit-log/logger.ts:4`
  - `check-handlers.ts:65-69`
  - `court-maintenance.spec.ts:230`
- [x] **The new court appears in the public A–Z in English and Welsh.**
  - `court-maintenance.spec.ts:224-227`

### Update

- [x] **The `/reference-data` hub has an "Update a court or tribunal" tile that starts at the court search.**
  - `reference-data/en.ts:36-39`
  - `court-maintenance.spec.ts:267-269`
- [x] **After a court is chosen, pages 1–4 are pre-filled with its current details, and the location ID is shown as text, not an input.**
  - `service.ts:141-161`
  - `add-court-details/index.njk:28-32`
  - `add-court-provenance/index.njk:27-63` (the existing references table)
  - `court-maintenance.spec.ts:302-336`
- [x] **The court's own names are accepted; another court's name gives an error linked to `#name`.**
  - `service.ts:41,46-47`
  - `court-maintenance.spec.ts:309-311,320-322`
- [x] **Clearing the email or contact number removes it.**
  - `queries.ts:94` (`|| null`)
  - `queries.test.ts`
- [x] **Ticking "Remove" on a reference deletes only that reference. Unticked references and the court's metadata are not changed.**
  - `queries.ts:99-101`
  - `form-input.ts:48-51`
  - `court-maintenance.spec.ts:338,371-372`
- [x] **A new reference that belongs to another court gives an error linked to `#provenanceLocationId`.**
  - `service.ts:82-83`
  - `court-maintenance.spec.ts:339-344`
- [x] **If the court is deleted during the journey, the admin sees "Court not found" with a link back to the search.**
  - `court-journey-session.ts:42-50`
  - `update-court-search/court-not-found.njk:8-12`
  - `court-maintenance.spec.ts:276-285`
- [x] **Opening an `update-court-*` page without journey state redirects to the search page.**
  - `journey.ts:48-51`
  - `check-handlers.test.ts:173`
  - `court-maintenance.spec.ts:263-264`
- [x] **`UPDATE_COURT` is recorded in the audit log.**
  - `logger.ts:28`
  - `check-handlers.ts:67`
  - `check-handlers.test.ts:199`
  - `court-maintenance.spec.ts:374`

### Both

- [x] **Every page works in Welsh with `?lng=cy`, and the `en` and `cy` keys match.**
  - `locales/locales.test.ts`
  - The key-parity and Welsh render tests in 20 page test files
  - `court-maintenance.spec.ts:121-128,312-316`
- [x] **A user without `SYSTEM_ADMIN` is refused on every `GET` and `POST`, and nothing is written.**
  - `requireRole` comes first in every factory, for example `check-handlers.ts:110-111` and `update-court-search/index.ts:47-48`
  - 85 role-guard assertions across the page tests
  - `court-maintenance.spec.ts:233-244`
- [x] **Tampered POSTs (an unknown region or sub-jurisdiction ID, or a provenance or type outside the allowed values) are rejected on the server.**
  - `form-input.ts:12-16`
  - `validation.ts:35,42,94,111-113`
  - `service.ts:60-66`
  - `service.test.ts`
- [x] **Every page passes axe, including in error states, and the journey can be completed using only the keyboard.**
  - Axe runs on every page, including the error states: `court-maintenance.spec.ts:109,128,147,150,159,162,172,175,185,199,218,270,273,283,316,327,331,337,345,355,361`.
  - Keyboard-only use covers add pages 1–5 and the save (`spec.ts:131-211`) and the update search (`spec.ts:290-299`).

**Tally:** 29 met, 0 partial, 0 unmet, out of 29.

## Next Steps

- [x] Decide on the double-submit case without JS (Suggestion 1): a clash with the admin's own just-saved court is now treated as success.
- [x] Rename the `errors` content key to `errorMessages` (Suggestion 2).
- [x] Fix the court-contact `autocomplete` attributes (Suggestion 4).
- [x] Restructure the nested fieldsets (Suggestion 3).
- [x] Clear stale `pendingErrors` on the check page `GET` (Suggestion 8).
- [x] E2E helper fix: `expectAuditEntry` now waits for `/audit-log-detail` before checking the entry. `isVisible()` does not wait, so the check could run on the list page and miss an entry that existed.
- [ ] Get product decisions on the open clarifications where defaults were taken: 1, 4, 6, 8, 9, 10, 11 and 13.
- [x] Run the two `@nightly` journeys against a local stack and record the result before merging: 2 passed (2026-12-04).

## Overall Assessment

**APPROVED** (advisory)

Both HIGH findings from the first review are fixed and have tests. All 29 acceptance criteria have evidence. Both changed workspaces are about 95% statement coverage. Lint and typecheck are clean. What is left is suggestions. The most useful are the double-submit edge case without JS, the `errors` key collision, and two accessibility refinements (the nested fieldsets and the `autocomplete` tokens). Approval assumed the E2E spec would pass. It has since been run locally on 2026-12-04, and both journeys pass.
