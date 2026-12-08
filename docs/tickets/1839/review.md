# Code Review: Issue #1839

System Admin: Migration > Locations screen to move location reference data from OG CaTH to AI CaTH.

Branch `feat/1839-migration-locations`. Every change is uncommitted, and the new files are untracked. Reviewed against `docs/tickets/1839/ticket.md`, `plan.md` (section 6 decisions treated as authoritative) and `tasks.md`.

## Summary

The implementation follows the plan closely and is of high quality overall:

- There is a new `@hmcts/location-migration` lib. Its parts are a parser, a normaliser, a three-pass matcher, a pure plan with a SHA-256 hash, an exceljs workbook, an apply step in one transaction, and run queries guarded by a partial unique index.
- There are three System Admin pages and a Migration tile.
- `PIP_DATA_MANAGEMENT_URL` is new. The token is only sent to `pip-data-management.<env>.platform.hmcts.net`, and redirects are not followed.
- Location seeding stops on both seed paths.
- UI-baseline local mode now creates its own fixture courts.

Lint (Biome) passes, and `tsc --noEmit` passes for `libs/location-migration` and `apps/web`. Every changed workspace has more than 94% statement coverage.

I verified the FK cascade assumptions in the actual SQL migrations. `location_region`, `location_sub_jurisdiction`, `location_reference` and `location_metadata` are all `ON DELETE CASCADE ON UPDATE CASCADE`:

- `20251117172706_add_location_reference_data_tables/migration.sql:84,90`
- `20260520113517_add_location_reference/migration.sql:19`
- `20260126174218_add_location_metadata/migration.sql:19`

Nothing later drops or recreates these FKs. The old `subscription_location_id_fkey` was dropped in `20260119151000…/migration.sql:2`. No other table holds a location ID.

I did not find a critical defect. There are four correctness gaps in edge cases of the migration, and each should be fixed before this runs on a shared environment:

- orphaned records at a reused ID
- a subscription unique collision
- synthetic seed references treated as match evidence
- a committed migration recorded as Failed

The apply step's correctness also depends on Postgres behaviour that the mocked-`tx` tests cannot prove: unique constraints checked row by row, PK cascade, and `LOCK` before the snapshot. That needs one real-database check before merge.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **Orphaned records at an ID that gets reused are silently attached to a different court**
   - **Where:** `libs/location-migration/src/plan/migration-plan.ts:128-138`, with `plan-issue.ts:24-26`, and `apply/apply-migration.ts:77-93`.
   - **Problem:** Some artefacts, archived artefacts and `LOCATION_ID` subscriptions hold a numeric location ID that no AI location has. They are reported only as warnings, described as "They are not changed". If OG *adds* a location at that ID, or an ID change *targets* it, those records start to belong to the new OG court. Their location ID does not change, but its meaning does. For example, a subscription left over at `300` from a deleted AI court starts sending notifications for OG court 300.
   - **Impact:** Publications are shown under the wrong court, and subscribers are notified about a court they never chose. This undermines the purpose of the ticket, which is that migrated data finds "the same courts".
   - **Solution:** In `buildMigrationPlan`, compare the orphan IDs with the final ID set: `writes[].locationId` plus kept IDs. Raise a blocking issue (for example `orphans-at-target-id`, with `ogLocationId` and a count) when they overlap. Then update the description text and the Problems sheet. Add a plan test for both an added ID and an ID-change target.

2. **An ID change onto an ID with orphaned subscriptions makes the whole transaction fail on `unique_user_subscription`**
   - **Where:** `libs/location-migration/src/apply/apply-migration.ts:88-91`, and `prisma/schema/subscription.prisma:13`.
   - **Problem:** The plan says a clash "cannot happen" because the mappings are one-to-one. That ignores orphaned subscriptions already at `toId`. Suppose user U has a subscription to `1` (AI 1), and also an orphaned one to `300`, and the plan maps 1→300. The second-phase `updateMany` violates `(user_id, search_type, search_value)` and raises P2002. The transaction rolls back, so there is no data damage. But the run is `FAILED (transaction-failed)` with no indication why, and every later run fails the same way.
   - **Solution:** This is covered by the blocking issue in item 1. Alternatively, count the subscriptions at each `toId` per user in `loadDependents` and block. Add an apply or plan test for this case.

3. **Synthetic seed references count as evidence for a pass-2 match**
   - **Where:** `libs/location-migration/src/plan/location-matcher.ts:78-84`.
   - **Problem:** The deploy and local seeds that this PR removes wrote one fake reference per seeded court: `SNL::<locationId + 100>`, row id `seedref_<id>` (see the removed `generateLocationReferencesSql`). Environments that were seeded still have these rows, so AI courts 1–27 carry SNL IDs 101–127. If any OG location has a real SNL reference in that range, `corroborates()` accepts it. The two locations are then paired as an ID change even when both names differ, and all of the AI court's artefacts and subscriptions move to that OG court. A match on reference alone raises no warning, unlike `matched-by-id-only`.
   - **Solution:**
     - In `loadAiLocations`, ignore references whose `locationReferenceId` starts with `seedref_`, or leave them out of matching.
     - Raise a `matched-by-reference-only` warning when a pass-2 pair agrees on neither the English nor the Welsh name.
     - Add a matcher test for this case.

4. **A committed migration can be recorded and audited as Failed**
   - **Where:** `libs/location-migration/src/location-migration-service.ts:107-112`. The test at `location-migration-service.test.ts:281-291` asserts this behaviour.
   - **Problem:** `completeRun` runs after `prisma.$transaction` has committed. If `completeRun` throws (a DB blip, or the bytea write failing), the outer `catch` calls `failRun(runId, "unexpected-error")`. The controller then writes `Status: Failed` to the audit log, but AI CaTH's locations *have* changed. The code already guards this for the Excel build, with the comment "The transaction has committed by now…", but not for the status write.
   - **Impact:** The audit trail and run history are wrong about a live data change, which conflicts with the "audit log is updated" criterion.
   - **Solution:**
     - Track `isCommitted` after the transaction.
     - If `completeRun` fails, retry it without `excelFile`. If that also fails, return `{ kind: "completed" }` and log the run ID and error code, so the audit says Completed.
     - Never call `failRun` after a commit.
     - Update the test.

5. **Apply-step correctness is proven only against a mocked `tx`**
   - **Where:** `libs/location-migration/src/apply/apply-migration.test.ts` (all cases).
   - **Problem:** The tests check that the right calls happen in the right order. They cannot prove the Postgres behaviour the design depends on:
     - non-deferrable `UNIQUE(name)` / `UNIQUE(welsh_name)` checked per row during parking
     - PK updates cascading to the four child tables, including negative IDs
     - the `location_metadata.location_id` unique constraint during a swap
     - `LOCK TABLE` being taken before the Serializable snapshot
   - **Impact:** Acceptance criteria 3 and 4 are only partly verified (see below).
   - **Solution:** Do one of these before merge:
     - Run a scripted check against the local docker Postgres: seed a chain (1→300, 300→5), a swap (1↔2) with metadata on both, and a name swap. Then run `applyMigrationPlan` in a real `$transaction` and assert the final rows. Record the result in the PR.
     - Add a small integration test that runs against the dev database. CI skips it if needed.

   Then complete the manual AAT check, which is unchecked in `tasks.md`: dry run → Excel → migrate → orphan SQL → second dry run shows 0 changes.

6. **Welsh content is placeholders only**
   - **Where:** all three `cy.ts` files: `migration-locations/cy.ts` (68 placeholders), `migration-locations-confirm/cy.ts` (21), and `migration/cy.ts` (the new tile).
   - **Problem:** The criterion asks for "Welsh content for every page". Every value is `[WELSH TRANSLATION REQUIRED: '…']`. This follows the repo convention, but the criterion is not met until real translations land.
   - **Solution:** Raise a translation request and track it on the ticket. In the meantime, the key-parity tests are correct and should stay.

## 💡 SUGGESTIONS

1. **The plan hash does not cover AI-side field differences.**
   - **Where:** `libs/location-migration/src/plan/migration-plan.ts:181-200`.
   - **Problem:** `hashPlan` covers the OG rows, `idChanges`, `removals` and `notRemoved`, but not which matched locations are `changed`. Suppose an admin edits a location (for example, through a reference data upload) between the dry run and Start migration, so an `unchanged` location becomes `changed`. The hash still matches, and the migration writes one more location than the admin confirmed. The result still converges on OG, but plan section 1 says "what the admin confirmed is exactly what gets written". That is not strictly true.
   - **Fix:** Add `entries.map(e => [e.status, e.ai?.locationId, e.og?.locationId, e.changedFields])`, sorted, to the canonical JSON.
2. **The download 404 is rendered without page content.**
   - **Where:** `apps/web/src/pages/(system-admin)/migration-locations-download/index.ts:20`.
   - **Problem:** `res.render("errors/404")` passes no `t`, but `errors/404.njk` reads `t.title` and `t.heading`. Compare `notFoundHandler` in `libs/web-core/src/middleware/govuk-frontend/error-handler.ts:19-23`, which passes `en`, `cy` and `t`. `delete-user-confirm` uses the same bare call, so `res.locals` may make it work. The E2E test asserts "Page not found", so run it to confirm.
   - **Fix:** Pass `{ en: en.error404, cy: cy.error404, t }` so the page title and h1 are never empty (WCAG 2.4.2).
3. **`FILLS` is exported only for tests.**
   - **Where:** `libs/location-migration/src/excel/comparison-workbook.ts:6`.
   - **Problem:** It is used only by `comparison-workbook.test.ts`, which goes against CLAUDE.md pitfall 13.
   - **Fix:** Inline the ARGB literals in the test, or assert on the Status text plus "has a solid fill".
4. **A comment is now in the wrong place.**
   - **Where:** `apps/ui-baseline/cath/run.ts:131`.
   - **Problem:** `// When the run with this token started, from the seconds it carries` now sits above the new `fixtureCourt()` instead of `runStartedAt()`.
   - **Fix:** Move `fixtureCourt` below `runStartedAt`, or put the comment back above `runStartedAt`.
5. **The E2E test uses CSS selectors.**
   - **Where:** `e2e-tests/tests/system-admin/migration-locations.spec.ts:41,43`.
   - **Problem:** `page.click('a.admin-tile:has-text("…")')` uses a CSS selector. CLAUDE.md prefers role selectors.
   - **Fix:** Use `page.getByRole("link", { name: "Locations" })`, scoped if needed.
6. **The "Start migration" link uses the warning button style.**
   - **Where:** `migration-locations/index.njk:74`.
   - **Problem:** This control only navigates to the confirmation page. GOV.UK reserves `govuk-button--warning` for the destructive action itself, which the confirm page already uses.
   - **Fix:** Use a secondary or primary button here.
7. **Error page titles have no "Error:" prefix.**
   - **Where:** `migration-locations` and `migration-locations-confirm`.
   - **Problem:** When the error summary shows, the `<title>` has no "Error:" prefix. This is GOV.UK guidance; the base layout does not add it anywhere in the repo.
   - **Fix:** Consider adding it in `base-template.njk` when `errors` is set, as a separate ticket.
8. **The run is a long synchronous request.**
   - **Where:** POST `/migration-locations-confirm`.
   - **Problem:** The request can take up to 30 s (OG fetch) plus 60 s (transaction timeout). If the ingress or Front Door idle timeout is shorter, the admin sees a gateway error while the run completes. The data is safe, and history shows the result.
   - **Fix:** Check the AAT ingress timeout. Consider showing "Refresh to see the result" on a 504.
9. **The OG count can show "Not known yet" when a count exists.**
   - **Where:** `migration-locations/index.ts:87`.
   - **Problem:** If the latest run failed before planning, the summary shows "Not known yet" even though an earlier run has a count.
   - **Fix:** Use the latest run with `counts`. This is consistent with decision "OG count from latest run" if read as "latest run that has a count".
10. **The reference data upload can clear `location_type`.**
    - **Where:** `libs/system-admin-pages/src/reference-data-upload/repository/upload-repository.ts:25`.
    - **Problem:** A CSV row with no references writes `locationType: null`, which wipes a migrated value. Validation probably requires a reference, so this is low risk.
    - **Fix:** Consider leaving `locationType` unchanged when it is null.
11. **One `deleteMany` is redundant.**
    - **Where:** `apply-migration.ts:44-47`.
    - **Problem:** `writeLocation` deletes references again for each location.
    - **Fix:** Keep the bulk delete, because it is what lets a reference move between locations. Add a one-line reason, or accept the duplicate.
12. **`tasks.md` is out of date.**
    - **Where:** `docs/tickets/1839/tasks.md`.
    - **Problem:** It still shows "Update `CLAUDE.md` section 7 and `apps/postgres/README.md`" as `[ ]`, but both are updated in the diff.
    - **Fix:** Tick the item.

## ✅ Positive Feedback

- **Security:**
  - Every handler is `RequestHandler[]` with `requireRole([SYSTEM_ADMIN])`. That includes the download route (`migration-locations-download/index.ts:32`).
  - `dryRunId` and `runId` are checked against a UUID regex before use.
  - The token is sent only when the host passes `getPipApiScope` and starts with `pip-data-management.`. The URL must be https, with no userinfo and no query string. `sendOutboundRequest` uses `redirect: "manual"`, so a 3xx cannot pass the bearer token on to another host.
  - Logs carry only the host, stage, reason and code. Parse errors give the field path and index, never values. Audit details are counts and codes only.
  - The only raw SQL is a static `LOCK TABLE` tagged template, with no interpolation.
  - Session cookies are `SameSite=Lax`, which protects the state-changing POSTs from cross-site requests.
- **Transaction design:**
  - `LOCK … SHARE ROW EXCLUSIVE` runs before the plan is rebuilt inside `tx` under Serializable isolation.
  - Blocking issues and hash mismatches return without writing anything.
  - Removals run first, then names are parked, then IDs move through negative values (two phases), then the text columns move through per-mapping temporary values.
  - Only `searchType: "LOCATION_ID"` subscriptions are touched, and `NoMatch…` IDs are never touched.
  - In-use checks include archived artefacts, as decided.
- **Concurrency:** A partial unique index allows only one `IN_PROGRESS` run, and stale runs are recovered after 15 minutes. Only the *latest* completed dry run with no blocking issues can be confirmed.
- **Safety rails:**
  - An empty OG response is blocking (`og-empty`).
  - A negative AI ID is blocking.
  - An ID, name or reference held by a kept location is blocking.
  - Ambiguous matches in either direction are blocking.
  - Test locations (`E2E_`, `SMOKE_TEST_LOCATION_`, `uic…`) are exempt, matching the user's decision.
- **Performance:** The run history and summary never select `excel_file`. `runIdsWithExcel` uses `IS NOT NULL` only, and the bytea is read only on download. Dependents are loaded with three `groupBy` queries rather than per location.
- **Accessibility:**
  - Only GOV.UK macros are used.
  - Tables have captions.
  - Status tags always show text.
  - Download links include visually hidden context.
  - No button is ever shown disabled; inset text explains why Start migration is missing.
  - The error summary appears for conflicts.
  - Axe runs in English and Welsh in the E2E journey, and keyboard reachability is checked.
- **Seeding:** The location realign and all location SQL are removed. The taxonomy and list-type SQL do not depend on locations, and `start.sh` needs no change. Tests assert that no location tables appear, on both seed paths.
- **Code quality:** Types are discriminated unions throughout, there is no `any`, comments explain why, and module ordering follows CLAUDE.md. The refactor of `upsertLocations` → `writeLocation` keeps dependencies pointing one way.

## Test Coverage Assessment

**Unit tests:** These are broad and follow AAA. They cover the parser, normaliser, matcher (all three passes and ambiguity), plan (every status, blocking issues, orphans, idempotency, stable hash), workbook (fills read back through exceljs), apply (order, chain, swap, in-use, blocked, plan-changed, rollback), runs, service, controllers, templates (Cheerio, Welsh, key parity), seeds and the OG client.

**Gaps:**
- no test against a real database (HIGH 5)
- no test for orphans at a target ID (HIGH 1 and 2)
- no test for a match on a fake reference alone (HIGH 3)
- the post-commit status failure is asserted the wrong way round (HIGH 4)

**E2E:** There is one `@nightly` journey, `e2e-tests/tests/system-admin/migration-locations.spec.ts`. It covers tile navigation, the summary and history, Welsh, Axe in both languages, the redirect for an invalid `dryRunId`, the download 404, and keyboard focus. Dry run and Start migration are intentionally not pressed, which is reasonable for shared environments. The run behaviour therefore depends on the unit tests and the manual AAT check.

**Accessibility:** Axe runs inline in both languages. Template tests cover the caption, tags, hidden text and error summary.

| Workspace | Statements | Tests |
|---|---|---|
| libs/location-migration | 99.45% | 124 passed |
| libs/location | 94.68% | 218 passed |
| libs/pip-api-client | 96.55% | 112 passed |
| libs/system-admin-pages | 94.19% | 582 passed |
| libs/third-party-user | 99.30% | 152 passed |
| apps/postgres | 94.87% | 16 passed |
| apps/web | 95.83% | 4364 passed, 3 skipped |
| apps/ui-baseline | 97.99% | 832 passed, 2 failed (both known and unrelated: `package.test.ts` reads the local untracked `libs/list-types/.claude`; `runs.test.ts` is flaky). `cath/` alone: 172/172 passed |

No workspace is below 80%.

## Acceptance Criteria Verification

- [x] **Only System Admins can see and use the Migration > Locations tile.** All of these are `[requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`:
  - `migration-locations/index.ts:67-68`
  - `migration-locations-confirm/index.ts:40-41`
  - `migration-locations-download/index.ts:32`
  - `migration/index.ts:20` (the tile host)

  The role test is at `migration-locations/index.test.ts:67`.
- [x] **A dry run produces the colour-coded Excel comparison and writes nothing.** `runDryRun` (`location-migration-service.ts:33-61`) only writes its own run row and never opens the apply transaction. The fills, Status text and three sheets are in `excel/comparison-workbook.ts:6-11,137-158`, and the read-back test is `comparison-workbook.test.ts`. The no-writes test is `location-migration-service.test.ts:87`.
- [~] **The migration makes AI CaTH's locations, regions, sub-jurisdictions and provenance references match OG CaTH's.**
  - **Done:** `apply-migration.ts:30-50` and `writeLocation` (`libs/location/src/repository/location-write.ts:4-35`).
  - **Missing:** It is verified only against a mocked `tx` (HIGH 5). The AAT run is not done, and the PR-description task in `tasks.md` is unchecked. A fake seed reference could pair the wrong courts (HIGH 3).
- [~] **Where a location ID changes, every artefact, archived artefact, subscription and location metadata record that used the old ID uses the new one, and none is left pointing at a missing location.**
  - **Done:** The two-phase remap is in `apply-migration.ts:66-93`. Metadata and the child tables follow through cascades I verified in the SQL migrations. The chain and swap tests are at `apply-migration.test.ts:113,136`.
  - **Missing:** There is no real-database proof. Orphans at a reused or target ID are attached to the new court (HIGH 1), and an orphaned subscription at a target ID breaks the transaction (HIGH 2). The AAT orphan SQL check has not been run.
- [x] **A location still in use is never deleted.** In-use means an artefact, archived artefact or `LOCATION_ID` subscription exists (`migration-plan.ts:90-92`). Such a location gets status `notRemoved` (`migration-plan.ts:30-35`), and `deleteMany` takes only `plan.removals` (`apply-migration.ts:30-32`). Dependents are recomputed under the table lock. The test is at `apply-migration.test.ts:154`.
- [x] **Deploys and local seeding do not undo a completed location migration.** All location SQL and the location realign are removed from `apps/postgres/prisma/generate-seed-sql.ts:14-50`. `seedReferenceData` (`libs/location/src/seed-data.ts`) writes only the taxonomy and list types. The tests are at `generate-seed-sql.test.ts:192` and `seed-data.test.ts:80`.
- [x] **Running the migration again makes no further changes.** Pass 1 matches every location, the normalisation always gives the same result, and sets are compared without regard to order. The test is at `migration-plan.test.ts:282`: feeding the applied state back in gives all-zero changes and the same hash. It still needs confirming on AAT, as part of the second dry run in HIGH 5.
- [x] **Run history is shown, and the audit log is updated.**
  - The history table is at `migration-locations/index.njk:90-126`, using `listRuns` (`run/run-queries.ts:81-85`).
  - `logAction` is called for every outcome, with `shouldLog: false` (`migration-locations/index.ts:53-65,159-172`; `migration-locations-confirm/index.ts:22-37,66-79`).
  - New actions are in `libs/system-admin-pages/src/audit-log/logger.ts:21-22`.
  - HIGH 4 is a correctness gap in what gets recorded in one failure path.
- [~] **The page meets the WCAG 2.2 AA accessibility standard, with Welsh content for every page.**
  - **Done:** GOV.UK components throughout, Axe in both languages in the E2E test (`migration-locations.spec.ts:52-59`), key-parity tests, and `?lng=cy` kept on every link and redirect.
  - **Missing:** The Welsh values are placeholders (HIGH 6). The download 404 content needs checking (Suggestion 2).

## Next Steps

- [ ] HIGH 1/2: block when orphaned records sit at a final location ID; add plan and apply tests.
- [ ] HIGH 3: leave `seedref_` references out of matching and warn on reference-only matches; add a matcher test.
- [ ] HIGH 4: never mark a committed migration as Failed; fix the service test.
- [ ] HIGH 5: run the apply step against a real Postgres (chain, swap with metadata, name swap) and record the result. Then run the AAT check: dry run → Excel review → migrate → orphan SQL → second dry run shows 0 changes.
- [ ] HIGH 6: request the Welsh translations for the three `cy.ts` files.
- [ ] Suggestions 1–12, as time allows. Suggestion 1 (the hash) and Suggestion 2 (the 404 content) matter most.
- [ ] Tick the CLAUDE.md/README task in `tasks.md`, and add the manual AAT steps to the PR description.
- [ ] Re-run `yarn lint:fix`, `yarn test` and `yarn build` from the root, then ask for a re-review.

## Overall Assessment: NEEDS CHANGES

There are no critical defects, and the design and implementation are strong. Three acceptance criteria are only partly met (3, 4 and 9), and there are four correctness gaps in edge cases of the live data migration (HIGH 1–4). These need fixing, and the apply step needs one check against a real database, before this is used on a shared environment.

## Fixes applied

### High priority

1. **Orphaned records at a reused ID — fixed (blocking).** `buildMigrationPlan` now finds the numeric location IDs that records use but no AI location has. If any of them is an ID the migration will write (an added OG location or an ID-change target), the plan raises the blocking issue `orphans-at-target-id` with `ogLocationId` and the total record count. It appears in the Problems sheet with a reason that tells the admin to correct or remove those records, and it includes no payload values. The on-screen blocked warning already points to the Problems sheet. The orphan warnings now count only orphans at IDs OG does not use, and their text says so. Tests: `migration-plan.test.ts` covers an added ID, an ID-change target, and a chain where records at a vacated ID are not orphans.
2. **Subscription unique collision — fixed.** The only way `unique_user_subscription` can be hit is an orphaned subscription at a `toId`, so the item 1 block covers it. It is detected in the dry run and again in the plan rebuilt inside the transaction, so the run ends as `blocked` and the transaction no longer fails. Tests: a mocked-`tx` case in `apply-migration.test.ts`, and a real-database case in `apply-migration.db.test.ts` (same user, subscriptions at `1` and orphaned at `300`, mapping 1→300).
3. **Synthetic seed references — fixed.** Both old seeds wrote `SNL` with `provenanceLocationId = String(locationId + 100)`. The deploy seed used row id `seedref_<id>`, but the local `seed-data.ts` used a cuid, so the row id cannot be used to recognise them. The matcher therefore leaves out exactly that pattern (`SNL` and `locationId + 100` of the AI location holding it) when it looks for evidence. It is still compared and replaced in the diff, and still counts as a `reference-in-use` conflict, because it really is in the table. A pass-2 match that agrees on neither name now raises the `matched-by-reference-only` warning. Tests: a fake seed reference does not match, a real SNL reference outside the pattern still matches, and the warning is raised.
4. **Committed migration recorded as Failed — fixed, differently from the proposal.** The run is now marked completed *inside* the migration transaction: `completeRun(runId, plan, null, tx)`. The run status commits or rolls back atomically with the location changes. If the status write fails, nothing is committed and `transaction-failed` is accurate. After the commit, the Excel file is built and attached with the new `saveRunExcel`, and a failure there is only logged (`stage=excel-save`, error name and code only). `failRun` is never reached after a commit. I chose this over "retry without excel, then return completed" because the retry still leaves the run `IN_PROGRESS` if both writes fail, and `markStaleRuns` would then record it as `interrupted`. The old test that asserted `unexpected-error` is replaced by three tests: the status-write failure rolls back (`transaction-failed`), a failed Excel build still completes, and a failed Excel save still completes.
5. **Real-database proof — fixed (test added, run locally, passed).** The repo has no existing DB-backed test pattern; `vitest.setup.ts` mocks `@hmcts/postgres-prisma` globally. I added `libs/location-migration/src/apply/apply-migration.db.test.ts`. It is skipped unless `LOCATION_MIGRATION_TEST_DATABASE_URL` is set. It unmocks Prisma and imports it dynamically, so nothing needs a generated client when it is skipped. Each test runs in one interactive transaction that is always rolled back. It clears locations and their dependents and creates its own taxonomy, list type and user inside that transaction, so it can use the literal IDs 1, 2, 300 and 5. Cases:
   - an ID swap 1↔2 with metadata on both, plus a name swap at fixed IDs 7/8 (`UNIQUE(name)` / `UNIQUE(welsh_name)`), including a same-user `LOCATION_ID` subscription on each of 1 and 2
   - a chain 1→300, 300→5 with metadata on both
   - the orphan-subscription block
   
   The tests assert the final `location`, `location_region`, `location_sub_jurisdiction`, `location_reference` and `location_metadata` rows; the remapped `artefact`, `artefact_archive` and `LOCATION_ID` subscriptions; and that a `CASE_NUMBER` subscription with value `1` is not changed. Run against the local Postgres: 3/3 passed. Row counts before and after are identical. A deliberately wrong expectation failed as it should, which shows the assertions really execute. The `LOCK TABLE`-before-snapshot ordering is not provable in a single-session test, so it stays covered by the call-order unit test. **The manual AAT check is still outstanding.**
6. **Welsh content — not fixed.** Real Welsh cannot be produced here. The `[WELSH TRANSLATION REQUIRED: '…']` placeholders stay, per project convention, and the new `errorPrefix` keys follow the same convention. A translation request is still needed.

### Suggestions

1. **Hash covers AI-side differences — fixed.** The canonical JSON now includes every entry's `[status, aiLocationId, ogLocationId, sorted changedFields]`, sorted. Test: an AI-only email edit changes the hash. The idempotency test still passes.
2. **Download 404 content — fixed.** It renders `errors/404` with `en`, `cy` and `t` from `errorViewsEn/Cy.error404`, the same as `blob-explorer-json-file/download.ts`. Tests cover English and Welsh.
3. **`FILLS` exported for tests — fixed.** It is no longer exported. The test has its own ARGB literals.
4. **Misplaced comment — fixed.** The comment is back above `runStartedAt` in `apps/ui-baseline/cath/run.ts`.
5. **E2E CSS selectors — fixed.** The test uses `page.getByRole("main").getByRole("link", { name: /^Migration\b/ })` and `/^Locations\b/`. The tile's accessible name includes its description, hence the anchored regex. Not run here, because it needs a running app.
6. **Start migration link style — fixed.** It is now `govuk-button--secondary`. The confirm page keeps the warning button for the destructive action.
7. **"Error:" title prefix — fixed per page.** The review says the repo never does this, but some pages do it per page (`case-name-search`, `list-type-visibility`). Both migration pages now override `pageTitle` to prefix `errorPrefix` when `errors` is set. `errorPrefix` is added to en/cy, with cy as a placeholder. Template tests cover the title with and without errors. Changing `base-template.njk` for every page is left for a separate ticket, as suggested.
8. **Long synchronous request — not changed.** There is no ingress or Front Door timeout setting in `apps/web/helm`, so it cannot be checked from the repo, and a 504 page comes from the gateway, not the app. The data is safe either way. The run status now commits with the data (HIGH 4), so history is accurate after a refresh. This needs checking on AAT.
9. **OG count "Not known yet" — fixed.** The count now comes from the latest run that has counts, which matches decision "OG count from latest run" read as "latest run with a count". Test added.
10. **Upload clearing `location_type` — fixed.** `LocationWrite.locationType` is now optional, and leaving it out keeps the stored value. The reference data upload passes `undefined` when the row has no usable type. The migration always passes OG's value (including `null`), so it still converges on OG. Tests are in `location-write.test.ts` and `upload-repository.test.ts`.
11. **Redundant `deleteMany` — kept, with a reason.** The bulk delete stays, with a comment saying why: it lets a reference move between locations without breaking the unique `(provenance, provenance_location_id)`. `writeLocation`'s own delete is then a no-op.
12. **`tasks.md` — fixed.** The CLAUDE.md/README task is ticked. The AAT/PR-description task is left unchecked.
