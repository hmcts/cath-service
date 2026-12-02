# #1807: what stops OG CaTH publications migrating into AI CaTH (staging analysis)

Run on 2026-12-01 against OG CaTH staging, using the #1484 migration code on branch
`feat/1484-migration-publications`, including its uncommitted changes. This report holds no payload values. It
records only artefact IDs, list type names, dates, field paths and rule keywords.

## Method
- **Source data.** `GET /migration-support/publication` returned 164 artefacts. One
  `GET /migration-support/publication/files` zip covered 2022-11-01 to 2026-12-31: 400 entries (manifest, 164
  payloads, 151 PDFs, 74 xlsx, 10 `_cy.pdf`). Downloaded to a temp folder outside the repo, since deleted.
- **Migration code path.** Ran the real `mapPublication`, `openZipFileBundle` (CRC-32), `readVerifiedFile`,
  `validatePayload` and `validateListTypeJson` (with PACKAGE_ALIASES) through tsx. Reference data was built
  statically from `list-type-data.ts` (78 names) and `location-data.ts` (IDs 1 to 27). Existing AI CaTH data was
  taken as empty.
- **Mapping checks.** `mapPublication` stops at the first failure, so each check was also counted on its own.
- **AI CaTH validation.** Per-path detail comes from compiling the same AI schema with Ajv (`allErrors`,
  `strict: false`). Pass/fail matched the real validator on every payload.
- **OG CaTH validation.** Current schema from pip-data-management master `47a530c0` (2026-11-30). The list type to
  schema lookup is `src/main/resources/application.yaml` `validations.validation-schemas`, loaded by
  ValidationService.java:45-64 and applied in validateBody (183-205). Validated with Ajv 2020 (OG schemas declare
  2020-12); the Java `(?s)` prefix becomes the JS `s` flag.
- **OG master schema.** Applied only to JSON uploads, except the 7 list types in
  PublicationController.validateMasterSchema (458-466); Excel uploads skip it (line 311). AI CaTH has no master
  schema, so it is not a migration rule.
- **History of OG rule changes.** Each payload that fails OG's current schema was checked against every historical
  version of the schema file (`git log --follow`) to find the commit where it went from pass to fail.
- **Proposed transforms.** Applied in memory and re-validated against both the AI and OG schemas.
- **Caveat.** `format` is not asserted by either set-up, nor by AI CaTH. OG's networknt may assert formats.

## 1. Totals
- 164 artefacts. JSON 163, flat file 1 (MAGISTRATES_PUBLIC_LIST). Expired 10, not expired 154.
- Type: LIST 146, GENERAL_PUBLICATION 18.
- Sensitivity: PUBLIC 119, CLASSIFIED 44, PRIVATE 1. Language: ENGLISH 145, WELSH 19.
- Last received: 2022: 3, 2023: 27, 2024: 1, 2025: 7, 2026: 126.
- Provenance (expired in brackets): MANUAL_UPLOAD 88 (0), COMMON_PLATFORM 66 (9), SNL 4, CP_CATH 4,
  RandomProvenance 1 (1), EMULATOR 1. The last two are test values; AI CaTH copies provenance unchecked.

| OG list type | Total | Expired | Outcome today | AI CaTH validation of the JSON |
|---|---|---|---|---|
| MAGISTRATES_STANDARD_LIST | 33 | 1 | LOC 31, INVALID 1, OK 1 | valid 30, invalid 3 |
| MAGISTRATES_PUBLIC_LIST | 27 | 0 | LOC 23, INVALID 1, OK 3 | valid 23, invalid 3, flat 1 |
| COP_DAILY_CAUSE_LIST | 12 | 0 | LOC 10, INVALID 2 | valid 9, invalid 3 |
| CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | 9 | 0 | LOC 7, OK 2 | valid 9 |
| SJP_PUBLIC_LIST | 7 | 2 | LOC 2, OK 5 | valid 5, invalid 2 |
| SJP_PRESS_LIST | 6 | 2 | LOC 2, OK 4 | valid 5, invalid 1 |
| IAC_DAILY_LIST | 6 | 0 | LOC 5, INVALID 1 | valid 4, invalid 2 |
| CIVIL_DAILY_CAUSE_LIST | 5 | 1 | LOC 4, OK 1 | valid 5 |
| MAGISTRATES_ADULT_COURT_LIST_DAILY | 5 | 0 | LOC 2, OK 3 | valid 5 |
| SIAC_WEEKLY_HEARING_LIST | 5 | 0 | OK 5 | valid 5 |
| ET_DAILY_LIST | 4 | 0 | LOC 3, OK 1 | valid 4 |
| MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY | 4 | 0 | LOC 2, OK 2 | valid 3, invalid 1 |
| SJP_DELTA_PUBLIC_LIST | 4 | 2 | OK 4 | valid 4 |
| SJP_DELTA_PRESS_LIST | 4 | 2 | OK 4 | valid 4 |
| FAMILY_DAILY_CAUSE_LIST | 3 | 0 | LOC 2, OK 1 | valid 3 |
| AST_DAILY_HEARING_LIST | 3 | 0 | LOC 2, OK 1 | valid 3 |
| FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST | 3 | 0 | LOC 2, OK 1 | valid 3 |
| SSCS_DAILY_LIST | 2 | 0 | LIST_TYPE 2 | no AI list type |
| CROWN_DAILY_LIST | 2 | 0 | LIST_TYPE 2 | no AI list type |
| CROWN_FIRM_LIST | 2 | 0 | LIST_TYPE 2 | no AI list type |
| CROWN_ADVANCE_PDDA_LIST | 2 | 0 | LIST_TYPE 2 | renamed in AI |
| CROWN_DAILY_PDDA_LIST | 2 | 0 | OK 2 | valid 2 |
| CROWN_FIRM_PDDA_LIST | 2 | 0 | OK 2 | valid 2 |
| ET_FORTNIGHTLY_PRESS_LIST | 2 | 0 | LOC 1, OK 1 | valid 2 |
| BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST | 2 | 0 | LOC 1, OK 1 | valid 2 |
| FTT_TAX_WEEKLY_HEARING_LIST | 1 | 0 | INVALID 1 | invalid 1 |
| CIC / SEND / PHT / MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE | 1 each | 0 | OK | valid |
| BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST | 1 | 0 | LOC 1 | no AI schema |
| INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST | 1 | 0 | LIST_TYPE 1 | renamed in AI |
| IAC_DAILY_LIST_ADDITIONAL_CASES | 1 | 0 | LOC 1 | valid 1 |

## 2. Migration checks: failures by reason
- **Outcome today:** LOCATION_NOT_FOUND 101, OK 48, LIST_TYPE_NOT_FOUND 9, INVALID_PAYLOAD 6.
- **Each check on its own:** LOCATION_NOT_FOUND 105, UNMAPPED_TYPE 18, INVALID_PAYLOAD 16, LIST_TYPE_NOT_FOUND 9.
  INVALID_ARTEFACT_ID, unmapped sensitivity, unmapped language and INVALID_DATES are all 0. Artefact-level
  FILE_MISSING is 0.
- **Locations fixed:** OK 120, UNMAPPED_TYPE 18, INVALID_PAYLOAD 16, LIST_TYPE_NOT_FOUND 9, no schema 1.
- **Locations and list type aliases fixed:** OK 123, UNMAPPED_TYPE 18, INVALID_PAYLOAD 16, LIST_TYPE_NOT_FOUND 6,
  no schema 1.

### 2.1 LOCATION_NOT_FOUND (105)
OG location IDs not in AI CaTH, with OG names and artefact counts:

| OG ID | OG name | Artefacts |
|---|---|---|
| 999 | E2E TEST COURT | 17 |
| 243 | City of London Magistrates' Court | 16 |
| 259 | Westminster Magistrates' Court | 10 |
| 260 | Barkingside Magistrates' Court | 8 |
| 366 | Lavender Hill Magistrates' Court | 8 |
| 187 | Sheffield Magistrates' Court and Family Court | 6 |
| 28 | IAC National (Virtual) | 5 |
| 996 | PERFORMANCE TEST COURT | 4 |
| 40 | Basildon Combined Court | 3 |
| 84 | Residential and Property Tribunal | 3 |
| 137 | Basingstoke Magistrates', County and Family Court | 3 |
| 346 | Blackburn Magistrates' Court | 3 |
| 349 | Burnley Magistrates' Court | 3 |
| 99 | Oxford Magistrates' Court | 2 |
| 500 | Cardiff Civil and Family Justice Centre | 2 |
| 34 | Cardiff Crown Court | 1 (fails on list type first) |
| 41 | Basildon Magistrates' Court and Family Court | 1 |
| 195 | Maidstone Magistrates' Court | 1 |
| 204 | Aberystwyth Justice Centre | 1 |
| 267 | Leeds Combined Court Centre | 1 |
| 282 | Kidderminster Magistrates' Court | 1 |
| 345 | Birmingham Magistrates' Court | 1 |
| 5555 | HMI AUTOMATED TEST COURT | 1 |

**NoMatch locations:**
- 998b7b3d-2c19-48e1-be1b-d00d53f51acf (CIVIL_DAILY_CAUSE_LIST, NoMatch21319)
- 610c5a09-ffd1-4653-8aa8-15c655354297 (MAGISTRATES_ADULT_COURT_LIST_DAILY, NoMatchB01OB00)
- 2a4ec43b-55bd-4919-949e-6eb24b644650 (MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY, NoMatchB01OB00)
- 72fec592-73d8-4735-adf8-e730eb128f86 (MAGISTRATES_STANDARD_LIST, NoMatch0)

**Location IDs that pass the check but mean a different court.** AI CaTH's location IDs are not OG's. Only ID 9
(Single Justice Procedure) is the same court in both. These IDs pass `reference.locationIds.has(...)` but are a
different court in AI CaTH:

| ID | OG court | AI CaTH court | Artefacts |
|---|---|---|---|
| 3 | Oxford Combined Court Centre | Manchester Civil Justice Centre | 28 |
| 21 | Leeds Magistrates Court and Family Court | North East SSCS Tribunal | 8 |
| 2 | Reading County Court and Family Court | Birmingham Civil and Family Justice Centre | 1 |
| 10 | Sutton SSCS | Newcastle Combined Court Centre | 1 |
| 23 | Alloa Sheriff Court | London SSCS Tribunal | 1 |
| 24 | Belfast Laganside Court | Liverpool SSCS Tribunal | 1 |

That is 40 artefacts; 30 of the 48 "OK" artefacts are among them. Uploading OG locations into AI CaTH does not stick,
because the deploy seed rewrites IDs 1 to 27 (`generate-seed-sql.ts:96`, `ON CONFLICT … DO UPDATE`).

Fix: align AI location IDs with OG's, or add an explicit OG-to-AI location map and check identity. Exclude NoMatch
locations and the test courts (996, 999, 5555) on purpose.

### 2.2 LIST_TYPE_NOT_FOUND (9)
- **CROWN_ADVANCE_PDDA_LIST (2):** d35f8163-3288-7074-2498-eba72857b39e, 956f1354-5b9b-f8a0-d257-c47bf5990329.
  Alias to CROWN_ADVANCED_PDDA_LIST: both payloads pass under that name, and the pairing is already in
  `apps/ui-baseline/list-type-map.json`.
- **INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST (1):** 9d1e86f3-1917-42de-8370-7da22773589f. Alias to
  INTERIM_APPLICATIONS_DAILY_CAUSE_LIST; it passes.
- **CROWN_DAILY_LIST (2):** 2f849c80-226e-410f-8f57-7481a48aadd7, e997b630-f9b1-4350-bf35-43d2357e71f2.
- **CROWN_FIRM_LIST (2):** e5049eb3-c2c0-4b1b-9bed-2289c55fb192, 43ef5439-d3f3-4bae-bcf1-9ee1166bf97d.
  - Both Crown types are deprecated in OG (pip-data-models ListType.java:39-40). Their schemas were deleted in
    `9c742ab0` (2025-12-18, PUB-3036, #791).
  - They use the Common Platform `courtLists` format. AI CaTH's PDDA types use `DailyList` / `FirmList`, and AI's
    migration 20260914120000 renamed AI's own CROWN_DAILY_LIST to CROWN_DAILY_PDDA_LIST.
  - Do not alias: the payloads fail with `/DailyList` or `/FirmList` required.
  - 3 of the 4 pass OG's last schema. 43ef5439 also fails it (`publicationDate`, `sittingStart`, `sittingEnd`
    patterns).
  - Decide: exclude, or add a new AI list type with a renderer.
- **SSCS_DAILY_LIST (2):** 9fdb1b10-2c34-42ef-8b5e-9668ca6e85bc, 1167228d-d62f-49a2-9361-8627482fb56e.
  - OG's strategic `sscs_daily_list.json`. AI CaTH only has the regional array-format lists, so these fail at root
    `type`.
  - Decide: exclude, or add the list type.

### 2.3 UNMAPPED_TYPE (18 GENERAL_PUBLICATION)
- COP 9, CIVIL_AND_FAMILY 4, IAC 4, IAC_ADDITIONAL 1.
- All PUBLIC, not expired, JSON, and passing the AI schema. Today all 18 fail on location first.
- Decide: map to LIST, or exclude.

### 2.4 Files (OG side)
- Every artefact has a manifest entry and a payload FOUND; sizes and CRC matched.
- **NOT_FOUND, so file-level FILE_MISSING (the artefact still migrates):**
  - EXCEL 57: CIVIL_AND_FAMILY 7, MAGISTRATES_PUBLIC 5, MAGISTRATES_STANDARD 5, MAGS_ADULT_DAILY 5, SIAC 5, CIVIL 4,
    MAGS_PUBLIC_ADULT_DAILY 4, AST 3, FTT_RPT_MARKET_RENTS 3, FAMILY 2, BIRMINGHAM_ADMIN 2, the three Crown PDDA
    lists 2 each, and 1 each for FTT_TAX, CIC, SEND, MAGS_PUBLIC_ADULT_FUTURE, PHT and INTERIM_APPLICATIONS_CHD.
  - PDF 12: CROWN_ADVANCE_PDDA 2, MAGS_ADULT_DAILY 2, SJP_PRESS 2, and 1 each for CROWN_FIRM, CROWN_DAILY,
    MAGISTRATES_STANDARD, BUSINESS_AND_PROPERTY, CIVIL and MAGS_PUBLIC_ADULT_DAILY.
  - Among the 48 OK artefacts: 26 EXCEL and 3 PDF.
- **ADDITIONAL_PDF:** 10 Welsh `_cy.pdf` files (on WELSH artefacts) are skipped as ADDITIONAL_PDF_NOT_SUPPORTED.

### 2.5 Threshold
INVALID_PAYLOAD is not in DATA_FAILURE_REASONS (mapping.ts:36), so it counts towards the over-10% stop threshold.
Once locations are fixed it is 16 of 164 (9.8%).

## 3. Payload validation
- 163 JSON payloads: 137 valid in AI CaTH, 16 invalid, 1 with no AI schema, 9 with no AI list type.
- **Group A (passes OG current, fails AI): 1.** **Group B (fails both): 15.** **Fails OG only: 0.**
- Every B payload passed OG's schema when it was uploaded.

### 3.1 Group A
FTT_TAX_WEEKLY_HEARING_LIST, ddcfdf78-9162-41e0-bf6b-205eb1fe7c59 (last received 2025-09-24):
- OG `required: venue/platform`, AI `required: venuePlatform`.
- The AI renderer reads `venuePlatform` (renderer.ts:33), so the column would be blank.

### 3.2 Group B
| List type | Path | Rule | Artefacts | OG change |
|---|---|---|---|---|
| COP | `/courtLists[*]/courtHouse/courtRoom[*]/courtRoomName` | required | 007b103a-07df-488d-8129-ca9afda1368c, c8e5c61e-75ce-44a1-8d59-e545f29ad0d5, 79e801f1-a746-4640-861b-0f964951a733 | `78cd208f` 2023-08-18 (#433) |
| IAC | `…/session[*]/sessionChannel` | required | 330bef3e-0d8a-4a59-a534-527dc37f94d8, 731a11f7-b6be-4b5b-89e2-c2c051abaab7 | `d8414112` 2024-03-15 PUB-2264 (#561) |
| MAGISTRATES_PUBLIC | `…/hearing[*]/case[*]/caseUrn` | required | 1341cbf1-6e1d-4c0a-a419-bc6d2f9d83a3, 1a554a26-cb95-4665-bd3c-6c721e6e115d, 149943ed-fd9c-4540-99ad-81a8c83b05ad | `7ace6df5` 2026-02-13 PUB-2777 (#834) |
| MAGISTRATES_STANDARD | `…/case[*]/caseUrn` | required | 68b57b91-aa1f-47e6-9fb2-1112c051cc86, 72fec592-73d8-4735-adf8-e730eb128f86, 83e931da-4934-4b8f-91dc-4d439ff2f937 | `0296d4b9` 2026-02-13 PUB-2285 (#836) |
| MAGISTRATES_STANDARD | `…/case[*]/party[*]/individualDetails/dateOfBirth` | pattern (ISO date; values have the shape dd/mm/yyyy) | 72fec592, 83e931da | `0296d4b9` |
| SJP_PRESS | `/document/version` | pattern (no markup; the value contains angle-bracket markup) | ef2f8009-3662-41e2-82d3-fa9730545b17 | `e9707388` 2023-12-08 PUB-2224 (#504) |
| SJP_PUBLIC | `…/party[*]/individualDetails/individualForenames` | pattern `^.?$` | 467b493f-c952-4b31-bd51-164c2c0ec660, 95a4d650-74a9-4ee6-b5bf-635a3715fa45 | `505e3373` 2023-11-10 PUB-1673 (#500); refined in `c6627668` (#619) |
| SJP_PUBLIC | `…/individualDetails/address/postCode` | pattern `^([A-Za-z]{2}\|[A-Za-z][0-9])$` | same 2 | `505e3373` (#500); `4e67ebba` (#591) |
| MAGS_PUBLIC_ADULT_DAILY | `/document/data/job/sessions` | type object (was array) | d9f2536c-d052-49a2-88f4-6acd1ca94dbc | `0a196e66` 2025-12-01 PUB-3082 (#801) |

### 3.3 No schema, and string errors
- **No AI schema.** BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST, 24480528-fd5c-431e-ad8a-071f506b54e4.
  - There is no schema package, so "No JSON schema available" makes it count as valid. OG has no list schema for it
    either; it passes OG's master schema.
  - AI CaTH has no page for `business-and-property-daily-list`, so the link 404s and `/publication/[id]` returns 501.
  - Also without a schema package: PCOL, MENTAL_HEALTH, TRAFFIC_VIRTUAL, CIRCUIT_COMMERCIAL, HIGH_COURT_CIVIL and
    HIGH_COURT_FAMILY.
- **String errors.** Packages built on `createJsonValidator` return string errors, so `validatePayload` reports only
  "schema validation failed". This hit IAC (731a11f7) and FTT_TAX (ddcfdf78).
  - Object errors (detail kept): civil, civil-and-family, cop, crown-advanced, crown-daily, crown-firm, et-daily,
    et-fortnightly, family, mags-standard, mags-adult, mags-public-adult, mags-public, pht, sjp-press, sjp-public,
    and UT AAC / LC / T&CC.
  - Everything else returns strings.

## 4. Schema comparison (references resolved, regex normalised; no enum or additionalProperties differences)
- **Cosmetic only:** CIVIL_AND_FAMILY, COP, the three Crown PDDA lists, ET_DAILY, ET_FORTNIGHTLY, IAC (and
  ADDITIONAL_CASES), MAGS_PUBLIC_ADULT (daily and future), MAGISTRATES_PUBLIC.
- **AI rejects what OG accepts (alignment fixes):**
  - FTT_TAX and FTT_LR: `venue/platform` → `venuePlatform`.
  - Regional SSCS (7): `fta/respondent` → `respondent`.
  - COURT_OF_APPEAL_CIVIL: root `hearingList` → `dailyHearings`.
  - LONDON_ADMIN: root `londonAdministrativeCourt` → `mainHearings`.
  - Mags adult: AI requires `sessions`.
  - Mags standard: `organisationName` must be single-line in AI (OG allows multi-line).
  - UT_IAC_STATUTORY: AI adds root `minItems: 1`.
  - Rolls building: AI adds the no-markup rule to judge, venue, type, caseNumber, caseName and
    additionalInformation in all 16 sections.
  - Time patterns lose OG's leading `\s*`: AST, CIC, GRC, WPAFCC, SEND, INTERIM, the three UT lists, UT_IAC_JR
    (both), common_ns, SCCO, COURT_OF_APPEAL_CIVIL, LONDON_ADMIN planningCourt, rolls building.
  - Date patterns lose leading and trailing `\s*`: CIC, CST, PHT, GRC, WPAFCC, SIAC, FTT_LR, FTT_TAX, RPT,
    COURT_OF_APPEAL_CIVIL.
- **AI looser than OG:**
  - CIVIL and FAMILY drop required fields: sessionChannel (civil only), sittingEnd, hearingType, venueContact.
  - FAMILY: OG's hearing-level party, courtHouseContact and friendlyRoleName are not in AI; the no-markup rule on
    party names is dropped.
  - `isPresiding` pattern dropped (civil, family).
  - `additionalInformation` no longer required: common_ns, SCCO, COURT_OF_APPEAL_CIVIL, LONDON_ADMIN, UT_STATUTORY.
  - Time format replaced by a no-markup rule: FTT_LR, FTT_TAX, RPT (all 6), SIAC/POAC/PAAC, SSCS regional,
    UT_STATUTORY.
  - SJP press and public: OG's accused-party `allOf` rule dropped.
  - Mags adult: OG's def_addr, def_age, inf and offences are not defined in AI.
- **Cosmetic:** `(?s)`, `\-`, `[\+-]`, `\/`, `(?:)`; literal CR/LF characters in AI patterns; `$defs` inlining;
  `minContains: 1`; annotations; Java `.` excluding U+0085.
- **OG only:** SSCS_DAILY_LIST and SSCS_DAILY_LIST_ADDITIONAL_HEARINGS.

## 5. Transforms (all verified: after them, AI passes all 16 and OG passes all 15 B)
- **COP:** add `courtRoomName ""` where missing. Without it, no crash: the template prints blank (njk:85-87).
- **IAC:** add `sessionChannel []`. Without it, no crash: renderer.ts:182 guards it.
- **Mags public and standard:** add `caseUrn ""`. Without it, no crash: renderers use `?? ""` or print blank.
- **Mags standard:** rewrite dateOfBirth from dd/mm/yyyy to yyyy-mm-dd. Without it, no crash: `formatDateFromIso`
  (renderer.ts:276) shows the raw value.
- **SJP press:** delete `document.version`. It is not required and AI CaTH never reads it.
- **SJP public:** keep the first character of the forename and the first two characters of the postcode. Without
  it, json-parser.ts:102 and 66 would publish full forenames and outward postcodes on the public list (data
  protection). Transform or exclude.
- **Mags public adult:** `sessions[]` → `{session: []}`, `blocks[]` → `{block: []}`, `cases[]` → `{case: []}`.
  Without it, renderer.ts:89 (`sessions?.session ?? []`) silently renders an empty list.
- **FTT_TAX (A):** rename `venue/platform` → `venuePlatform`, or align the AI schema to OG's name.
- **Design note.** Transformed payloads change the bytes, so artefact-processing must hash and read back the
  transformed buffer, not the OG one.

## 6. Fix list
1. Locations: 105 missing, plus 40 on the wrong court. Align IDs or add a mapping, account for the deploy seed, and
   exclude NoMatch IDs and test courts.
2. List types: add the two aliases; decide on CROWN_DAILY_LIST, CROWN_FIRM_LIST and SSCS_DAILY_LIST.
3. GENERAL_PUBLICATION (18): map to LIST or exclude.
4. The 15 B-group payload transforms.
5. Schema alignment: FTT_TAX (hit here); FTT_LR, SSCS, COURT_OF_APPEAL_CIVIL, LONDON_ADMIN, whitespace patterns, mags
   adult `sessions`, mags standard organisationName, UT statutory `minItems`, rolls building no-markup rule.
6. Return object errors from `createJsonValidator` so failures keep their detail.
7. Decide whether INVALID_PAYLOAD should count towards the failure threshold.
8. BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST: no schema and no page.
9. OG-side missing Excel (57) and PDF (12) files; consider regenerating in AI CaTH. Welsh additional PDFs (10) are
   dropped.

## Appendix: per-artefact results (metadata only)

| Artefact ID | OG list type | Provenance | Type | Location | Last received | Expired | Outcome today | Every reason that applies |
|---|---|---|---|---|---|---|---|---|
| 442b16b3-9187-496c-8671-6d67df73c21a | AST_DAILY_HEARING_LIST | MANUAL_UPLOAD | LIST | 40 | 2025-12-16 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| 6e69b8e7-8ffd-4822-9c73-f385ace616e5 | AST_DAILY_HEARING_LIST | MANUAL_UPLOAD | LIST | 40 | 2025-12-16 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| 03792329-bf80-4301-b037-91352b4a7f65 | AST_DAILY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-25 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 1a204404-a437-4bdc-9cc7-36039b891d0b | BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 9 | 2025-09-24 | no | OK | EXCEL_NOT_FOUND |
| f2102360-98d4-4e99-9e35-467807dd8b02 | BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 204 | 2026-07-15 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| 24480528-fd5c-431e-ad8a-071f506b54e4 | BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 282 | 2026-07-15 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, NO_AI_SCHEMA, PDF_NOT_FOUND |
| 05e9002f-b4fd-471d-a5cc-d1ca55be044a | CIC_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-25 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| d6310231-06eb-429b-b36d-9a8f3df6cef1 | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-03-07 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| 6f386993-0e51-4fef-a3b1-ebd661703a21 | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 996 | 2023-12-28 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, EXCEL_NOT_FOUND |
| b5bf84aa-02d9-4efd-b108-166a0d6d3a34 | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 996 | 2023-12-28 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, EXCEL_NOT_FOUND |
| d40fcd3b-b286-4ae7-b14d-fba309f737bf | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 996 | 2023-12-28 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, EXCEL_NOT_FOUND |
| d95e82c6-58e0-4212-8881-aac049294d29 | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 996 | 2023-12-28 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, EXCEL_NOT_FOUND |
| 01b231a3-22a9-4564-ac17-eb0e7479251b | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 23 | 2026-01-28 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 8e33551d-e89c-4a17-8752-f76035a9f43b | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 137 | 2026-04-28 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| 4aa48ae9-cccd-4291-bbf8-19f18c03e700 | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 267 | 2026-09-08 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 16684aa6-6545-41ab-b879-8e977d813c4c | CIVIL_AND_FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-12-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT |
| 0bef43e6-8987-411d-9411-26167730e88c | CIVIL_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-01-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| b407b36a-b1c4-418f-a0e8-5e16a123560e | CIVIL_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 99 | 2026-05-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| c0592cf1-dfe9-4e7c-a4bc-0a0b2c442190 | CIVIL_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 2 | 2026-05-26 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 998b7b3d-2c19-48e1-be1b-d00d53f51acf | CIVIL_DAILY_CAUSE_LIST | RandomProvenance | LIST | NoMatch21319 | 2026-11-30 | yes | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, PDF_NOT_FOUND, EXCEL_NOT_FOUND |
| 737e623c-bc9e-4de4-a36a-618a6b4e58a7 | CIVIL_DAILY_CAUSE_LIST | EMULATOR | LIST | 5555 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 007b103a-07df-488d-8129-ca9afda1368c | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 24 | 2022-12-07 | no | INVALID_PAYLOAD | LOCATION_ID_MEANS_ANOTHER_COURT, INVALID_PAYLOAD |
| c8e5c61e-75ce-44a1-8d59-e545f29ad0d5 | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 21 | 2022-12-08 | no | INVALID_PAYLOAD | LOCATION_ID_MEANS_ANOTHER_COURT, INVALID_PAYLOAD |
| 79e801f1-a746-4640-861b-0f964951a733 | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-01-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD |
| 61886a91-48ce-4977-a8e9-d2c3e036df5a | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 500 | 2026-07-31 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE |
| 10ccf82d-94d7-4d70-b576-4a1319b9e7cd | COP_DAILY_CAUSE_LIST | CP_CATH | GENERAL_PUBLICATION | 349 | 2026-08-03 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| 46c958c6-cca2-43d4-9a7f-78c6325b7d1b | COP_DAILY_CAUSE_LIST | CP_CATH | GENERAL_PUBLICATION | 346 | 2026-08-03 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| 64b66f8c-5735-4632-a676-9ccc599e451f | COP_DAILY_CAUSE_LIST | SNL | GENERAL_PUBLICATION | 346 | 2026-08-03 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| 8b48fe55-2750-45b1-9ae1-e004799e0235 | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 349 | 2026-08-03 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| f69adf2a-c942-4d59-b014-38dd443720a1 | COP_DAILY_CAUSE_LIST | SNL | GENERAL_PUBLICATION | 349 | 2026-08-03 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| f798fc07-7c53-4085-a78d-620e64db5aff | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 500 | 2026-08-03 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| fa317719-25c9-463c-989f-ffe95fb2a42e | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 346 | 2026-08-03 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| be5abfd9-49fa-42af-bbb5-ee46549e8c72 | COP_DAILY_CAUSE_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 84 | 2026-08-04 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| d35f8163-3288-7074-2498-eba72857b39e | CROWN_ADVANCE_PDDA_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-18 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_ID_MEANS_ANOTHER_COURT, PDF_NOT_FOUND, EXCEL_NOT_FOUND |
| 956f1354-5b9b-f8a0-d257-c47bf5990329 | CROWN_ADVANCE_PDDA_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_ID_MEANS_ANOTHER_COURT, PDF_NOT_FOUND, EXCEL_NOT_FOUND |
| 2f849c80-226e-410f-8f57-7481a48aadd7 | CROWN_DAILY_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-03-07 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_NOT_FOUND |
| e997b630-f9b1-4350-bf35-43d2357e71f2 | CROWN_DAILY_LIST | MANUAL_UPLOAD | LIST | 34 | 2025-12-15 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_NOT_FOUND, PDF_NOT_FOUND |
| 9f43ac8b-78c0-4777-a9f0-32d930072047 | CROWN_DAILY_PDDA_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-18 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| b402dc3d-16f6-40d0-8779-6d52d84fc1d4 | CROWN_DAILY_PDDA_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| e5049eb3-c2c0-4b1b-9bed-2289c55fb192 | CROWN_FIRM_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-03-07 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_NOT_FOUND |
| 43ef5439-d3f3-4bae-bcf1-9ee1166bf97d | CROWN_FIRM_LIST | MANUAL_UPLOAD | LIST | 21 | 2023-07-24 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_ID_MEANS_ANOTHER_COURT, PDF_NOT_FOUND |
| f1f08a50-e6a9-4c16-8a80-ab63f701015e | CROWN_FIRM_PDDA_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-18 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| a1672281-6b6a-4cc7-a8fa-cfdd5abe4ab0 | CROWN_FIRM_PDDA_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 87f18f00-3543-4a52-a197-b3cf537c4eb0 | ET_DAILY_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-03-15 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 8feac2ed-5bff-432e-afee-692f23727bca | ET_DAILY_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-09-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 9f6dfb33-56a1-409c-9e0b-a3f71396a41b | ET_DAILY_LIST | MANUAL_UPLOAD | LIST | 21 | 2023-12-04 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT |
| b7868f7a-d905-46d8-b8cc-c8a452bf5ee5 | ET_DAILY_LIST | MANUAL_UPLOAD | LIST | 40 | 2025-12-16 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| d79ac1d6-8994-4035-87d4-2a25fc08e819 | ET_FORTNIGHTLY_PRESS_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-03-15 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| c2f67ecf-8f73-4a93-8f13-faa31920f523 | ET_FORTNIGHTLY_PRESS_LIST | MANUAL_UPLOAD | LIST | 21 | 2023-12-04 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT |
| 906482b4-f91d-49a2-96e0-b4a9053e532c | FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-02-27 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| c5a28405-052c-4479-8e95-0fe40f96aecf | FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-03-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| feaf1345-1bde-4a57-a905-9813a7c75571 | FAMILY_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-10-21 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT |
| e94108ff-1ce4-41fe-ba63-7ceff0572b01 | FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 84 | 2026-08-04 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| f509fe81-140a-405f-b93b-ba969ff1f334 | FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 84 | 2026-08-04 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| 2233e26a-ccc4-4f5b-bfd9-15b5e33db918 | FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-08-05 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| ddcfdf78-9162-41e0-bf6b-205eb1fe7c59 | FTT_TAX_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 9 | 2025-09-24 | no | INVALID_PAYLOAD | INVALID_PAYLOAD, EXCEL_NOT_FOUND |
| 330bef3e-0d8a-4a59-a534-527dc37f94d8 | IAC_DAILY_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-01-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD |
| 731a11f7-b6be-4b5b-89e2-c2c051abaab7 | IAC_DAILY_LIST | MANUAL_UPLOAD | LIST | 21 | 2023-12-04 | no | INVALID_PAYLOAD | LOCATION_ID_MEANS_ANOTHER_COURT, INVALID_PAYLOAD |
| 9bd1d6ad-8fb2-44f7-91c6-bf54cb9fb69d | IAC_DAILY_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 28 | 2026-07-30 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE |
| 9c54035c-1962-4e45-a097-e69ca9ba0a3e | IAC_DAILY_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 28 | 2026-07-30 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| c998d921-db89-4ff0-850c-71b45fb331bd | IAC_DAILY_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 28 | 2026-08-05 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE, ADDITIONAL_PDF_SKIPPED |
| e6ccf9ee-f9cc-42a0-8944-3dddfa6ddcf6 | IAC_DAILY_LIST | MANUAL_UPLOAD | GENERAL_PUBLICATION | 28 | 2026-08-05 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE |
| b0d7fbf3-095b-4c16-880f-f952e531d0ac | IAC_DAILY_LIST_ADDITIONAL_CASES | MANUAL_UPLOAD | GENERAL_PUBLICATION | 28 | 2026-08-05 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, UNMAPPED_TYPE |
| 9d1e86f3-1917-42de-8370-7da22773589f | INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-22 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| e441a1a7-5676-4bf7-8f45-bc16fb93719b | MAGISTRATES_ADULT_COURT_LIST_DAILY | MANUAL_UPLOAD | LIST | 3 | 2026-06-24 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 03bb9764-0d85-4ad3-a51c-619bde99f8f6 | MAGISTRATES_ADULT_COURT_LIST_DAILY | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, PDF_NOT_FOUND, EXCEL_NOT_FOUND |
| 38ffb5e9-522d-47b4-b1ed-f12ae6f6e271 | MAGISTRATES_ADULT_COURT_LIST_DAILY | MANUAL_UPLOAD | LIST | 99 | 2026-07-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| db831be8-0ef8-4982-a726-6b35684df030 | MAGISTRATES_ADULT_COURT_LIST_DAILY | MANUAL_UPLOAD | LIST | 3 | 2026-07-07 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 610c5a09-ffd1-4653-8aa8-15c655354297 | MAGISTRATES_ADULT_COURT_LIST_DAILY | CP_CATH | LIST | NoMatchB01OB00 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, PDF_NOT_FOUND, EXCEL_NOT_FOUND |
| d9f2536c-d052-49a2-88f4-6acd1ca94dbc | MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY | MANUAL_UPLOAD | LIST | 41 | 2025-10-14 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD, EXCEL_NOT_FOUND |
| ab3ca065-c810-4e53-a4ef-10b324e72ca8 | MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY | MANUAL_UPLOAD | LIST | 3 | 2026-06-24 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| d310ed67-0323-4467-9d46-5d1914839511 | MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY | MANUAL_UPLOAD | LIST | 3 | 2026-07-09 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 2a4ec43b-55bd-4919-949e-6eb24b644650 | MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY | CP_CATH | LIST | NoMatchB01OB00 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, PDF_NOT_FOUND, EXCEL_NOT_FOUND |
| d076dfee-2906-4c85-a8ba-ad56ee27280c | MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE | MANUAL_UPLOAD | LIST | 3 | 2026-07-09 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 1341cbf1-6e1d-4c0a-a419-bc6d2f9d83a3 | MAGISTRATES_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-01-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD, EXCEL_NOT_FOUND |
| 1a554a26-cb95-4665-bd3c-6c721e6e115d | MAGISTRATES_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 21 | 2023-12-04 | no | INVALID_PAYLOAD | LOCATION_ID_MEANS_ANOTHER_COURT, INVALID_PAYLOAD, EXCEL_NOT_FOUND |
| 149943ed-fd9c-4540-99ad-81a8c83b05ad | MAGISTRATES_PUBLIC_LIST | SNL | LIST | 137 | 2026-01-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD, EXCEL_NOT_FOUND |
| 931fcb8d-10a5-4f2f-a7fa-7ea564bfda19 | MAGISTRATES_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-24 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 7c4b0602-9797-48b0-9c93-42f69f2d44f8 | MAGISTRATES_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-08 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 7255a3e8-6ce1-48ef-9455-72ebab7d311a | MAGISTRATES_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 9 | 2026-07-21 | no | OK | - |
| 19bb718f-54c2-46b3-9983-5e4235501c48 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 187 | 2026-11-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 1117556c-f852-43f9-ae33-ecdf0d7ccc10 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| d4e169ef-4009-414b-8b90-3c5b4fb5b2e2 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| b06b86bc-e191-4290-8eca-991ee342c593 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-20 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 374e95ad-a275-41bb-8a04-fe2187213f3d | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 5300a812-4f36-4480-b7c4-d255d43846aa | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 89d800a0-cf79-4231-bc05-618f0e2eb419 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 99a0930b-6452-485f-959d-6aa18d8af7d9 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| abaf6ec5-46c6-4a1d-8ea7-16504099ed5e | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| c329e4c4-33cf-4551-ae4c-c369167bb0ad | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 1a1c785f-ff00-46dc-ad7f-d882ec57fe47 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 4769a325-4a29-4b28-b4cf-b7561ff371fa | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 7261144a-ccf7-4968-a28f-eef6482d84c4 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 74d8035f-2694-4209-af08-5afb019b819f | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| c104ad42-1ca5-4d9d-ad0e-ae61022a6d21 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| c9c8c656-155a-4165-af19-1c5388c0317a | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 4113c388-6491-474e-8463-54cf969d1dee | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-30 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 5a91ec97-0397-45e6-a09a-8c5120544fbe | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 366 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 642c78a4-3ac9-4194-b042-924a5efd3d1f | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 366 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| a3df9f52-1da3-4276-a7aa-d374c2f60aa0 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 366 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| b1187286-9ea6-4674-a8e5-d08088743b44 | MAGISTRATES_PUBLIC_LIST | COMMON_PLATFORM | LIST | 366 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 68b57b91-aa1f-47e6-9fb2-1112c051cc86 | MAGISTRATES_STANDARD_LIST | MANUAL_UPLOAD | LIST | 21 | 2023-12-04 | no | INVALID_PAYLOAD | LOCATION_ID_MEANS_ANOTHER_COURT, INVALID_PAYLOAD, EXCEL_NOT_FOUND |
| 72fec592-73d8-4735-adf8-e730eb128f86 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | NoMatch0 | 2026-01-12 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD, PDF_NOT_FOUND, EXCEL_NOT_FOUND |
| 83e931da-4934-4b8f-91dc-4d439ff2f937 | MAGISTRATES_STANDARD_LIST | SNL | LIST | 137 | 2026-01-12 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD, EXCEL_NOT_FOUND |
| 4cc6da10-d1d7-4a1c-96fc-caeebc5290fb | MAGISTRATES_STANDARD_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-24 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| db72d9e4-78f6-4f8a-8c59-76ba93703511 | MAGISTRATES_STANDARD_LIST | MANUAL_UPLOAD | LIST | 345 | 2026-06-30 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, EXCEL_NOT_FOUND |
| 1bc3f8df-5e0c-4b03-a5f4-ff0784109443 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 187 | 2026-11-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 507b33dd-da52-4863-ae40-cf84fd5f45b7 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 187 | 2026-11-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 81eb6d06-71ff-43c2-8056-8fb6e48ef2db | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 187 | 2026-11-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| d6011c4f-7ce6-466a-bdee-03006f35cff2 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 187 | 2026-11-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| f201288e-56a8-4173-abdd-48d818af523c | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 187 | 2026-11-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 8fcea752-7995-4d8e-b6c0-442467d16477 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| cfca30a1-d6e8-4b19-bea8-97a454a831ce | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 78eefdbf-f152-4cca-8faf-97e033dfa971 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-20 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 0ddfb829-c0cd-4974-8c76-62b7c9fb0435 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 18cbbd5e-8b4f-49ec-9d2d-8fb8eb205362 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 684dbaab-0be7-480d-88d7-90e45f395366 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 6b7a71f4-8f9e-49cc-90a9-7037681a9dcb | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 366 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 8653b349-a918-4087-9830-e0d1ebdace08 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| b952d101-3838-4987-8c47-189747110e8a | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| c9f28c41-0da8-4e9b-b37f-408f3907bb29 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 259 | 2026-11-25 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 3081275e-e183-4af4-bdcd-5f1bf5b36bc4 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 5c434cd5-e552-4e28-9342-177948e731dc | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 7d468de3-ab98-40a7-b115-e5252cf02123 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 88ecd719-7690-4324-84fe-8e7c00a27f48 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 366 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 8b48fe4a-b86a-4322-8478-2d9394450bf5 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 9102af02-a526-48b6-a350-12cfdca8cdbe | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| b6729506-0a88-4189-a77b-8f763b1691a3 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| c879e959-6b04-4d50-b6ac-85908b2db905 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-26 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 266dc5a0-269f-4f4b-bdf9-eae198c07652 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 243 | 2026-11-27 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 4a7eb243-51cd-4ac0-b019-03c1ce4d1525 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 366 | 2026-11-27 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 6b97dd82-ef04-4cc4-94f1-5184cd66759f | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 260 | 2026-11-30 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| 06707483-917d-4265-9a29-59a7be723a5a | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 195 | 2026-12-01 | yes | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| f6db67bc-930c-4741-8efa-8772e712a175 | MAGISTRATES_STANDARD_LIST | COMMON_PLATFORM | LIST | 366 | 2026-12-01 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| f4f44e00-ee46-4413-b325-4f21c8df229d | PHT_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-13 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 43908a08-ab64-43f8-bc5c-1e20138314ff | SEND_DAILY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-06-25 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 10b12fe1-7a03-43ce-8f02-229d548d49b5 | SIAC_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 2502247c-3d0c-48cd-b1b1-e4c9acd590d0 | SIAC_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 836156bb-7c2b-4d66-999d-a8fa62599086 | SIAC_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| d775046f-85ea-4d26-9de9-fed404540255 | SIAC_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| e5f4b113-0ecb-4ea8-b6d0-f10eac70ce35 | SIAC_WEEKLY_HEARING_LIST | MANUAL_UPLOAD | LIST | 3 | 2026-07-01 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT, EXCEL_NOT_FOUND |
| 2dec576d-2101-4d5d-9940-851eb5d8e70c | SJP_DELTA_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | - |
| 5312ac89-d811-4193-8575-c70ebeaff7be | SJP_DELTA_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | - |
| 4d4ddc24-576a-4928-be8b-8cdf9d94d2c3 | SJP_DELTA_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | - |
| fa813629-4f89-46a3-975b-d1c10b0c9bc6 | SJP_DELTA_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | - |
| 5a4ea4de-3b8b-4c9c-8652-5c54196b3373 | SJP_DELTA_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | - |
| 990c019a-16cb-4e5c-8365-1bb097f07e44 | SJP_DELTA_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | - |
| 78ab2def-5b62-478d-b1a5-297c0be34f1f | SJP_DELTA_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | - |
| cad88131-ce15-40b3-868e-5aec55211e78 | SJP_DELTA_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | - |
| 5874fca9-28dd-4819-a2b7-639f211ef273 | SJP_PRESS_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-01-19 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND |
| ef2f8009-3662-41e2-82d3-fa9730545b17 | SJP_PRESS_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-02-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD |
| 39708faf-213a-4157-b611-f40fa7a44d83 | SJP_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | - |
| b16ea0c3-c810-4a7e-aa9b-a42a14904fd2 | SJP_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | PDF_NOT_FOUND |
| 01b2adf5-c352-4933-a2f4-ebd7164e7b1f | SJP_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | - |
| 2213cccf-7ccf-4c63-a138-6dc7eb84fce7 | SJP_PRESS_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | PDF_NOT_FOUND |
| 467b493f-c952-4b31-bd51-164c2c0ec660 | SJP_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-02-28 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD |
| 95a4d650-74a9-4ee6-b5bf-635a3715fa45 | SJP_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-09-13 | no | LOCATION_NOT_FOUND | LOCATION_NOT_FOUND, INVALID_PAYLOAD |
| 9785dfcb-5630-43da-8dc4-d2ecdb4849f8 | SJP_PUBLIC_LIST | MANUAL_UPLOAD | LIST | 10 | 2024-08-15 | no | OK | LOCATION_ID_MEANS_ANOTHER_COURT |
| 645d147a-ab66-48b4-abb5-892a5328d6ae | SJP_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | - |
| 72f4e8fa-c144-4bad-9fbc-69b1c8834791 | SJP_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-11-30 | yes | OK | - |
| 3050e3ef-6b6b-415a-b128-31b34d0ed547 | SJP_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | - |
| 394e5a93-c266-41dd-bc9e-3ab188ab4c9c | SJP_PUBLIC_LIST | COMMON_PLATFORM | LIST | 9 | 2026-12-01 | no | OK | - |
| 9fdb1b10-2c34-42ef-8b5e-9668ca6e85bc | SSCS_DAILY_LIST | MANUAL_UPLOAD | LIST | 21 | 2022-11-16 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_ID_MEANS_ANOTHER_COURT |
| 1167228d-d62f-49a2-9361-8627482fb56e | SSCS_DAILY_LIST | MANUAL_UPLOAD | LIST | 999 | 2023-01-19 | no | LIST_TYPE_NOT_FOUND | LIST_TYPE_NOT_FOUND, LOCATION_NOT_FOUND |
