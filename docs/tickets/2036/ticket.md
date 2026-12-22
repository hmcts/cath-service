# #2036: Seed: reconcile stale list-type sub-jurisdiction mappings and stop __realign rows orphaning courts

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** HarveyMoj
**Labels:** bug, Post-Migration
**Created:** 2026-12-11T14:32:11Z
**Updated:** 2026-12-22T10:32:45Z

## Description

Raised from the #1220 spike (findings F5 and F6). See the [spike report](https://github.com/hmcts/cath-service/issues/1220#issuecomment-7623700932).

## Problems
1. **Stale mappings are never removed.** `generateListTypeSubJurisdictionsSql` uses `ON CONFLICT DO NOTHING` (`apps/postgres/prisma/generate-seed-sql.ts:96`) and `seedListTypes` only upserts. A mapping removed from `list-type-data.ts` stays in the database forever, while one an admin removes through System Admin (`libs/system-admin-pages/src/list-type/queries.ts:158`) is re-added on the next deploy. Example: after #2028, `COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST → 5` stays on STG until removed by hand.
2. **Parked rows orphan courts.** `generateRealignSql` renames any `sub_jurisdiction` whose name clashes with a seed name to `__realign_<id>` and only restores ids in the seed (`generate-seed-sql.ts:18-41, 53-61`). Courts still linked to a parked row are left with no list type, and CSVs using the name fail validation.

## First task
Run query 3 from the appendix of the [spike report](https://github.com/hmcts/cath-service/issues/1220#issuecomment-7623700932) on STG to find parked or admin-created (id > 30) rows and how many courts use them.

## Acceptance criteria
- The deploy seed reconciles `list_types_sub_jurisdictions` to match `list-type-data.ts` for seeded list types, without racing (single transaction, atomic SQL).
- Agree with the service owner whether code or System Admin is the source of truth for mappings, and document it.
- Courts linked to a parked row are moved or reported, not silently orphaned.



## Comments

No comments on this issue.
