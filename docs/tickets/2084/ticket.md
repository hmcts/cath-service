# #2084: Data source label shows English "Manual Upload" on Welsh list pages and PDFs

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** HarveyMoj
**Labels:** bug
**Created:** 2026-12-14T16:42:11Z
**Updated:** 2026-12-16T15:08:42Z

## Description

## Problem

With `?lng=cy`, a manually uploaded publication should show the data source as **Lanlwytho â Llaw**. On most list types it shows **Manual Upload** in English.

#1958 made the shared English and Welsh maps in `@hmcts/list-types-common` the only provenance labels. But many pages and PDF generators only ever read the English map (`PROVENANCE_LABELS`, which is now an alias of `provenanceLabelsEn`). They never use `provenanceLabelsCy`, whatever the locale.

Affected:
- **Pages that use `PROVENANCE_LABELS` directly:** crown daily, firm and advance lists, ET fortnightly list, the Upper Tribunal Lands and Tax and Chancery lists, and the SJP press list.
- **Magistrates lists (adult court, public adult court, standard):** they call `resolveDataSource(artefact.provenance)` without passing the locale.
- **Pages built with `createCauseListRender`** in `list-type-handler.ts`: civil, civil and family, family, COP, ET daily and magistrates public lists.
- **Most PDF generators:** they look up `PROVENANCE_LABELS[provenance]`. Some, such as the tribunal weekly lists, already pick the label by locale and work correctly.

Only `MANUAL_UPLOAD` is visibly wrong today. The other labels (SNL, Common Platform, Libra, PDDA) are the same in both languages.

## Steps to reproduce

1. Manually upload a publication for a crown or magistrates list type.
2. View the list with `?lng=cy`.
3. "Ffynhonnell Data" shows "Manual Upload".

## Expected

Every list page and PDF shows the data source label in the page's language.

## Suggested fix

- Pass the locale into `resolveDataSource`, and into the PDF generators' provenance lookups. Use `provenanceLabelsCy` when the locale is `cy`.
- Replace the direct `PROVENANCE_LABELS[...]` reads in page controllers with the locale-aware lookup.
- Keep `PROVENANCE_LABELS` only where English is correct (admin pages are English only).

## Acceptance criteria

- [ ] A `MANUAL_UPLOAD` publication viewed with `?lng=cy` shows "Lanlwytho â Llaw" on every list type that has a Welsh view
- [ ] Welsh PDFs show the Welsh data source label
- [ ] Unit tests cover the `cy` label for the affected pages and PDF generators

Follow-up to #1958.

## Comments

No comments on this issue.
