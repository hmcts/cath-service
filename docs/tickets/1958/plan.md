# Technical Plan: #1958 CP_CATH data source shows "CP-CaTH" instead of "Libra"

## 1. Technical Approach

There are two artefact-provenance label maps:

| Key | `PROVENANCE_LABELS` (`libs/publication/src/provenance.ts`) | `provenanceLabels` en/cy (`libs/list-types/common/src/locales/`) |
|---|---|---|
| MANUAL_UPLOAD | Manual Upload | Manual Upload / Lanlwytho â Llaw |
| SNL | SNL | ListAssist |
| COMMON_PLATFORM | Common Platform | Common Platform |
| CP_CATH | **CP-CaTH** | Libra |
| PDDA | PDDA | PDDA |

`resolveDataSource` in `apps/web/src/pages/(list-types)/list-type-handler.ts` checks the locale's `provenanceLabels` first and falls back to `PROVENANCE_LABELS`. Page controllers, PDF generators and `getArtefactMetadata` (blob explorer) read `PROVENANCE_LABELS` directly. So every path that ends in `PROVENANCE_LABELS` shows "CP-CaTH".

### Fix: change the one wrong label

Change `PROVENANCE_LABELS[Provenance.CP_CATH]` from `"CP-CaTH"` to `"Libra"`. Both maps then give "Libra" for `CP_CATH`.

**Scope is Libra only (PR review, 2026-12-15).** The maps are deliberately not merged into one source of truth. Merging would force a single SNL label, which would change SNL from "ListAssist" to "SNL" (or the reverse) on pages that are outside this ticket. SNL keeps its current label on every page.

- The Upper Tribunal locales keep their own `provenanceLabels` blocks. None of them has a `CP_CATH` entry, so `CP_CATH` falls back to `PROVENANCE_LABELS` and shows "Libra".
- Welsh: "Libra" is the same in en and cy, so non-locale-aware pages are correct for `CP_CATH` too.

## 2. Implementation Details

No API, database, migration or template changes.

| File | Change |
|---|---|
| `libs/publication/src/provenance.ts` | `CP_CATH: "CP-CaTH"` → `"Libra"` |
| `libs/publication/src/provenance.test.ts` | Assert `CP_CATH` is "Libra" |
| `libs/publication/src/repository/queries.test.ts` | `getArtefactMetadata` returns "Libra" for `CP_CATH` |
| `apps/web/src/pages/(list-types)/list-type-handler.test.ts` | `resolveDataSource` tests: locale label wins, fallback to `PROVENANCE_LABELS`, raw code when unlabelled |
| `apps/web/src/pages/(list-types)/magistrates-standard-list/index.test.ts` | `CP_CATH` → "Libra" in en and cy |
| `apps/web/src/pages/(list-types)/crown-daily-list/index.test.ts` | `CP_CATH` → "Libra" |
| `libs/list-types/magistrates-standard-list/src/pdf/pdf-generator.test.ts` | `CP_CATH` → "Libra" in the PDF |
| `libs/system-admin-pages/src/test-data-cleanup/service.test.ts`, `apps/web/src/pages/(list-types)/sjp-press-list/index.test.ts` | Mocks use "Libra" |

## 3. Edge Cases

- Unknown provenance still falls back to the raw code; missing provenance on a PDF still gives `""`.
- Welsh "Manual Upload" on non-locale-aware pages is a separate bug, tracked in #2084.

## 4. Acceptance Criteria Mapping

| AC | How it is met |
|---|---|
| No user-facing page or PDF shows "CP-CaTH" | The only publication-label literal is changed. The remaining "CP-CaTH" in `libs/system-admin-pages/src/court-maintenance/locales/en.ts` labels court reference data (from #1802), not a publication data source, and is a content-design placeholder there. |
| `CP_CATH` shows "Libra" for every list type, en and cy | Both maps give "Libra" |
| Unit tests cover `CP_CATH` → "Libra" | Tests listed in section 2 |
