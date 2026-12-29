# Tasks: #1496 System Admin Test Data Clean-up screen

## Implementation Tasks

- [x] 1. Shared gate: in `libs/test-support/src/config.ts`, export `isTestSupportEnabled()`, which returns `NODE_ENV !== "production" || ENABLE_TEST_SUPPORT === "true"`. Use it in place of the inline condition at `apps/web/src/app.ts:230` and `apps/api/src/app.ts:44`. Keep the dynamic `import()` of the routes inside the `if`. Add tests for each env combination (U8).
- [x] 2. `libs/azure-blob/src/blob-client.ts`: make `deleteBlob` return `Promise<boolean>` (true when deleted, false on 404) and update `blob-client.test.ts` (U4).
- [x] 3. Create `libs/test-data-cleanup` (`package.json`, `tsconfig.json`, `src/index.ts`) and register `@hmcts/test-data-cleanup` in the root `tsconfig.json` paths. Add `criteria/model.ts` (`DATA_TYPES`, `CleanupCriteria`) and `criteria/validation.ts` covering:
  - prefix: at least 5 characters and only `[A-Za-z0-9_-]`
  - dates: real dates, and "from" not after "to"
  - data types
  - source systems, validated against the distinct provenance list passed in
  - source system combined with locations or list types

  Add tests (U3).
- [x] 4. Add `matching/where-builders.ts`, one builder per data type, carrying over today's prefix rules and adding the date-range and source-system filters. Collapse the subscription match into one `OR` clause. Artefacts are date-filtered on `lastReceivedDate`. Add `preview/service.ts` (`previewCleanup`, which returns counts, up to 5 samples per type and `excludedByDateFilter`). Add `listSourceSystems()`, which returns the distinct `artefact.provenance` values. Add tests, including the check that an underscore is not a wildcard (U1).
- [x] 5. Add `deletion/blob-deletion.ts` and `deletion/service.ts`:
  - `runCleanup(criteria)`: the current step order, blob deletion before the artefact row, a step for each data type that runs even if another fails, skipping locations and list types after a blob failure, and returning blob counts.
  - `cleanupByPrefix(prefix)`, which runs every data type with no filters.

  Add tests (U2).
- [x] 6. Move `libs/test-support` onto the engine:
  - Add the `@hmcts/test-data-cleanup` dependency.
  - Change `test-data-cleanup.ts` so it keeps only `cleanupStaleRuns`/`findStaleRunPrefixes` and calls the engine's `cleanupByPrefix`.
  - In `routes/test-support/cleanup.ts`, keep the existing 400 and 500 rules and add `blobFiles` to the response.
  - Update `cleanup.test.ts` and `cleanup-stale.test.ts`.
  - Update the `CleanupResponse` type in `e2e-tests/utils/test-support-api.ts`.
- [x] 7. Add `libs/postgres-prisma/prisma/schema/test-data-cleanup.prisma`, with the `TestDataCleanupStatus` enum (`PENDING_APPROVAL`, `REJECTED`, `RUNNING`, `COMPLETED`, `COMPLETED_WITH_ERRORS`) and the `TestDataCleanupRequest` model mapped to `test_data_cleanup_request`. Run `yarn db:migrate:dev --name add_test_data_cleanup_request` and `yarn db:generate`.
- [x] 8. `libs/system-admin-pages`:
  - Add the `@hmcts/test-data-cleanup` dependency.
  - Add four `AuditLogAction` values (`TEST_DATA_CLEANUP_REQUEST`, `TEST_DATA_CLEANUP_APPROVE`, `TEST_DATA_CLEANUP_REJECT`, `TEST_DATA_CLEANUP_RUN`).
  - Create `test-data-cleanup/queries.ts`. Inserting a request also inserts its audit row in one `$transaction`, and approve and reject use atomic `updateMany` status transitions.
  - Create `test-data-cleanup/service.ts`, with `raiseRequest`, `approveAndRun`, `rejectRequest`, `listPending`, `listHistory` (latest 50), `getRequest`, and `getSourceSystemOptions()`. The last one labels the provenance values with `PROVENANCE_LABELS`, falling back to the raw value.
    - Approval and rejection return a discriminated result.
    - `approveAndRun` refuses when any live count is higher than the preview count, and otherwise runs straight away.
    - The requester may reject (withdraw) their own request.
    - Requests never expire.
  - Export them from `src/index.ts`.
  - Add tests (U5).
- [x] 9. Add `libs/system-admin-pages/src/test-data-cleanup/require-test-data-cleanup-enabled-middleware.ts`, where `requireTestDataCleanupEnabled()` calls `next()` when `isTestSupportEnabled()` is true and renders 404 otherwise. In `libs/system-admin-pages/package.json`, move `@hmcts/test-support` from devDependencies to dependencies. Export the middleware and add tests (U8).
- [x] 10. Migration tile: in `apps/web/src/pages/(system-admin)/migration/en.ts` and `cy.ts`, add the "Test data clean-up" tile (`/test-data-cleanup`). In `migration/index.ts`, hide the tile unless `isTestSupportEnabled()` is true. Update `index.test.ts` and `index.njk.test.ts`.
- [x] 11. Add the `apps/web/src/pages/(system-admin)/test-data-cleanup/` search page:
  - inputs: a prefix input, data-type checkboxes, created from/to date inputs and source-system checkboxes (options from `getSourceSystemOptions()`)
  - POST validates, previews, stores `req.session.testDataCleanup` and redirects
  - `en.ts`/`cy.ts`, controller and template tests (U6, U7)
- [x] 12. Add the `test-data-cleanup-preview/` page: a summary list of the counts, a sample records table, a note listing the data types excluded by the date filter, an empty state, the **Delete test data** button, and a redirect when there is no session. Add tests.
- [x] 13. Add the `test-data-cleanup-confirm/` and `test-data-cleanup-requested/` pages:
  - warning text and a retype-prefix input that must match exactly
  - recompute the counts, then call `raiseRequest` with `req.auditMetadata = { shouldLog: false }`
  - a panel with the criteria summary
  - clear the session after the request is raised

  Add tests.
- [x] 14. Add the `test-data-cleanup-requests/` page:
  - a "Waiting for approval" table
  - a "History" table with status tags, who raised and decided, and the deleted counts
  - a rejection success banner

  Add tests.
- [x] 15. Add the `test-data-cleanup-request/[id]/` pages:
  - `index.ts` view: the criteria, the preview counts against the live counts, approve and reject forms, the requester sees inset text in place of the approve button, and 404 for an unknown or invalid id
  - `approve.ts` and `reject.ts` POSTs, mapping each service result to an error message
  - `test-data-cleanup-complete/[id]/`: a panel with the deleted counts, the blob files and any failed steps

  Add tests.
- [x] 16. Add `libs/test-support/src/routes/test-support/test-data-cleanup-requests.ts`, where POST seeds a `PENDING_APPROVAL` request raised by a synthetic admin. Add tests, and add a helper in `e2e-tests/utils/test-support-api.ts`.
- [x] 17. E2E E1 in `e2e-tests/tests/system-admin/test-data-cleanup.spec.ts`: raise a request with validation errors, the empty state, the preview, Welsh, axe, retype mismatch, keyboard submit and the panel, then check self-approval is blocked, withdraw, and check the data still exists.
- [x] 18. E2E E2 in the same spec: seed data and a request from another admin, approve and run, check the counts on the completion panel, check the DB records and the flat file are gone, check history and the Audit Log Viewer entries, and check that re-approving is refused.
- [x] 19. Run `yarn lint:fix`, `yarn test` and `yarn test:e2e` from the root. Check that nothing still imports the old `cleanupByPrefix` from `libs/test-support/src/test-data-cleanup.ts`.

## Implementation notes

- 17, 18: the spec is written (`e2e-tests/tests/system-admin/test-data-cleanup.spec.ts`) but has not been run. Playwright fails to load locally on Node 24.9.0 ("module is not linked"), and an existing spec fails the same way; `.nvmrc` pins 24.22.3, which is not installed here. E1 checks the request and reject audit entries; E2 checks approve and run. The synthetic request route writes no request audit entry, by design.
- 19: `yarn lint:fix`, `yarn lint` and `yarn test` were run. `yarn test:e2e` was not run, for the reason above. Nothing imports `cleanupByPrefix` from `libs/test-support/src/test-data-cleanup.ts`.
- 7: `yarn db:migrate:dev` needs a reset because the local DB has migrations from another branch. So the SQL was generated with `prisma migrate diff` from the HEAD schema to the new schema, and applied with `yarn db:migrate` (`migrate deploy`).


## PROD availability (decision 1, revised)

- [x] 20. Add `isTestDataCleanupEnabled()` to `require-test-data-cleanup-enabled-middleware.ts` (`isTestSupportEnabled() || ENABLE_TEST_DATA_CLEANUP === "true"`, read per request), use it in `requireTestDataCleanupEnabled()`, and export it from `libs/system-admin-pages/src/index.ts`. Tests use `vi.stubEnv` with the real condition.
- [x] 21. Migration tile: `apps/web/src/pages/(system-admin)/migration/index.ts` uses `isTestDataCleanupEnabled()`; update `index.test.ts`.
- [x] 22. Add `ENABLE_TEST_DATA_CLEANUP: 'false'` to `apps/web/helm/values.yaml`, a guard test in `apps/web/helm/values.yaml.test.ts`, and a note in `apps/web/.env.example`.
- [x] 23. Record decision 1 (PROD behind the setting, shipped off) and decision 9 (no prefix guard, accepted risk) in `plan.md`.
- [ ] 24. Before switching it on in PROD (separate change): translate the Welsh placeholders, confirm at least two PROD System Admins, re-check decision 9, then set `'true'` and update the guard test.

## Review fixes

- [x] 25. Review H1 (stuck RUNNING, unaudited run): the run audit entry is now written before the result is saved, the save is retried once, and if both attempts fail `approveAndRun` returns `completion-not-recorded`. The approve page shows "The clean-up ran, but its result could not be saved. The audit log has what was deleted." on the request page, without a refused-attempt audit entry. The request stays `RUNNING`; the run audit is the record.
- [x] 26. Review H2 template defects: the completion page sets `pageTitle` from the outcome so `<title>` matches the h1; request-page refusals link to `#actions` (self-approval), `#status` (not-pending, completion-not-recorded) or `#counts` (counts-increased), and the empty `<div id="actions">` is removed.
- [x] 27. Accessibility: axe-core 4.13 (tags wcag2a/aa, wcag21a/aa, wcag22aa, `target-size` disabled, as in `e2e-tests/utils/axe-helper.ts`) was run in Chromium on all 36 states rendered by the seven pages' template tests, with the app's compiled CSS. `<main>` had no violations. The only findings were layout links left empty by the test renders (header "Sign in", phase-banner "feedback"), which have text in the real app, and one inconclusive contrast check on a long Welsh placeholder header. This does not replace the E2E axe checks, which still need to run.
- [x] 28. E2E runs no longer leave `test_data_cleanup_request` rows behind. `cleanupRunByPrefix()` in `libs/test-support/src/test-data-cleanup.ts` runs the shared `cleanupByPrefix()` and then deletes request rows whose `prefix` starts with the run prefix (LIKE wildcards escaped). `DELETE /test-support/cleanup` and the stale-run sweep both use it, and the sweep also finds runs whose only leftovers are request rows. The response gains `cleanupRequests` (and `cleanupRequestsError`, which returns 500). It stays in test-support, not the shared engine, because on the System Admin screen the request rows are the audit trail. Audit log entries are kept.
