## Implementation Tasks

- [x] Task 1: Change `PROVENANCE_LABELS[Provenance.CP_CATH]` in `libs/publication/src/provenance.ts` to "Libra".
- [x] Task 2: Add `CP_CATH` → "Libra" tests: `provenance.test.ts`, `queries.test.ts` (`getArtefactMetadata`), `list-type-handler.test.ts` (`resolveDataSource`), magistrates standard page (en and cy), crown daily page, magistrates standard PDF.
- [x] Task 3: Update the "CP-CaTH" test mocks (SJP press list, test data clean-up service) to "Libra".
- [x] Task 4: Leave SNL labels unchanged everywhere (PR review, 2026-12-15: changes are for Libra only).
- [x] Task 5: Raise the follow-up for Welsh labels on non-locale-aware pages and PDFs. Raised as #2084.
