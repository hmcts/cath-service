# Technical Plan: #1958 CP_CATH data source shows "CP-CaTH" instead of "Libra"

## 1. Technical Approach

### What the code actually does (verified)

There are two artefact-provenance label maps, and they differ on two keys:

| Key | `PROVENANCE_LABELS` (`libs/publication/src/provenance.ts`) | `provenanceLabels` en (`libs/list-types/common/src/locales/en.ts`) | `provenanceLabels` cy (`.../locales/cy.ts`) |
|---|---|---|---|
| MANUAL_UPLOAD | Manual Upload | Manual Upload | Lanlwytho â Llaw |
| SNL | **SNL** | **ListAssist** | ListAssist |
| COMMON_PLATFORM | Common Platform | Common Platform | Common Platform |
| CP_CATH | **CP-CaTH** | **Libra** | Libra |
| PDDA | PDDA | PDDA | PDDA |

The string `"CP-CaTH"` appears in one source file, `libs/publication/src/provenance.ts`. It also appears in one test mock, `apps/web/src/pages/(list-types)/sjp-press-list/index.test.ts`. No `.njk` template or E2E test contains it.

`PROVENANCE_LABELS` is imported from `@hmcts/publication` in 75 places: 11 page controllers, `list-type-handler.ts`, 33 PDF generators and the test mocks. Every one of those resolves `CP_CATH` to "CP-CaTH".

The code differs from the ticket in three places:

1. **The UT locale `provenanceLabels` blocks are dead code.** UTAAC, Lands Chamber, and Tax and Chancery each define an inline `provenanceLabels` in en/cy, with `XHIBIT`, `SNL: "SNL"`, a Welsh `"Llwytho â Llaw"` and `"Platfform Cyffredin"`, and no `CP_CATH`. Nothing reads them. The UT page controllers use `PROVENANCE_LABELS[...]` directly, and the UT PDF generators pass `PROVENANCE_LABELS` into `createUtDailyHearingListPdfGenerator`. Only the page test mocks reference these blocks. Adding `CP_CATH` to them, as the ticket suggests, would change nothing.
2. **System admin pages show the label too.** `getArtefactMetadata` in `libs/publication/src/repository/queries.ts` maps `provenance` through `PROVENANCE_LABELS`. The blob explorer pages (`blob-explorer-json-file`, `blob-explorer-flat-file`, `blob-explorer-confirm-resubmission`) therefore show "CP-CaTH" to admins.
3. **`createCauseListRender` in `list-type-handler.ts` (line 233) also reads `PROVENANCE_LABELS` directly.** It is used by civil, civil-and-family, family, COP, ET daily and magistrates public lists, so those pages show "CP-CaTH" too.

`apps/web/src/pages/(system-admin)/find-users/index.ts` has its own `provenanceLabels` for *user* provenance (CFT_IDAM, SSO, PI_AAD, CRIME_IDAM). That is a different domain and is out of scope.

### Strategy: one source of truth, owned by `@hmcts/list-types-common`

The shared en/cy maps in `libs/list-types/common/src/locales/` become the only definition. `PROVENANCE_LABELS` in `@hmcts/publication` stops being its own literal and becomes an alias of the shared English map. It keeps its exported name, so none of the 75 importers change.

This is a data fix in one place. Every page, PDF and admin screen that uses either map then agrees by construction.

### Architecture decisions

- **Ownership: `list-types-common`, not `publication`.** The labels are display copy, and Welsh needs a distinct map (MANUAL_UPLOAD differs), so they belong with the locale files. Dependency direction also settles it:
  - `@hmcts/publication` already declares `@hmcts/list-types-common` as a dependency. It imports `@hmcts/list-types-common/list-type-data` and the root index.
  - Making `list-types-common` own nothing and import the labels from `publication` would add a `list-types-common → publication` package dependency, which is a circular dependency. Rejected.
- **Import the labels through a lightweight subpath export, not the root index.** The `list-types-common` root index re-exports `sjp/sjp-service.ts`, which imports `@hmcts/publication` at runtime. If `publication/src/provenance.ts` imported the root index, a load-time ESM cycle could leave `PROVENANCE_LABELS` in the temporal dead zone (TDZ) while `queries.ts` evaluates. There is a precedent: `publication` already uses the subpath `@hmcts/list-types-common/list-type-data` for the same reason. The plan adds `@hmcts/list-types-common/provenance-labels`, backed by a new file with no imports beyond the two locale files.
- **Keep the `PROVENANCE_LABELS` name.** Renaming 75 imports adds churn and review risk for no behavioural gain. The alias is the single source; it is not a copy.
- **Delete the dead UT locale `provenanceLabels` blocks.** A third map that nothing reads is exactly how this drift happened. Removing them is the DRY answer; patching them is not.
- **No change to `resolveDataSource` behaviour.** With both maps identical, its locale-first, then `PROVENANCE_LABELS`, then raw-code fallback is correct. The magistrates pages call it without `t`, so they fall through to `PROVENANCE_LABELS`, which will now say "Libra".

### Key considerations

- **Welsh for CP_CATH:** "Libra" is the same in en and cy. Pages that only use `PROVENANCE_LABELS` show the English map in Welsh too, which satisfies the AC for `CP_CATH`. Those pages also show "Manual Upload" instead of "Lanlwytho â Llaw" in Welsh. That bug already exists, is not in this ticket, and is raised as a clarification. It is not fixed speculatively (YAGNI).
- **SNL side effect (blocking):** with a single source, SNL can only have one label. If the shared value stays "ListAssist", every `PROVENANCE_LABELS` consumer changes from "SNL" to "ListAssist": crown, magistrates, ET, SJP, UT, cause-list pages, about 30 PDFs and the blob explorer. If the answer is "SNL", the shared en/cy locale changes instead, and the tribunal pages that show "ListAssist" today change. This has to be answered before merge. See Clarifications.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No API, database, migration or template changes.

### Files to change

**Single source of truth**

| File | Change |
|---|---|
| `libs/list-types/common/src/provenance-labels.ts` (new) | `export { provenanceLabels as provenanceLabelsEn } from "./locales/en.js";` and the same for `Cy` from `./locales/cy.js`. No other imports. |
| `libs/list-types/common/package.json` | Add the subpath export `"./provenance-labels": { "production": "./dist/provenance-labels.js", "default": "./src/provenance-labels.ts" }`, following the existing `./list-type-data` entry. |
| `libs/list-types/common/src/index.ts` | Replace the two `locales/*.js` re-exports with `export { provenanceLabelsCy, provenanceLabelsEn } from "./provenance-labels.js";`. The public API is unchanged. |
| `libs/publication/src/provenance.ts` | Replace the literal map with `export const PROVENANCE_LABELS: Record<string, string> = provenanceLabelsEn;`, imported from `@hmcts/list-types-common/provenance-labels`. Keep the `Provenance` enum. |
| `libs/list-types/common/src/locales/en.ts`, `cy.ts` | **Only if** the SNL clarification comes back as "SNL": change `SNL: "ListAssist"` to `SNL: "SNL"`. |

**Dead code removal (UT locales)**

| File | Change |
|---|---|
| `libs/list-types/upper-tribunal-administrative-appeals-chamber-daily-hearing-list/src/locales/en.ts`, `cy.ts` | Remove the unused `provenanceLabels` block. |
| `libs/list-types/upper-tribunal-lands-chamber-daily-hearing-list/src/locales/en.ts`, `cy.ts` | Remove the unused `provenanceLabels` block. |
| `libs/list-types/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list/src/locales/en.ts`, `cy.ts` | Remove the unused `provenanceLabels` block. |

Before deleting, confirm nothing reads them: `grep -rn "provenanceLabels" libs/list-types/upper-tribunal-* "apps/web/src/pages/(list-types)/upper-tribunal-"*`. At planning time the only hits were the locale definitions and test mocks.

**Fixed with no code change (they consume `PROVENANCE_LABELS`)**

- Page controllers in `apps/web/src/pages/(list-types)/`:
  - crown: `crown-daily-cause-list`, `crown-firm-list`, `crown-advance-list`
  - `et-fortnightly-list`, `sjp-press-list`
  - UT: `upper-tribunal-administrative-appeals-chamber-daily-hearing-list`, `upper-tribunal-lands-chamber-daily-hearing-list`, `upper-tribunal-tax-and-chancery-chamber-daily-hearing-list`
  - Redundant fallback after `resolveDataSource`: `business-and-property-division-rolls-building-daily-cause-list`, `london-administrative-court-daily-cause-list`
- `apps/web/src/pages/(list-types)/list-type-handler.ts`:
  - `resolveDataSource`, which covers the magistrates adult court, public adult court and standard lists
  - `createCauseListRender`, which covers civil, civil-and-family, family, COP, ET daily and magistrates public lists
  - `createMultiListGuardAndRender`
- PDF generators: the 33 `libs/list-types/*/src/pdf/pdf-generator*.ts` files that import `PROVENANCE_LABELS`, including the 3 UT generators via `upper-tribunal-common`.
- Admin: `getArtefactMetadata` in `libs/publication/src/repository/queries.ts`, which feeds the blob explorer pages.

**Tests to change**

| File | Change |
|---|---|
| `libs/publication/src/provenance.test.ts` | Assert `PROVENANCE_LABELS[Provenance.CP_CATH] === "Libra"`. Assert `PROVENANCE_LABELS` equals `provenanceLabelsEn` (real import, no mock). Assert every `Provenance` enum value has a label in both `provenanceLabelsEn` and `provenanceLabelsCy`. Assert no value equals "CP-CaTH". |
| `libs/list-types/common/src/provenance-labels.test.ts` (new) | en/cy key parity (`Object.keys(en).sort()` equals `Object.keys(cy).sort()`), and `CP_CATH` is "Libra" in both. |
| `apps/web/src/pages/(list-types)/sjp-press-list/index.test.ts` | Change the mock `CP_CATH: "CP-CaTH"` to `"Libra"`. Also change `SNL` if that clarification changes it. |
| `apps/web/src/pages/(list-types)/magistrates-standard-list/index.test.ts` | Uses the real `PROVENANCE_LABELS` via `importOriginal`. Add a `CP_CATH` → `dataSource: "Libra"` case for en and cy. |
| `apps/web/src/pages/(list-types)/crown-daily-cause-list/index.test.ts` | Uses the real map via `importOriginal`. Add a `CP_CATH` → "Libra" case. |
| `apps/web/src/pages/(list-types)/list-type-handler.test.ts` | Add `resolveDataSource` tests: locale label wins; no locale falls back to `PROVENANCE_LABELS`; unknown code returns the raw code. Extend the mock with `CP_CATH: "Libra"`. |
| `libs/list-types/magistrates-standard-list/src/pdf/pdf-generator.test.ts` | Switch the `@hmcts/publication` mock to `importOriginal` (spread actual) and add a `CP_CATH` case that asserts the rendered `dataSource` is "Libra". This is the representative real-mapping PDF test. |
| `apps/web/src/pages/(list-types)/upper-tribunal-{administrative-appeals,lands,tax-and-chancery}-chamber-daily-hearing-list/index.test.ts` | Remove the `provenanceLabels` key from the locale mocks to match the deleted locale blocks. |
| `libs/publication/src/repository/queries.test.ts` | If there is a `getArtefactMetadata` test, add or adjust a `CP_CATH` → "Libra" assertion. Otherwise add one. |

The other PDF generator tests mock `PROVENANCE_LABELS` with static `{ MANUAL_UPLOAD, SNL }` maps and never assert `CP_CATH`. They stay valid and are not touched (YAGNI). The real mapping is proven once in `publication`.

## 3. Error Handling & Edge Cases

- **Unknown provenance** (not in the map, e.g. a future source or `CRIME_IDAM` on a test artefact): every call site already falls back to the raw code (`?? provenance` / `|| options.provenance`). Unchanged. Covered by the `resolveDataSource` test, and already by `magistrates-public-adult-court-list/index.test.ts` ("raw provenance when no label exists").
- **Missing or empty provenance on a PDF:** generators already return `""` when `options.provenance` is falsy. Unchanged.
- **Locale without `provenanceLabels`** (magistrates call `resolveDataSource` with no `t`; crown, ET, SJP and UT ignore locale): these fall through to `PROVENANCE_LABELS`, which is now the shared English map, so the result is "Libra".
- **Welsh:** `CP_CATH` is "Libra" in both maps. Locale-aware pages pick it from `provenanceLabelsCy`. Non-locale-aware pages pick the English map, which is also "Libra". The Welsh MANUAL_UPLOAD mismatch on non-locale-aware pages is a known, out-of-scope issue (Clarification 3).
- **ESM import cycle:** the subpath file `provenance-labels.ts` must import only the two locale files. Do not import the `list-types-common` root index from `publication/src/provenance.ts`. Check this by running the `publication` and `apps/web` unit tests and `yarn dev` startup. A TDZ error at load is the failure signal.
- **Production build:** the new subpath needs a `production` → `dist/provenance-labels.js` entry. Confirm `yarn build` emits it (it lives under `src/`, so `tsc` includes it).
- **Type width:** the shared locale is an object literal. Assigning it to `Record<string, string>` keeps the existing string-index call sites compiling.

## 4. Acceptance Criteria Mapping

| AC | How it is met | How it is verified |
|---|---|---|
| No user-facing page or PDF shows "CP-CaTH" | The only literal is removed from `provenance.ts`. `PROVENANCE_LABELS` is the shared map. | `grep -rn "CP-CaTH" apps libs e2e-tests --include='*.ts' --include='*.njk'` (excluding `node_modules`/`dist`) returns nothing. The `provenance.test.ts` assertion that no label is "CP-CaTH" holds. |
| A `CP_CATH` publication shows "Libra" for every list type, in English and Welsh | Both maps resolve `CP_CATH` to "Libra" by construction. Every page, PDF and admin path reads one of them. | Unit tests: the `provenance.test.ts` equality and value checks, the magistrates standard and crown daily page tests (en and cy), the magistrates standard PDF test, the `resolveDataSource` tests. Manual check: ingest with `x-provenance: CP_CATH` for a magistrates and a crown list, then view in en and `?lng=cy`, and download the PDF. |
| Unit tests cover the `CP_CATH` → "Libra" mapping | New and updated tests listed in section 2. | `yarn test` passes. |

## 5. Test Scenarios

One scenario per user journey. Each maps to a task in `tasks.md`.

1. **Public user views a CP_CATH magistrates list in English and Welsh** (unit, `magistrates-standard-list/index.test.ts`, real `PROVENANCE_LABELS`). The rendered `dataSource` is "Libra" for `locale: "en"` and for `locale: "cy"`. The error path, an unlabelled provenance, still renders the raw code. The existing test already covers that, so keep it passing. Task 6.
2. **Public user views a CP_CATH crown list** (unit, `crown-daily-cause-list/index.test.ts`, real map). The rendered `dataSource` is "Libra". Task 7.
3. **Any list page resolves a data source through the shared handler** (unit, `list-type-handler.test.ts`, `resolveDataSource`). The locale label wins. With no locale, the fallback is `PROVENANCE_LABELS`. An unknown code returns the raw code. Task 8.
4. **User downloads a CP_CATH PDF** (unit, `magistrates-standard-list/src/pdf/pdf-generator.test.ts`, real map). The rendered `dataSource` is "Libra". Missing provenance gives an empty label, which already exists; keep it passing. Task 9.
5. **Admin inspects a CP_CATH artefact in the blob explorer** (unit, `queries.test.ts` `getArtefactMetadata`). `provenance` is "Libra". Task 10.
6. **Labels stay in sync as a single source** (unit, `provenance.test.ts` and `provenance-labels.test.ts`). `PROVENANCE_LABELS` equals `provenanceLabelsEn`. Every `Provenance` value is labelled in en and cy. en/cy key parity holds. No "CP-CaTH". Tasks 4–5.
7. **Regression sweep** (whole suite plus grep). `yarn test`, `yarn lint`, `yarn build` and the "CP-CaTH" grep all pass. Tasks 13–14.

No new E2E test. This is a data-mapping fix with no new page or journey, and no existing E2E asserts a data source label. If the team wants E2E evidence, add a step to an existing magistrates list journey rather than a new test (Clarification 4).

## 6. Open Questions

### CLARIFICATIONS NEEDED

1. **SNL: "SNL" or "ListAssist"? RESOLVED 2026-12-14: "SNL".** The shared en/cy maps now label SNL as "SNL", so the tribunal, RCJ and IAC pages change from "ListAssist" to "SNL". A single source forces one answer. Today the tribunal, RCJ and IAC pages show "ListAssist", and the crown, magistrates, ET, SJP, UT and cause-list pages, about 30 PDFs and the blob explorer show "SNL".
   - Default in this plan: keep "ListAssist", the shared locale value, which appears to match legacy CaTH. That changes the second group to "ListAssist".
   - If the answer is "SNL", change `SNL` in `list-types-common` en/cy instead.
   - Leaving the two divergent maps in place to defer the question defeats the point of the fix.
2. **Delete the UT locale `provenanceLabels` blocks?** They are unused, and they contain a Welsh "Llwytho â Llaw" / "Platfform Cyffredin" that disagrees with the shared Welsh "Lanlwytho â Llaw" / "Common Platform", plus an `XHIBIT` key that is not in the `Provenance` enum. The plan deletes them. Confirm that no one intends to wire them up, and which Welsh wording is correct.
3. **Welsh labels on non-locale-aware pages.** Crown, magistrates, ET, SJP, UT, the `createCauseListRender` pages and most PDF generators always use the English map, so MANUAL_UPLOAD shows "Manual Upload" in Welsh. The fix is mechanical: pass the locale into `resolveDataSource` and the PDF lookups, using `provenanceLabelsCy` when `locale === "cy"`. It is not part of this ticket's AC. Confirm it should be a follow-up issue rather than added here.
4. **E2E evidence.** Is unit-test coverage plus a manual check enough for sign-off, or should an existing magistrates list E2E journey assert "Data source: Libra"? The E2E publication fixtures would need `x-provenance: CP_CATH`.
5. **Admin screens.** The blob explorer shows the provenance *label*. Confirm admins should also see "Libra" there and not the raw `CP_CATH` code. This plan assumes "Libra", because it shares the same map.
