# Code Review: Issue #1351

## Summary

#1351 adds System Admin pages to view, add, change and delete `user_communication` rows. It builds on the #1349 baseline (the `user_communication` table and `@hmcts/user-communication`). Scope reviewed: the uncommitted working tree on `feature/1351-user-communication-management`.

- **Lib (`libs/user-communication`)**: `management-queries.ts` holds the Prisma CRUD. `validation.ts` parses and validates the form. `management-service.ts` lists rows with targets resolved in batch, guards UUIDs, saves and removes. `display.ts` and `locales/en.ts` / `locales/cy.ts` hold shared labels. `model.ts` gains new types and constants.
- **Pages (`apps/web/src/pages/(system-admin)/`)**: `user-communication-management` (list), `user-communication-details` (add, or change with `?id=`), `user-communication-delete` (confirm) and `user-communication-success` (panel). Every GET and POST is guarded with `requireRole([USER_ROLES.SYSTEM_ADMIN])`.
- **Dashboard tile**: "User Communication Management" added in `en.ts` / `cy.ts`.
- **Audit**: three new `AuditLogAction` values. Controllers set `req.auditMetadata` only after a successful mutation.
- **E2E**: one admin journey test (tile → list → add with validation → banner → change → delete) and one CTSC access-denied test. `axe-helper.ts` gains an `extraDisabledRules` parameter.

Checks run during this review:
- Biome check on all new and changed files: clean.
- `tsc --noEmit` for `libs/user-communication` and `apps/web`: no errors in the new code.
- `libs/user-communication`: 120/120 unit tests pass.
- `libs/system-admin-pages`: 606/606 pass.
- New web page tests: 78/78 pass.
- Full `apps/web` run: 4915 pass. 1 fails: the known, unrelated `src/server.test.ts` HTTPS/certs failure.

The code is well structured and secure. I found no correctness bugs. The last acceptance criterion ("endpoints in account-management") is met by in-process lib functions; plan Clarification 1 was resolved on 2026-12-10 to accept this, matching #1349's decision.

## 🚨 CRITICAL Issues

None found.

I checked for authZ gaps, injection, XSS, unsafe `| safe`, sensitive data in logs and Prisma misuse. Nothing turned up:
- Every exported handler array starts with the SYSTEM_ADMIN guard.
- Message output is autoescaped everywhere. Template tests assert that a `<script>` message renders as text.
- Ids are checked against a UUID pattern before any query.
- Location and sub-jurisdiction IDs are bounded to Postgres int4.
- Audit `entityInfo` holds only the id and type, never the message text.

## ⚠️ HIGH PRIORITY Issues

None. The original item (AC 7, "endpoints in account-management") was resolved on 2026-12-10: in-process lib functions are accepted, matching #1349's decision (plan.md section 6, Clarification 1).

## 💡 SUGGESTIONS

1. **The `aria-allowed-attr` exemption is justified, but it is wider than it needs to be** (`e2e-tests/tests/system-admin/user-communication-management.spec.ts:13,67`)
   - Justified: `node_modules/govuk-frontend/dist/govuk/components/radios/radios.mjs:64` sets `aria-expanded` on the radio `<input>`, which axe-core 4.13 flags. That markup comes from GOV.UK Frontend 6.2.0.
   - The helper change is also justified, and it is backwards compatible. `disableRules` does replace earlier calls. Existing specs already work around this by re-listing `target-size`, for example `summary-of-publications.spec.ts:263` and `view-option.spec.ts:49`.
   - The problem: disabling the rule for the whole page would also hide a real `aria-allowed-attr` violation anywhere else on the most complex form in this change.
   - Better: keep the rule on and exclude only the affected inputs. For example, run the scan with `.exclude(".govuk-radios__conditional")`, or filter the `aria-allowed-attr` violations whose nodes are `.govuk-radios__input[aria-expanded]`. Optionally, migrate the existing `axeCheck(page).disableRules([...])` callers to the new parameter so the replace trap stays in one place.

2. **The hidden link text points at a number users cannot see** (`user-communication-management/index.njk:45,48`)
   - "Change communication 3" refers to a row number that is not shown anywhere on the page. It meets WCAG 2.4.4 only because of the table context.
   - Better: use something meaningful in the hidden span, such as the type and the first words of the message.

3. **The delete page asks its question twice** (`user-communication-delete/index.njk:26,55-59`)
   - The h1 and the visually hidden legend use the same text, so screen readers announce the question twice.
   - Better: keep the summary list, put the h1 above it, and use a shorter legend. Alternatively, follow the GOV.UK pattern of making the legend the page heading.

4. **Type assertions instead of a type guard** (`management-queries.ts:28,37`)
   - `rows as UserCommunicationRecord[]` trusts that `communication_type` holds a known value. A row written outside the form, such as through the test-support route or a manual SQL fix, makes `formatCommunicationType` (`display.ts:16`) return `undefined`. That gives a blank Type cell and a blank delete summary.
   - Better: use `isCommunicationType` (already in `validation.ts:32`) to filter the rows or map unknown types to a fallback label.

5. **P2025 detection** (`management-queries.ts:70`)
   - `(error as { code?: string }).code` throws a `TypeError` if the thrown value is `null` or not an object.
   - Better: `error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025"` is type-safe and needs no assertion.

6. **No limit on the number of location IDs** (`validation.ts:20,78-93`)
   - One submission can carry thousands of IDs, all sent to `getLocationsByIds` in a single `IN` query. The route is admin-only and body size is limited globally, so the risk is low.
   - Better: a sensible cap (for example 50), with its own error code, would also stop accidental pastes.

7. **Entering venues by ID is hard to use** (`user-communication-details/index.njk:70-81`)
   - Admins must know internal numeric location IDs. This is plan Clarification 4, still open.
   - Better: consider the existing location autocomplete once the clarification is answered. The lib already accepts an ID list, so only the page would change.

8. **Session typing** (`user-communication-details/index.ts:58`, `user-communication-delete/index.ts:48`, `user-communication-success/index.ts:10`)
   - `req.session as UserCommunicationSession` casts between types that are not related. Several libs instead augment `express-session` `SessionData`, for example `libs/subscriptions/src/session.ts:1`. That removes the cast and keeps `Session` methods typed.
   - This cast pattern is also used elsewhere in `(system-admin)`, so it is optional.

9. **The page title has no "Error:" prefix when validation fails** (`libs/web-core/src/views/components/page-title.njk`)
   - GOV.UK guidance is to prefix the `<title>` with "Error: " when a form has errors. This gap is repo-wide and not introduced here. Fixing it once in `page-title.njk` (when `errors` is set) would cover these pages and all others.

10. **Open content items**
    - All Welsh strings are `[WELSH TRANSLATION REQUIRED]` placeholders. That follows the repo convention, but they need translating before release.
    - The role and provenance labels (Clarification 9), the 1,000-character limit (Clarification 3) and the tile description (Clarification 2) are assumptions waiting for sign-off.

## ✅ Positive Feedback

- **Clear layering**: controllers only parse, call the lib, and render or redirect. Validation, normalisation and Prisma access sit in `libs/user-communication`. Raw query functions are not exported from `index.ts`, which follows the CLAUDE.md "don't export to test" rule.
- **No N+1 queries**: `withTargets` (`management-service.ts:91-104`) makes at most one location query and one sub-jurisdiction query for the whole list, run in parallel, and only when needed.
- **Defensive validation**:
  - UUID guard before Prisma on a `@db.Uuid` column (`management-service.ts:24,38,56`).
  - int4 upper bound (`validation.ts:7`).
  - CRLF normalisation so the length check matches what users see (`validation.ts:46`).
  - Tampered checkbox values are rejected.
  - Targets for types other than the chosen one are cleared on save (`management-service.ts:138-148`).
- **Concurrency handled**: P2025 is mapped to 404 on update and delete, covering two admins working on the same row.
- **Accessibility**:
  - GOV.UK components are used throughout.
  - The error summary links resolve to the first radio or checkbox id and the `locationIds` input. The E2E test asserts that focus moves to the field (`spec.ts:68-69`).
  - The details form passes `errors: undefined` rather than `[]` when it is valid, and the comment explains why. That stops the layout suppressing the banner and stops the audit middleware misreading the result.
  - Character count text is localised.
  - Without JavaScript, all conditional reveals are shown and the server ignores inputs for other types.
- **Audit**: metadata is set only on success, and the unit tests assert both success and failure (`user-communication-delete/index.test.ts:158,172,200`, `user-communication-details/index.test.ts:150,166,211`).
- **Tests**:
  - AAA structure throughout.
  - Template tests use `@hmcts/test-support` with Cheerio structural assertions.
  - `en`/`cy` key parity is checked in every page's template test.
  - XSS rendering is tested on all three templates.
  - The E2E journey is a single, parallel-safe test that uses a court the test creates itself. Prefixed messages are removed by the existing `deleteUserCommunications` cleanup (`libs/test-support/src/test-data-cleanup.ts:208`).

## Test Coverage Assessment

**Unit tests**: thorough. Every validation error code has its own test. Batched resolution, the UUID guard, create vs update, and P2025 handling are covered. Every controller has role-guard assertions for GET and POST, and the branches for 404, the Welsh locale, `lng=cy` redirects and session set/clear are covered.

**E2E tests**:
- The admin journey covers:
  - the tile
  - list, add, change and delete
  - all the validation paths
  - Welsh, checked with `?lng=cy` on the list page
  - the real banner appearing and disappearing on `summary-of-publications`
  - keyboard activation of Change
- The CTSC test checks the redirect for users who are not system admins.
- The run you reported passed (4/4, chromium). I did not re-run it.

**Accessibility tests**: axe runs inline on the list, on the form in its error state, and on the delete page. The `aria-allowed-attr` exemption is valid but broad (Suggestion 1). Axe does not run on the success page; that is low risk because it is a single panel.

**Statement coverage per changed workspace**:

| Workspace | Statements | How measured |
|---|---|---|
| `libs/user-communication` | **100%** (214/214) | `npx vitest run --coverage` in the workspace |
| `libs/system-admin-pages` | **94.35%** (1387/1470) | `npx vitest run --coverage` in the workspace (only an enum change here) |
| `apps/web`, new user-communication pages | **100%** (95/95), branches 94.2% | `npx vitest run --coverage 'src/pages/(system-admin)/user-communication' 'src/pages/(system-admin)/system-admin-dashboard' --coverage.include='**/user-communication-*/*.ts'` in `apps/web` |
| `apps/web`, whole workspace | not printed | The full run (4915 pass) stops before the summary because of the known `src/server.test.ts` HTTPS/certs failure, which is unrelated to this change. The dashboard change is content only, covered by `system-admin-dashboard/index.test.ts` and `index.njk.test.ts` |
| `e2e-tests` | n/a | Playwright specs, not covered by statement coverage |

The parentheses in `(system-admin)` break `--coverage.include` globs, so the measurement uses `**/user-communication-*/*.ts`.

No measured workspace is below 80%.

## Acceptance Criteria Verification

- [x] 'User Communication Management' tile is created in the System Admin Dashboard
  - `apps/web/src/pages/(system-admin)/system-admin-dashboard/en.ts:64-68`, `cy.ts:64-68`
  - Tested in `system-admin-dashboard/index.test.ts:81-116`, `index.njk.test.ts:40` and `e2e-tests/tests/system-admin/system-admin-dashboard.spec.ts:34`. The E2E journey clicks it at `user-communication-management.spec.ts:42`.
- [x] Only a System Admin is permitted to access the user communication management routes.
  - The guard is on every handler:
    - `user-communication-management/index.ts:25`
    - `user-communication-details/index.ts:100-101`
    - `user-communication-delete/index.ts:81-82`
    - `user-communication-success/index.ts:23`
  - Tested in `user-communication-management/index.test.ts:50` and `user-communication-details/index.test.ts:58`. The CTSC E2E test is at `user-communication-management.spec.ts:149-158`.
- [x] The System Admin can view all current user communication data on the new page.
  - `user-communication-management/index.ts:10-22` → `management-service.ts:18-20`, rendered by `user-communication-management/index.njk:28-78`
  - The E2E test checks the list at `spec.ts:79-83`.
- [x] The System Admin can add new user communication data using the new page.
  - `user-communication-details/index.ts:45-67` → `management-service.ts:37-53` → `management-queries.ts:40-45`
  - E2E at `spec.ts:47-76`.
- [x] The System Admin can update existing user communication data using the new page.
  - `user-communication-details/index.ts:30-43,45-67` (with `?id=`) → `management-queries.ts:47-55`
  - E2E at `spec.ts:96-115`.
- [x] The System Admin can delete user communication data using the new page.
  - `user-communication-delete/index.ts:26-56` → `management-service.ts:55-61` → `management-queries.ts:57-64`
  - E2E at `spec.ts:118-146`.
- [x] The New endpoints created in account-management to perform CRUD operations on the user communication data in database.
  - Full CRUD as in-process lib functions, `management-queries.ts:22-64`, exposed through `management-service.ts:18-61` and `libs/user-communication/src/index.ts:3-14`. cath-service has no account-management service; no HTTP endpoint is built, per plan Clarification 1 (resolved 2026-12-10, plan.md:257), consistent with #1349.

**Tally**: 7 fully met, 0 partially met, 0 not met.

## Next Steps

- [x] Address critical issues (none)
- [x] Fix high priority items (none; Clarification 1 resolved)
- [ ] Consider suggestions, particularly the narrower axe exemption (1), the meaningful hidden link text (2) and the type guard in place of `as` (4)
- [ ] Resolve plan Clarifications 2–9 and replace the Welsh placeholders before release
- [ ] Re-run tests after fixes

## Overall Assessment

**APPROVED** (advisory)

The implementation is high quality, secure, accessible and fully tested, and I found no code defects that block it. All acceptance criteria are met now that Clarification 1 is resolved. The suggestions are optional; Clarifications 2–9 and the Welsh placeholders still need sign-off before release.
