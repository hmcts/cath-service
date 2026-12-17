# Tasks: #2033 List-type notifications scoped to subscribed courts

## Implementation Tasks

### Part 1: scope list-type sends to the publishing court

- [x] 1. In `libs/notifications/src/notification/subscription-queries.ts`, replace `findListTypeSubscribersByListTypeAndLanguage` with `findListTypeSubscriptionsByLocation(locationId: number, listTypeId: number, language: string): Promise<SubscriptionWithUser[]>`. Use `prisma.subscription.findMany` with:
  - `searchType: "LOCATION_ID"`
  - `searchValue: locationId.toString()`
  - `user.subscriptionListTypes.some { listTypeIds.has, listLanguage.has }`
  - the same `select` as `findActiveSubscriptionsByLocation`.

  Delete the now-unused `ListTypeSubscriberWithUser`.
- [x] 2. In `libs/notifications/src/notification/notification-service.ts`, `sendListTypePublicationNotifications`:
  - Parse `event.locationId`, and return the empty result if it is `NaN`.
  - Call `findListTypeSubscriptionsByLocation(locationIdNum, event.listTypeId, event.language)`.
  - Keep the `excludeUserIds` filter, the `canSendOnChannel` gate and the case-value map.
  - Update the import list.

### Part 2: audit trail for list-type sends

- [x] 3. In `notification-service.ts`:
  - Build the `PublicationEvent` once from the `ListTypePublicationEvent`.
  - Send each subscription through `processUserNotification(subscription, publicationEvent, caseValue, listTypeName)`.
  - Delete `processListTypeUserNotification`.
  - Do not return `notifiedUserIds` from the list-type path: `aggregateResults` still returns `[]`. Nothing reads it yet (YAGNI), so it is deferred to #1220 Option 4, which can also use the new audit rows. This settles clarification 3.

### Part 3: orphaned list-type rows

- [x] 4. In `libs/subscriptions/src/repository/subscription-list-type-queries.ts`, add `deleteOrphanedSubscriptionListTypes(userIds: string[])`:
  - return `0` for an empty list
  - otherwise `deleteMany` where `userId in` and `user.subscriptions.none { searchType: "LOCATION_ID" }`
  - return the count.
- [x] 5. In `libs/subscriptions/src/repository/subscription-list-type-service.ts`, `pruneStaleListTypesForUser`: when `remainingLocationIds` is empty, call `deleteOrphanedSubscriptionListTypes([userId])` and return. The database deletes the row only if the user still has no court, so a court confirmed in another tab in the meantime keeps it (review S2).
- [x] 6. In `libs/subscriptions/src/repository/service.ts`, `deleteSubscriptionsByLocationId`: after `deleteSubscriptionsByLocationIdRecord`, call `deleteOrphanedSubscriptionListTypes` with the unique `userId`s of the deleted subscriptions. Still return the subscription count. Run the find, the delete and the prune in one `prisma.$transaction`, passing `tx` to each query through an optional `client` parameter (review S3).
- [x] 7. In `libs/migration/src/users/target-queries.ts`, `writeInTransaction`: after the subscription writes, `tx.subscription.count({ where: { userId, searchType: "LOCATION_ID" } })`.
  - Upsert preferences only when there are preferences and the count is above 0.
  - Otherwise, for an existing user, `deleteMany` the row.
  - Add a one-line *why* comment.
  - Name the decision `shouldWriteListTypes` (review S4), and return the stored list types (`listTypes`, empty when skipped or deleted) in `WriteOutcome`. `reportMappedUser` diffs the pre-run row against those, and the dry run applies the same court rule from the plan (`planListTypes` in `user-migration.ts`), so the run report matches what was written (review HIGH 1).
- [x] 8. Create `apps/postgres/prisma/migrations/<YYYYMMDDHHMMSS>_delete_orphaned_subscription_list_types/migration.sql` with a timestamp later than `20261209100000`. It holds the idempotent `DELETE FROM "subscription_list_type" ... WHERE NOT EXISTS (... "search_type" = 'LOCATION_ID')` from the plan, plus a short *why* comment. Data only: no schema change, and do not use `migrate dev` to generate it.

### Tests

- [x] 9. (S1) In `libs/notifications/src/notification/subscription-queries.test.ts`, replace the `findListTypeSubscribersByListTypeAndLanguage` cases with `findListTypeSubscriptionsByLocation` cases (English, Welsh, no match). Each asserts the full `subscription.findMany` `where` and `select`. Drop the unused `subscriptionListType` mock.
- [x] 10. (S2, the AC test) In `notification-service.test.ts`, add "should not notify a Court A list-type subscriber for a Court B publication":
  - the query mock returns the subscription only for Court A's id
  - for a Court B event, assert no `sendEmail` and no `createNotificationAuditLog`
  - then, for a Court A event, assert one email.
- [x] 11. (S3) In `notification-service.test.ts`, add audit-trail cases for list-type sends:
  - Pending → Sent with `govNotifyId`
  - Pending → Failed with the error
  - Skipped when there is no email
  - an audit-log creation failure counts as failed and the other subscribers are still sent to.
- [x] 12. (S9) In `notification-service.test.ts`, add "should return an empty result without querying when locationId is not numeric".
- [x] 13. (S8) In `notification-service.test.ts`:
  - Rename all list-type query mocks to `findListTypeSubscriptionsByLocation`.
  - Add `subscriptionId`, `searchType` and `searchValue` to the fixtures.
  - Update the `(5, "WELSH")` call assertion to `(1, 5, "WELSH")`.
  - Update the no-email case to expect a `Skipped` audit row.
- [x] 14. (S4) In `libs/subscriptions/src/repository/subscription-list-type-service.test.ts`, add "should delete the record when the user has no remaining locations, including hidden list types". The existing cases must still pass.
- [x] 15. (S5) In `libs/subscriptions/src/repository/service.test.ts`, extend the `deleteSubscriptionsByLocationId` tests:
  - `deleteOrphanedSubscriptionListTypes` is called with the unique user ids after the delete
  - it is not called when no subscriptions are found.
- [x] 16. (S5) In `libs/subscriptions/src/repository/subscription-list-type-queries.test.ts`, add `deleteOrphanedSubscriptionListTypes` cases:
  - the `deleteMany` `where` shape and the returned count
  - an empty list returns 0 without a query.
- [x] 17. (S6) In `libs/migration/src/users/target-queries.test.ts`, add `tx.subscription.count` to the mock and cover:
  - new user with a court → upsert
  - new case-only user → no upsert and no delete
  - existing user whose last court was removed → `deleteMany`
  - existing user with no preferences → unchanged.
- [x] 18. (S7) Check the migration locally:
  - Seed a user with list types and a court, a user with list types and only case subscriptions, and a user with list types only.
  - Run `yarn db:migrate`. Only the first user's row should remain.
  - Re-run and confirm nothing changes.

### Finish

- [x] 19. Confirm `libs/publication/src/processing/service.ts` and its tests need no change.
- [x] 20. From the repo root, run `yarn test` (notifications, subscriptions, migration and publication at least) and `yarn lint:fix`, and fix any failures.
