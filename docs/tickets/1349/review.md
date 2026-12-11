# Code Review: Issue #1349

Communication banner: user communication table, data access and frontend display. This is a re-review.

Reviewed on branch `feature/1349-communication-banner` in the worktree `.claude/worktrees/1349`. The working tree is uncommitted and includes untracked files. It was checked against `docs/tickets/1349/ticket.md`, `plan.md` (including CLARIFICATIONS), `tasks.md` (including "Fixes applied (2026-12-10)") and the previous `review.md`.

## Summary

All the fixes from the previous review hold up against the code. I checked each one myself rather than relying on the tasks.md summary. The PR E2E run no longer pulls in the nightly suite: `playwright test --list --grep-invert "@nightly"` now lists 89 tests (87 chromium + 2 isolated), none of them tagged `@nightly`. Each sequential invocation lists 87 and 2 tests respectively. The all-users cache now has a 1 s load timeout and a 10 s negative cache. Both are capped at the TTL, so `0` still disables caching. Fake-timer tests cover them, including a late failure that must not evict a newer entry. The base template leaves the banner out when `errors`, `error` or `errorList` is set. I counted the gates in the templates: 83 of the 85 `govukErrorSummary` calls are gated on exactly those three names. The remaining two are covered under HIGH 4 in the table below. The middleware now sits after the JSON and file routers. Neither router renders HTML. I checked `libs/location/src/routes/locations.ts` and `libs/public-pages/src/routes/api/flat-file/[artefactId]/download.ts`.

I found no new correctness bugs in the product code. What's left is one non-blocking outstanding item (the Welsh hidden-suffix translation) and some small suggestions. One of these, in `run-with-credentials.js`, is a pre-existing problem that the new loop carries forward.

Automated checks run for this review:
- `biome check` on all changed and new files (187 files): clean. The `select-attr.test.ts` edit removes a suppression that did nothing, because `noExplicitAny` is `off` in `biome.json:42`. That clears the warning the previous review called pre-existing.
- `tsc --noEmit` on `libs/user-communication` and `libs/test-support`: clean.
- Unit tests: all pass. The one exception is `apps/web/src/server.test.ts`, which fails only because git-ignored dev certificates exist in `apps/web/certs`. The file is unchanged on this branch, and the failure is pre-existing.
- `npx playwright test --list` (Playwright 1.62.1): see Test Coverage Assessment.

### Previous findings

| Previous finding | Status | Evidence |
|---|---|---|
| CRITICAL 1: the `isolated` project depended on `chromium`, so PR runs included every `@nightly` test | **Fixed** | There are no `dependencies` (`e2e-tests/playwright.config.ts:49-55`). `run-with-credentials.js:151-158` runs one `--project=<name>` invocation per project with the same filters. `e2e-tests/package.json:7-8` and the CI job (`job.e2e-test.yml:126`) call it. `--list --grep-invert "@nightly"` gives 89 tests with 0 tagged `@nightly` (it was 289). Results are separated with `E2E_OUTPUT_NAME` (`playwright.config.ts:9,17,26-27`), and the CI report steps use `junit-results*.xml` (`job.e2e-test.yml:135,166`, `nightly.yml:208`) |
| HIGH 1: the isolated S1 journey would flake on multi-pod deployed environments | **Fixed** | Every all-users check goes through `expectBannerMessage`, which polls for `ALL_USERS_TIMEOUT_MS` (`isolated/communication-banner.spec.ts:24,29,32,39,109-113`). The checks at lines 33 and 40 that don't poll run on the page that was just polled. The test timeout is 360 s when deployed (line 15). That is enough, because after about 60 s every pod's cache post-dates the seeded row |
| HIGH 2: a database outage added latency to every page | **Fixed** | `message-cache.ts:16-26` adds a 1 s timeout and serves a fallback for `min(ttl, 10 s)` after a failure. `withTimeout` (`message-cache.ts:42-49`) clears its timer and leaves no unhandled rejections. Tests are at `message-cache.test.ts:70-157` |
| HIGH 3: the Welsh accessible-name suffix is an untranslated placeholder | **Outstanding (non-blocking)** | `libs/web-core/src/locales/cy.ts:68`. It is deliberately left for the Welsh Language Unit (Clarification 5) and tracked under Suggestions |
| HIGH 4: the all-users banner came before the error summary on form pages | **Fixed** | `base-template.njk:52-54`, with tests at `base-template.njk.test.ts:110-118`. 83 of the 85 error summaries are gated on `errors`/`error`/`errorList`. The two exceptions: `hearing-lists/[locationId]/[artefactId]/index.njk` is ungated, but its controller passes `error`, so the banner is left out there too. `subscription-configure-list-preview/index.njk:23` gates on `listTypes.length === 0`, and its error summary already sits below the h1, which is a pre-existing deviation |
| Suggestion 1: register the middleware after the JSON and file routers | **Fixed** | `apps/web/src/app.ts:223-230`, with the ordering test at `app.test.ts:333-351` |
| Suggestion 2: run the summary lookups in parallel | **Fixed** | `summary-of-publications/index.ts:130` |
| Suggestion 3: test the `<main>` pass-through and use cheerio `load` | **Fixed** | `base-template.njk.test.ts:81-84,120-133` |
| Suggestion 4: `lang="en"` on English fallback text | **Deferred** | This is a site-wide `htmlLang` issue. Skipping it is reasonable |
| Suggestion 5: YAGNI type exports | **Fixed** | `libs/user-communication/src/index.ts:2` now exports only `COMMUNICATION_TYPES` and the two input types that callers use |
| Suggestion 6: length bounds on the test-support POST | **Fixed** | `user-communications.ts:6,23-25`, with tests at `user-communications.test.ts:107-133` |
| Suggestion 7: record the AC A3 deviation on the PR | **Open** | There is no PR yet. It is carried forward as Suggestion 5 |

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **The E2E runner treats a Playwright process killed by a signal as a pass.**
   - **File:** `e2e-tests/run-with-credentials.js:180-182` (`resolve(code || 0)`).
   - **Problem:** When the child is killed by a signal (an OOM kill or a runner cancellation), Node's `close` reports `code === null`, so the invocation counts as a success. The loop at lines 151-158 then reports overall success if the other project passed. The pre-change code had the same `code || 0`, so this isn't a regression. It now runs once per project, though, so it's worth fixing while the function is being touched.
   - **Fix:** Use `playwright.on('close', (code, signal) => resolve(code ?? (signal ? 1 : 0)))`, or more simply `resolve(code ?? 1)`.

2. **The plan and tasks text still says failures are not cached.**
   - **Files:** `docs/tickets/1349/plan.md:53` ("Failures are not cached") and `plan.md:285` ("The failure is not cached, so the next request retries"). Also `tasks.md:13` (T6, "no caching of rejections").
   - **Problem:** This contradicts the implemented negative cache and timeout, and the plan's own `message-cache.ts` section. Update both so the plan describes the shipped behaviour.

3. **Outstanding, non-blocking: Welsh `hiddenTitleSuffix` translation.**
   - **File:** `libs/web-core/src/locales/cy.ts:68`.
   - **Problem:** While a banner is live, Welsh screen-reader users hear "Pwysig [WELSH TRANSLATION REQUIRED: 'service update']". This was agreed in Clarification 5, and it should be tracked on the PR or ticket so it is replaced before release.

4. **admin-dashboard runs two independent lookups one after the other.**
   - **File:** `apps/web/src/pages/(admin)/admin-dashboard/index.ts:16-18`.
   - **Problem:** `getPendingCount()` and `getUserMessages()` don't depend on each other. A `Promise.all` would save one database round trip for CTSC admins, the same change as summary-of-publications line 130.

5. **Record the AC A3 deviation on the PR (carried forward).**
   - **Problem:** The ticket asks for an HTTP endpoint. The agreed design uses in-process lib reads (plan Decision 1, Clarification 1). Say so in the PR description so the ticket author can see the deviation was agreed.

6. **Keep unrelated untracked files out of the commit.**
   - **Problem:** The worktree also contains `AST.mock.up.docx`, `docs/demo/`, `docs/tickets/1224/`, `1493/`, `1498/`, `1802/` and `docs/tickets/619/b2c-policy/`. None of them belong to #1349. Stage paths explicitly instead of using `git add -A`.

## ✅ Positive Feedback

- The sequential-projects runner is small and does the job. Each project always runs, the exit code reflects a failure in either one, and `--pass-with-no-tests` keeps single-path invocations working. Results for the second project go to separate junit, html and `test-results` locations, so neither run overwrites the other. Playwright's webServer teardown SIGKILLs the whole process group (`playwright-core/lib/coreBundle.js:8995`), so the nightly run's second local server start gets a free port.
- The cache's failure handling is careful. The negative entry replaces only the entry that failed (`entry === current`). The fallback window never exceeds the TTL. The timeout timer is always cleared. There is a test for every branch: the lib has 100% statement and branch coverage.
- The errors gate matches the variable names the codebase actually uses (checked above), and every name has its own `it.each` case.
- The queries keep the Prisma `has: undefined` match-all guard and skip the JURISDICTION branch when there are no sub-jurisdictions (`queries.ts:15-46`). They return early without a query when there is neither a role nor a provenance.
- Output is escaped end to end. Messages are autoescaped, and the title and suffix are explicitly `| escape`d before going into `titleHtml` (`communication-banner.njk:9`). A template test proves that `<script>` and `<b>` render as text.
- The test-support POST validates every field's type, including integer arrays, and caps message length. Its tests cover each rejection.
- The E2E journeys follow the one-journey-per-test rule, with Welsh and axe checks inline. The account-home spec was scoped so that a live communication can't break it (S9). I found no other spec that asserts on a bare "Important"/"Pwysig" region or on the number of `.govuk-notification-banner` elements.

## Test Coverage Assessment

- **Unit tests:** These are thorough and follow the AAA pattern.
  - The lib has 4 test files. They cover every query shape, the cache's TTL, expiry, in-flight sharing, TTL `0`, the negative cache, the timeout, the late-failure guard and env parsing. They also cover the Welsh fallback (null, empty and whitespace), trimming and error logging.
  - The controller tests cover appending messages, and the case where the targeted lookup returns nothing, on all four pages.
  - The template tests cover the banner partial: escaping, ordering, the Welsh title, the hidden suffix, absence when there are no messages, and locale parity. They also cover the base template: placement inside `<main>`, child pages that override `content`, the errors gate, and the `<main>` attribute pass-through.
- **E2E tests:** `--list --grep-invert "@nightly"` gives **89 tests: 87 chromium and 2 isolated, with 0 tagged `@nightly`**. Listing each project separately with the runner's flags gives 87 and 2. Chromium excludes `isolated/**` (`--project=chromium --list` shows no isolated specs). S1 and S2 run in the isolated project with `workers: 1`. S3 runs in chromium and is parallel-safe, because it uses its own courts and a test-only sub-jurisdiction id. admin-dashboard has unit tests only, which is acceptable. I did not run the E2E suite itself; the first nightly run is the first real exercise of the two-invocation flow with two local web server starts.
- **Accessibility tests:** `axeCheck` (WCAG 2.0, 2.1 and 2.2 A/AA) runs inline:
  - home, and `/search` in Welsh (`isolated/communication-banner.spec.ts:25,34`)
  - account-home in English and Welsh, and system-admin-dashboard (lines 69, 77, 103)
  - a summary page in English and Welsh (`summary-of-publications-communication-banner.spec.ts:60,70`)
- **Statement coverage per changed workspace:**

| Workspace | Statements | Notes |
|---|---|---|
| `@hmcts/user-communication` (new) | **100%** | Branches 100%, functions 100% |
| `@hmcts/web-core` | **94.14%** | 37 test files pass |
| `@hmcts/test-support` | **97.78%** | 31 test files pass |
| `@hmcts/web` | **96.1%** | Run with `--exclude src/server.test.ts` (local-certificate failure, see Summary). 421 files and 4837 tests pass. Changed files: `app.ts` 98.33%. `admin-dashboard`, `summary-of-publications`, `system-admin-dashboard` and `account-home` `index.ts` are all 100% |
| `e2e-tests` | n/a | No unit tests |

No changed workspace is below 80%.

## Acceptance Criteria Verification

**Table and types**
- [x] A new table is created in account-management to store the communication data. cath-service has no separate account-management service, so the table is in its own Postgres (plan Decision 1). See `libs/postgres-prisma/prisma/schema/user-communication.prisma:1-15` and `apps/postgres/prisma/migrations/20261209162548_add_user_communication/migration.sql:2-18`.
- The communication data can be one of the following types:
  - [x] 1. For all users: `libs/user-communication/src/user-communication/model.ts:2`.
  - [x] 2. For users with selected roles: `model.ts:3`, `user-communication.prisma:6`.
  - [x] 3. For users with selected user provenances: `model.ts:4`, `user-communication.prisma:7`.
  - [x] 4. For selected venues only: `model.ts:5`, `user-communication.prisma:8`.
  - [x] 5. For venues with selected sub-jurisdictions only: `model.ts:6`, `user-communication.prisma:9`.

**Data access**
- [x] A new endpoint is created in account-management to get all communication data from the new table. This is met by the agreed deviation (plan Decision 1, Clarification 1): in-process reads in `libs/user-communication/src/user-communication/queries.ts:7-46`, exposed through `service.ts:7-21` and `index.ts:3`.

**The communication banner is created and will be displayed for the following use cases**
- [x] 1. For all CaTH users: `libs/user-communication/src/communication-banner-middleware.ts:4-9`, registered at `apps/web/src/app.ts:229-230`. The partial is `libs/web-core/src/views/components/communication-banner.njk:1-13`.
- [x] 2. For user role type on the dashboard pages: `queries.ts:18`, used at `apps/web/src/pages/(verified)/account-home/index.ts:16`, `(admin)/admin-dashboard/index.ts:18` and `(system-admin)/system-admin-dashboard/index.ts:13`.
- [x] 3. For user provenance type on the dashboard pages: `queries.ts:19`, in the same three controllers.
- [x] 4. For venue type on summary-of-publications page: `queries.ts:35`, `apps/web/src/pages/(public)/summary-of-publications/index.ts:130,136,150`.
- [x] 5. For jurisdiction type on all summary-of-publications pages for venues matching the sub-jurisdiction: `queries.ts:36-38` (`hasSome`), `summary-of-publications/index.ts:130`.

**The communication data is retrieved from the backend and displayed on selected frontend pages as follows**
- [x] 1. For communications aimed at all users, the banner is shown on every page. The middleware sets `res.locals` (`communication-banner-middleware.ts:6`), and the partial is included inside `<main>` for every page that extends the base template (`libs/web-core/src/views/layouts/base-template.njk:50-67`). The banner is left out on a render that shows an error summary, so the summary comes first (`base-template.njk:52-54`). This is a recorded design decision (plan `communication-banner-middleware.ts` section). E2E: `e2e-tests/tests/isolated/communication-banner.spec.ts:24-30` (home, search, summary and a 404).
- [x] 2. For communications aimed at selected user roles, the banner is shown on the dashboard page only after the user signs in. Only the dashboards call `getUserMessages`, and they sit behind `requireAuth`/`requireRole` (`account-home/index.ts:21`, `system-admin-dashboard/index.ts:18`, `admin-dashboard/index.ts:30`). With no user, the function returns `[]` (`service.ts:11-14`). E2E: `isolated/communication-banner.spec.ts:63-67,81-83,97-102`.
- [x] 3. For communications aimed at selected user provenances, the banner is shown on the dashboard page only after the user signs in. Same controllers, provenance branch at `queries.ts:19`. E2E: `isolated/communication-banner.spec.ts:67,88-91` (shown to the CRIME_IDAM user, not to the CFT_IDAM user).
- [x] 4. For communications aimed at selected venues, the banner is displayed on the summary-of-publications pages for those venues: `summary-of-publications/index.ts:130`. E2E: `e2e-tests/tests/summary-of-publications-communication-banner.spec.ts:54-56,76,82`.
- [x] 5. For communications aimed at selected jurisdictions, the banner is displayed on the summary-of-publications pages for venues with the same sub-jurisdiction: `queries.ts:36-38`. E2E: `summary-of-publications-communication-banner.spec.ts:57,74-75,81` (courts A and C share the sub-jurisdiction, court B does not).

**AC status:** 17 met, 0 partially met, 0 not met.

## Next Steps

- [ ] Get the Welsh translation for `communicationBanner.hiddenTitleSuffix` before release, and track it on the PR (Suggestion 3).
- [ ] Optionally make `run-with-credentials.js` treat a signal exit as a failure (Suggestion 1).
- [ ] Update `plan.md:53,285` and `tasks.md:13` to describe the negative cache (Suggestion 2).
- [ ] When opening the PR, stage only the #1349 files (Suggestion 6) and note the AC A3 deviation (Suggestion 5).
- [ ] Watch the first PR E2E run and the first nightly run. Check that both `junit-results.xml` and `junit-results-isolated.xml` are published, and that the nightly's second local web server starts cleanly.

## Overall Assessment

**APPROVED**

Every previous critical and high-priority finding is fixed, except the Welsh hidden-suffix translation, which was agreed as non-blocking. The new fix code is correct and tested: the sequential runner, the CI glob changes, the negative cache and timeout, and the errors gate. All 17 acceptance criteria are met, and every changed workspace is above 80% statement coverage. The remaining suggestions are small and can be done before or after merge.
