# #2033: List-type notifications are sent for courts the user did not subscribe to

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** HarveyMoj
**Labels:** bug, Post-Migration
**Created:** 2026-12-11T14:32:04Z
**Updated:** 2026-12-17T08:02:40Z

## Description

Raised from the #1220 spike (finding F9). See the [spike report](https://github.com/hmcts/cath-service/issues/1220#issuecomment-7623700932).

## Problem
A user who subscribes to Court A and ticks "Civil Daily Cause List" is emailed whenever **any** court publishes that list, including courts they never subscribed to.

- `SubscriptionListType` is one row per user (`userId @unique`) holding a global `listTypeIds Int[]`, with no location column (`libs/postgres-prisma/prisma/schema/subscription.prisma`).
- `findListTypeSubscribersByListTypeAndLanguage` filters on list type and language only (`libs/notifications/src/notification/subscription-queries.ts:105-110`).
- `sendListTypePublicationNotifications` adds no location filter (`libs/notifications/src/notification/notification-service.ts:677-682`).

## How OG CaTH does it
OG joins list types to the user's **location** subscription: `pip-account-management` `SubscriptionRepository.findSubscriptionsByLocationSearchValue` (`search_type = 'LOCATION_ID' AND search_value = :location` and `list_type && :list_type`).

## Acceptance criteria
- A list-type subscriber is only notified when the publication's location is one of their `LOCATION_ID` subscriptions.
- A unit test covers a subscriber at Court A not being notified for a Court B publication.
- This must be resolved before any notification-fallback work (Option 4 from #1220).


## Comments

No comments on this issue.
