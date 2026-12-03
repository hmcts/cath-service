# Code Review: Issue #1807

Branch `feat/1807-location-reference-data`, uncommitted working tree. Scope is PR A (locations) from `plan.md` / `tasks.md`. PR B (migration fixes on `feat/1484-migration-publications`) is out of scope, and so are the confirmed DECISIONS (test courts 999/9999 kept, Employment Tribunal added by the converter).

## Summary

PR A does what the plan says. The deploy seed no longer writes `location`, `location_reference`, `location_region` or `location_sub_jurisdiction`. The SJP caution is now a conditional `INSERT ... SELECT ... FROM location WHERE location_id = 9 ... ON CONFLICT (location_id) DO NOTHING`. Three OG-derived CSVs are committed with a reproducible converter. `yarn db:seed:locations` loads them through the real upload parse, validate and upsert path. ui-baseline owns its 27 fixture courts, and nothing in apps, libs, e2e-tests, scripts or `.github` still reads `locationData.locations` or the `seedref_` rows.

I didn't rely on the tests alone. I checked the behaviour on a throwaway Postgres 14 instance (all migrations applied; not the developer's docker DB):

| Scenario | Result |
|---|---|
| (a) Fresh DB: new seed SQL applied twice | OK. 15 regions, 30 sub-jurisdictions, 78 list types, 0 locations, 0 metadata |
| (b) DB seeded with HEAD's generator (old 27 locations, `seedmeta_9`, 27 `seedref_*`), then the new seed SQL | OK. The old rows are untouched, which is expected |
| (b) Then runbook steps 2 and 3 verbatim, then `yarn db:seed:locations aat` | OK. 290 locations, 601 references, 0 `seedref_*`, SJP caution on 9, IDs 2/3/9/21/23/24 carry OG names |
| (c) CSV-loaded DB: new seed SQL applied twice | OK. md5 of all `location` and `location_reference` rows unchanged |
| `db:seed:locations` re-run on a loaded DB | Exit 0, md5 unchanged (idempotent) |
| `db:seed:locations demo` / `perftest` on fresh DBs | 365 / 364 rows, about 3 s locally |
| `db:seed:locations` before the deploy seed | Exit 1, lists missing regions, writes nothing |
| `db:seed:locations` on a legacy-27 DB | Exit 1, 21 name-clash errors and the reset hint, 27 rows unchanged |
| `db:seed:locations prod` | Rejected with the list of valid environments |
| Converter re-run on the raw exports in `temp/` | Byte-identical to all three committed CSVs and reports |
| Runbook SQL with an artefact whose `location_id` is `'99999999999'` | **Fails**: `value "99999999999" is out of range for type integer` (see H2) |

I found no critical defects in PR A. Three issues should be fixed or explicitly accepted before merge. The overall verdict is NEEDS CHANGES only because 11 of the 14 section 9 ACs belong to PR B.

## 🚨 CRITICAL Issues

No PR A defects at critical level.

### Deferred to PR B

These ACs are unmet on this branch by design. They're listed here as a group so the PR A findings below stay visible, not as individual defects. All are planned in `plan.md` "PR B" and `tasks.md` "PR B".

- Clean dry run (exclusions as skips, renames, GENERAL_PUBLICATION, transforms, missing OG files)
- Excluded locations (NoMatch, 996/999/5555, and OG locations without references 4-8, 10, 12)
- List type renames
- Agreed decisions applied
- Transforms (6.4 and 6.5)
- Verification of transformed files
- SJP public data
- Rendering
- Error detail
- New uploads (a regression guard for PR B's transforms; `libs/list-types/common` `guard.test.ts` passes on this branch)
- OG-side files

The "Correct courts" AC is partly delivered here (OG IDs) and partly PR B (migrated artefacts checked against OG on a staging dry run). See the AC section.

## ⚠️ HIGH PRIORITY Issues

1. **ui-baseline's local mode can't run against the default local setup any more.** `package.json:34`, `package.json:36`, `apps/ui-baseline/cath/seed.ts:298-312`, `apps/ui-baseline/ARCHITECTURE.md:183-187` — FIXED: option (a); local CaTH runs now copy the fixture courts under a run token at fresh IDs (`createRunLocations`), the clash guard and `createFixtureLocations` are gone, and local `sign-in.ts` puts records on the run's courts
   - **Impact:** `yarn dev:up` (and therefore `yarn dev`, `yarn dev:nowatch`, `yarn start`) now always loads the AAT CSV. The AAT CSV holds fixture court names at different IDs, for example "Oxford Combined Court Centre" at 3 against fixture ID 1. So `createFixtureLocations` always throws "fixture courts already in CaTH at other location IDs". ARCHITECTURE.md's advice to "use a database without it" means a developer has to keep a second database, or skip `dev:up`, just to run the local parity check. That is a lasting workflow regression, not a one-off. The clash guard is correct: without it, the upsert at IDs 1-27 would silently rename OG courts.
   - **Fix (pick one):**
     - (a) In local mode, use the same path as the hosted run: copy the fixture courts under a token-prefixed name at fresh IDs (`createRunLocations`), and map the pinned IDs through `locations`. Pip's local stack can keep the fixture IDs, because its DB starts empty.
     - (b) Move the fixture courts to an ID band OG doesn't use (for example 70001-70027) with prefixed names, and regenerate `publications.json`.
     - (c) If you choose neither, record this as an accepted limitation in the PR description and raise a follow-up ticket.

2. **The runbook SQL can abort on a numeric `location_id` / `search_value` outside int range, and it relies on an undefined AND evaluation order.** — FIXED: steps 2 and 3 compare as text with `IN (SELECT generate_series(1, 27)::text)`; no casts. `docs/tickets/1807/ops-runbook.md:27-31`, `:46`, `:51`
   - **Impact:** I verified this. With one artefact on `location_id = '99999999999'`, both the step 2 check and the step 3 delete fail with `out of range for type integer`. Step 3 then rolls back, so it fails safe, but it blocks the ops step on that environment. The regex guard doesn't help: Postgres doesn't guarantee that `location_id ~ '^[0-9]+$'` is evaluated before `location_id::int`, so a non-numeric value can also raise `invalid input syntax` depending on the plan.
   - **Fix:** compare as text so no cast is needed:
     ```sql
     DELETE FROM artefact WHERE location_id IN (SELECT generate_series(1, 27)::text);
     DELETE FROM subscription WHERE search_type = 'LOCATION_ID'
       AND search_value IN (SELECT generate_series(1, 27)::text);
     ```
     Use the same predicates in the step 2 counts.

3. **Raw OG exports in `temp/` aren't git-ignored.** — FIXED: `/temp/` added to `.gitignore`. Repo root `.gitignore` (it has no `temp` entry; `git check-ignore temp/` returns nothing)
   - **Impact:** `temp/` and `temp/cath/` hold the raw `referenceData_{STG,DEMO,TEST,AAT,PERFTEST}.csv` exports and the scratch `convert.ts`. One `git add -A` or `git commit -a` from this tree commits them. That contradicts DECISION 10 and the new CLAUDE.md text ("never commit the raw OG export"). Nothing tracked reads from `temp/` (checked), so the only risk is an accidental commit, but this branch is about to be committed.
   - **Fix:** add `/temp/` to `.gitignore` in this PR. Better still, keep the raw exports outside the repo, as the converter header already advises (`convert-og-reference-data.ts:10`).

## 💡 SUGGESTIONS

1. **`dev:up` now hard-fails on every existing developer DB until it is reset.** `package.json:34,36`, `scripts/seed-locations.mts:17-21` — FIXED: on a validation failure the script checks for `seedref_*` references and prints the one-line reset command first
   - **Benefit:** this is intended and the hint is clear, but it also stops the local E2E `webServer` (`e2e-tests/playwright.config.ts:48` runs `yarn dev:nowatch`), so it surprises people.
   - **Approach:** announce it in the PR description. Optionally, detect the legacy state (`location_reference_id LIKE 'seedref_%'`) and print the one-line reset command first.

2. **N+1 queries in the CSV upsert.** `libs/system-admin-pages/src/reference-data-upload/repository/upload-repository.ts:28-55`, `validation/validation.ts:183`, `:203`
   - **Benefit:** each row costs 2 `findMany` name lookups plus about 7 writes, roughly 3,300 round trips for 365 rows. Validation adds 2 `findFirst` calls per row. It took about 3 s locally. On Azure, at 2-5 ms per round trip, expect roughly 10-20 s. That's inside the new 120 s timeout, but it holds a transaction open the whole time.
   - **Approach:** resolve all sub-jurisdiction and region names once, before the loop, into `Map<name, id>`. Replace the per-name `findFirst` calls with one `findMany({ where: { OR: [{ name: { in } }, { welshName: { in } }] } })`. This is pre-existing code, so it can be a follow-up.

3. **`db:seed:locations` has no guard against non-local databases.** `scripts/seed-locations.mts:23-33` — FIXED: refuses when `ENVIRONMENT` is set or the resolved `DATABASE_URL` host is not localhost/127.0.0.1/::1, unless `--force`
   - **Benefit:** `@hmcts/postgres-prisma` builds `DATABASE_URL` from `POSTGRES_*` when they are set (`libs/postgres-prisma/src/index.ts:4-10`). If a shell exports a deployed environment's credentials, the script writes the AAT CSV to that environment.
   - **Approach:** refuse when `ENVIRONMENT` is set, or when the host isn't localhost, unless `--force` is passed.

4. **The script imports the whole `@hmcts/system-admin-pages` barrel, and the root package doesn't declare its workspace dependencies.** `scripts/seed-locations.mts:11-14`
   - **Benefit:** the barrel pulls in every page module (which is why `config` prints "No configurations found"). It resolves only through hoisted `node_modules/@hmcts` symlinks, and Turborepo can't see the dependency.
   - **Approach:** add a narrow subpath export such as `@hmcts/system-admin-pages/reference-data-load`, or move the script into a workspace that declares the dependencies.

5. **The runbook's in-transaction check is decorative.** — FIXED: a `DO $$ ... RAISE EXCEPTION` block before `COMMIT` rolls back if anything remains. `docs/tickets/1807/ops-runbook.md:57-61`
   - **Benefit:** "Expect 0 for both before committing" is followed by an unconditional `COMMIT`. Run as a script (`psql -f`), it commits whatever the counts are.
   - **Approach:** use `DO $$ BEGIN IF (SELECT count(*) ...) > 0 THEN RAISE EXCEPTION ...; END IF; END $$;` before `COMMIT`, or leave `COMMIT` out and tell the operator to issue it by hand.

6. **Runbook accuracy.** — FIXED: test ID ranges now include 80000-89999 with a note to check future CSVs; step 5 gives the manual `INSERT ... SELECT`. `docs/tickets/1807/ops-runbook.md:35-36`, `:80-82`
   - The list of expected `other_locations` leaves out the E2E CSV upload band 80000-89999 (`e2e-tests/utils/location-csv.ts:11-12`).
   - "OG IDs go up to 9999" overlaps the E2E fixture IDs 9001-9010. No committed CSV uses 9001-9010 (checked), but a future PROD CSV might. Say so, or add a converter or guard check that fails when a CSV ID falls in a reserved test band.
   - Step 5 ("rerun the postgres seed job") has no concrete command. Give the one-statement `INSERT ... SELECT` as a manual alternative.

7. **Converter robustness.** `libs/location/reference-data/convert-og-reference-data.ts:87`, `:111-115` — FIXED: throws on a non-integer OG ID and when rows for one ID disagree on name, Welsh name, email or contact number; the three committed CSVs still regenerate byte-identically
   - `String(Number(id))` turns a non-numeric OG ID into `"NaN"`.
   - Name, Welsh name, email and contact number are taken from `locationRows[0]` without checking that the other rows for the same ID agree.
   - **Approach:** throw on a non-integer ID, and report or throw when rows for one ID disagree on those fields.

8. **The ui-baseline local CaTH no longer gets the SJP caution until `yarn db:seed` runs again.** `apps/ui-baseline/cath/seed.ts:298-320` — FIXED: moot after H1; the local run publishes to its own copy of SJP, not location 9 (as in aat), and `db:seed:locations` already calls `seedLocationMetadata` after the load
   - Location 9 is now created by the fixture seed, after `db:seed` has already skipped the metadata. Before, the deploy seed created both together. This may change the CaTH capture of `/summary-of-publications?locationId=9` against pip.
   - **Approach:** call `seedLocationMetadata` (or post the caution through test-support) after `createFixtureLocations`, or confirm the capture doesn't include it.

9. **Small type and hygiene items.**
   - `subJurisdictionNames.get(id)` and `regionNames.get(id)` can yield `undefined` and send it to test-support (`apps/ui-baseline/cath/seed.ts:318-319`). Use the existing `required(...)` pattern from `pip/seed.ts`. — FIXED: the code was removed with `createFixtureLocations` (H1)
   - `config.ts:15` uses `as Record<...>`. It's acceptable after `Object.fromEntries`, but an explicit mapped object avoids the assertion.
   - The `callback: any` in `csv-load-service.test.ts:30` and `upload-repository.test.ts:122` follows existing practice but could be typed.
   - The pre-existing debug logging in `csv-parser.ts:32-60` prints the first 200 characters of the CSV and both header arrays on every load, which drowns the script's own output. Consider removing it.

10. **E2E divergence between local runs and CI.** `e2e-tests/global-setup.ts:72`, `e2e-tests/utils/seed-location-data.ts:56-70`
    - Locally, E2E now runs against about 290 OG locations (via `dev:nowatch` → `dev:up`). CI runs against only location 9 plus test locations (`dev:ci`, deploy seed only).
    - I didn't run the E2E suite (it needs the full stack), so I couldn't verify the "E2E run" claim in `tasks.md`. Run `yarn test:e2e` once locally after `db:seed:locations`, especially the reference-data, search and A-Z specs, and attach the result to the PR.

## ✅ Positive Feedback

- The SJP metadata seed is correct in every state I tested: a no-op on a fresh DB, `DO NOTHING` on legacy and admin-edited rows, and inserted after the CSV load. `seedLocationMetadata` gives the local path the same semantics (`libs/location/src/seed-data.ts:152-174`).
- `loadReferenceDataCsv` reuses the production parse, validate and upsert path rather than a second loader (`csv-load-service.ts:8-21`). Nothing is written unless the whole file validates. I confirmed this on a real DB for both the missing-regions and the legacy name-clash cases.
- The guard test (`libs/system-admin-pages/src/reference-data-upload/reference-data-csv.test.ts`) runs every committed CSV through the real parser and validator against the seeded names, and pins OG's courts at the reused IDs. Putting it in `system-admin-pages` to avoid a `location` → `system-admin-pages` cycle is the right call and is documented in `tasks.md`.
- The converter is deterministic. It reproduces all three CSVs and reports byte for byte from the raw exports, and it throws rather than emitting an unloadable CSV on a duplicate reference (`convert-og-reference-data.ts:155-174`).
- SQL building in `generate-seed-sql.ts` is safe. Every string goes through `sqlStr` (doubles single quotes). Numeric IDs come from typed TypeScript data, not user input. Location names, which do contain apostrophes, are no longer emitted at all.
- The ui-baseline fixture data matches the old seed exactly (only `cautionMessage` and `provenanceLocationType` are dropped). The clash guard stops the local seed before it can overwrite OG courts at IDs 1-27.
- The committed CSV emails are court mailboxes, not personal data. The reports contain court names and reasons only.
- Biome is clean. `tsc` is clean for `libs/location`, `libs/system-admin-pages` and `apps/ui-baseline`, and for the converter and root script (checked with a temporary tsconfig, because they sit outside `src`). Dependencies are pinned (`papaparse 5.5.4`, `@types/papaparse 5.5.2`, matching `system-admin-pages`).

## Test Coverage Assessment

| Workspace | Tests | Statements | Notes |
|---|---|---|---|
| `libs/location` | 10 files, 190 passed | **92.34%** | `seed-data.ts` 90.74% (only the direct-run block, lines 178-185, is uncovered). The converter runs as a subprocess in its test, so v8 doesn't count it; that's acceptable for a CLI with top-level side effects |
| `libs/system-admin-pages` | 53 files, 597 passed | **94.26%** | New `csv-load-service.test.ts` (success, parse error, validation error with nothing written, name clash, re-run) and the CSV guard test |
| `apps/postgres` | 2 files, 21 passed | **95.34%** | Asserts that no location, reference or junction statements are emitted, and that metadata is conditional |
| `apps/ui-baseline` | 76 files, 781 passed (2 excluded) | **94.56%** | `package.test.ts` fails on leftover local `libs/list-types/*` folders with no `package.json` (for example `chd-kb-common`). `src/runs.test.ts` times out under load. Both are pre-existing and unrelated to this change, so I excluded them to get a coverage figure |

All changed workspaces are above 80%.

- **Unit test quality:** AAA is followed. The tests exercise real behaviour: the real parser and validator against the real CSVs, and the real converter against temporary files. Mocks are limited to Prisma.
- **The idempotency unit test** (`csv-load-service.test.ts:103-115`) is weak on its own: it compares mocked upsert arguments. The real-DB re-run above shows true idempotency.
- **E2E:** `ensureSjpLocation` (`e2e-tests/utils/seed-location-data.ts:56-70`) keeps `account-home.spec.ts` working on a deploy-seed-only CI database. I did not run the suite (see Suggestion 10).
- **Accessibility:** no templates, pages or styles changed, so no GOV.UK, WCAG or progressive-enhancement review applies to PR A. The reference data upload UI is unchanged.

## Acceptance Criteria Verification

Section 9 of `ticket.md`, verbatim headings:

- [ ] **Clean dry run:** a dry run of All publications (every source system, expired included) against OG CaTH staging shows 0 failures for real OG publications. Every not-migrated publication is in a "not migrated" category with its reason. (PR B, out of scope for this branch)
- [~] **Correct courts:** every migrated publication is on the AI CaTH location that is the same court as in OG CaTH. This is checked by court identity, not numeric ID, including IDs 2, 3, 10, 21, 23 and 24.
  - Done here: AI CaTH now uses OG IDs with OG names. The guard is at `libs/system-admin-pages/src/reference-data-upload/reference-data-csv.test.ts:24-31` and `:97-107`, covering 2, 3, 9, 21, 23 and 24 in all three CSVs. The post-upload check is at `docs/tickets/1807/ops-runbook.md:88-90`. I also verified these on a real DB.
  - ID 10 (Sutton SSCS) is deliberately excluded by the converter (`libs/location/reference-data/reference-data-aat-report.md`, "Excluded locations"), so its publications rely on PR B's `OG_LOCATION_NOT_IN_REFERENCE_DATA` exclusion.
  - The per-artefact court-identity check on a staging dry run is PR B.
- [x] **Locations survive deploys:** the deploy seed no longer creates or updates locations; locations come only from the committed reference data CSVs, with OG's location IDs. Evidence: `apps/postgres/prisma/generate-seed-sql.ts:19-56` (no location generators; metadata conditional at `:84-98`), `apps/postgres/prisma/generate-seed-sql.test.ts:125-134` and `:175`, `libs/location/src/location-data.ts:3-11`, `libs/location/src/seed-data.ts:40-82`. Verified on a real DB: the seed SQL applied twice on a CSV-loaded DB leaves the location and reference md5 unchanged.
- [x] **Local setup:** `yarn db:seed:locations` loads the reference data CSV into a fresh local database. Evidence: `package.json:47`, `scripts/seed-locations.mts:35-57`, `libs/system-admin-pages/src/reference-data-upload/services/csv-load-service.ts:8-21`, `libs/location/src/config.ts:7-15`. Verified on fresh DBs: aat 290, demo 365, perftest 364, SJP caution on 9, re-run idempotent.
- [ ] **Excluded locations:** NoMatch and test-court (996, 999, 5555) publications are excluded and reported, not migrated. (PR B, out of scope for this branch)
- [ ] **List type renames:** `CROWN_ADVANCE_PDDA_LIST` and `INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST` publications migrate as `CROWN_ADVANCED_PDDA_LIST` and `INTERIM_APPLICATIONS_DAILY_CAUSE_LIST`. (PR B, out of scope for this branch)
- [ ] **Agreed decisions applied:** `CROWN_DAILY_LIST`, `CROWN_FIRM_LIST`, `SSCS_DAILY_LIST`, `GENERAL_PUBLICATION`, the list types with no schema or page, and the failure threshold are handled as agreed in the open questions. (PR B, out of scope for this branch)
- [ ] **Transforms:** every transform in 6.5 and every alignment rename or trim in 6.4 is applied during migration and covered by a unit test. The transformed payload passes the AI CaTH schema. (PR B, out of scope for this branch)
- [ ] **Verification of transformed files:** transformed payloads are hashed, uploaded and read back as the transformed bytes. The run report records which transform was applied to which artefact. (PR B, out of scope for this branch)
- [ ] **SJP public data:** migrated SJP public lists show only the forename initial and the first two postcode characters. (PR B, out of scope for this branch)
- [ ] **Rendering:** migrated publications of each list type above render correctly on their AI CaTH pages, with no empty list or missing column caused by an old payload shape (including the magistrates public adult court list and FTT tax). (PR B, out of scope for this branch)
- [ ] **Error detail:** every `INVALID_PAYLOAD` failure names its path and rule; none say only "schema validation failed". (PR B, out of scope for this branch)
- [ ] **New uploads:** new uploads to AI CaTH are still validated against the current, strict schemas, and the existing list type validator and guard tests pass. (PR B, out of scope for this branch. PR A touches no schema or validator, and `libs/list-types/common/src/validation/guard.test.ts` passes on this branch.)
- [ ] **OG-side files:** OG files that are missing are reported per file, and the agreed decision on missing PDF and Excel files and Welsh additional PDFs is implemented. (PR B, out of scope for this branch)

**Tally:** 2 met, 1 partial, 11 not met (all 11 are PR B).

## Next Steps

- [ ] H2: rewrite the runbook predicates to compare as text (`IN (SELECT generate_series(1, 27)::text)`) for artefacts and subscriptions, in steps 2 and 3
- [ ] H3: add `/temp/` to `.gitignore`, or move the raw OG exports out of the repo, before the first commit on this branch
- [ ] H1: decide on ui-baseline local mode: run-style copies, a non-OG ID band, or an accepted limitation recorded with a follow-up ticket
- [ ] Suggestion 1: announce the one-off local reset (`yarn db:drop && yarn db:migrate && yarn db:seed && yarn db:seed:locations`) in the PR description
- [ ] Suggestion 10: run `yarn test:e2e` locally once against an OG-loaded DB and attach the result
- [ ] Optional: Suggestions 2-9
- [ ] PR B: the deferred group above

## Overall Assessment

**NEEDS CHANGES.** All changed workspaces are above 80%, so coverage doesn't force this. It follows from the rule that any unmet or partial AC means at least NEEDS CHANGES: 11 ACs are PR B, and "Correct courts" is partial until PR B's staging dry run.

**PR A scope verdict:** approvable on its own once H2 (runbook int cast) and H3 (`temp/` not ignored) are fixed, provided H1 (ui-baseline local mode) is either fixed or accepted with a follow-up ticket. There are no critical PR A defects. The seed, load and idempotency behaviour is verified on a real database.
