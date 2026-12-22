# Code Review: Issue #2036

Seed: reconcile stale list-type sub-jurisdiction mappings and stop `__realign` rows orphaning courts.

## Summary

The change does what the plan describes and the generated SQL is correct. I ran it against a real Postgres engine (PGlite 0.4.3, with every migration in `apps/postgres/prisma/migrations` applied), not just by looking at the string output. I also ran it through the real deploy command, `prisma db execute --file`, over a PGlite socket. No shared or dev database was touched.

What I verified by running it:

- **Fresh database.** The seed applies with 30 sub-jurisdictions and 80 mappings, which matches the STG pair count in `plan.md`. Applying it again through `prisma db execute` changes nothing.
- **Fixture scenario** (a local scratch script, not committed), all as expected:
  - A stale pair on a seeded list type (`CIVIL_DAILY_CAUSE_LIST → 2`) is deleted.
  - An admin-created sub-jurisdiction (id 99) mapped to a seeded list type is kept.
  - `TEST_X` mappings are kept. The one pointing at the parked row is moved to the canonical id.
  - Clashing region, jurisdiction and sub-jurisdiction rows at id 50 have their `location_region`, `location_sub_jurisdiction`, `list_types_sub_jurisdictions` and `sub_jurisdiction.jurisdiction_id` links moved to id 1, then they are deleted.
  - A court linked to both the parked id and the canonical id ends up with exactly one link.
  - Old `__realign_97` (unreferenced) is deleted. `__realign_96` (still referenced) is kept.
  - A soft-deleted seeded list type is reactivated and its mappings are trimmed back to the seed data.
  - No temp tables are left after `COMMIT`.
  - A third run is byte-for-byte idempotent across all seven affected tables.
- **Edge cases** (`edge.mjs`):
  - A row whose name matches seed A and whose Welsh name matches seed B maps to A.
  - Two parked rows that resolve to the same canonical id for the same court do not fail. `ON CONFLICT DO NOTHING` absorbs the duplicate within the single statement.
  - The court ends with one link.

What I checked by reading the code:

- **`ON CONFLICT` targets match the constraints.**
  - `location_region_pkey (location_id, region_id)` and `location_sub_jurisdiction_pkey (location_id, sub_jurisdiction_id)` come from migration `20251117172706`.
  - The unique index `list_types_sub_jurisdictions_list_type_id_sub_jurisdiction__key` comes from `20251209141600`.
- **Every foreign key** to `region`, `jurisdiction` and `sub_jurisdiction` is covered by `PARKABLE_TABLES` (`apps/postgres/prisma/generate-seed-sql.ts:19-37`). All of them are `ON DELETE RESTRICT`, so the cleanup's `NOT EXISTS` guards are what keep the `DELETE`s safe.
- **The SDP materialised views** read these tables but are not affected by DML.
- **The advisory lock** key `20362036` does not collide with Prisma's `72707369`. The `pg_locks` probe in `start.sh` only looks at `objid = 72707369`.

No critical issues. The only high-priority item is the service-owner sign-off on the source-of-truth decision. That is a human action, not a code fix.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **The source-of-truth decision has no service-owner sign-off (acceptance criterion 2 is only partly met).** `docs/tickets/2036/tasks.md` (Discovery, "Get the service owner's sign-off", unchecked)
   - **What is done:** the decision is written down in `CLAUDE.md:818` and in the code comment at `apps/postgres/prisma/generate-seed-sql.ts:160-163`. The decision is "code owns seeded list type × seeded sub-jurisdiction pairs; System Admin owns the rest".
   - **What is missing:** the criterion says "Agree with the service owner". `plan.md` Clarification 1 records the decision as the assignee's, made 2026-12-22, with "get their sign-off before merging".
   - **Impact:** once merged, every deploy reverts admin edits to seeded pairs on STG. If the service owner wants System Admin to win, the reconciliation `DELETE` is the wrong behaviour.
   - **Action:** get the sign-off and record who agreed and when in `plan.md` Clarification 1, or on the issue. **No code change is needed** unless the service owner picks a different rule.

## 💡 SUGGESTIONS

1. **The warning can be hidden by renaming a seeded list type in the edit flow.** Seen by reading the code.
   - **Where:** `apps/web/src/pages/(system-admin)/configure-list-type-select-sub-jurisdictions/index.ts:27,59,77-79`. `isCodeManagedListType(session.configureListType.name)` uses the name typed on the details page. In the edit flow that name is editable (`edit-list-type/index.njk:25`, `edit-list-type/index.ts` POST stores `req.body.name`).
   - **What happens:** if an admin renames `CIVIL_DAILY_CAUSE_LIST`, the warning disappears. Yet the next deploy soft-deletes the renamed row (it is not in `listTypeData` and has no `TEST_`/`E2E_` prefix) and re-creates the seeded one. That consequence is bigger than the one the warning describes.
   - **Fix:** when `editId` is set, also look up the stored name (`findListTypeById`) and treat the list type as code-managed if either name is seeded. Or make the name read-only for seeded list types. This is pre-existing rename behaviour, so it can go in a follow-up.

2. **There is no automated test that runs the generated SQL.** All the tests in `apps/postgres/prisma/generate-seed-sql.test.ts:211-363` check the SQL string. They prove shape and order, not that Postgres accepts it or that the end state is right. The script runs against real data on every deploy, and the only runtime check today is the nightly workflow's setup.
   - `@electric-sql/pglite` 0.4.3 is already installed (it comes in transitively through `@prisma/dev`). It runs every migration and this seed unchanged.
   - Option: add it as a pinned devDependency of `@hmcts/postgres` and turn plan scenario E into a Vitest integration test. The reviewer's local scratch scripts (not committed) are a working starting point.

3. **"Never touched" is slightly too strong** at `CLAUDE.md:818` and `generate-seed-sql.ts:160-163`.
   - Both say mappings of non-seeded list types and admin-created sub-jurisdictions are "never touched".
   - The relink step does move a `TEST_`/admin list type's mapping off a parked sub-jurisdiction (verified: `TEST_X → 50` became `TEST_X → 1`). It also repoints an admin-created sub-jurisdiction's `jurisdiction_id` off a parked jurisdiction.
   - Suggested wording: "never deleted by the reconciliation (they are only moved if they point at a row the seed parked)".

4. **An id swap at a seeded id is still silent.** This is pre-existing and was scoped out as F2.
   - **Where:** `generate-seed-sql.ts:89` excludes seeded ids from the capture, by design.
   - **What happens:** if the database holds value B at seeded id 1 and value A at a non-seeded id, the seed moves A's courts to 1. That is correct. But it also renames id 1 to A, which silently turns B's courts into A courts. Verified with `swap.mjs`: "Was B court" ends up on "Civil Court".
   - These courts are not orphaned, so acceptance criterion 3 holds. But they are re-labelled without any report. Consider a follow-up ticket, or a note in `CLAUDE.md` that changing the value at an existing seeded id re-labels its courts.

5. **The test name is stale** at `apps/postgres/prisma/generate-seed-sql.test.ts:189`: "should not seed locations, their references, regions, sub-jurisdictions or metadata". The test now allows the relink writes to `location_region` and `location_sub_jurisdiction`. Rename it to something like "should only write court links when relinking rows the seed parked".

6. **Empty seed lists produce invalid SQL.**
   - If `regions`, `jurisdictions`, `subJurisdictions` or `listTypes` were empty, `NOT IN ()`, `IN ()` and an empty `VALUES` would make Postgres reject the script. So would an empty seed-pair list, if every list type had no `subJurisdictionIds`.
   - The transaction would roll back and the pod would fail, so nothing is corrupted. The realign and soft-delete statements already had the same limitation.
   - Not worth a guard (YAGNI), but a one-line note in the module comment would explain the failure if it ever happens.

7. **Tests use `const session: any`** at `apps/web/src/pages/(system-admin)/configure-list-type-select-sub-jurisdictions/index.test.ts:75,85,183`. These match the existing style in the file, but `as unknown as ListTypeSession` would avoid adding more `any`.

8. **Optional E2E assertion.** `e2e-tests/tests/system-admin/manage-list-types.spec.ts` already goes through the select-sub-jurisdictions page. One `getByText` check for the warning when editing a seeded list type, inside the existing nightly journey, would cover the controller-to-template wiring end to end. Not required: no new page or journey was added.

## ✅ Positive Feedback

- **The SQL is set-based and stays in one transaction**, with no read-then-write in application code. The `pg_advisory_xact_lock` straight after `BEGIN;` correctly serialises the 00 and 01 cluster seeders. It is released on `COMMIT`/`ROLLBACK`, so a crashed seeder cannot leave it held.
- **One generic `PARKABLE_TABLES` description** drives capture, park, relink and cleanup for all three tables, rather than three copies. Cleaning up children first (`.reverse()`, line 70) is correct and well explained.
- **The capture is deterministic**: `DISTINCT ON` with the `ORDER BY` putting name matches first, then the lowest seed id. Excluding seeded ids means rows the upsert restores are left alone.
- **`starts_with` instead of `LIKE`** keeps the cleanup consistent with the existing soft-delete reconciliation.
- **The reconciliation scope** (seeded names *and* seeded sub-jurisdiction ids) leaves soft-deleted, `TEST_`/`E2E_` and admin-created list types alone. A seeded list type that was soft-deleted and is re-added is reset correctly (verified).
- **The local seed matches the deploy semantics**: one `deleteMany` with `{ notIn, in }` per list type (`libs/location/src/seed-list-types.ts:86-91`). The new call is typed rather than added to the `as any` casts.
- **Interpolated values are safe**: ids are numbers from source-controlled data, table and column names are module constants, and strings go through `sqlStr`. The System Admin routes keep `requireRole([SYSTEM_ADMIN])`. The page stays English only: no `cy.ts`, no Welsh tests, and `admin-english-only.test.ts` passes.
- **The warning uses the GOV.UK component properly**: `govukWarningText` with `iconFallbackText` and plain-English content. The template tests check both that it renders and that it does not.
- **The `CLAUDE.md` additions are accurate** against the code apart from suggestion 3: the exception, the reconciliation rule, the relink order, the lock key, and that historical referenced parked rows are kept.

## Test Coverage Assessment

- **Unit tests**:
  - `apps/postgres`: 47/47 pass.
  - `libs/location`: 235/235 pass.
  - `apps/web`: full suite, 482 files, 4851 pass and 3 skipped. This time I saw none of the timeouts the implementer reported.
  - New tests cover the lock, capture, relink, cleanup, the order of the whole sequence, reconciliation scope and content, the local `deleteMany` (including the `ENVIRONMENT=prod` skip), and the controller and template warning both ways.
- **E2E tests**: none added. That is acceptable, since there is no new page or journey (see suggestion 8).
- **Accessibility tests**: no axe run for the warning. It is a standard GOV.UK component, and the template test checks the visually hidden fallback text.
- **Lint and types**: Biome is clean on all changed files. `tsc` on `libs/location` passes. `apps/web` `tsc` only reports TS6305/TS7006 errors that come from libs' `dist` folders not being built, and those hit unchanged lines (`index.ts:18,50`). The generator typechecks standalone.
- **Statement coverage per changed workspace**:
  - `@hmcts/postgres`: **97.56%** (`generate-seed-sql.ts` 97.01%)
  - `@hmcts/location`: **95.12%**. `seed-list-types.ts` is at 71.05%, but every uncovered statement is pre-existing (CI skip, the "No sub-jurisdictions resolved" throw, the catch block, the direct-run CLI block). The new lines 84-91 are covered.
  - `@hmcts/web`: **96.62%**. The changed page's `index.ts` is at 100%.

## Acceptance Criteria Verification

- [x] **The deploy seed reconciles `list_types_sub_jurisdictions` to match `list-type-data.ts` for seeded list types, without racing (single transaction, atomic SQL).**
  - The reconciliation `DELETE` is in `apps/postgres/prisma/generate-seed-sql.ts:164-169` and is emitted at `:73`, between the mapping inserts and the soft-delete.
  - It runs inside `BEGIN;`/`COMMIT;` with `pg_advisory_xact_lock` at `:54`.
  - The local seed matches it at `libs/location/src/seed-list-types.ts:86-91`.
  - Verified on PGlite and through `prisma db execute`: the stale pair is removed, admin and `TEST_` pairs are kept, and re-runs are idempotent.
- [~] **Agree with the service owner whether code or System Admin is the source of truth for mappings, and document it.**
  - Done: documented in `CLAUDE.md:818` and `apps/postgres/prisma/generate-seed-sql.ts:160-163`. The System Admin warning is at `configure-list-type-select-sub-jurisdictions/index.njk:21-27` and `en.ts:11-12`.
  - Missing: **the service owner's sign-off, which is a human action.** No code is missing.
- [x] **Courts linked to a parked row are moved or reported, not silently orphaned.**
  - Capture is at `generate-seed-sql.ts:83-90`, relink at `:118-126` and cleanup at `:132-135`, wired up at `:56,68,70`. This covers regions, jurisdictions and sub-jurisdictions, as the plan widened it to.
  - Verified: courts on parked id 50 are moved to canonical id 1, and the parked rows are deleted.
  - Rows parked by earlier deploys that are still referenced are kept, and `CLAUDE.md:820` says to fix them by hand. Query 3 on STG returned no such rows (`plan.md` "STG results").
  - See suggestion 4 for the separate, pre-existing case of an id swap at a seeded id.

**Status: 2 met, 1 partial, 0 unmet, of 3.**

## Next Steps

- [ ] Get and record the service owner's sign-off on the source-of-truth rule (HIGH 1). No code change unless they choose differently.
- [x] Optional: fix the rename gap in the warning check (suggestion 1). Fixed 2026-12-22: when editing, the stored name is checked too.
- [ ] Optional: add a PGlite-backed integration test for the generated SQL (suggestion 2).
- [x] Optional: fix the "never touched" wording and the stale test name (suggestions 3 and 5). Fixed 2026-12-22.
- [ ] After the STG deploy: rerun query 3 and confirm `COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST → 5` is gone (`tasks.md` Rollout).

## Overall Assessment

**NEEDS CHANGES** (advisory)

The code is ready to merge on its merits. The SQL is correct, race-safe, idempotent and accepted by `prisma db execute`. Coverage is above 80% in every changed workspace. The verdict is NEEDS CHANGES only because acceptance criterion 2 needs the service owner's sign-off, which is a human step, not a code fix. Once the sign-off is recorded, I would approve this, with or without the suggestions.


## Follow-up fixes (2026-12-22)

- Suggestion 1: `configure-list-type-select-sub-jurisdictions/index.ts`. `isCodeManagedListType` also checks the stored name via `findListTypeById(editId)` when editing. New tests cover a renamed seeded list type, an edited admin list type, and no lookup in the add flow.
- Suggestion 3: the "never touched" wording in `CLAUDE.md` and `generate-seed-sql.ts` now says such mappings are never deleted, and can only be moved off a parked sub-jurisdiction.
- Suggestion 5: renamed the stale test.
- Suggestion 7: removed `any` from the new controller tests. The 6 pre-existing `session: any` in that file are unchanged.
- Re-run: web page and edit-list-type tests 49/49, `@hmcts/postgres` 47/47, `seed-list-types` 8/8, Biome clean.
