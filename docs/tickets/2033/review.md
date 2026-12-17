# Code Review: Issue #2033 (re-review)

## Summary

This re-review covers the full uncommitted diff against `origin/master` (18 `.ts` files) and the untracked migration `apps/postgres/prisma/migrations/20261217120000_delete_orphaned_subscription_list_types/`. I checked each fix in the code, not only in the previous "Fixes Applied" notes.

The previous HIGH item and Suggestions S1 to S4 are all fixed. I looked for new defects in four areas and found none:

- **Report parity:** the live run and the dry run now report the same list types.
- **Users who keep a court:** they keep their list types.
- **The optional `client` parameter:** it is passed through correctly and defaults to `prisma` for existing callers.
- **The `$transaction`:** it wraps the find, the delete and the orphan prune.

The notification fix is unchanged from the first review and is still correct.

Checks I ran:
- `tsc --noEmit`: clean in notifications, subscriptions, migration and system-admin-pages.
- Biome: clean on all 18 changed files.
- Unit tests:
  - migration: 661 passed
  - subscriptions: 142 passed
  - notifications: 189 passed
  - `libs/publication` processing: 353 passed
  - `libs/system-admin-pages` delete-court: 22 passed

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **One stale test name, and two tests that overlap** (`libs/subscriptions/src/repository/subscription-list-type-service.test.ts:263` and `:314`).
   - After S2, the test at `:263`, "should delete the record entirely when all list types become orphaned", tests the no-court branch: it passes `remainingLocationIds = []` and asserts `deleteOrphanedSubscriptionListTypes`.
   - The test at `:314` covers the same branch more fully (hidden ids, no `getListTypeIdsForLocation` call).
   - Rename `:263` to describe the no-court branch, or delete it. This is cosmetic.

Suggestions 5 (a real-database test) and 6 (out of scope, #1220) were deliberately not done. I have not raised them again.

## ✅ Positive Feedback

- **Dry-run parity is exact.** `planListTypes` (`libs/migration/src/users/user-migration.ts:195-201`) follows what `writeInTransaction` does (`target-queries.ts:74-89`):
  - `removeSubscriptionsNotInOg` drops every `MIGRATED_SEARCH_TYPES` key, which includes `LOCATION_ID` (`mapping.ts:60-67`), that OG CaTH does not have.
  - `createMany` then adds `newSubscriptions`.
  - The dry run's "kept AI `LOCATION_ID` key ∈ `ogSubscriptionKeys`, or a new `LOCATION_ID` subscription" is therefore the same as the live run's `count > 0`.
  - When `hasPreferences` is false, both return empty preferences. `user-migration.test.ts:355` asserts the dry run and the following migration match.
- **Users who keep a court keep their list types.** `shouldWriteListTypes` is true whenever OG CaTH has preferences and a `LOCATION_ID` row remains after the write (`target-queries.ts:82`). The dry-run case is tested at `user-migration.test.ts:414`.
- **The report compares the right two states.** `reportMappedUser` compares AI CaTH before the run with what the write left (`run-user-report.ts:62-65`). A case-only user therefore settles to "unchanged" on a re-run (`run-user-report.test.ts:272`), and a deleted row is reported as removals (`:290`).
- **The `client` parameter is passed through cleanly.**
  - It defaults to `prisma`, so the existing callers are unaffected: `findSubscriptionsByLocationId`, `deleteSubscriptionsByLocationIdRecord` and the single-arg `deleteOrphanedSubscriptionListTypes([userId])` in `subscription-list-type-service.ts:75`.
  - The only transactional caller passes `tx` to all three queries (`service.ts:94-100`), and `service.test.ts:767` asserts this.
- **The transaction is correct.**
  - The early `return 0` inside the callback commits an empty transaction.
  - A prune failure rejects, so Prisma rolls back (`service.test.ts:791`).
  - `performLocationSubscriptionsDeletion` reads subscribers before the call and sends emails after it, so its behaviour is unchanged (`libs/system-admin-pages/src/delete-court/service.ts:114-122`).
- **The prune uses the database-side check.** `pruneStaleListTypesForUser` now relies on the `none: { searchType: "LOCATION_ID" }` condition in the DELETE (`subscription-list-type-service.ts:73-77`). It also keeps the row in an edge case the old code got wrong: a `LOCATION_ID` row whose `searchValue` is not numeric is filtered out of `remainingLocationIds`, but it still counts as a court in the database.
- **Notification correctness, re-confirmed:**
  - **Location scope:** list-type subscribers are found from `subscription` rows filtered to `LOCATION_ID` at the publishing court (`subscription-queries.ts:96-117`).
  - **No duplicate emails:** the list-type and location audiences cannot overlap (`some` vs `none` on `subscriptionListTypes`), `@@unique([userId, searchType, searchValue])` allows one subscription per user per court, and case-notified users are excluded through `notifiedUserIds`.
  - **Audit rows:** `processUserNotification` writes `Pending`/`Sent`/`Failed`/`Skipped` rows against a real `subscriptionId` (`notification-service.ts:722`).
- **The migration SQL is safe.**
  - It is a single idempotent `DELETE ... WHERE NOT EXISTS` on the correct mapped columns (`user_id`, `search_type`).
  - It only removes rows that, after Part 1, can no longer cause an email.
  - Its timestamp, `20261217120000`, is after the latest migration on `origin/master` (`20261209100000`).

## Previous Findings Status

| Item | Status | Evidence |
|---|---|---|
| HIGH 1: run report claims list types that were never written | Fixed | See below |
| S1: `tasks.md` task 3 said `notifiedUserIds` was returned | Fixed (docs) | See below |
| S2: prune with the database-side check | Fixed | See below |
| S3: make `deleteSubscriptionsByLocationId` atomic | Fixed | See below |
| S4: rename `hasLocationSubscription` | Fixed | See below |
| S5: real-database test | Not done, by agreement | No action |
| S6: no locale, no Excel attachment on the list-type path (#1220) | Not done, out of scope | No action |

Evidence for each fix:

- **HIGH 1:**
  - `WriteOutcome.listTypes` (`target-queries.ts:91`, type at `:135`).
  - `reportMappedUser` uses `listTypesWritten` (`run-user-report.ts:62-82`, field at `:135`).
  - The live run passes `result.listTypes` (`user-migration.ts:181`). The dry run passes `planListTypes` (`:167`, `:195`).
- **S1:** `tasks.md:26` and `plan.md:189`. Clarification 3 is recorded as decided (`plan.md:333`). The code still returns `[]` (`notification-service.ts:644`), and that is now intentional.
- **S2:** `subscription-list-type-service.ts:73-77`, tested at `subscription-list-type-service.test.ts:314`.
- **S3:**
  - The transaction is at `service.ts:91-102`.
  - The `client` parameter is at `queries.ts:88` and `:206`, and `subscription-list-type-queries.ts:68`.
  - Tests: `service.test.ts:767` and `:791`, `queries.test.ts:144` and `:628`, `subscription-list-type-queries.test.ts:236`.
- **S4:** `shouldWriteListTypes` (`target-queries.ts:82`).

Summary of the previous "Fixes Applied" section:
- **HIGH 1:**
  - `writeInTransaction` returns the stored list types. They are empty when the write skipped or deleted the row, and `NO_LIST_TYPES` is the exported empty value.
  - The report diffs the AI CaTH state before the run against what was written.
  - The dry run uses `planListTypes`, which applies the same court rule.
  - New tests:
    - `run-user-report.test.ts:257`, `:272` and `:290`.
    - The `user-migration.test.ts:301` block, covering a case-only user: dry run, migration, parity between the two, a re-run reported as unchanged, removal of the last court, and a kept court.
    - Assertions on `listTypes` in `target-queries.test.ts`.
- **S1:** the task, the plan and Clarification 3 now say that `notifiedUserIds` from the list-type path is deferred to #1220 Option 4.
- **S2:** when no courts remain, the prune calls `deleteOrphanedSubscriptionListTypes([userId])`.
- **S3:** one `prisma.$transaction`, with an optional `client: Prisma.TransactionClient = prisma` added to the three queries.
  - A known gap remains. Postgres defaults to READ COMMITTED, so a subscription committed between the find and the delete is still deleted without its user being in the prune list.
  - The orphan this leaves sends no emails. I agree this is acceptable.
- **S4:** the rename.
- **Verification reported then:** the same test counts as now, `tsc` clean, Biome clean, and the coverage figures below.

## Test Coverage Assessment

- **Unit tests:** Good. The AC test is at `libs/notifications/src/notification/notification-service.test.ts:136`. The new tests for HIGH 1 and S1 to S4 are listed above. All pass.
- **E2E tests:** None, by decision D3. The change is backend-only, and no E2E spec asserts list-type notification or migration report output.
- **Accessibility tests:** Not applicable. No templates or UI changed.
- **Statement coverage per changed workspace (`npx vitest run --coverage`):**
  - `libs/notifications`: 96.56% (281/291)
  - `libs/subscriptions`: 96.92% (252/260)
  - `libs/migration`: 98.86% (1390/1406)

  All are above 80%.
- **Not verified by me:** I reviewed the cleanup SQL but did not run it against a database (task 18).

## Acceptance Criteria Verification

- [x] **A list-type subscriber is only notified when the publication's location is one of their `LOCATION_ID` subscriptions.**
  - `libs/notifications/src/notification/subscription-queries.ts:96-101` reads `subscription` rows with `searchType: "LOCATION_ID"`, `searchValue: locationId.toString()` and a matching `subscriptionListTypes.some` filter.
  - `libs/notifications/src/notification/notification-service.ts:690` passes the publication's location.
  - The old global query has been deleted.
- [x] **A unit test covers a subscriber at Court A not being notified for a Court B publication.** `libs/notifications/src/notification/notification-service.test.ts:136` asserts that a Court B publication produces no `sendEmail` call and no audit row, and that a Court A publication sends exactly one email.
- [x] **This must be resolved before any notification-fallback work (Option 4 from #1220).** This is a sequencing constraint, and the bug is fully fixed:
  - No code path sends list-type emails without the location check (`notification-service.ts:690-722`).
  - Existing orphan rows are deleted by the migration.
  - New orphans are prevented on the three write paths: `target-queries.ts:82-89`, `subscription-list-type-service.ts:73-77` and `service.ts:91-102`.
  - List-type sends are now audited, which gives Option 4 its "already notified" data.

## Next Steps

- [ ] Optionally, rename or remove the overlapping test at `subscription-list-type-service.test.ts:263`.
- [ ] Run the cleanup migration locally (`yarn db:migrate`) before merge, if not already done.
- [ ] Commit, including the untracked migration directory, and raise the PR.

## Overall Assessment: APPROVED

The previous HIGH item and S1 to S4 are all fixed, and the fixes introduce no new defects. All three acceptance criteria are met, and every changed workspace is above 80% statement coverage.
