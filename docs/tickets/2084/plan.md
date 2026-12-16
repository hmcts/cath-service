# Technical Plan: #2084 Data source label shows English "Manual Upload" on Welsh list pages and PDFs

## 1. Technical Approach

### Scope

Only one thing changes: a `MANUAL_UPLOAD` publication viewed in Welsh, as a page or a PDF, shows "Lanlwytho â Llaw". No other label changes, in either language.

Out of scope:
- Merging the two provenance label maps. `PROVENANCE_LABELS` in `@hmcts/publication` shows `SNL` as "SNL", while the `list-types-common` maps show it as "ListAssist". That difference already exists and is left as it is.
- Removing `resolveDataSource`, moving PDF generators off `@hmcts/publication`, and changing the admin label map.

### What the code does today

The ticket says `PROVENANCE_LABELS` is an alias of `provenanceLabelsEn`. It isn't, on `master` or on #2085. There are two separate maps:

| Key | `PROVENANCE_LABELS` (`libs/publication/src/provenance.ts`) | `provenanceLabelsEn` / `provenanceLabelsCy` (`libs/list-types/common/src/locales/{en,cy}.ts`) |
|---|---|---|
| MANUAL_UPLOAD | Manual Upload | Manual Upload / **Lanlwytho â Llaw** |
| SNL | SNL | ListAssist / ListAssist |
| COMMON_PLATFORM | Common Platform | Common Platform / Common Platform |
| CP_CATH | CP-CaTH ("Libra" after #2085) | Libra / Libra |
| PDDA | PDDA | PDDA / PDDA |

The broken pages and PDFs read `PROVENANCE_LABELS`, which is English only. The pages and PDFs that already pick a label by locale use the `list-types-common` maps through `t.provenanceLabels`. Those keep working and aren't touched.

### Strategy: Welsh lookup next to `PROVENANCE_LABELS`

Add one function in `libs/publication/src/provenance.ts`:

```ts
export function getProvenanceLabel(provenance: string | null | undefined, locale: string): string
```

- The Welsh labels are `{ ...PROVENANCE_LABELS, MANUAL_UPLOAD: provenanceLabelsCy.MANUAL_UPLOAD }`. Every label other than Manual Upload stays exactly as it is today. The Welsh string comes from `list-types-common`, which `@hmcts/publication` already depends on, so it isn't copied.
- It uses the Welsh labels when `locale === "cy"` and `PROVENANCE_LABELS` for any other locale.
- It returns `""` for an empty provenance, and the raw code for an unknown provenance, as the current lookups do.
- It is exported from `libs/publication/src/index.ts` next to `PROVENANCE_LABELS`.

The broken call sites already import `PROVENANCE_LABELS` from `@hmcts/publication`. Each one swaps `PROVENANCE_LABELS[p] || p` for `getProvenanceLabel(p, locale)` from the same import, so no new dependencies are added.

`resolveDataSource` stays as it is. The callers that pass a `t` with `provenanceLabels` already work. The three magistrates pages, which pass no `t`, call `getProvenanceLabel` directly instead.

`PROVENANCE_LABELS` stays, unchanged, for the English-only admin pages (blob explorer and test-data cleanup).

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No API, database, migration, template or schema changes. Templates already render `dataSource`.

### Helper

| File | Change |
|---|---|
| `libs/publication/src/provenance.ts` | Add `getProvenanceLabel(provenance, locale)` |
| `libs/publication/src/provenance.test.ts` (new or existing) | Unit tests (S1) |
| `libs/publication/src/index.ts` | Export `getProvenanceLabel` |

### Shared page handler

| File | Change |
|---|---|
| `apps/web/src/pages/(list-types)/list-type-handler.ts` | `createCauseListRender` (line ~233): `getProvenanceLabel(artefact.provenance, locale)` instead of `PROVENANCE_LABELS[…] \|\| …`. This fixes civil, civil and family, family, COP, ET daily and magistrates public. In `createMultiListGuardAndRender` (line ~281), change the `PROVENANCE_LABELS` fallback to `getProvenanceLabel(…, locale)`. `resolveDataSource` is unchanged. |
| `apps/web/src/pages/(list-types)/list-type-handler.test.ts` | Add cy and en `dataSource` tests for `createCauseListRender` |

### Page controllers to fix (`apps/web/src/pages/(list-types)/<page>/index.ts`)

| Page | Current lookup |
|---|---|
| `crown-daily-list`, `crown-firm-list`, `crown-advance-list` | `PROVENANCE_LABELS` |
| `et-fortnightly-list` | `PROVENANCE_LABELS` |
| `ut-lc-daily-hearing-list`, `ut-aac-daily-hearing-list`, `ut-t-and-cc-daily-hearing-list` | `PROVENANCE_LABELS` |
| `sjp-press-list` | `PROVENANCE_LABELS` (inline in `res.render`) |
| `magistrates-adult-court-list`, `magistrates-public-adult-court-list`, `magistrates-standard-list` | `resolveDataSource(p)` with no `t` |

All of these switch to `getProvenanceLabel(artefact.provenance, locale)`.

The pages already correct (AST, CIC, CST, FTT, PHT, SIAC, SEND, SSCS, WPAFCC, utiac-jr, interim applications, court of appeal, rolls building, London admin court) are not touched.

### PDF generators to fix (`libs/list-types/<name>/src/pdf/pdf-generator.ts`)

Swap `PROVENANCE_LABELS[options.provenance] || options.provenance` for `getProvenanceLabel(options.provenance, options.locale)`, keeping the existing `@hmcts/publication` import:

`business-and-property-division-rolls-building-daily-cause-list`, `civil-daily-cause-list`, `civil-and-family-daily-cause-list`, `cop-daily-cause-list`, `court-of-appeal-civil-daily-cause-list`, `crown-daily-list`, `crown-firm-list`, `crown-advanced-pdda-list`, `et-daily-list`, `et-fortnightly-list`, `family-daily-cause-list`, `ftt-lands-registration-tribunal-weekly-hearing-list`, `ftt-rpt-weekly-hearing-list`, `ftt-tax-chamber-weekly-hearing-list`, `iac-daily-list`, `interim-applications-daily-cause-list`, `london-administrative-court-daily-cause-list`, `magistrates-adult-court-list` (dynamic `await import`), `magistrates-public-adult-court-list`, `magistrates-public-list`, `magistrates-standard-list`, `rcj-standard-daily-cause-list`, `send-daily-hearing-list`, `sscs-daily-hearing-list`.

Three PDF generators use `provenanceLabelsEn as PROVENANCE_LABELS` from `list-types-common`: `utiac-jr-daily-hearing-list` (`pdf-generator.ts` and `pdf-generator-london.ts`), `utiac-statutory-appeal-daily-hearing-list` and `wpafcc-weekly-hearing-list`. Switching them to the publication helper would change their SNL label from "ListAssist" to "SNL". Instead they pick `provenanceLabelsCy` or `provenanceLabelsEn` by `options.locale`, which keeps their current labels.

PDF generators that already pick the label by locale are not touched: SIAC, AST, care standards, PHT, GRC, CIC and administrative court.

### Upper Tribunal

| File | Change |
|---|---|
| `libs/list-types/upper-tribunal-common/src/pdf-generator.ts` | Remove the `provenanceLabels` parameter from `createUtDailyHearingListPdfGenerator` and call `getProvenanceLabel(options.provenance, options.locale)` |
| `libs/list-types/upper-tribunal-{lands,administrative-appeals,tax-and-chancery}-chamber-daily-hearing-list/src/pdf/pdf-generator.ts` | Stop passing `PROVENANCE_LABELS` |
| `libs/list-types/upper-tribunal-*/src/locales/{en,cy}.ts` (6 files) | Remove the unused local `provenanceLabels` blocks ("Llwytho â Llaw", "Platfform Cyffredin"). Agreed: the shared "Lanlwytho â Llaw" is the Welsh label, and Common Platform stays in English. |

Check that `upper-tribunal-common` already has `@hmcts/publication` available. If it doesn't, pass `getProvenanceLabel` in from the three UT libs instead of `PROVENANCE_LABELS`, so no dependency is added.

### Not changed

- The values in `PROVENANCE_LABELS` (it is still used by admin, and as the English source)
- `resolveDataSource` and its callers that already work
- `libs/publication/src/processing/service.ts`. It already passes `locale` (`"cy"` for Welsh uploads) and `provenance` to every PDF generator.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| `provenance` is null, undefined or `""` | `""` |
| Unknown provenance code | The raw code, in both locales |
| Locale missing, or not `en`/`cy` | English |
| Prototype keys (`"toString"`) | Guarded with `Object.hasOwn`, so the raw code is returned |
| Admin pages with `?lng=cy` | Locale is forced to `en`, and admin still reads `PROVENANCE_LABELS`. No change. |
| SNL, Common Platform, CP_CATH, PDDA in Welsh | The same label as English, as today |

The helper cannot throw, so there are no new error paths.

## 4. Acceptance Criteria Mapping

| AC | How it is met | How it is verified |
|---|---|---|
| A `MANUAL_UPLOAD` publication viewed with `?lng=cy` shows "Lanlwytho â Llaw" on every list type that has a Welsh view | The broken controllers and `createCauseListRender` use `getProvenanceLabel(…, locale)`. The other pages already work. | S1, S2 and S3. Grep check: no list page reads `PROVENANCE_LABELS[` directly. |
| Welsh PDFs show the Welsh data source label | The broken PDF generators and the UT factory use `getProvenanceLabel(…, options.locale)` or the locale-picked common map | S4 |
| Unit tests cover the `cy` label for the affected pages and PDF generators | S1 to S4 | `yarn test` |

## 5. Test Scenarios

All unit tests follow Arrange-Act-Assert. They assert the real "Lanlwytho â Llaw" string. Mocks of `@hmcts/publication` keep the real `getProvenanceLabel` by using `importOriginal`, or include it.

### S1: helper (`libs/publication/src/provenance.test.ts`)
- `MANUAL_UPLOAD` returns "Lanlwytho â Llaw" for `cy` and "Manual Upload" for `en`
- `SNL` returns "SNL" in both locales (no label change)
- A missing or unknown locale is treated as English
- An unknown provenance returns the raw code
- null, undefined and `""` return `""`
- `"toString"` returns `"toString"`

### S2: shared render (`list-type-handler.test.ts`)
- `createCauseListRender` renders `dataSource: "Lanlwytho â Llaw"` for `cy` and "Manual Upload" for `en`

### S3: page controllers
Add one cy test to each fixed page's `index.test.ts`: `res.locals.locale = "cy"`, `provenance: "MANUAL_UPLOAD"`, `listTypeId: 999`. `res.render` is called with `dataSource: "Lanlwytho â Llaw"`.

### S4: PDF generators
Add one cy test to each fixed PDF generator's `pdf-generator.test.ts`: `locale: "cy"` and `provenance: "MANUAL_UPLOAD"`. `env.render` is called with `dataSource: "Lanlwytho â Llaw"`. The UT factory gets one test in `upper-tribunal-common`. The existing en tests and "no provenance → empty" tests must still pass.

### E2E
No E2E change. The bug is a label lookup spread across about 40 call sites. One E2E test would cover one of them, and no existing journey checks the data source label.

## CLARIFICATIONS NEEDED

1. **Order with #2085.** #2085 (#1958) is open and changes the same tests (`list-type-handler.test.ts`, magistrates-standard, crown-daily, the magistrates-standard PDF test). This plan assumes #2084 branches from `master` after #2085 merges.
