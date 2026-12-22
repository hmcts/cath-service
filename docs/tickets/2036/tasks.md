# Tasks: #2036

## Implementation Tasks

### Discovery (manual, user)
- [x] Run appendix query 3 (in `plan.md` §2) on STG in a read-only transaction. Result: no rows (see `plan.md` "STG results").
- [x] On STG, also list the current `(list type, sub-jurisdiction)` pairs for active list types (query in `plan.md` §2). Diff them against `list-type-data.ts`. Result: the only extra pair is `COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST -> 5`.
- [x] Decide Clarifications 1, 2 and 4 (code owns seeded mappings; System Admin warning; move parked links). Clarification 3 is answered by the STG data.
- [ ] Get the service owner's sign-off on Clarification 1 (source of truth) before merging, as the acceptance criteria require.

### Deploy seed SQL (`apps/postgres/prisma/generate-seed-sql.ts`)
- [x] Emit `SELECT pg_advisory_xact_lock(<SEED_LOCK_KEY>);` straight after `BEGIN;`. Use a `SEED_LOCK_KEY` constant at the top of the module that is not `72707369`.
- [x] Add a generic `generateRealignCaptureSql(table, idColumn, seedRows)`. It creates a `<table>_realign` `ON COMMIT DROP` temp table and fills `parked_id -> canonical_id` for clashing rows outside the seeded ids, matching by name first and then Welsh name. Emit it for `region`, `jurisdiction` and `sub_jurisdiction` before the realign `UPDATE`s.
- [x] Add the relink SQL, emitted after all three upserts. For join tables (`location_region`, `location_sub_jurisdiction`, `list_types_sub_jurisdictions`): `INSERT ... ON CONFLICT DO NOTHING`, then `DELETE`. For `sub_jurisdiction.jurisdiction_id`: one `UPDATE ... FROM jurisdiction_realign`.
- [x] Add a generic parked-row cleanup that deletes `__realign_*` rows nothing references (`starts_with`). Run it for sub-jurisdiction, then jurisdiction, then region.
- [x] Add `generateListTypeSubJurisdictionReconciliationSql`, which deletes pairs for seeded list types (and seeded sub-jurisdiction ids, per Clarification 1) that are not in the seed data. Emit it after the mapping inserts and before the soft-delete reconciliation.
- [x] Replace the "inert" comment on `generateRealignSql` with an accurate one that points to the relink step.

### Local seed (`libs/location/src/seed-list-types.ts`)
- [x] After each list type's mapping upserts, call `listTypeSubJurisdiction.deleteMany` with `subJurisdictionId: { notIn: listType.subJurisdictionIds, in: SEEDED_SUB_JURISDICTION_IDS }`. Take the ids from `./location-data.js`.

### Tests
- [x] Scenario A: in `generate-seed-sql.test.ts`, assert the reconciliation `DELETE` is present, its position, its seed `VALUES` pairs, that it is scoped to seeded names and ids, that it has no `TEST_`/`E2E_` names, and that it uses no `LIKE`.
- [x] Scenario B: assert the advisory lock comes right after `BEGIN;`, its key is not `72707369`, and the temp table is `ON COMMIT DROP`.
- [x] Scenario C (all three tables): assert the order capture -> realign -> upsert -> relink -> cleanup, that seeded ids are excluded from the capture, and the name-first ordering. Narrow the existing "should not seed locations ..." test so the only `location_sub_jurisdiction` writes allowed are the relink statements keyed on `sub_jurisdiction_realign`.
- [x] Scenario D: in `seed-list-types.test.ts`, add `deleteMany` to the Prisma mock. Assert one call per seeded list type with the right `notIn`/`in`, and no call when `ENVIRONMENT=prod`.
- [x] Scenario E: on the local `docker-compose` Postgres, set up the fixture rows described in `plan.md` §5E. Apply the generated SQL twice, then twice at the same time, and check the expected end state and that it is idempotent.
- [x] Run `yarn test` and `yarn lint:fix` from the root.

### System Admin warning (Clarification 2: answered yes)
- [x] On `apps/web/src/pages/(system-admin)/configure-list-type-select-sub-jurisdictions/`, show GOV.UK warning text when the list type is in `listTypeData`. English only. Add controller and `index.njk.test.ts` cases for a seeded list type (warning shown) and a non-seeded one (no warning).

### Documentation
- [x] Update `CLAUDE.md` "List Type Implementation" item 7 with mapping reconciliation, the agreed source of truth, the relinking of parked rows, and the narrow `location_sub_jurisdiction` exception (if Clarification 4 agrees it).

### Rollout
- [ ] After the deploy to STG, run query 3 again and confirm no parked rows with courts remain. Confirm `COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST -> 5` is gone.
- [ ] If historical parked rows with courts remain, remediate them as agreed in Clarification 3.
