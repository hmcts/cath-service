# #1958: Data source label for CP_CATH publications shows "CP-CaTH" instead of "Libra" on some list types

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** bug
**Created:** 2026-12-09T11:01:59Z
**Updated:** 2026-12-14T13:35:22Z

## Description

## Problem

A publication with provenance `CP_CATH` shows a different "data source" label depending on the list type. Some pages show **Libra**, others show **CP-CaTH**. **CP-CaTH** should never be shown; the label must always be **Libra**.

The cause is two label maps that disagree:

| Source | `CP_CATH` label |
|---|---|
| `PROVENANCE_LABELS` in `libs/publication/src/provenance.ts` | CP-CaTH ❌ |
| `provenanceLabels` in `libs/list-types/common/src/locales/en.ts` and `cy.ts` | Libra ✅ |

`resolveDataSource` in `apps/web/src/pages/(list-types)/list-type-handler.ts` checks the locale's `provenanceLabels` first and falls back to `PROVENANCE_LABELS`. So the result depends on whether a list type's locale includes the shared labels.

### Pages showing "Libra" (correct)
They import the shared `provenanceLabels`: IAC daily list, RCJ standard daily cause list, Business and Property Division (Rolls Building), SIAC/POAC/PAAC weekly hearing list, UTIAC JR daily hearing list, Interim applications daily cause list.

### Pages showing "CP-CaTH" (wrong)
- Pages that read `PROVENANCE_LABELS` directly: crown daily cause list, crown firm list, crown advance list, ET fortnightly list, the Upper Tribunal Lands and Tax and Chancery chamber lists, SJP press list
- The magistrates lists (adult court, public adult court, standard), which call `resolveDataSource(artefact.provenance)` without the locale
- Upper Tribunal Administrative Appeals Chamber, whose own `provenanceLabels` has no `CP_CATH` entry
- Any other list type whose locale doesn't include the shared labels, and the PDF generators that use `PROVENANCE_LABELS`

The magistrates lists matter most here. Libra is the magistrates' system, so they are the lists most likely to be published with `CP_CATH`.

## Steps to reproduce

1. Ingest a publication for a magistrates or crown list type with header `x-provenance: CP_CATH`
2. View the list
3. "Data source" shows "CP-CaTH"

## Expected

Every list page and PDF, in English and Welsh, shows **Libra** for `CP_CATH`.

## Suggested fix

- Change `PROVENANCE_LABELS[Provenance.CP_CATH]` in `libs/publication/src/provenance.ts` to `"Libra"`. Better still, have one source of truth for provenance labels so the two maps can't drift apart.
- Add `CP_CATH: "Libra"` to the UTAAC locale `provenanceLabels` (en and cy), or switch it to the shared labels.
- Update the unit tests and PDF generator test mocks that assert "CP-CaTH".
- Grep for any remaining `CP-CaTH` display strings. None should be left in user-facing output.

## Acceptance criteria

- [ ] No user-facing page or PDF shows "CP-CaTH"
- [ ] A `CP_CATH` publication shows "Libra" as the data source for every list type, in English and Welsh
- [ ] Unit tests cover the `CP_CATH` → "Libra" mapping

## Out of scope / to confirm

`SNL` has the same problem: `PROVENANCE_LABELS` gives "SNL" and the shared locale gives "ListAssist". Confirm the intended label and fix it here or in a follow-up.


## Comments

No comments on this issue.
