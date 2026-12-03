# #1807: Publications migration: fix locations, list types, schemas and payload transforms so a full OG CaTH migration succeeds

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** bug, status:new, priority:2-high
**Created:** 2026-12-01T16:38:28Z
**Updated:** 2026-12-02T13:59:09Z

## Description

## 1. Summary
**Issue:** Running the publications migration (#1484) against OG CaTH staging leaves most publications failed, or migrated to the wrong court. 164 OG publications were checked against the migration code: only 48 pass, and 30 of those 48 would be put on the wrong court.
**Environment:** OG CaTH staging (`pip-data-management.staging.platform.hmcts.net`), migration code on `feat/1484-migration-publications`, analysed on 1 December 2026
**Priority:** High: it blocks a complete and correct publications migration

Full evidence, with artefact IDs, field paths and OG commits (no payload values), is in `docs/tickets/1807/analysis.md` on `feat/1484-migration-publications`.

## 2. Actual vs. Expected Behavior
* **Actual Behavior:** Outcome of the 164 OG staging publications today, counting only the first check each one fails:

  | Outcome | Count |
  |---|---|
  | LOCATION_NOT_FOUND | 101 |
  | OK | 48 (30 of them on the wrong court) |
  | LIST_TYPE_NOT_FOUND | 9 |
  | INVALID_PAYLOAD | 6 |

  Counting every problem each publication has: 105 location, 18 unmapped type, 16 invalid payload, 9 list type.
* **Expected Behavior:**
  * A migration of all publications (every source system, expired included) moves every real OG CaTH publication to the correct court, list type and sensitivity, with no failures.
  * Publications that are deliberately not migrated, and OG-side problems, are reported as such. They are not failures.

## 3. Steps to Reproduce
1. Set `MIGRATION_PUBLICATION_SOURCE=http` and `PIP_DATA_MANAGEMENT_URL=https://pip-data-management.staging.platform.hmcts.net`, with `ENABLE_MIGRATION_SUPPORT_API` on staging (hmcts/sds-flux-config#9331).
2. Seed reference data locally (`yarn db:seed`).
3. Go to System Admin > Migration > Publications, choose All publications, select every source system, tick Include expired, and run a dry run.
4. Open the run and look at the failures.
5. Compare the location of each "would migrate" publication with the court OG CaTH shows for it.

## 4. Visual Evidence
N/A. See the run page, its failures CSV, and `docs/tickets/1807/analysis.md`.

## 5. Technical Context
* **URL/Path:** `/migration-publications`, `/migration-publications-run/<runId>`
* **Code:**
  * `libs/migration/src/publications/mapping.ts`, `file-verification.ts`, `artefact-processing.ts`
  * `libs/list-types/common/src/validation/list-type-validator.ts`, `list-type-package.ts`
  * `libs/list-types/common/src/validation/json-validator.ts` (`createJsonValidator`)
  * `libs/list-types/*/src/schemas/*.json`
  * `libs/location/src/location-data.ts`, `apps/postgres/prisma/generate-seed-sql.ts`

## 6. What needs fixing

### 6.1 Locations (blocker: 105 missing and 40 on the wrong court)
* The migration copies OG's numeric `locationId` and only checks that the ID exists in AI CaTH. Only ID 9 (Single Justice Procedure) is the same court in both systems.
* **Wrong court:** these IDs pass the check but point at a different AI CaTH court.

  | ID | OG CaTH court | AI CaTH court | Artefacts |
  |---|---|---|---|
  | 3 | Oxford Combined Court Centre | Manchester Civil Justice Centre | 28 |
  | 21 | Leeds Magistrates Court and Family Court | North East SSCS Tribunal | 8 |
  | 2 | Reading County Court and Family Court | Birmingham Civil and Family Justice Centre | 1 |
  | 10 | Sutton SSCS | Newcastle Combined Court Centre | 1 |
  | 23 | Alloa Sheriff Court | London SSCS Tribunal | 1 |
  | 24 | Belfast Laganside Court | Liverpool SSCS Tribunal | 1 |

* **Missing:** 23 OG location IDs are not in AI CaTH, covering 105 artefacts, for example:

  | ID | OG CaTH court | Artefacts |
  |---|---|---|
  | 243 | City of London Magistrates' Court | 16 |
  | 259 | Westminster Magistrates' Court | 10 |
  | 260 | Barkingside Magistrates' Court | 8 |
  | 366 | Lavender Hill Magistrates' Court | 8 |
  | 187 | Sheffield Magistrates' Court and Family Court | 6 |
  | 28 | IAC National (Virtual) | 5 |

* **Excluded on purpose:**
  * 4 artefacts sit on OG `NoMatch…` locations.
  * 22 sit on OG test courts: 999 E2E TEST COURT, 996 PERFORMANCE TEST COURT and 5555 HMI AUTOMATED TEST COURT.
* Adding OG's locations straight into AI CaTH will not stick: the deploy seed rewrites IDs 1 to 27 (`generate-seed-sql.ts:96`, `ON CONFLICT … DO UPDATE`).
* **Fix (agreed): stop seeding locations and load OG's location reference data instead, so AI CaTH uses OG's location IDs.**
  * Remove `locations` from `libs/location/src/location-data.ts`, and the location steps from `generate-seed-sql.ts` and `seed-data.ts`. Keep seeding regions, jurisdictions, sub-jurisdictions and list types, because the reference data upload looks these up by name. This also removes the fake SNL references the seed writes (`provenance_location_id = locationId + 100`), which would clash with real SNL IDs.
  * Commit the converter (`libs/location/reference-data/convert-og-reference-data.ts`) only. **No reference data CSV is committed**, and `libs/location/reference-data/*.csv` is git-ignored. CSVs (AAT from OG STG, PERFTEST from OG TEST, DEMO from OG DEMO), in the existing reference data upload format, are generated with the converter from the OG exports and shared within the team. The raw OG exports are never committed either. OG location IDs are consistent across OG environments.
  * Deployed environments get their locations by uploading their generated CSV through System Admin > Reference data upload. For local development, add a `yarn db:seed:locations <path-to-csv>` script that loads a shared CSV through the same parser. It is not part of `yarn dev:up`. E2E doesn't depend on any CSV: it seeds its own test locations plus location 9 (SJP).
  * One-off: remove the 27 old seeded locations from AAT, DEMO and PERFTEST (or reset the database), then upload the CSV. The service is not live, so no data needs remapping.
  * Update `apps/ui-baseline`, which reads `locationData.locations`. E2E already seeds its own locations from `e2e-tests/fixtures/test-reference-data.csv`.
  * Exclude NoMatch and test-court publications and report them as not migrated, not as failures.

### 6.2 List types (9)
* **Renames:**
  * Add to the migration's list type mapping:
    * `CROWN_ADVANCE_PDDA_LIST` → `CROWN_ADVANCED_PDDA_LIST` (2)
    * `INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST` → `INTERIM_APPLICATIONS_DAILY_CAUSE_LIST` (1)
  * All 3 payloads pass the AI CaTH schema under the new names.
* **`CROWN_DAILY_LIST` and `CROWN_FIRM_LIST` (4):**
  * OG has deprecated both (pip-data-models `ListType.java:39-40`) and deleted their schemas (`9c742ab0`, PUB-3036, #791).
  * They use the Common Platform `courtLists` format, so they cannot be aliased to AI CaTH's PDDA types, which expect `DailyList` / `FirmList`.
* **`SSCS_DAILY_LIST` (2):** OG's strategic SSCS format. AI CaTH only has the regional array-format SSCS lists.
* **Fix:**
  * Add the two renames.
  * For the deprecated Crown lists and `SSCS_DAILY_LIST`, either exclude them and report them as not migrated, or add AI CaTH list types with renderers (see open questions).

### 6.3 `GENERAL_PUBLICATION` type (18)
* There are 18 publications of this type: COP 9, CIVIL_AND_FAMILY 4, IAC 4, IAC additional cases 1.
* All are public, JSON and valid against the AI CaTH schema, but they fail `UNMAPPED_TYPE` because AI CaTH has no matching artefact type.
* **Fix:** map them to `LIST`, or exclude them and report them (see open questions).

### 6.4 AI CaTH schemas that differ from OG CaTH (alignment)
* **In the staging data:** the FTT tax weekly hearing list (`ddcfdf78`). OG and its payloads use `venue/platform`; AI CaTH renamed it `venuePlatform` (#749). The renderer reads `venuePlatform` (`renderer.ts:33`), so the column would be blank anyway.
* **Not in the staging data**, but each would fail every OG publication of that list type:
  * FTT LR: `venue/platform` → `venuePlatform`.
  * Regional SSCS lists (7): `fta/respondent` → `respondent`.
  * Court of Appeal Civil: root `hearingList` → `dailyHearings`.
  * London Administrative Court: root `londonAdministrativeCourt` → `mainHearings`.
  * Magistrates adult court list: AI requires `sessions`.
  * Magistrates standard list: `organisationName` must be one line in AI CaTH (OG allows several).
  * UT IAC statutory appeals: AI adds root `minItems: 1`.
  * Rolls Building: AI adds the no-markup rule to `judge`, `venue`, `type`, `caseNumber`, `caseName` and `additionalInformation` in all 16 sections.
  * Time patterns drop OG's leading `\s*`: AST, CIC, GRC, WPAFCC, SEND, Interim Applications, the three UT lists, both UT IAC JR lists, common NS, SCCO, Court of Appeal Civil, London Admin planning court and Rolls Building.
  * Date patterns drop OG's leading and trailing `\s*`: CIC, CST, PHT, GRC, WPAFCC, SIAC, FTT LR, FTT tax, RPT and Court of Appeal Civil.
* **Fix:** in the migration, rename OG field and section names to AI CaTH's and trim whitespace in time and date values before validation, so new uploads stay strictly validated. Keep AI CaTH's no-markup rules, which are a deliberate safety tightening. A payload that breaks them is reported. The schema comparison has `$ref` resolved and Java-only regex syntax ignored; the full list, including the cosmetic-only schemas, is in `analysis.md` section 4.

### 6.5 Payloads older than an OG schema change (transforms, 15)
* OG validates a payload only when it is uploaded. These 15 passed OG's schema at upload but fail today's OG and AI CaTH schemas.
* Each transform below was applied in memory and re-validated. Afterwards all 16 invalid payloads (these 15 plus FTT tax) pass AI CaTH, and all 15 pass OG's current schema.

| List type | Field and rule | Artefacts | OG change | Transform |
|---|---|---|---|---|
| COP daily cause list | `courtRoom[*].courtRoomName` required | 3 | `78cd208f`, 2023-08-18, #433 | add `courtRoomName: ""` |
| IAC daily list | `session[*].sessionChannel` required | 2 | `d8414112`, 2024-03-15, #561 | add `sessionChannel: []` |
| Magistrates public list | `case[*].caseUrn` required | 3 | `7ace6df5`, 2026-02-13, #834 | add `caseUrn: ""` |
| Magistrates standard list | `case[*].caseUrn` required | 3 | `0296d4b9`, 2026-02-13, #836 | add `caseUrn: ""` |
| Magistrates standard list | `dateOfBirth` must be ISO | 2 | `0296d4b9` | convert `dd/mm/yyyy` to `yyyy-mm-dd` |
| SJP press list | `document.version` must contain no markup | 1 | `e9707388`, 2023-12-08, #504 | remove `document.version` (nothing in AI CaTH reads it) |
| SJP public list | `individualForenames` initial only; `postCode` first 2 characters only | 2 | `505e3373`, 2023-11-10, #500 | keep the first forename character and the first 2 postcode characters |
| Magistrates public adult court list (daily) | `sessions` must be an object | 1 | `0a196e66`, 2025-12-01, #801 | wrap `sessions[]`, `blocks[]` and `cases[]` as `{session: []}`, `{block: []}` and `{case: []}` |

Why these transforms are needed, not optional:
* **SJP public (data protection):** without the transform, `json-parser.ts:102` and `:66` would publish full forenames and outward postcodes on a public list, which OG's current rules forbid.
* **Magistrates public adult court list:** without the transform, `renderer.ts:89` (`sessions?.session ?? []`) shows an empty list without any error.
* **The rest only change what is shown:** they show blanks or the raw value rather than crashing.

The migration must hash, upload and read back the **transformed** bytes, not OG's. Each transform should be recorded against the artefact in the run report.

### 6.6 Error detail lost for some list types
List-type packages built on `createJsonValidator` return their errors as strings. `validatePayload` only reads object errors, so the run shows just "schema validation failed" (this hit IAC and FTT tax). **Fix:** have `createJsonValidator` return Ajv's error objects, or have `validatePayload` handle strings, so every failure names its path and rule.

### 6.7 Failure threshold
`INVALID_PAYLOAD` counts towards the run's 10% failure threshold (`mapping.ts:36`). With locations fixed, the staging data reaches 16 of 164 (9.8%), so a real run would stop just short of the limit. **Fix:** once the transforms are in, decide whether payload failures should count towards the threshold.

### 6.8 List type with no schema and no page
* `BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST` (`24480528`) has no AI CaTH schema package, so it counts as valid. It also has no page: its link returns 404 and `/publication/[id]` returns 501. It would migrate but nobody could view it.
* PCOL, MENTAL_HEALTH, TRAFFIC_VIRTUAL, CIRCUIT_COMMERCIAL, HIGH_COURT_CIVIL and HIGH_COURT_FAMILY also have no schema package.
* **Fix:** add a schema and page, or exclude these list types and report them.

### 6.9 OG-side files (not fixable in AI CaTH)
* **Missing in OG blob storage:** 57 Excel and 12 PDF files are `NOT_FOUND`. The artefact still migrates without them; 26 Excel and 3 PDF of these belong to publications that would otherwise migrate OK.
* **Welsh PDFs:** 10 Welsh `_cy.pdf` files are skipped (`ADDITIONAL_PDF_NOT_SUPPORTED`) because AI CaTH stores one PDF per publication.
* **Fix:** regenerate missing PDF and Excel files in AI CaTH from the migrated payload where a generator exists, and decide how Welsh additional PDFs are stored.

## 7. Impact & Scope
* **User Impact:**
  * A full migration today would fail for most publications.
  * It would show 30 publications on the wrong court, which is a correctness and data-handling risk.
  * Without the SJP transform it would publish more personal data than OG's current rules allow.
* **Workaround:** None. Do not run a real (non-dry) migration until 6.1 is fixed.

## 8. Regression Info
* **Was this working before?** No. Found while building #1484.
* **Last known working version:** N/A

## 9. Acceptance Criteria (For Fix)
* [ ] **Clean dry run:** a dry run of All publications (every source system, expired included) against OG CaTH staging shows 0 failures for real OG publications. Every not-migrated publication is in a "not migrated" category with its reason.
* [ ] **Correct courts:** every migrated publication is on the AI CaTH location that is the same court as in OG CaTH. This is checked by court identity, not numeric ID, including IDs 2, 3, 10, 21, 23 and 24.
* [ ] **Locations survive deploys:** the deploy seed no longer creates or updates locations; locations come only from reference data CSVs (uploaded per environment, or loaded locally), with OG's location IDs.
* [ ] **Local setup:** `yarn db:seed:locations <path-to-csv>` loads a shared reference data CSV into a fresh local database.
* [ ] **Excluded locations:** NoMatch and test-court (996, 999, 5555) publications are excluded and reported, not migrated.
* [ ] **List type renames:** `CROWN_ADVANCE_PDDA_LIST` and `INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST` publications migrate as `CROWN_ADVANCED_PDDA_LIST` and `INTERIM_APPLICATIONS_DAILY_CAUSE_LIST`.
* [ ] **Agreed decisions applied:** `CROWN_DAILY_LIST`, `CROWN_FIRM_LIST`, `SSCS_DAILY_LIST`, `GENERAL_PUBLICATION`, the list types with no schema or page, and the failure threshold are handled as agreed in the open questions.
* [ ] **Transforms:** every transform in 6.5 and every alignment rename or trim in 6.4 is applied during migration and covered by a unit test. The transformed payload passes the AI CaTH schema.
* [ ] **Verification of transformed files:** transformed payloads are hashed, uploaded and read back as the transformed bytes. The run report records which transform was applied to which artefact.
* [ ] **SJP public data:** migrated SJP public lists show only the forename initial and the first two postcode characters.
* [ ] **Rendering:** migrated publications of each list type above render correctly on their AI CaTH pages, with no empty list or missing column caused by an old payload shape (including the magistrates public adult court list and FTT tax).
* [ ] **Error detail:** every `INVALID_PAYLOAD` failure names its path and rule; none say only "schema validation failed".
* [ ] **New uploads:** new uploads to AI CaTH are still validated against the current, strict schemas, and the existing list type validator and guard tests pass.
* [ ] **OG-side files:** OG files that are missing are reported per file, and the agreed decision on missing PDF and Excel files and Welsh additional PDFs is implemented.

## 10. Assumptions & Open Questions
* **Locations (decided):** use OG's location IDs by removing the location seed and loading OG's reference data CSVs (see 6.1). No OG-to-AI map is needed.
* **`CROWN_DAILY_LIST` / `CROWN_FIRM_LIST` / `SSCS_DAILY_LIST`:** exclude as deprecated or not used by AI CaTH, or add list types and renderers?
* **`GENERAL_PUBLICATION`:** map to `LIST`, or exclude?
* **`BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST`** and the other list types with no schema or page: build them, or exclude?
* **Failure threshold:** keep `INVALID_PAYLOAD` in it once the transforms are in?
* **Missing PDF and Excel files:** regenerate in AI CaTH, or migrate without them?
* **Welsh additional PDFs:** add storage for them, or drop them?
* **Test provenances:** `RandomProvenance` and `EMULATOR` appear in the data. Treat them as test data and exclude them?
* **Limits of the analysis:**
  * It was run against OG staging (164 publications). PROD will have more list types, locations and payload shapes, so the same analysis must be repeated against PROD data before a PROD run.
  * Neither validator checks JSON Schema `format`. OG's Java validator may, so a format-only difference would not show here.





## Comments

No comments on this issue.
