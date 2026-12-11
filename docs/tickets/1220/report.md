# Spike report — #1220: List type not shown in subscription when jurisdictions are unmatched

**Status:** Draft. The code findings were re-checked against `master` on 2026-12-11. STG data checks are deliberately left to the follow-up tickets (see §4).

## 1. Summary

- **Cause.** The list types a court can be subscribed to are worked out through a join: court → sub-jurisdiction → list type. The two ends of that join are written by hand in two different files using numeric ids (`location-data.ts` and `list-type-data.ts`), and nothing checks that they line up. If a court's sub-jurisdictions have no list type, the subscription page shows a dead end and nothing logs an error.
- **The live case has been fixed.** Sub-jurisdiction 12, "Court of Appeal (Criminal Division)", had no list type. `COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST` had been mapped to 5 (Civil Division) when it was ported. OG CaTH maps it to Criminal Division. PR #2028 corrects the mapping to `[12]`.
- **CI now catches it.** PR #2028 also adds `libs/location/src/sub-jurisdiction-coverage.test.ts`. The test fails when:
  - a list type points at a sub-jurisdiction that does not exist
  - a sub-jurisdiction has no list type and is not on the allow-list, which is empty
  - an allow-list entry is no longer needed
  - a fixture court resolves to no list type
- **Answer to the acceptance criteria: yes, the taxonomy can be single-sourced.** **Recommendation: Go on Option 2.** Move the sub-jurisdiction list into one shared, typed module in `@hmcts/list-types-common` and refer to sub-jurisdictions by name. A typo then fails at compile time, and the guard test covers gaps the types cannot catch.
- **A separate defect was found (F9).** Someone who ticks a list type is emailed when *any* court publishes that list, not just the courts they subscribed to. This is a divergence from OG CaTH. It needs its own ticket, and it should be fixed before any notification-fallback work.

## 2. Findings (re-verified)

| # | Finding | Status on `master` | Evidence |
|---|---|---|---|
| F1 | Sub-jurisdiction 12 had no list type | **Fixed in #2028**: it was a porting error, confirmed against OG `pip-frontend/src/main/resources/listLookup.json` | `libs/list-types/common/src/list-type-data.ts` |
| F2 | Sub-jurisdiction ids 1–30 are fixed by the seed; ids 31+ are assigned `MAX+1` at runtime, so they differ per environment | Confirmed | `location.prisma:22` (no autoincrement); `jurisdiction-management/queries.ts:87-94` |
| F3 | Keying on name alone does not make a mismatch loud: an `INSERT … SELECT … WHERE name = …` that matches nothing silently inserts nothing | Confirmed | `generate-seed-sql.ts:90-96` |
| F4 | The local seed only throws when *none* of a list type's ids resolve, and it skips entirely when `CI=true`, so it is no safety net | Confirmed | `seed-list-types.ts:19-38` |
| F5 | No seed path removes stale mappings (`ON CONFLICT DO NOTHING`), but the sysadmin edit does delete them. A mapping an admin removes is re-added on the next deploy, and one removed from code stays in the database forever | Confirmed. It also means #2028 leaves Criminal → 5 on STG until it is removed by hand | `generate-seed-sql.ts:96`; `list-type/queries.ts:158` |
| F6 | The realign step renames any row whose name clashes with a seed name to `__realign_<id>`, and only restores rows whose id is in the seed. Courts still linked to a parked row are left with no list type, and CSVs that use the name fail. The code comment calls parked rows "inert", which ignores their linked courts | Confirmed in code; STG check moved to follow-up ticket 4 | `generate-seed-sql.ts:18-41, 53-61` |
| F7 | Silent at every layer: the CSV upload checks the name exists but not that it yields a list type; the page shows a bare "no list types" paragraph; nothing is logged on send | Confirmed | `validation.ts:221-240`; `subscription-add-list/index.njk:39-40` |
| F8 | A user with any list-type row gets nothing from the location-level path, so a mapping gap means zero emails | Confirmed | `notifications/.../subscription-queries.ts:29` |
| F9 | **Over-send.** `SubscriptionListType` is one row per user with no location column, and the list-type send path filters only on list type and language. OG CaTH joins list types to the user's *location* subscription (`pip-account-management` `SubscriptionRepository.java:53-59`) | Confirmed | `subscription.prisma` (`userId @unique`, no location); `subscription-queries.ts:105-110`; `notification-service.ts:677-682` |
| F10a | `getListTypeIdsForLocation` lacks a `deletedAt` filter | **No longer true**: it now filters `deletedAt: null` | `subscription-list-type-queries.ts:6` |
| F10b | N+1 queries | Still present: one query per location (`:40`) and one per list-type id (`:48-50`) | `subscription-list-type-service.ts` |
| F10c | Page controllers query Prisma directly | `subscription-add-list` is fixed (uses `findSubscribableListTypesBySubJurisdictionIds`). Still present in `subscription-confirmation-preview/index.ts:34` and `subscription-configure-list-preview/index.ts:15` | — |

## 3. Answers to the spike questions

1. **Can list types refer to sub-jurisdictions by name?** Yes. `SubJurisdiction.name` is `@unique`. The seed would use a two-table `INSERT … SELECT … FROM list_types lt, sub_jurisdiction sj WHERE lt.name = … AND sj.name = …`, which stays atomic `ON CONFLICT`. On its own this is not enough, because a name that matches nothing is still silent (F3). It needs the shared type and the guard test.
2. **Where should the taxonomy live?** In a new leaf module, `libs/list-types/common/src/sub-jurisdiction-data.ts`, behind its own subpath export. `@hmcts/location` already depends on `@hmcts/list-types-common`, so this direction creates no cycle. The module must import nothing, so that it does not pull nunjucks or exceljs into the postgres deploy image.
3. **Is a CI guard enough, and what should it assert?** It covers everything declared in code, and it has shipped (#2028). The allow-list is empty, and no sub-jurisdiction needs to be on it. It **cannot** see sub-jurisdictions or court mappings created at runtime, which is what Q4 covers.
4. **Runtime gaps.** Add a coverage check to the CSV upload and to the sysadmin create-sub-jurisdiction and edit-list-type journeys (Option 3). Whether a gap blocks the user, warns them, or appears in a post-upload report is **for the service owner to decide**.
5. **Notification fallback.** This is **for the service owner to decide**. OG's behaviour is the same as ours: a user with ticked list types gets only those. F9 has to be fixed first, otherwise the fallback is designed against the wrong idea of what users receive today.
6. **STG drift.** Not measured in this spike (see §4). The code confirms both mechanisms (F5 and F6) exist, and that is enough to make the recommendation.
7. **Is the sub-jurisdiction join the right mechanism?** Keep it. It matches OG (`listLookup.json` `jurisdictionTypes`), and with the shared type and the guard test the gaps become visible. The alternatives (provenance, location type, publication history) would be a rewrite of the subscription data model, and nothing so far shows the join cannot be made reliable. **Option 5 is rejected.**

## 4. STG data checks (moved to the follow-up tickets)

These were not run for the spike, on purpose. The recommendation rests on the code evidence in §2 and stays the same whatever STG shows. What the data would tell us — how many courts and users are affected, and whether any `__realign_*` rows exist — matters for prioritising and carrying out the follow-up work, so the checks belong there:

- **Follow-up ticket 2 (Option 2)**, first task: run queries 1, 2 and 4 before re-keying, to know which courts and how many users the change affects.
- **Follow-up ticket 4 (seed cleanup)**, first task: run query 3 to find parked or admin-created rows that need cleaning up.

The queries are in the appendix. They only read data, and query 4 returns counts, not personal data.

**Separate from the spike:** after #2028 deploys to STG, the stale `COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST → 5` link must be removed. Untick "Court of Appeal (Civil Division)" on that list in System Admin > edit list type. No database access is needed. This is a deploy step for #2028.

## 5. Options and estimates

Story points are my first estimates for the team to adjust.

| Option | Verdict | Estimate |
|---|---|---|
| 1. Refer to sub-jurisdictions by name only | Rejected on its own: a wrong name is just as silent as a wrong id (F3) | 3 |
| 2. Shared typed taxonomy + names + CI guard | **Go**. Answers the acceptance criteria; the guard is already done | 5 |
| 3. Coverage checks at data entry (CSV, sysadmin journeys) | Go, as a separate follow-up; covers runtime data that CI cannot see | 5 |
| 4. Fall back to location-level sending | Depends on the service owner's Q5 decision; after F9; never on its own | 2 |
| 5. Replace the join | Rejected | 13+ |
| F9 over-send fix | Go, as its own defect ticket | 5 |

## 6. Follow-up tickets to raise

1. Defect: list-type notifications ignore the user's subscribed locations (F9).
2. Single-source the sub-jurisdiction taxonomy and refer to it by name (Option 2), then move the guard test to `@hmcts/list-types-common`. First task: run appendix queries 1, 2 and 4 on STG.
3. Coverage checks in the CSV upload and sysadmin journeys (Option 3). Needs the decision between blocking, warning and report.
4. Seed: reconcile stale `list_types_sub_jurisdictions` rows, and stop parked `__realign_*` rows leaving courts with no list type (F5, F6). First task: run appendix query 3 on STG.
5. Notification fallback (Option 4). Only if the service owner agrees, and after ticket 1.
6. Cleanups: remove the N+1 queries in `subscription-list-type-service.ts`, and move the remaining Prisma queries out of the two preview controllers (F10b, F10c).

## Appendix: STG queries

Run inside a read-only transaction against the `cath` database.

```sql
BEGIN READ ONLY;

-- 1. Courts with no subscribable list type
SELECT l.location_id, l.name
FROM location l
WHERE NOT EXISTS (
  SELECT 1
  FROM location_sub_jurisdiction lsj
  JOIN list_types_sub_jurisdictions ltsj ON ltsj.sub_jurisdiction_id = lsj.sub_jurisdiction_id
  JOIN list_types lt ON lt.id = ltsj.list_type_id AND lt.deleted_at IS NULL AND lt.is_hidden = false
  WHERE lsj.location_id = l.location_id
)
ORDER BY l.location_id;

-- 2. Sub-jurisdictions with no list type, and how many courts use each
SELECT sj.sub_jurisdiction_id, sj.name,
       (SELECT count(*) FROM location_sub_jurisdiction lsj WHERE lsj.sub_jurisdiction_id = sj.sub_jurisdiction_id) AS court_count
FROM sub_jurisdiction sj
WHERE NOT EXISTS (
  SELECT 1
  FROM list_types_sub_jurisdictions ltsj
  JOIN list_types lt ON lt.id = ltsj.list_type_id AND lt.deleted_at IS NULL
  WHERE ltsj.sub_jurisdiction_id = sj.sub_jurisdiction_id
)
ORDER BY sj.sub_jurisdiction_id;

-- 3. Parked (__realign_*) or admin-created (id > 30) sub-jurisdictions, with court counts
SELECT sj.sub_jurisdiction_id, sj.name, sj.welsh_name,
       (SELECT count(*) FROM location_sub_jurisdiction lsj WHERE lsj.sub_jurisdiction_id = sj.sub_jurisdiction_id) AS court_count
FROM sub_jurisdiction sj
WHERE sj.name LIKE '\_\_realign%' OR sj.sub_jurisdiction_id > 30
ORDER BY sj.sub_jurisdiction_id;

-- 4. Users subscribed to a court from query 1 (counts only)
SELECT count(DISTINCT s.user_id) AS affected_users, count(*) AS affected_subscriptions
FROM subscription s
WHERE s.search_type = 'LOCATION_ID'
  AND s.search_value IN (
    SELECT l.location_id::text
    FROM location l
    WHERE NOT EXISTS (
      SELECT 1
      FROM location_sub_jurisdiction lsj
      JOIN list_types_sub_jurisdictions ltsj ON ltsj.sub_jurisdiction_id = lsj.sub_jurisdiction_id
      JOIN list_types lt ON lt.id = ltsj.list_type_id AND lt.deleted_at IS NULL AND lt.is_hidden = false
      WHERE lsj.location_id = l.location_id
    )
  );

ROLLBACK;
```
