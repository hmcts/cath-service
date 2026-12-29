# Code Review: Issue #1496

## Summary

This change adds a System Admin "Test data clean-up" screen under Migration. It has seven pages and two POST endpoints in `apps/web/src/pages/(system-admin)/test-data-cleanup*`, and three layers behind them:

- a new engine lib, `@hmcts/test-data-cleanup`, holding the criteria, where-builders, preview and deletion
- the request workflow in `libs/system-admin-pages/src/test-data-cleanup/`: raise, approve and run, reject or withdraw, history, and audit
- a `test_data_cleanup_request` table and its migration

The existing `DELETE /test-support/cleanup` route now delegates to the engine. A new E2E-only route seeds a pending request raised by a synthetic admin.

The review was done against the **working tree**. Several new files are staged with later unstaged edits (`AM`), and several modified files are not staged at all (` M`), including `libs/system-admin-pages/src/index.ts`, `audit-log/logger.ts`, `tsconfig.json`, the `package.json` files and `yarn.lock`. Committing only the index would produce a broken build.

Overall the code is solid:

- Every route is gated, and the gate comes before the role check.
- The four-eyes rule is enforced by an atomic `updateMany` inside a transaction that also writes the audit row.
- Files are deleted before the artefact row.
- Preview and delete share the same where clauses.
- LIKE wildcards are escaped. I checked this against local Postgres: Prisma 7.8 does **not** escape `_`. `startsWith: "MAGISTRATE_"` matched 6 `MAGISTRATES_*` list types, and `startsWith: "MAGISTRATE\\_"` matched 0. So `prefixMatch` is needed, and it is correct.
- The two template defects and the stuck-RUNNING problem from the previous review have been fixed.

What still blocks approval:

- Acceptance criterion 5 (WCAG 2.2 AA) is only partly evidenced. The E2E spec, which holds every axe check and the only real-database proof of deletion, has never run.
- The clean-up runs synchronously inside the approve POST on an autoscaled web pod. A pod restart in the middle of a run leaves the request RUNNING after a partial delete, with no run audit entry.

## 🚨 CRITICAL Issues

None found. Every route is gated and role-checked. I found no injection, XSS or four-eyes bypass in the pages served to users, and every changed workspace is above 80% statement coverage.

## ⚠️ HIGH PRIORITY Issues

### H1. Acceptance criterion 5 is only partly met: WCAG 2.2 AA is unverified, and the E2E journeys have never run

- **Problem:** The spec `e2e-tests/tests/system-admin/test-data-cleanup.spec.ts` has never been run. Playwright does not load on the local Node 24.9.0 (`.nvmrc` pins 24.22.3); see tasks.md, notes for tasks 17–19. That spec holds:
  - every axe check (`expectNoAccessibilityViolations` at lines 82, 91, 119, 125, 137, 144, 152, 193, 208, 221)
  - the keyboard submit (line 133)
  - the only test that runs the where clauses, deletes and blob deletes against real Postgres and Azurite (lines 170–172 and 211–213)

  Every unit test mocks Prisma and `@hmcts/azure-blob`. So nothing executed so far shows that a real preview count equals a real delete count. One example is the `every`/`none` sub-jurisdiction filter in `libs/test-data-cleanup/src/matching/where-builders.ts:96-100`.
- **What task 27 does and doesn't prove:** It ran axe-core in Chromium over 36 template-test renders, with the compiled CSS, and found no violations inside `<main>`. That is useful evidence that the markup is sound. It does **not** cover:
  - the real layout: header, service navigation and footer were rendered with empty links, which axe flagged
  - real data lengths: long emails and prefixes in tables, for reflow at 320px (WCAG 1.4.10)
  - target size (2.5.8, which was disabled)
  - focus order and focus visibility after a redirect, such as the error summary focus after an approve refusal
  - JS-enhanced behaviour, such as `preventDoubleClick` and error-summary autofocus

  It also left one contrast result inconclusive.
- **Impact:** Criterion 5 can't be marked met, and a whole journey (delete, then blob gone, then history and audit) is unproven end to end.
- **Fix:** Run the spec on Node 24.22.3 or in CI, fix anything it finds, and record the result in tasks.md. While there, tighten the weak assertions in suggestion 8.

### H2. The run happens inside the approve POST on an autoscaled pod, so a pod restart mid-run leaves a partial, unaudited deletion

- **Where:** `libs/system-admin-pages/src/test-data-cleanup/service.ts:104` (`runCleanup` awaited inside the request), `libs/test-data-cleanup/src/deletion/blob-deletion.ts:5,11-21` (batches of 10 artefacts, 4 storage calls each, one batch at a time), and `deletion/service.ts:42-64` (ten sequential DB steps).
- **Problem:** Decision 3 agrees that the run starts straight away on approval. It does not require the run to happen inside the HTTP request. `apps/web` autoscales (HPA, see CLAUDE.md), and `apps/web/src/server.ts:55-60` only calls `server.close()` on SIGTERM. Kubernetes then kills the pod at the end of the grace period (30s by default). A large run that crosses a rollout or a scale-down stops part-way:
  - The row stays `RUNNING`, because `startRunWithAudit` committed it.
  - Some data is deleted.
  - There is no `TEST_DATA_CLEANUP_RUN` audit entry, because that is written only after `runCleanup` returns (`service.ts:109-123`).
  - There is no recovery path.

  Separately, any run longer than the ingress timeout returns a 504 to the approver while the work carries on. Plan section 3 accepted "process dies during RUNNING" as YAGNI. That was before PROD was in scope (decision 1, revised). PIP PROD test records can be numerous, and the audit criterion ("every ... run is audited") does not hold on this path.
- **Recommendation:** At minimum:
  - Write a "run started" audit entry with the request ID together with the transition. The approve entry partly does this.
  - Record progress per step on the request row, so a killed run leaves a trace of what was deleted.
  - Tell the approver that History shows the outcome if the page times out.

  Better: cap the run size, or move the run out of the request, for example into a job picked up by the crons app. Re-check this before setting `ENABLE_TEST_DATA_CLEANUP: 'true'`.

## 💡 SUGGESTIONS

1. **Refused approvals are audited under a different action name for every request.** In `approve.ts:32-34` and `reject.ts:22-25` the refusal path leaves `req.auditMetadata.action` unset. `auditLogMiddleware` therefore derives the action from `req.path` (`libs/system-admin-pages/src/audit-log/middleware.ts:155-182`), which gives `TEST_DATA_CLEANUP_REQUEST_<UUID>_APPROVE`. The Audit Log Viewer builds its action filter from `distinct: ["action"]` (`audit-log/repository.ts:111`), so every refused or crafted approval adds a new one-off entry to that dropdown. Set `req.auditMetadata = { action: AuditLogAction.TEST_DATA_CLEANUP_APPROVE, entityInfo: ... }` on refusals, or use a dedicated "refused" action. A `not-found` approve renders a 404, and that is logged as "Completed successfully" (`middleware.ts:112-115`).
2. **Run audit and result save can both fail silently.** If `logAction` throws (caught at `service.ts:121-123`) and both `saveCompletion` attempts then fail (`service.ts:190-199`), the deletion is recorded nowhere except `console.error`. The chance is low, but the ticket requires every run to be audited. Consider retrying the audit write as well, or writing both in one transaction with a retry.
3. **Legacy `{artefactId}.json` blobs are not deleted.** `blobsFor` (`libs/test-data-cleanup/src/deletion/blob-deletion.ts:51-58`) covers `{id}`, `{id}{ext}`, `{id}.pdf` and `{id}.xlsx`. The reader still falls back to `{id}.json` in the artefact container for older non-strategic Excel uploads (`libs/publication/src/file-storage/file-retrieval.ts:30-34`). Such a run reports COMPLETED and leaves the file behind. Add it as a fifth blob; a 404 already counts as success.
4. **Media application ID documents are orphaned.** `deletion/service.ts:29` deletes `media_application` rows. Their proof-of-ID files in `CONTAINER.FILES` (`libs/public-pages/src/media-application/storage.ts:7-9`) stay behind, although the existing admin approve and reject flows delete them (`libs/admin-pages/src/media-application/service.ts:42,61`). The ticket asks only for publication files, so this is a follow-up ticket. It is still personal data left with no record pointing at it, which goes against the engine's own blob-before-row principle (`deletion/service.ts:83`).
5. **Narrow `req.user` rather than casting it.** `req.user as CleanupActor` appears in `test-data-cleanup-confirm/index.ts:52`, `approve.ts:15` and `reject.ts:16`. If `actor.id` were ever undefined, two things break: Prisma treats `requestedById: { not: undefined }` (`queries.ts:16`) as no filter, and `service.ts:81` compares `request.requestedById === undefined`, which is false. `requireRole` and `claims.oid` (`libs/auth/src/config/passport-config.ts:17`) make this unlikely, but the four-eyes guard should not depend on that. Add a type guard, and refuse in `approveAndRun` when `!actor.id`.
6. **The count-drift check runs before the transition (TOCTOU).** `service.ts:84-86` counts, then `startRunWithAudit` transitions (`:88`), then `runCleanup` deletes whatever matches at that moment (`:104`). Rows added in between are deleted without anyone previewing them. The window is small, and decision 4 is about the check, not about how atomic it is. Re-count after the transition, and abort to COMPLETED_WITH_ERRORS or a new status if counts went up.
7. **The confirm POST stores counts the requester never saw.** The confirm GET shows "Records that match now" (`test-data-cleanup-confirm/index.ts:23,28`), but the POST recomputes the counts (`:41`) and stores the new values (`:52`) with no comparison. If they went up, the stored "preview" holds records the requester never saw. Compare them with the counts the page displayed, carried in a hidden field or the session, and re-render if they increased.
8. **Weak E2E assertions.** `pendingRow.toContainText("4")` (spec line 143) and `historyRow.toContainText("4")` (line 220) run against rows that contain the `E2E_<13-digit timestamp>_` prefix and an email built from it, which almost always includes a "4". Assert on the cell instead, for example `pendingRow.locator("td").nth(3)` and `historyRow.locator("td").nth(5)`. The `toContainText("1")` row checks (lines 106–109 and 205–207) would also pass for 10–19.
9. **E2E leaves `test_data_cleanup_request` rows behind.** Neither the engine nor the teardown touches this table, so aat collects E2E requests. If journey 2 fails before approving, a synthetic "Waiting for approval" request stays visible to real admins forever (requests never expire, decision 2). Have teardown delete requests whose `prefix` starts with the run prefix.
10. **The synthetic-request route bypasses the four-eyes rule wherever test support is on.** `libs/test-support/src/routes/test-support/test-data-cleanup-requests.ts:7-35` lets anyone who can reach `/test-support/*` raise a request as a synthetic admin, which one real admin can then approve. `DELETE /test-support/cleanup` already deletes with no approval, so there is no new exposure. Note it in plan.md, so nobody assumes the rule holds in aat or preview.
11. **Repeated and unbounded ID look-ups.**
    - `findPrefixedLocationIds` runs up to three times per preview or run: `where-builders.ts:20`, `:45` and `:65`.
    - `findUserIds` runs twice: `:45` and `:59`.
    - All IDs are loaded into `IN (...)` lists, and so are `artefact.findMany` (`deletion/service.ts:88`) and the `artefactId: { in: deletableIds }` delete (`:99`). Very large matches risk Postgres's bind-parameter limit.
    - On an invalid search POST, `listSourceSystems()` also runs twice: `test-data-cleanup/index.ts:32` and `:56`.

    Resolve the IDs once per criteria, and chunk the deletes.
12. **Raw error messages reach the UI and the audit log.** Prisma `error.message` strings go into `failures` (`deletion/service.ts:59`), into the audit details (`service.ts:118`), and onto the completion page (`test-data-cleanup-complete/[id]/index.ts:52-56`). They can include query fragments. Show the step and a generic message, and keep the detail in the logs and on the request row.
13. **A source-system filter with the default data types always fails.** With no data type ticked, every type is selected (`criteria/validation.ts:28`), including locations and list types, so any source-system selection then fails with `source-system-with-parents` (`:45-46`). The hint (`test-data-cleanup/en.ts:18`) doesn't tell the admin to untick those types first. Either default to the non-parent types when a source system is chosen, or say so in the hint.
14. **The date range is applied in UTC.** `dateRange` (`where-builders.ts:134-140`) uses `T00:00:00Z` to `T23:59:59.999Z`. During BST, a record created between 00:00 and 01:00 UK time therefore falls on the previous day. Either use Europe/London day bounds, or say UTC in the hint.
15. **The multi-step deletes are not transactional.** `deleteSubJurisdictions` and `deleteRegions` (`deletion/service.ts:109-132`) delete the link rows and then the parent rows as separate statements. If the last statement fails, the links are already gone. Wrap each in `prisma.$transaction([...])`.
16. **No message when confirm finds zero matches.** `test-data-cleanup-confirm/index.ts:24-26,48-50` redirects to the search page with no explanation. Show the "No matching test data" message instead.
17. **Double submit can raise two requests without JS.** Two concurrent confirm POSTs both read `session.testDataCleanup` before `delete` runs (`test-data-cleanup-confirm/index.ts:33,55`). `preventDoubleClick` only helps when JS is on. This is low risk because each request still needs approval, but a one-time token in the session would close it.
18. **Unused public exports (CLAUDE.md: YAGNI).** Nothing outside its own module uses `hasDateRange` or `MAX_PREFIX_LENGTH` from `libs/test-data-cleanup/src/index.ts:7,9`, or `formatCalendarDate` from `libs/system-admin-pages/src/index.ts`. Drop them from the barrels.
19. **Unvalidated casts of stored JSON.** In `service.ts:224-226`, `failures.steps as CleanupFailure[]` and `failures.blobFailures as BlobFailure[]` are not checked. A malformed row then renders `undefined: ...` on the completion page (`test-data-cleanup-complete/[id]/index.ts:53`). Filter on shape, as `skippedSteps` already does with `isDataType`.
20. **A test file has a type error that no build catches.** `apps/web/src/pages/(system-admin)/test-data-cleanup-confirm/index.test.ts:54` builds a `USER` without `displayName` (TS2741, surfaced by `e2e-tests` `tsc`). `apps/web`'s own `tsc` excludes tests, so it passes. Add the field.
21. **Formatting issue in the E2E helper.** Biome wants to reformat `e2e-tests/utils/test-support-api.ts:428` and `:529` (long signatures). The pre-commit hook will fix it, or run `yarn format`.
22. **Page titles are not prefixed with "Error:"** on the search and confirm pages when they show validation errors, as the GOV.UK validation pattern asks. The gap is app-wide (`libs/web-core/src/views/components/page-title.njk`; only `list-type-visibility` does it), so treat it as a follow-up.

## ✅ Positive Feedback

- **Four-eyes and races handled properly.** `startRunWithAudit` (`queries.ts:13-23`) filters on `status = PENDING_APPROVAL AND requestedById != actor`, checks `count === 1`, and writes the approval audit row in the same interactive transaction. Concurrent approvals, double clicks and crafted self-approval POSTs are all covered by one statement. Reject and withdraw are done the same way (`:26-36`).
- **A request never exists unaudited.** `insertRequestWithAudit` (`queries.ts:7-10`) writes both rows in one `$transaction`. Each controller sets `shouldLog: false` only after its service has written its own entry, so there is no double audit.
- **Previous H1 is fixed.** The run is audited before the result is saved (`service.ts:107-123`). The save is retried once (`:188-199`), and `completion-not-recorded` is shown on the request page without a misleading refusal audit (`approve.ts:27-30`).
- **Previous H2 is fixed.**
  - The completion `<title>` follows the outcome (`test-data-cleanup-complete/[id]/index.ts:39`).
  - Each refusal anchor points at an element that exists (`test-data-cleanup-request/[id]/index.ts:23-28`; `#status` is the tag id at `index.njk:29`).
  - The empty actions block is gone.
- **Correct LIKE escaping, verified against the DB.** `prefixMatch` (`where-builders.ts:125-127`) together with the prefix character whitelist (`validation.ts:12`). This also quietly tightens the old test-support route, which treated `_` as a wildcard.
- **Blob-before-row with partial-failure handling.** An artefact row is deleted only when all of its files are gone (`deletion/service.ts:91-100`). After a blob failure, locations and list types are skipped (`:43-46`) and the run is marked COMPLETED_WITH_ERRORS (`service.ts:105`).
- **The gate order is right.** `requireTestDataCleanupEnabled()` comes before `requireRole` on every route, so PROD returns 404 to everyone. `ENABLE_TEST_DATA_CLEANUP` is deliberately kept separate from `ENABLE_TEST_SUPPORT`, and `values.yaml.test.ts` guards that it ships `'false'` (decision 1, implemented as agreed).
- **Escaping in HTML cells.** The requests table and the preview inset run every interpolated value through `escapeHtml` or `| escape` (`test-data-cleanup-requests/index.ts:33-34,53`; `test-data-cleanup-preview/index.njk:20`).
- **Good GOV.UK usage.** Each page uses the macros only. The status is shown as tag text, not colour alone. Tables have captions or `aria-labelledby`, numeric columns use `format: "numeric"`, and the "View" links have visually hidden context. Language is kept on form actions and redirects.
- **Strong unit tests.** They follow AAA, test template structure with Cheerio, include Welsh renders and locale-key parity, and cover every `ApproveResult` kind.

## Test Coverage Assessment

### Unit and template tests

Every suite passes. Statement coverage was measured with `vitest run --coverage` in each workspace:

| Workspace | Statements | Notes |
|---|---|---|
| `libs/test-data-cleanup` | **100%** (306/306) | 87 tests |
| `libs/system-admin-pages` | **94.74%** (1497/1580) | 638 tests; `src/test-data-cleanup/` 100% |
| `libs/test-support` | **97.41%** (755/775) | 312 tests |
| `libs/azure-blob` | **100%** (52/52) | 23 tests |
| `apps/web` | **95.86%** (5564/5804) | 4302 tests; run as `npx vitest run --coverage --exclude src/server.test.ts`, because the dev server holds port 8080 (EADDRINUSE). The new pages are 100% statements. |
| `apps/api` | **96.85%** (123/127) | 81 tests |

Every workspace is above 80%. The limitation is mocking: no unit test runs a where clause against Postgres, so the "preview count = delete count" claim (`deletion/service.test.ts:216`) is proven only against mocks.

### E2E

The two journey tests follow the one-test-per-journey rule, with validation, Welsh, axe, keyboard and audit-viewer checks inline. They **have not been run** (H1), and two of their count assertions are weak (suggestion 8).

### Accessibility

The axe checks are written into E2E but have not run. Task 27's offline axe run over template renders is supporting evidence only; see H1 for what it does not cover. The Welsh strings are placeholders, which decision 1 accepts until switch-on in PROD.

### Lint and typecheck

- `tsc --noEmit` passes for `libs/test-data-cleanup`, `libs/system-admin-pages`, `libs/test-support` and `apps/web`.
- Biome reports one formatting error (suggestion 21).
- One test-file type error appears only under `e2e-tests` `tsc` (suggestion 20).

## Acceptance Criteria Verification

- [x] **Only System Admins can see and use the screen.**
  - Every route is `[requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`, including the POSTs:
    - `test-data-cleanup/index.ts:49-50`
    - `test-data-cleanup-preview/index.ts:50`
    - `test-data-cleanup-confirm/index.ts:60-61`
    - `test-data-cleanup-requested/index.ts:37`
    - `test-data-cleanup-requests/index.ts:65`
    - `test-data-cleanup-request/[id]/index.ts:80`
    - `test-data-cleanup-request/[id]/approve.ts:37`
    - `test-data-cleanup-request/[id]/reject.ts:33`
    - `test-data-cleanup-complete/[id]/index.ts:60`
  - The gate is at `require-test-data-cleanup-enabled-middleware.ts:8-20`.
  - The tile appears only on the System Admin Migration page, and only when the screen is enabled (`migration/index.ts:14,21,25`).
- [x] **The screen always shows a preview, and nothing is deleted until the admin confirms by typing the prefix again.**
  - The search POST can only redirect to the preview (`test-data-cleanup/index.ts:44-46`).
  - The confirm POST raises a request only on an exact trimmed match (`test-data-cleanup-confirm/index.ts:39,43-46,52`).
  - No route before approval calls `runCleanup`; its only caller is `service.ts:104`.
- [x] **No data is deleted until at least one System Admin, other than the requester, approves the request. Requests that are pending or rejected delete nothing.**
  - The status and self checks are at `service.ts:80-81`.
  - The atomic transition filtered on `requestedById: { not: actor.id }` is at `queries.ts:15-19`.
  - `runCleanup` runs only after a successful transition (`service.ts:99-104`).
  - Rejection is terminal (`queries.ts:28-31`, `service.ts:144`).
- [x] **Matching database records and blob files are deleted, and the counts shown match what was deleted.**
  - Preview and delete share the where builders (`preview/service.ts:20-131`, `deletion/service.ts:20-31,85`).
  - Blob deletes are awaited and counted (`deletion/blob-deletion.ts:8-24,33-41`).
  - The panel and history render the stored deleted counts (`service.ts:127`; `test-data-cleanup-complete/[id]/index.ts:46-51`; `test-data-cleanup-requests/index.ts:58`).
  - Caveat: this has not been checked against a real DB or real blob storage, because E2E has not run (H1). Legacy `.json` blobs and media-application files are missed (suggestions 3 and 4).
- [~] **Every request, approval, rejection and run is audited, and the page meets the WCAG 2.2 AA accessibility standard.**
  - **Done:**
    - request audit: `queries.ts:7-10`, `service.ts:68-72`
    - approval audit: `queries.ts:20`, `service.ts:91-97`
    - rejection or withdrawal audit: `queries.ts:33`, `service.ts:150-156`
    - run audit: `service.ts:109-120`
    - the four actions: `audit-log/logger.ts:26-29`
    - GOV.UK components with linked error summaries: `test-data-cleanup/index.ts:17-23`, `test-data-cleanup-request/[id]/index.ts:23-28`
    - template tests, and task 27's offline axe run
  - **Missing:**
    - The E2E axe and keyboard checks have never run, and nothing yet covers the real layout, reflow, target size or focus (H1).
    - A run killed mid-request is never audited (H2).
    - A run whose audit write and both result saves fail is recorded nowhere (suggestion 2).

**Tally:** 4 met, 1 partial, 0 unmet, of 5.

## Next Steps

- [ ] H1: run `e2e-tests/tests/system-admin/test-data-cleanup.spec.ts` on Node 24.22.3 or in CI, fix any axe or journey failures, tighten the assertions (suggestion 8), and record the result in tasks.md.
- [ ] H2: make a killed run leave an audit trail (a run-start entry, or per-step progress on the row), and tell the approver about timeouts. Decide whether runs should move out of the request before the PROD switch-on.
- [ ] Before merge, consider suggestions 1, 3, 5, 9 and 13. They are small, and they reduce risk for aat users and for the PROD switch-on.
- [ ] Stage the whole working tree before committing (several required changes are unstaged), run `yarn format` (suggestion 21), re-run `yarn test` and `yarn test:e2e`, and ask for a re-review.
- [ ] Before switching it on in PROD (tasks.md task 24): translate the Welsh content, confirm PROD has two or more System Admins, re-check decision 9, and re-check H2.

## Overall Assessment

**NEEDS CHANGES**

The implementation is well structured and safe in the ways that matter most: the four-eyes rule, gating, escaping and blob-before-row. There are no critical defects. Approval is held back by one partly met acceptance criterion (WCAG and the E2E journeys not yet run, H1) and by a run model that can leave a partial, unaudited deletion when a pod is recycled (H2). The verdict is advisory.
