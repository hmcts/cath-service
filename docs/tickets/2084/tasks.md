# Tasks: #2084 Welsh data source label on list pages and PDFs

## Implementation Tasks

### 0. Prerequisites
- [x] Wait for #2085 (#1958) to merge, then branch from `master` (waived: built on `master`)

### 1. Helper (S1)
- [x] Add `getProvenanceLabel(provenance, locale)` to `libs/publication/src/provenance.ts`. Welsh labels = `{ ...PROVENANCE_LABELS, MANUAL_UPLOAD: provenanceLabelsCy.MANUAL_UPLOAD }`. Guard with `Object.hasOwn`. Return `""` for an empty provenance and the raw code for an unknown one.
- [x] Export it from `libs/publication/src/index.ts`
- [x] Unit tests: MANUAL_UPLOAD in cy and en, SNL unchanged, unknown or missing locale → en, unknown provenance → raw code, empty → `""`, prototype key

### 2. Shared page handler (S2)
- [x] `list-type-handler.ts`: use `getProvenanceLabel(artefact.provenance, locale)` in `createCauseListRender` and as the fallback in `createMultiListGuardAndRender`. Leave `resolveDataSource` unchanged.
- [x] `list-type-handler.test.ts`: cy and en `dataSource` tests for `createCauseListRender`

### 3. Page controllers (S3): switch to the helper and add a cy test
- [x] crown-daily-list
- [x] crown-firm-list
- [x] crown-advance-list
- [x] et-fortnightly-list
- [x] ut-lc-daily-hearing-list
- [x] ut-aac-daily-hearing-list
- [x] ut-t-and-cc-daily-hearing-list
- [x] sjp-press-list
- [x] magistrates-adult-court-list
- [x] magistrates-public-adult-court-list
- [x] magistrates-standard-list

### 4. PDF generators (S4): switch to the helper and add a cy test
- [x] business-and-property-division-rolls-building-daily-cause-list
- [x] civil-daily-cause-list
- [x] civil-and-family-daily-cause-list
- [x] cop-daily-cause-list
- [x] court-of-appeal-civil-daily-cause-list
- [x] crown-daily-list
- [x] crown-firm-list
- [x] crown-advanced-pdda-list
- [x] et-daily-list
- [x] et-fortnightly-list
- [x] family-daily-cause-list
- [x] ftt-lands-registration-tribunal-weekly-hearing-list
- [x] ftt-rpt-weekly-hearing-list
- [x] ftt-tax-chamber-weekly-hearing-list
- [x] iac-daily-list
- [x] interim-applications-daily-cause-list
- [x] london-administrative-court-daily-cause-list
- [x] magistrates-adult-court-list (dynamic import)
- [x] magistrates-public-adult-court-list
- [x] magistrates-public-list
- [x] magistrates-standard-list
- [x] rcj-standard-daily-cause-list
- [x] send-daily-hearing-list
- [x] sscs-daily-hearing-list
- [x] utiac-jr-daily-hearing-list `pdf-generator.ts` and `pdf-generator-london.ts`: pick `provenanceLabelsCy`/`provenanceLabelsEn` by locale
- [x] utiac-statutory-appeal-daily-hearing-list: pick `provenanceLabelsCy`/`provenanceLabelsEn` by locale
- [x] wpafcc-weekly-hearing-list: pick `provenanceLabelsCy`/`provenanceLabelsEn` by locale

### 5. Upper Tribunal
- [x] `upper-tribunal-common/src/pdf-generator.ts`: remove the `provenanceLabels` parameter and use the helper (check the dependency first, see plan.md). Add a cy test.
- [x] The three UT lib PDF generators and their tests: stop passing and mocking `PROVENANCE_LABELS`
- [x] Remove the unused `provenanceLabels` blocks from the six UT locale files

### 6. Verification
- [x] `grep -rn "PROVENANCE_LABELS\[" "apps/web/src/pages/(list-types)" libs/list-types --include='*.ts'` finds no non-test matches (3 intentional matches remain: `resolveDataSource` in `list-type-handler.ts`, kept per plan, and the unreachable fallbacks in the already-correct rolls building and London admin court controllers, which the plan says not to touch)
- [x] Existing en and "no provenance → empty" tests still pass
- [x] `yarn lint:fix` and `yarn test` from the repo root (only failure is the unrelated `@hmcts/ui-baseline` app.test.ts asset test)
- [ ] Manual check (not done: needs a MANUAL_UPLOAD publication in the shared local DB; covered by unit tests): a Welsh MANUAL_UPLOAD crown daily list and magistrates standard list show "Lanlwytho â Llaw" with `?lng=cy` and in their PDFs
