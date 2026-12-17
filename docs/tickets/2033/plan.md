# Plan: #2033 List-type notifications are sent for courts the user did not subscribe to

## 1. Technical Approach

### Root cause

A publication triggers two notification paths. `sendPublicationNotifications` in `libs/publication/src/processing/service.ts` (around L666-L722) runs them in order:

1. `sendLocationAndCaseSubscriptionNotifications` (`libs/notifications/src/notification/notification-service.ts` ~L783):
   - emails location subscribers found by `findActiveSubscriptionsByLocation(locationId)`. That query only returns users with **no** `SubscriptionListType` row (`user: { subscriptionListTypes: { none: {} } }`).
   - emails case subscribers (`CASE_NUMBER` / `CASE_NAME`) matched through `artefactSearch`.
   - writes a `notification_audit_log` row per recipient and returns `notifiedUserIds`.
2. `sendListTypePublicationNotifications(event, result.notifiedUserIds)` (~L683):
   - emails every `SubscriptionListType` row whose `listTypeIds` contains the list type and whose `listLanguage` contains the language. Its query, `findListTypeSubscribersByListTypeAndLanguage` (`subscription-queries.ts` L105), has **no location filter**.
   - writes **no** audit row (`processListTypeUserNotification` calls `sendEmail` directly).

`SubscriptionListType` is one row per user (`userId @unique`) with global `listTypeIds Int[]` and `listLanguage String[]`. Location subscriptions are `Subscription` rows with `searchType = "LOCATION_ID"` and `searchValue = locationId.toString()`. Each user has at most one row per location, enforced by `@@unique([userId, searchType, searchValue])`.

This ticket covers three things:

1. **Scope list-type sends to subscribed courts.** This is the bug.
2. **Record list-type sends in `notification_audit_log`.** Answer to clarification 4.
3. **Remove orphaned list-type rows and stop them being created.** Answer to clarification 1. An orphaned row is a list-type row whose user has no `LOCATION_ID` subscription.

### Part 1: query the location subscription, not the list-type row (no schema change)

Turn the list-type query around so it reads from `subscription`, the same way `findActiveSubscriptionsByLocation` does, with the opposite list-type condition:

```typescript
prisma.subscription.findMany({
  where: {
    searchType: "LOCATION_ID",
    searchValue: locationId.toString(),
    user: { subscriptionListTypes: { some: { listTypeIds: { has: listTypeId }, listLanguage: { has: language } } } }
  },
  select: { subscriptionId, userId, searchType, searchValue, user: { email, firstName, surname } }
});
```

This is OG CaTH's rule: `pip-account-management` `SubscriptionRepository.findSubscriptionsByLocationSearchValue` (`search_type = 'LOCATION_ID' AND search_value = :location AND list_type && :list_type`). OG reads from the subscription table and joins the per-user list-type table on `user_id`, so the AI CaTH data model already matches OG. Only the filter was missing.

Why query from `subscription` and not from `subscriptionListType` with a `user.subscriptions.some` filter:

- **It returns the matching `subscriptionId`.** That gives Part 2 a real foreign key for the audit row without any schema change.
- **One row per user, no extra dedupe.** The unique constraint allows at most one `LOCATION_ID` row per user and court.
- **Same result type as the location path.** It returns `SubscriptionWithUser`, so the list-type path can reuse `processUserNotification` and drop its own copy (`processListTypeUserNotification`). That is DRY, and skipped and failed sends get logged the same way on both paths.
- **Covered by existing indexes.** `idx_subscription_search (search_type, search_value)` serves the filter. The `some` sub-select hits `subscription_list_type.user_id`, which is unique and therefore indexed.

### Part 2: audit trail for list-type sends (no schema change)

`NotificationAuditLog.subscriptionId` is a required FK to `Subscription` (`libs/postgres-prisma/prisma/schema/notification.prisma`). Before Part 1, the list-type path had no subscription to point at. After Part 1, every list-type recipient is reached *because* of their `LOCATION_ID` subscription at the publishing court. That subscription is what caused the email, so the row records it against that subscription. The audit row then has the same shape as a location-path row:

| Column | Location path | List-type path (new) |
|---|---|---|
| `subscription_id` | the user's `LOCATION_ID` subscription at the court | the same |
| `user_id`, `publication_id`, `status`, `gov_notify_id`, `sent_at`, `error_message` | written by `processUserNotification` | the same, by reusing `processUserNotification` |

What this gives us:

- **Notify status callbacks work for list-type sends.** `getNotificationByGovNotifyId` can now find these rows.
- **The test-support `GET /test-support/notifications` endpoint returns list-type sends.**
- **Data for #1220 Option 4.** The fallback work will need "who was already notified for this publication"; `publication_id` + `user_id` + `status` per send provides it. Nothing here builds the fallback.

Alternatives rejected:

- **Make `subscription_id` nullable, or add a `subscription_list_type_id` FK.** Both are schema changes. Both also lose the link to *which court* triggered the email, and they make queries that join `notification_audit_log` to `subscription` (test-support, cascade deletes) handle a null case.
- **Add a `source` column (location / case / list type).** Nobody needs this today (YAGNI). Rows from case and location subscriptions can already be told apart by `subscription.search_type`. List-type rows look like location rows, which is accurate: they are location subscriptions with a list-type filter.

Retention is unchanged. The FK is `onDelete: Cascade`, as on the existing paths, so removing the court subscription removes its audit rows.

### Part 3: orphaned list-type rows

**Why orphans matter after Part 1.** With Part 1 in place, an orphaned row no longer sends any email. It still does harm:

- **Old choices come back.** `createSubscriptionListTypes` *merges* new ids into the existing row. A user who later adds a court gets back list types they chose for a court they removed, possibly years ago.
- **The rule is easier to keep if nothing breaks it.** The rule is: a list-type row exists only while the user has at least one court.

**Where orphans come from today:**

| Path | Code | Why it orphans |
|---|---|---|
| User removes their last court (single or bulk) | `removeSubscription`, `deleteSubscriptionsByIds` → `pruneStaleListTypesForUser` (`libs/subscriptions/src/repository/subscription-list-type-service.ts`) | Pruning only removes ids returned by `getListTypeIdsForLocation`, which filters `isHidden: false`. Hidden list types, and ids no longer linked to the court's sub-jurisdictions, survive with zero courts left. |
| System admin deletes a court's subscriptions | `performLocationSubscriptionsDeletion` → `deleteSubscriptionsByLocationId` (`libs/subscriptions/src/repository/service.ts` L89) | Deletes every `LOCATION_ID` row for the court and never touches list-type rows. Users whose only court was that one are left orphaned. |
| OG CaTH user migration (System Admin > Migration > Users) | `writeInTransaction` (`libs/migration/src/users/target-queries.ts` ~L64) | Upserts list-type preferences whenever OG has any, even when the user ends the transaction with no `LOCATION_ID` subscription. That happens when OG only has case subscriptions, when every OG court failed to map, or when `removeSubscriptionsNotInOg` removed the last court on a re-run. |

Paths checked and found not to orphan:

- `subscription-confirmation-preview` creates list types only with resolved courts. `replaceUserSubscriptions` there is passed existing ∪ new courts, so it removes nothing.
- User archive deletes both tables in one transaction.
- The reverse migration only reads AI CaTH data.
- The test-support `DELETE /test-support/subscriptions` is an E2E-only teardown, and its users are deleted afterwards.

**Root-cause fix: one shared query.** Add a single query that deletes a user's list-type row once they have no court left:

```typescript
// libs/subscriptions/src/repository/subscription-list-type-queries.ts
export async function deleteOrphanedSubscriptionListTypes(userIds: string[]) {
  if (userIds.length === 0) return 0;
  const result = await prisma.subscriptionListType.deleteMany({
    where: { userId: { in: userIds }, user: { subscriptions: { none: { searchType: "LOCATION_ID" } } } }
  });
  return result.count;
}
```

Where it is used:

- **`pruneStaleListTypesForUser`:** when `remainingLocationIds` is empty, delete the row and return. This covers hidden and stale ids. When courts remain, the current prune logic is unchanged.
- **`deleteSubscriptionsByLocationId`:** it already loads the subscriptions it is about to delete. Collect their `userId`s, delete, then call `deleteOrphanedSubscriptionListTypes(userIds)`. Users who still have another court keep their row; the `none` filter decides this in the database.
- **Migration `writeInTransaction`:** after the subscription writes, count the user's `LOCATION_ID` rows inside `tx`. Upsert preferences only if the count is above zero. Otherwise, for an existing user, `deleteMany` the row (as it already does when OG has no preferences). For a new user, skip it. Deciding from the database inside the transaction is the only reliable view: re-runs keep AI CaTH courts that OG still has, and remove the rest. The SQL is the same as `deleteOrphanedSubscriptionListTypes`, but it must run on `tx`, so it stays inline in `libs/migration` rather than importing `@hmcts/subscriptions` (which `libs/migration` does not depend on).

**One-off cleanup: a Prisma migration containing data SQL.**

`apps/postgres/prisma/migrations/<timestamp>_delete_orphaned_subscription_list_types/migration.sql`:

```sql
-- A list type preference only applies to the courts a user subscribes to, so a user with no court subscription
-- has nothing to apply it to. Remove those rows so a later court subscription does not bring old choices back.
DELETE FROM "subscription_list_type" slt
WHERE NOT EXISTS (
  SELECT 1 FROM "subscription" s
  WHERE s."user_id" = slt."user_id" AND s."search_type" = 'LOCATION_ID'
);
```

Why a migration, judged against how this repo deploys:

- **It runs where deploy-time database changes already run.** `apps/postgres/start.sh` runs `prisma migrate deploy` in the single-replica postgres pod (`autoscaling.enabled: false`). The web app does not touch the database at startup.
- **It runs exactly once per environment.** Prisma records it in `_prisma_migrations`. Prisma's advisory lock (`pg_advisory_lock(72707369)`, already relied on in `start.sh`) serialises the 00 and 01 clusters, which share one database.
- **It is atomic.** Prisma runs each migration file in one transaction, so a failure leaves no partial delete and the deploy fails loudly.
- **There is precedent.** Data-only migrations already exist, for example `20261203120000_rename_list_types_to_og_names` and the backfill in `20261119135042_add_user_last_verified_date`.
- **It is idempotent anyway.** The `NOT EXISTS` predicate deletes nothing on a second run, so a manual re-run or a restore-and-replay on STG is safe.

Alternatives rejected:

- **Add it to `generate-seed-sql.ts`.** That runs on every deploy. It would silently hide any future regression in the root-cause fix, and the seed's job is reference data, not user data.
- **A system-admin action or cron.** That is new UI or a scheduler for a one-off task (YAGNI).
- **A `tsx` script.** Someone would have to run it by hand in each environment.

**Safety on STG:**

- The delete only removes rows that, after Part 1, can no longer cause an email.
- No `location`, `subscription` or audit rows are touched.
- E2E users at STG make their own courts and are torn down by provenance, so their rows are either kept (they have a court) or harmless to delete.
- There is a small window while the migration has run and old web pods are still live. An old pod could create a new orphan in that window. The root-cause code fix stops that once the new pods are rolled out, and an orphan created in the window sends nothing (Part 1). It is not re-cleaned automatically; see Clarifications.

### Duplicate email risk

No new duplicates. The three audiences stay disjoint:

| Path | Who | Dedupe |
|---|---|---|
| Location | `LOCATION_ID` subscribers at the court with **no** list-type row | `subscriptionListTypes: { none: {} }` |
| Case | `CASE_NUMBER` / `CASE_NAME` subscribers matched to the artefact | merged into the same `subscriberMap` by `userId` |
| List type | `LOCATION_ID` subscribers at the court **with** a list-type row matching the list type and language | `excludeUserIds = notifiedUserIds` (removes case subscribers already emailed) |

`none` and `some` on the same relation can't both match the same user. One `LOCATION_ID` row per user and court means one list-type email per user. The `excludeUserIds` filter is unchanged.

### Decisions (from the answered clarifications)

- **D1: Orphaned list-type rows are fixed in this ticket.** That means the one-off cleanup migration plus the root-cause fixes in pruning, court deletion and user migration (Part 3).
- **D2: List-type choices apply to all of a user's courts.** This is OG behaviour and is accepted. A user subscribed to Courts A and B receives a chosen list type from both. Per-court choices would need a schema change and are out of scope.
- **D3: Mocked-Prisma unit tests are enough.** No real-database integration test and no E2E test. The audit trail from Part 2 makes an E2E assertion possible later if wanted.
- **D4: List-type sends get an audit trail in this ticket** (Part 2), without a schema change.

### Conventions

- `SubscriptionListType.listTypeIds` is `Int[]`, so the match uses the numeric id read from the artefact being published (`event.listTypeId`). That is an id read at runtime, not a hardcoded value, so it is consistent with the `listTypeName` rule. Moving the column to names is out of scope.
- `"LOCATION_ID"` is a string literal, as in the surrounding queries. `searchType` is a `VarChar`, not a Prisma enum.
- Functional style throughout. No new files apart from the migration.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

### Notifications: `libs/notifications/src/notification/subscription-queries.ts`

- Replace `findListTypeSubscribersByListTypeAndLanguage` with `findListTypeSubscriptionsByLocation(locationId: number, listTypeId: number, language: string): Promise<SubscriptionWithUser[]>`, using the `prisma.subscription.findMany` query in Part 1. Its `select` is identical to `findActiveSubscriptionsByLocation`.
- Delete the `ListTypeSubscriberWithUser` interface. It becomes unused, and it is not exported from `src/index.ts`.

### Notifications: `libs/notifications/src/notification/notification-service.ts`

In `sendListTypePublicationNotifications`:

- Parse `event.locationId` with `Number.parseInt(event.locationId, 10)`. If it is `NaN`, return the empty `NotificationResult` before querying. The caller already catches errors and only logs, and no subscriber can match an invalid court.
- Call `findListTypeSubscriptionsByLocation(locationIdNum, event.listTypeId, event.language)`. Keep the `excludeUserIds` filter, the `canSendOnChannel` gate and `buildCaseValueMapFromSubscriptions` as they are.
- Build the `PublicationEvent` once from the `ListTypePublicationEvent`, with the same fields the current `processListTypeUserNotification` copies. Then call `processUserNotification(subscription, publicationEvent, caseValue, listTypeName)` for each subscription.
- Delete `processListTypeUserNotification`.
- Do not return `notifiedUserIds` from the list-type path; `aggregateResults` keeps returning `[]`. Nothing reads it yet (YAGNI), so it is deferred to #1220 Option 4, which can also use the new audit rows. See Clarification 3.

Users will see one behaviour change from reusing `processUserNotification`: a list-type subscriber with no email address now produces a `Skipped` audit row, as on the location path, where today nothing is recorded. The result counts are unchanged.

### Subscriptions: `libs/subscriptions/src/repository/subscription-list-type-queries.ts`

- Add `deleteOrphanedSubscriptionListTypes(userIds: string[]): Promise<number>` (Part 3).

### Subscriptions: `libs/subscriptions/src/repository/subscription-list-type-service.ts`

- `pruneStaleListTypesForUser`: after the `existing` check, if `remainingLocationIds.length === 0`, call `deleteOrphanedSubscriptionListTypes([userId])` and return. The `DELETE` itself checks the user still has no court, so a court confirmed concurrently keeps the row. The rest of the function is unchanged.

### Subscriptions: `libs/subscriptions/src/repository/service.ts`

- `deleteSubscriptionsByLocationId`: keep the early return when nothing is found. After `deleteSubscriptionsByLocationIdRecord(locationId)`, call `deleteOrphanedSubscriptionListTypes([...new Set(subscriptions.map((s) => s.userId))])`. Return the subscription count as now. `findSubscriptionsByLocationId` already returns full rows, including `userId`. Run all three in one `prisma.$transaction`, so a failed prune rolls back the delete; the three queries take an optional `client: Prisma.TransactionClient = prisma`, as `completeRun` in `libs/location-migration` does.

### Migration: `libs/migration/src/users/target-queries.ts`

`writeInTransaction`: after `subscriptionsCreated`, run:

```typescript
const hasPreferences = plan.listTypeIds.length > 0 || plan.listLanguage.length > 0;
const shouldWriteListTypes = hasPreferences && (await tx.subscription.count({ where: { userId, searchType: "LOCATION_ID" } })) > 0;
const listTypes = shouldWriteListTypes ? { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage } : NO_LIST_TYPES;
if (shouldWriteListTypes) {
  // upsert as today
} else if (!isUserCreated) {
  await tx.subscriptionListType.deleteMany({ where: { userId } });
}
return { ...written, listTypes };
```

The run report must show what was written, not OG CaTH's preferences. `WriteOutcome` returns `listTypes`, and `reportMappedUser` diffs the pre-run row (`preferences`) against `listTypesWritten`. A dry run writes nothing, so `planListTypes` in `user-migration.ts` applies the same rule from the plan: the user keeps OG CaTH's list types only if they gain a `LOCATION_ID` subscription or keep one already in AI CaTH.

Add a one-line comment saying *why*: preferences only apply to court subscriptions, which matches OG's notification rule.

### Database: `apps/postgres/prisma/migrations/<YYYYMMDDHHMMSS>_delete_orphaned_subscription_list_types/migration.sql`

Contains the `DELETE ... WHERE NOT EXISTS` from Part 3. It is a data-only change, so there is no `schema.prisma` diff, and `prisma migrate dev` will not generate it: create the folder by hand. Use a timestamp later than `20261209100000`.

### Not changed

- Prisma schema files, including `notification.prisma` and `subscription.prisma`.
- `libs/publication/src/processing/service.ts`. It already passes `locationId` on the event.
- `findActiveSubscriptionsByLocation`, the case path, and the subscription pages in `apps/web`.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| List-type row and a `LOCATION_ID` subscription at the publishing court | Emailed once, if the list type and language match. Audit row recorded against that location subscription. |
| List-type row, subscribed to Court A only, publication at Court B | Not emailed (the bug fix). No audit row. |
| List-type row and no `LOCATION_ID` subscription (orphan) | Not emailed. Removed by the cleanup migration; no longer created by pruning, court deletion or user migration. Case subscriptions still fire through the case path. |
| Subscribed to Courts A and B; list types picked for A; B publishes one of them | Emailed (D2, OG behaviour). |
| List-type user who is also a case subscriber for the artefact | Emailed once, by the case path. Excluded from the list-type path through `notifiedUserIds`. Unchanged. |
| List-type subscriber with no email address | `Skipped` audit row with the reason "No email address". Counted as skipped. |
| `createNotificationAuditLog` throws for one subscriber | That subscriber counts as `failed` and no email is sent to them. Other subscribers continue (`Promise.allSettled`). This is the same as the location path. |
| `event.locationId` is not numeric | The list-type path returns an empty result without querying. |
| User removes their last court while hidden list types remain | The list-type row is deleted. |
| User removes one of several courts | The existing prune runs; the row is kept with the ids still covered by the remaining courts. |
| Admin deletes all subscriptions for a court | Users whose only court it was lose their list-type row. Users with another court keep theirs. |
| Deleting the orphaned list-type rows fails after the court's subscriptions are deleted | The error propagates to `performLocationSubscriptionsDeletion`, as other errors do today. The rows left behind send nothing (Part 1). Retrying the admin action is safe. |
| Migrated OG user with list-type preferences but no mappable court | Preferences are not written. An existing AI CaTH row is deleted. The OG data is not touched. |
| Cleanup migration runs twice, or against a database already clean | Deletes nothing. |
| Old web pod creates an orphan between the migration and the rollout | Sends nothing. Left in place (see Clarifications). |

## 4. Acceptance Criteria Mapping

| AC / decision | How it's met | Verified by |
|---|---|---|
| A list-type subscriber is only notified when the publication's location is one of their `LOCATION_ID` subscriptions | `findListTypeSubscriptionsByLocation` reads `LOCATION_ID` subscriptions at the court, with a `subscriptionListTypes.some` filter | S1, S2 |
| A unit test covers a subscriber at Court A not being notified for a Court B publication | Service test that publishes at Court B and then Court A | S2 |
| Resolve before notification-fallback work (#1220 Option 4) | Sequencing. Part 2 records the "already notified" data the fallback needs. | PR merged before Option 4 starts |
| D1: orphaned rows are cleaned up once | Data migration that deletes list-type rows with no `LOCATION_ID` subscription | S7 (reviewed SQL plus a local `yarn db:migrate` run) |
| D1: orphans stop being created (user removes last court) | `pruneStaleListTypesForUser` deletes the row when no courts remain | S4 |
| D1: orphans stop being created (admin deletes a court's subscriptions) | `deleteSubscriptionsByLocationId` calls `deleteOrphanedSubscriptionListTypes` | S5 |
| D1: orphans stop being created (OG user migration) | `writeInTransaction` only writes preferences when the user has a `LOCATION_ID` subscription | S6 |
| D4: list-type sends are audited the same way as location sends | Reuse `processUserNotification`, using the matched location `subscriptionId` | S3 |
| D2, D3 | Recorded decisions; nothing to build | n/a |

## 5. Test Scenarios

Unit tests only (D3). They follow the AAA pattern, sit next to the code they test, and mock `@hmcts/postgres-prisma` and sibling modules as the existing test files do.

**S1: The list-type query reads location subscriptions at the court** (`libs/notifications/src/notification/subscription-queries.test.ts`)
- `findListTypeSubscriptionsByLocation(2, 5, "ENGLISH")` calls `prisma.subscription.findMany` with:
  - `searchType: "LOCATION_ID"` and `searchValue: "2"`
  - `user.subscriptionListTypes.some { listTypeIds: { has: 5 }, listLanguage: { has: "ENGLISH" } }`
  - the `SubscriptionWithUser` select.
- It returns the rows unchanged.
- Replace the three existing `findListTypeSubscribersByListTypeAndLanguage` cases (English, Welsh, no match) with cases for the new query.
- Remove the `subscriptionListType.findMany` mock if nothing else uses it.

**S2: A Court A subscriber is not emailed for a Court B publication** (`notification-service.test.ts`, the AC test)
- Arrange: the query mock returns the Court A subscription only when called with Court A's id, and `[]` otherwise.
- Publish a Court B event. Assert:
  - the query was called with `(courtBId, 5, "ENGLISH")`
  - `sendEmail` and `createNotificationAuditLog` were not called
  - zero emails were sent.
- Then publish a Court A event and assert exactly one email to that subscriber.

**S3: A list-type send writes an audit row like a location send** (`notification-service.test.ts`)
- On a successful send, `createNotificationAuditLog` is called with the matched `subscriptionId`, the `userId`, the `publicationId` and status `"Pending"`, then `updateNotificationStatus(..., "Sent", date, undefined, govNotifyId)`.
- On a failed send, status is `"Failed"` with the error.
- For a subscriber with no email, a `"Skipped"` row is written and no email is sent.
- If `createNotificationAuditLog` throws, the send counts as failed and other subscribers are still emailed.

**S4: Removing a user's last court deletes their list-type row** (`subscription-list-type-service.test.ts`)
- If `remainingLocationIds` is empty and the row holds hidden or stale ids that `getListTypeIdsForLocation` doesn't return, `deleteOrphanedSubscriptionListTypes([userId])` is called and `upsertSubscriptionListType` is not.
- The existing cases for when courts remain still pass unchanged.

**S5: Deleting a court's subscriptions removes the orphaned rows it creates**
- `libs/subscriptions/src/repository/service.test.ts`: `deleteSubscriptionsByLocationId` calls `deleteOrphanedSubscriptionListTypes` with the unique `userId`s of the deleted subscriptions, after the delete, and returns the delete count. When no subscriptions are found, neither delete runs.
- `subscription-list-type-queries.test.ts`: `deleteOrphanedSubscriptionListTypes` sends `deleteMany` with `userId: { in }` and `user.subscriptions.none { searchType: "LOCATION_ID" }`, and returns `0` without querying when the list is empty.

**S6: User migration only writes list-type preferences for users with a court** (`libs/migration/src/users/target-queries.test.ts`)
- New user, preferences, at least one `LOCATION_ID` after writes: upsert.
- New user, preferences, no `LOCATION_ID` (case-only OG user): no upsert and no delete.
- Existing user whose last court was removed on a re-run: no upsert; `deleteMany({ where: { userId } })`.
- Existing user with no preferences: existing `deleteMany` behaviour is unchanged.
- Add `subscription.count` to the `tx` mock.

**S7: The cleanup migration is idempotent and only removes orphans** (review plus a local run, no automated test, per D3)
- Locally, seed three users:
  - list types and a court
  - list types and only case subscriptions
  - list types and nothing else.
- Run `yarn db:migrate`. The first user's row stays; the other two are deleted.
- Run it again. Nothing changes; Prisma skips it.

**S8: Existing list-type service tests still pass after the refactor** (`notification-service.test.ts`)
- Rename the mocks to `findListTypeSubscriptionsByLocation`. Fixtures gain `subscriptionId`, `searchType` and `searchValue`.
- Update the `toHaveBeenCalledWith(5, "WELSH")` assertion (~L222) to `(1, 5, "WELSH")`.
- The dedupe (`excludeUserIds`), suppression, case-value enrichment, flat-file, Excel-only and failure cases keep their behaviour. The no-email case now also expects a `Skipped` audit row.

**S9: An invalid publication location short-circuits** (`notification-service.test.ts`, error path)
- With `locationId: "not-a-number"`, the function returns the empty result and never calls the query, `sendEmail` or `createNotificationAuditLog`.

**E2E: none (D3).**

## CLARIFICATIONS NEEDED

1. **Migration run report.** A migrated OG user whose list-type preferences are dropped (no mappable court) is currently dropped silently. Should the user-migration report show it, for example as a new skip reason "List type preferences without a court subscription"? Proposed: no. Those preferences never sent anything in OG either.
2. **Orphans created during the rollout.** An old web pod could create an orphan in the short gap between the cleanup migration running and the new web pods rolling out. Is leaving those in place acceptable, given that they send nothing? Proposed: yes. The alternative is a second, identical migration in a follow-up release.
3. **`notifiedUserIds` from the list-type path.** Return it now for #1220 Option 4, or leave it for that ticket? Decided: leave it for #1220 Option 4. Nothing reads it yet (YAGNI), and Option 4 can use the new audit rows instead.
