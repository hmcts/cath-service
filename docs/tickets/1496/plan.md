# Technical Plan: #1496 System Admin Test Data Clean-up screen

## 1. Technical Approach

### Strategy

Three layers, each with one job:

1. **Clean-up engine (new lib `@hmcts/test-data-cleanup`)**: the matching and deletion logic that today lives in `libs/test-support/src/test-data-cleanup.ts`, extended with filters, preview (counts and samples) and blob deletion. It has no HTTP, session or audit concerns. Both the existing `DELETE /test-support/cleanup` route and the new screen call it.
2. **Request workflow (in `@hmcts/system-admin-pages`)**: the clean-up request lifecycle (raise, approve, reject, run, list), the four-eyes rule and the audit entries. It lives here because `logAction`/`AuditLogAction` already live in `libs/system-admin-pages/src/audit-log/logger.ts`.
3. **Pages (in `apps/web/src/pages/(system-admin)/`)**: thin controllers, templates and `en.ts`/`cy.ts` content, gated with `requireRole([USER_ROLES.SYSTEM_ADMIN])` and the non-prod gate middleware `requireTestDataCleanupEnabled()`.

### Why a new lib instead of reusing `@hmcts/test-support`

The screen was first planned as non-prod only, available exactly where the test-support routes are mounted, so the question was whether the engine could simply stay in `@hmcts/test-support`. It is now also available in PROD behind `ENABLE_TEST_DATA_CLEANUP` (decision 1), which makes the separate lib a requirement rather than a preference. The conclusion is to **keep the separate `@hmcts/test-data-cleanup` lib**, for two reasons:

- **The gate is per request, not per import.** Pages under `apps/web/src/pages/` are auto-discovered and imported in every environment, including PROD (`apps/web/src/app.ts:227`). Only the test-support *routes* are mounted conditionally. If the workflow service or the pages imported `@hmcts/test-support`, its root export would load the test tooling into the production runtime: the Nunjucks test helpers, `cheerio` and the fixtures.
- **Putting the workflow inside test-support would create a cycle.** The workflow needs `logAction`/`AuditLogAction` from `@hmcts/system-admin-pages`, and `system-admin-pages` already devDepends on `@hmcts/test-support`.

`libs/test-data-cleanup` depends only on `@hmcts/postgres-prisma` and `@hmcts/azure-blob`, which keeps the graph acyclic: `test-support → test-data-cleanup` and `system-admin-pages → test-data-cleanup`.

### Key design decisions

- **One `where` builder per data type, used by preview and by delete.** The preview counts and the run-time deletes come from the same `buildXWhere(criteria)` function, so the counts can only differ if the data changed. Today `deleteSubscriptions` sums three sequential `deleteMany` calls. A single `count` over those three conditions would double-count overlapping rows, so the refactor collapses them into one `OR` where clause used by both `count` and `deleteMany`.
- **Linked records are always included.** As the ticket requires, picking users brings in their subscriptions, and picking locations or list types brings in their artefacts and `LOCATION_ID` subscriptions. Leaving them out would either leave orphans (artefacts have no FK to location) or fail on FK (artefact → list type). The preview shows these linked counts under their own data type.
- **Blobs are deleted before the artefact row, and the deletes are awaited and counted.** `deleteArtefacts` in `libs/publication/src/repository/queries.ts:179` fires blob deletes and does not wait for them or count them, which can't support "counts shown match what was deleted". The engine deletes, per artefact:
  - the `artefact` container blobs `{artefactId}` and the legacy `{artefactId}{ext}`, which hold the flat files and the raw JSON
  - the `publications` container blobs `{artefactId}.pdf` and `{artefactId}.xlsx`

  It then deletes the DB rows only for artefacts whose blob deletes all succeeded (a 404 counts as success). `deleteBlob` in `libs/azure-blob/src/blob-client.ts` changes to return `Promise<boolean>` (true when deleted, false on 404) so files can be counted. Existing callers ignore the return value, so nothing else changes.
- **Atomic state transitions** for approve, reject and run: `updateMany({ where: { id, status: PENDING_APPROVAL, requestedById: { not: actorId } } })`, then check `count === 1`. This closes the gap for concurrent approvals, double submits and self-approval, without a lock table.
- **Runs on approval** (decided). Approving moves the request `PENDING_APPROVAL → RUNNING`, runs the engine inside the same POST, and records `COMPLETED` or `COMPLETED_WITH_ERRORS` with the deleted counts. The approver is redirected to the completion panel.
- **Gate: test support or `ENABLE_TEST_DATA_CLEANUP`, no LaunchDarkly flag** (decided, see decision 1). Every deployed environment sets `NODE_ENV: 'production'`, STG included (`apps/web/helm/values.yaml:23`).
  - The test-support condition `NODE_ENV !== "production" || ENABLE_TEST_SUPPORT === "true"` is extracted to `isTestSupportEnabled()` in `libs/test-support/src/config.ts`, used by both `app.ts` files to mount the test-support routes. That file only imports `node:path` and `node:url`, so importing it statically is cheap.
  - The screen uses `isTestDataCleanupEnabled()` (`require-test-data-cleanup-enabled-middleware.ts`): `isTestSupportEnabled() || ENABLE_TEST_DATA_CLEANUP === "true"`, read on every request. The middleware and the Migration tile both call it.
  - `ENABLE_TEST_DATA_CLEANUP` turns on only the clean-up pages and tile. It does not feed `isTestSupportEnabled()`, so `/test-support/*` stays 404 in PROD and the PROD smoke check still passes.
  - When it returns false, the routes return 404 and the Migration tile is hidden.
- **The test-support route contract stays the same.** `DELETE /test-support/cleanup` keeps its request shape, its 400 rules and its "500 when DB step failures" rule. The response gains a `blobFiles` object (additive). E2E global teardown (`e2e-tests/global-teardown.ts`) gains blob clean-up as a side benefit. `cleanupStaleRuns`/`findStaleRunPrefixes` stay in test-support because they are E2E-run specific, and now call the engine's `cleanupByPrefix`.

## 2. Implementation Details

**TEMPLATE SOURCE: write fresh**

pip-frontend has no equivalent view. Its system-admin `delete-*` confirmation and success pages may be used only as a stylistic reference.

### File structure

```
libs/test-data-cleanup/                         # NEW lib @hmcts/test-data-cleanup
├── package.json                                # deps: @hmcts/postgres-prisma, @hmcts/azure-blob
├── tsconfig.json
└── src/
    ├── index.ts                                # exports engine API + types
    ├── criteria/
    │   ├── model.ts                            # CleanupCriteria, DATA_TYPES, DataType
    │   └── validation.ts                       # validateCleanupCriteria (prefix, dates, data types, source systems)
    ├── matching/
    │   └── where-builders.ts                   # one buildXWhere(criteria) per data type (shared by preview + delete)
    ├── preview/
    │   └── service.ts                          # previewCleanup(criteria) -> { counts, samples }
    ├── deletion/
    │   ├── service.ts                          # runCleanup(criteria) -> CleanupResult; cleanupByPrefix(prefix)
    │   └── blob-deletion.ts                    # deleteArtefactBlobs(artefacts) -> { deleted counts, failed artefact ids }
    └── (co-located *.test.ts for each)

libs/test-support/src/
├── config.ts                                   # MODIFIED: export isTestSupportEnabled() (shared gate condition)
├── test-data-cleanup.ts                        # MODIFIED: keep cleanupStaleRuns/findStaleRunPrefixes, delegate to engine
└── routes/test-support/
    ├── cleanup.ts                              # MODIFIED: import cleanupByPrefix from @hmcts/test-data-cleanup
    └── test-data-cleanup-requests.ts           # NEW: POST seeds a pending request raised by a synthetic admin (E2E only)

libs/azure-blob/src/blob-client.ts              # MODIFIED: deleteBlob returns boolean

libs/system-admin-pages/src/
├── audit-log/logger.ts                         # MODIFIED: 4 new AuditLogAction values
└── test-data-cleanup/                          # NEW
    ├── queries.ts                              # Prisma access for test_data_cleanup_request
    ├── service.ts                              # raiseRequest, approveAndRun, rejectRequest, listPending, listHistory, getRequest
    ├── require-test-data-cleanup-enabled-middleware.ts   # isTestDataCleanupEnabled() + requireTestDataCleanupEnabled(): 404 unless enabled
    └── (co-located *.test.ts)

libs/postgres-prisma/prisma/schema/
└── test-data-cleanup.prisma                    # NEW model + enum

apps/web/src/pages/(system-admin)/
├── migration/{en,cy,index}.ts                  # MODIFIED: add tile; hide it unless isTestDataCleanupEnabled()
├── test-data-cleanup/                          # search form           GET/POST  /test-data-cleanup
├── test-data-cleanup-preview/                  # counts + samples      GET/POST  /test-data-cleanup-preview
├── test-data-cleanup-confirm/                  # warning + retype      GET/POST  /test-data-cleanup-confirm
├── test-data-cleanup-requested/                # panel: sent for approval  GET
├── test-data-cleanup-requests/                 # pending list + history    GET
├── test-data-cleanup-request/[id]/             # view, approve, reject
│   ├── index.ts / index.njk / en.ts / cy.ts    # GET view
│   ├── approve.ts                              # POST /test-data-cleanup-request/:id/approve
│   └── reject.ts                               # POST /test-data-cleanup-request/:id/reject
└── test-data-cleanup-complete/[id]/            # panel: what was deleted   GET
```

Each page directory holds `index.ts`, `index.njk`, `en.ts`, `cy.ts`, `index.test.ts` and `index.njk.test.ts`. The Welsh content uses `[WELSH TRANSLATION REQUIRED: '...']` placeholders, matching `migration/cy.ts`.

Registration:
- Add `"@hmcts/test-data-cleanup": ["libs/test-data-cleanup/src"]` to the root `tsconfig.json` paths.
- Add `@hmcts/test-data-cleanup` as a workspace dependency of `libs/test-support/package.json` and `libs/system-admin-pages/package.json`.
- In `libs/system-admin-pages/package.json`, move `@hmcts/test-support` from devDependencies to dependencies, because the middleware imports `@hmcts/test-support/config`. This adds no cycle, since test-support does not depend on system-admin-pages.
- The new lib needs no `config.ts`, because it has no pages, routes or assets. Pages are auto-discovered.
- The only app change is in `apps/web/src/app.ts:230` and `apps/api/src/app.ts:44`. Replace the inline condition with `isTestSupportEnabled()`, which is imported statically from `@hmcts/test-support/config`. The `await import(...)` of the routes stays inside the `if`.

### Engine API (`@hmcts/test-data-cleanup`)

```ts
export const DATA_TYPES = ["artefacts", "subscriptions", "users", "locations", "listTypes",
  "subJurisdictions", "jurisdictions", "regions", "mediaApplications", "thirdPartyUsers"] as const;

interface CleanupCriteria {
  prefix: string;                  // >= 5 chars, trimmed, [A-Za-z0-9_-] only
  dataTypes: DataType[];           // defaults to all
  createdFrom?: Date;              // inclusive, start of day
  createdTo?: Date;                // inclusive, end of day
  sourceSystems?: string[];        // artefact.provenance values; validated against listSourceSystems()
}

listSourceSystems(): Promise<string[]>   // SELECT DISTINCT provenance FROM artefact (raw values)

previewCleanup(criteria): Promise<{ counts: CleanupCounts; samples: Record<DataType, SampleRecord[]>; excludedByDateFilter: DataType[] }>
runCleanup(criteria): Promise<CleanupResult>   // { deleted: CleanupCounts; blobFiles: { artefact: number; publications: number }; failures: CleanupFailure[] }
cleanupByPrefix(prefix): Promise<CleanupResult & { prefix: string }>   // all types, no filters (test-support route)
```

Filter semantics:

**Prefix matching** stays as it is today:
- user email and `userProvenanceId`
- location, list type, region, jurisdiction and sub-jurisdiction name
- subscription `searchValue`
- media application name and email
- third-party user name, in underscore and hyphen forms

**Date range** is applied to the column each table actually has:

| Data type | Column used |
|---|---|
| artefacts | `lastReceivedDate`. Artefact has no created date, and PIP filters on the same column (hmcts/pip-data-management PR #959). |
| users | `createdDate` |
| subscriptions | `dateAdded` |
| media applications | `appliedDate` |
| third-party users | `createdAt` |
| list types | `createdAt` |

Locations, regions, jurisdictions and sub-jurisdictions have no date column. When a date range is set they are excluded, and the preview says so (`excludedByDateFilter`).

**Source system** narrows the artefacts matched directly through a prefixed list type or location.
- PIP stores provenance as free text from the `x-provenance` header, with no enum. So the checkbox options come from `prisma.artefact.findMany({ distinct: ["provenance"], select: { provenance: true } })`.
- Each value is labelled using `PROVENANCE_LABELS` (`libs/publication/src/provenance.ts`), falling back to the raw value. The labelling is done in the system-admin-pages workflow service (`getSourceSystemOptions()`), which already depends on `@hmcts/publication`, so the engine does not need that dependency. pip-frontend's known values are SNL, CP_CATH, PDDA and MANUAL_UPLOAD.
- Submitted values are validated against that distinct list, not the `Provenance` enum.
- When the source-system filter is set, choosing locations or list types is a validation error. Deleting those parents would have to remove all their artefacts whatever their source, and that conflicts with the filter.

Samples: up to 5 per data type, `select` only an identifier, a secondary label and the date. No artefact payloads.

### Database schema (`libs/postgres-prisma/prisma/schema/test-data-cleanup.prisma`)

```prisma
enum TestDataCleanupStatus {
  PENDING_APPROVAL
  REJECTED
  RUNNING
  COMPLETED
  COMPLETED_WITH_ERRORS
}

model TestDataCleanupRequest {
  id               String                @id @default(uuid()) @db.Uuid
  prefix           String                @db.VarChar(100)
  dataTypes        String[]              @map("data_types")
  createdFrom      DateTime?             @map("created_from")
  createdTo        DateTime?             @map("created_to")
  sourceSystems    String[]              @map("source_systems")
  previewCounts    Json                  @map("preview_counts")
  deletedCounts    Json?                 @map("deleted_counts")
  failures         Json?
  status           TestDataCleanupStatus @default(PENDING_APPROVAL)
  requestedById    String                @map("requested_by_id")
  requestedByEmail String                @map("requested_by_email")
  requestedAt      DateTime              @default(now()) @map("requested_at")
  decidedById      String?               @map("decided_by_id")
  decidedByEmail   String?               @map("decided_by_email")
  decidedAt        DateTime?             @map("decided_at")
  completedAt      DateTime?             @map("completed_at")

  @@index([status])
  @@index([requestedAt])
  @@map("test_data_cleanup_request")
}
```

Create the migration with `yarn db:migrate:dev --name add_test_data_cleanup_request` (migrations live in `apps/postgres/prisma/migrations/`).

### Journey and session

- Session namespace: `req.session.testDataCleanup = { criteria, previewCounts }`, set by the search POST. The preview, confirm and requested pages redirect to `/test-data-cleanup` when it is missing. It is cleared after the request is raised (requested page reads the new request id from the query string and loads it).
- Flow, with every route wrapped in `[requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`. The gate goes first so that PROD returns 404 to everyone:
  1. `/test-data-cleanup`: the search form. It has an input for the prefix, checkboxes for data types, a date input pair for the created date range, and checkboxes for source systems (options from `getSourceSystemOptions()`). POST validates, runs `previewCounts` and redirects to the preview page.
  2. `/test-data-cleanup-preview`: a summary list of the counts by data type, a table of sample records, and **Delete test data** (POST, then redirect to confirm). When the total is 0, the page shows "No matching test data", has no button, and links back to the search.
  3. `/test-data-cleanup-confirm`: warning text (permanent deletion, needs approval by another System Admin) and an input to retype the prefix. POST compares the retyped prefix exactly (case-sensitive, trimmed), recomputes the preview counts, calls `raiseRequest`, and redirects to `/test-data-cleanup-requested?id=…`.
  4. `/test-data-cleanup-requested`: a panel saying "Clean-up request sent for approval", the criteria summary, and a link to the requests list.
  5. `/test-data-cleanup-requests`: an h2 "Waiting for approval" table (requested by, requested at, prefix, total records, "View" link), and an h2 "History" table. History shows status tag, raised by, approved or rejected by, decided at, and the counts deleted. It holds the latest 50 requests, ordered by `requestedAt desc`.
  6. `/test-data-cleanup-request/:id`: a summary list of the criteria, the preview counts next to the live counts, and **Approve and run clean-up** and **Reject request** buttons. The buttons are separate POST forms, as in the media-application approve and reject pages. The approve button is hidden, and inset text is shown, when the viewer is the requester.
  7. Approve POST calls `approveAndRun`, then redirects to `/test-data-cleanup-complete/:id`, a panel with a summary list of the records deleted by type and the blob files deleted. Reject POST calls `rejectRequest`, then redirects to `/test-data-cleanup-requests` with a success notification banner.
- Each page uses `layouts/base-template.njk`, `{% block page_content %}`, a back link, GOV.UK macros only (input, checkboxes, date-input, summary-list, table, warning-text, panel, tag, button, error-summary, notification-banner), and `?lng=cy` propagation via `lngParam`, as the migration pages do.

### Workflow service (`libs/system-admin-pages/src/test-data-cleanup/service.ts`)

- `raiseRequest(criteria, previewCounts, actor)`: inserts a `PENDING_APPROVAL` row and writes a `TEST_DATA_CLEANUP_REQUEST` audit entry with the criteria and preview counts.
- `approveAndRun(id, actor)`:
  1. Recompute the live counts. If any data type's live count is greater than its stored preview count, return `{ kind: "counts-increased" }` and change nothing (decided).
  2. Atomically move the request `PENDING_APPROVAL → RUNNING`, filtered on `requestedById != actor.id`, and set `decidedBy*`. Write the `TEST_DATA_CLEANUP_APPROVE` audit entry.
  3. Call `runCleanup`, update the row to `COMPLETED` or `COMPLETED_WITH_ERRORS` with `deletedCounts`, `failures` and `completedAt`. Write the `TEST_DATA_CLEANUP_RUN` audit entry (requester, approver, criteria, deleted counts, blob files, failures).
- `rejectRequest(id, actor)`: atomically moves the request `PENDING_APPROVAL → REJECTED` and writes the `TEST_DATA_CLEANUP_REJECT` audit entry. The requester may reject (withdraw) their own request (decided).
- Requests never expire. They stay `PENDING_APPROVAL` until they are approved or rejected (decided).
- The results are a discriminated union (`approved`, `not-found`, `self-approval`, `not-pending`, `counts-increased`). Controllers map them to error messages.
- Controllers set `req.auditMetadata = { shouldLog: false }` on these POSTs so `auditLogMiddleware` does not add a generic duplicate entry. This is the pattern in `migration-connection-check/index.ts`.
- `getSourceSystemOptions()`: maps `listSourceSystems()` to `{ value, text }` checkbox items, using `PROVENANCE_LABELS` with the raw value as the fallback.
- `actor` = `{ id: req.user.id, email: req.user.email, role: req.user.role, provenance: req.user.provenance }`.

### API endpoints

There are no new public API endpoints. There is one new E2E-only route in test-support, mounted by the existing gate:
- `POST /test-support/test-data-cleanup-requests` with body `{ prefix, requestedByEmail }`. It inserts a `PENDING_APPROVAL` request raised by a synthetic admin id. This is needed because E2E has only one SSO System Admin account (`SSO_TEST_SYSTEM_ADMIN_EMAIL`), and the approver must be a different admin.

## 3. Error Handling & Edge Cases

| Case | Handling |
|---|---|
| Prefix missing | "Enter a prefix" (error summary and inline, `href: "#prefix"`) |
| Prefix shorter than 5 characters after trimming | "Prefix must be 5 characters or more" |
| Prefix contains characters outside `[A-Za-z0-9_-]` | "Prefix must only include letters, numbers, hyphens and underscores". This stops `%` reaching a `LIKE`. Prisma `startsWith` does not reliably escape `_`/`%`, so add a unit test that `E2E_X` does not match `E2EaX`. If it does, escape `_` in the where builders. |
| Invalid or partial date, or "from" after "to" | GOV.UK date-input error messages (`Created from date must be a real date`, `Created from date must be the same as or before created to date`) |
| A submitted source-system value is not in the distinct provenance list | "Select a source system from the list" |
| Source-system filter combined with locations or list types | "You cannot filter by source system when deleting locations or list types" |
| Preview total is 0 | Message and link back; there is no Delete button, and confirm GET with zero counts redirects to search |
| Session expired between steps | Preview, confirm and requested redirect to `/test-data-cleanup` |
| Retyped prefix missing | "Enter the prefix to confirm" |
| Retyped prefix does not match | "The prefix you entered does not match". No request is created. |
| Self-approval (GET) | The approve button is not rendered, and inset text says "You raised this request. Another System Admin must approve it." |
| Self-approval (crafted POST) | The atomic update matches 0 rows. Re-render the view with "You cannot approve a request you raised". Nothing is deleted. |
| Concurrent approvals, or a double-click | Only one `updateMany` succeeds. The other gets `not-pending`: "This request has already been approved or rejected". |
| Request already rejected, completed or running | Approve and reject are refused with a status-specific message. The view page shows the status tag only, with no action buttons. |
| Unknown or invalid UUID `:id` | 404 page (`errors/404`) |
| Live counts are higher than the preview counts at approval | Refused: "The matching data has changed since this request was raised. Reject it and raise a new request." Lower counts are allowed, because test teardown may already have removed rows. The completion panel shows the actual deleted counts. |
| Blob delete fails for an artefact (non-404) | That artefact's DB row is kept and a failure is recorded. Locations and list types are not deleted in that run, so a new request can still match the kept artefacts. The status is `COMPLETED_WITH_ERRORS`, and the panel lists the failed steps. |
| A DB step throws part-way | As now, steps run independently. The failure is recorded per step, the status is `COMPLETED_WITH_ERRORS`, and the audit entry includes the failures. There is no automatic retry; raise a new request. |
| Process dies during `RUNNING` | The row stays `RUNNING`. History shows "Running" with the start time. Clean-up is idempotent, so a new request can be raised to finish it. No auto-recovery (YAGNI). |
| Prefix matches real (non-test) data in a non-prod environment, for example a real court name prefix | Mitigated by the mandatory preview with samples, the retype step and second-admin approval. No extra heuristic. |
| PROD (`NODE_ENV=production` without `ENABLE_TEST_SUPPORT=true`), or a non-System Admin user | `requireTestDataCleanupEnabled()` returns 404 and the Migration tile is hidden. `requireRole` handles a non-System Admin user (redirect or 403, as for every system-admin page). |
| `logAction` throws | Raising a request inserts the request row and its `audit_log` row in one `prisma.$transaction`, so a request never exists unaudited. `logAction` uses the global client, so the transactional insert goes in `queries.ts`. For the run, the deletion has already happened, so a failed run-audit write is logged with `console.error` and the request row still records the outcome. |

## 4. Acceptance Criteria Mapping

| Acceptance criterion | How it is satisfied | How it is verified |
|---|---|---|
| Only System Admins can see and use the screen | Every route uses `requireTestDataCleanupEnabled()` and `requireRole([USER_ROLES.SYSTEM_ADMIN])`. The tile is in the System Admin Migration area only, and only when `isTestDataCleanupEnabled()` is true. | Controller unit tests assert that the middleware array holds the gate and `requireRole` with `SYSTEM_ADMIN`. Middleware unit tests cover the 404 under `NODE_ENV=production`, and turning it on with `ENABLE_TEST_SUPPORT=true` or `ENABLE_TEST_DATA_CLEANUP=true`. E2E reaches the tile via the Migration page. |
| Always shows a preview; nothing deleted until the prefix is retyped | Search POST can only redirect to preview. Confirm POST is the only route that creates a request, and only on an exact prefix match. No route before approval calls `runCleanup`. | Confirm controller unit tests (mismatch means `raiseRequest` is not called). E2E journey 1 asserts the mismatch error and that the data still exists afterwards. |
| No deletion until a different System Admin approves; pending or rejected requests delete nothing | Atomic `PENDING_APPROVAL → RUNNING` transition filtered on `requestedById != actor`. `runCleanup` is only called after a successful transition. Rejection is terminal. | Service unit tests: self-approval, not-pending and rejected all leave `runCleanup` uncalled. E2E journey 1 (self-approve blocked, withdraw, data still present). E2E journey 2 (approval by a different admin runs). |
| Matching DB records and blob files are deleted; counts shown match what was deleted | Shared where builders for preview and delete. Awaited blob deletes with counts. The panel and history render `deletedCounts` from the run result. | Engine unit tests: the preview count equals the delete count for the same fixture, and blobs are counted. E2E journey 2 asserts the panel counts and that the records and the flat file are gone (`GET /test-support/flat-files` returns `exists: false`). |
| Every request, approval, rejection and run is audited | Four new `AuditLogAction` values, each written explicitly with the actor, the criteria and the counts. | Service unit tests assert `logAction` calls and their details. E2E journey 2 checks the Audit Log Viewer lists the entries. |
| WCAG 2.2 AA | GOV.UK components only, error summary with field links, labelled inputs and fieldsets, table captions, status shown as tag text (not colour only), panel headings. | Axe scans inline in both E2E journeys on every new page, keyboard submission of the confirm form, and `*.njk.test.ts` structural tests. |

## 5. Test Scenarios

### Unit and template tests (Vitest)

- **U1 Engine where builders and preview** (tasks 3, 4)
  - Each data type's where clause covers prefix, date range and source system.
  - Types without a date column are excluded when a date range is set.
  - The subscription count does not double-count.
  - Underscores are not treated as wildcards.
  - `listSourceSystems` returns the distinct provenance values.
  - `getSourceSystemOptions` (U5) labels the known values and falls back to the raw value for unknown ones.
- **U2 Engine deletion** (task 5)
  - Steps run in the correct order.
  - A failure in one step does not stop the others.
  - Blob-first deletion keeps the artefact row when a blob fails.
  - Locations and list types are skipped after a blob failure.
  - The returned counts match the mocked `deleteMany` counts.
  - `cleanupByPrefix` has the same behaviour as the current implementation, so the existing `cleanup.test.ts` and `cleanup-stale.test.ts` keep passing.
- **U3 Criteria validation** (task 3): each validation error in section 3, including a source-system value that is not in the distinct list.
- **U4 `deleteBlob` returns a boolean** (task 2): true when deleted, false on 404, rethrows other errors.
- **U8 Gate** (tasks 1, 9): `isTestSupportEnabled()` for each combination of `NODE_ENV` and `ENABLE_TEST_SUPPORT`; `isTestDataCleanupEnabled()` also on with `ENABLE_TEST_DATA_CLEANUP=true` and off for any other value; `requireTestDataCleanupEnabled()` returns 404 or calls `next()`.
- **U5 Workflow service** (task 8): `raiseRequest`, and every result kind of `approveAndRun`:
  - approved
  - self-approval
  - not-pending
  - counts-increased
  - completed with errors

  Also `rejectRequest`, including withdrawal by the requester, and the audit entry content for each action.
- **U6 Controllers** (tasks 10 to 15):
  - The gate and role middleware are present.
  - The Migration tile is hidden when `isTestDataCleanupEnabled()` is false.
  - Validation re-renders with errors and data.
  - Missing session redirects.
  - Retype mismatch.
  - Approve and reject result mapping.
  - 404 for an unknown id.
  - Welsh locale selection.
- **U7 Templates** (`*.njk.test.ts`, tasks 10 to 15):
  - Structure: count rows, sample table columns, warning text and input.
  - The approve button is absent for the requester.
  - Status tags.
  - Panel content.
  - Welsh headings.
  - Key parity between `en` and `cy`.

### E2E (Playwright, `e2e-tests/tests/system-admin/test-data-cleanup.spec.ts`), one test per journey

- **E1 System Admin raises a clean-up request, cannot approve it, and withdraws it** (task 17)
  - Seed prefixed test data: a location with an artefact and a flat file, and a user with a subscription.
  - Sign in as a System Admin. Go to the Migration area, then the Test data clean-up tile.
  - Submit with no prefix, then a 4-character prefix, and check the errors.
  - Submit a prefix with no matches and check the empty state.
  - Submit the seeded prefix and check the preview counts and sample table.
  - Switch to Welsh, check the headings, switch back. Run an axe scan.
  - Delete test data. Retype a wrong prefix and check the error. Retype the correct prefix using the keyboard (Enter) and check the "sent for approval" panel. Run an axe scan.
  - Open the requests list and check the request is in "Waiting for approval".
  - Open the request and check there is no approve button and the inset text is shown. Run an axe scan.
  - Reject (withdraw) the request. Check history shows Rejected, and that the seeded data still exists (via the test-support API).
- **E2 Another System Admin approves a request and the clean-up runs** (task 18)
  - Seed prefixed test data, including a flat file. Seed a pending request raised by a synthetic admin through `POST /test-support/test-data-cleanup-requests`.
  - Sign in as the System Admin. Open the request and check the criteria and the preview and live counts.
  - Approve and run, and check the completion panel counts match the seeded counts and include the blob files. Run an axe scan.
  - Check the seeded records and the flat file are gone.
  - Check history shows Completed with the approver and the deleted counts.
  - Check the Audit Log Viewer shows the request, approval and run entries.
  - Re-submit the approve form for the same request and check the "already approved or rejected" error.

Not covered by E2E, and covered by unit tests instead:
- the counts-increased refusal
- blob failure
- a non-System Admin user
- the PROD 404

These need fault injection, a second role account that E2E doesn't have, or a production-mode server.

## 6. Decisions

These were agreed in refinement and are already reflected in the sections above.

1. **Available in PROD behind `ENABLE_TEST_DATA_CLEANUP`, shipped off; no LaunchDarkly flag.** This revises the earlier non-prod-only decision.
   - The screen is on where `isTestDataCleanupEnabled()` is true: test support is on (local, preview, STG with `ENABLE_TEST_SUPPORT=true`), or `ENABLE_TEST_DATA_CLEANUP === "true"`. Elsewhere the routes return 404 and the Migration tile is hidden.
   - **Why PROD:** the migrations (#1483 via PR #1784, and #1484/#1485) run in PROD and copy PIP PROD data, test records included, into AI CaTH PROD, and the ticket names them as related. The ticket's "move its logic into a shared service" is there so the screen can run where test-support is off.
   - **Why not `ENABLE_TEST_SUPPORT`:** it mounts every `/test-support/*` route, and the PROD smoke test requires `/test-support/health` to return 404.
   - **Why not LaunchDarkly:** `CATH_LD_KEY` is not set in any Helm chart, so `isFeatureEnabled` always returns false today (#1494 is open). A plain setting also means switching it on goes through a reviewed config change.
   - **Shipped off:** `apps/web/helm/values.yaml` sets `ENABLE_TEST_DATA_CLEANUP: 'false'`, and `apps/web/helm/values.yaml.test.ts` fails if it changes, so switching it on has to be a deliberate change that updates the test.
   - **Before switching it on in PROD:** the Welsh `[WELSH TRANSLATION REQUIRED]` placeholders are translated; PROD has at least two System Admin accounts, because the requester cannot approve their own request; and decision 9 is re-checked.
   - No other PROD setup is needed. The screen's runtime code only uses libs loaded in every environment. Blob delete is already granted, because `infrastructure/storage.tf:33` gives each environment's identity Storage Blob Data Contributor. The new table's migration applies on deploy through `apps/postgres/start.sh`.
2. **No expiry.** Requests stay pending until a different System Admin approves them, or someone rejects or withdraws them. There is no `EXPIRED` status.
3. **The clean-up runs on approval.** It runs straight away when a different System Admin approves, and the approver sees the completion panel.
4. **Count drift.** If any data type's count at approval is higher than the preview count, approval is refused and a new request is needed. If counts are equal or lower, the clean-up runs, and the actual deleted counts are recorded next to the preview counts in history and in the audit log.
5. **Withdrawal.** The requester can reject (withdraw) their own request. Self-approval is blocked.
6. **Date filter.** Artefacts use `lastReceivedDate`, matching PIP (hmcts/pip-data-management PR #959). Locations, regions, jurisdictions and sub-jurisdictions are excluded when a date range is set, and the preview says so.
7. **Source-system options.** These come from the distinct `artefact.provenance` values, labelled with `PROVENANCE_LABELS` and falling back to the raw value. Submitted values are validated against the distinct list. The filter applies to artefacts only, and cannot be combined with deleting locations or list types.
8. **The test-support route deletes blobs.** `DELETE /test-support/cleanup` now also deletes blob files. Failed blob deletes are reported in the response but do not change when it returns 500.
9. **No prefix guard (accepted risk).** Any prefix of 5 or more characters matches every record whose name starts with it. Publications are found only through a prefixed location or list type, so a broad prefix such as `Birmi` would match a real court, all its publications and their subscriptions. Nothing in the code restricts the prefix to test patterns. Protecting only the seed-file reference data would not help much in PROD: `location-data.ts` holds 27 locations, and most real courts arrive through reference data upload. The safeguards are the preview, retyping the prefix, approval by a different System Admin, and refusing approval when counts have increased. Re-check this before switching it on in PROD. The fallback is an allowed-prefix list (`E2E_`, `TEST_`, `SMOKE_TEST_`, plus PIP's patterns once known).

## 7. CLARIFICATIONS NEEDED

None.
