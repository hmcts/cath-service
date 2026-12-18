# #1803: Reference data CSV: show new and overwritten courts, and fix upload defects

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** status:new, type:story
**Created:** 2026-12-01T14:50:20Z
**Updated:** 2026-12-11T15:52:57Z

## Description

## Summary

The reference data CSV upload stays the way to add or update courts in bulk; sometimes 100 or more are added at once. Today, a row whose `LOCATION_ID` already exists silently overwrites that court, names included. This ticket makes every overwrite visible on the summary page before anything is written, and fixes three defects in the upload.

Spike: #1078. The full analysis is in `docs/tickets/1078/report.md` (PR #1530): §4.3 and §7.1 ticket 4.

## User story

**As a** System Admin
**I want to** see which rows in my reference data file add a new court and which overwrite an existing one
**So that** I do not overwrite a court by mistake when I choose location IDs by hand

## Summary page

```text
┌────────────────────────────────────────────────────────────────┐
│ Check your reference data                                      │
│                                                                │
│ 102 new courts                                                 │
│ 3 existing courts will be overwritten                          │
│                                                                │
│ ┌─────────────┬──────────────────────────┬────────────────────┐│
│ │ Location ID │ Name in file             │ What will happen   ││
│ ├─────────────┼──────────────────────────┼────────────────────┤│
│ │ 390         │ Newport Magistrates' ... │ NEW COURT          ││
│ │ 391         │ Swansea Civil Justice... │ NEW COURT          ││
│ │ 109         │ Royal Courts of Justice  │ OVERWRITES Royal   ││
│ │             │                          │ Courts of Justice  ││
│ │ 16          │ Asylum Support Tribunal  │ OVERWRITES Birming-││
│ │             │                          │ ham Civil and ...  ││
│ └─────────────┴──────────────────────────┴────────────────────┘│
│                                                                │
│ [ Confirm ]   Cancel                                           │
└────────────────────────────────────────────────────────────────┘
```

The last row shows the case this page exists to catch: the file reuses ID 16 for a different court, which today is overwritten silently.

## Technical scope

- **`reference-data-upload-summary`:**
  - For each row, show "New court" or "Overwrites <current name>", using the court's current name from the database.
  - Show the totals above the table ("N new courts", "N existing courts will be overwritten"). Use singular wording when the count is 1.
  - Look up all the file's IDs with one query: `findMany({ where: { locationId: { in: ids } }, select: { locationId: true, name: true } })`.
  - Use status tags so the outcome is shown in text, not only by colour.
- **`reference-data-upload`:** add guidance that tells admins to upload only the rows they are adding or changing. Re-uploading an old full download reverts other admins' changes.
- **`validateLocationData()`:** reject a `(PROVENANCE, PROVENANCE_LOCATION_ID)` pair that belongs to a different court in the database, with a row-numbered validation error. Today this is a 500 at `reference-data-upload-summary/index.ts:125`.
- **Defect fixes:**
  - Stop `reference-data-upload-summary/index.ts:71` logging the whole parsed file, which includes court email addresses and phone numbers.
  - Escape the user-supplied region and sub-jurisdiction names that `validation.ts:245` and `:276` put into the error `html`.

### Out of scope

- Making the CSV route bilingual from the summary page onwards. It stays English-only, as today.
- Changing how IDs are chosen. Admins still supply unique `LOCATION_ID`s that increase by 1.
- The add and update court forms, which are tracked separately.

## Acceptance criteria

- [ ] A file with two new IDs and one existing ID shows "2 new courts" and "1 existing court will be overwritten", and the existing court's row names its current name.
- [ ] A file that only adds courts shows no overwrite count, and a file that only overwrites shows no new count.
- [ ] Nothing is written to the database until the admin confirms on the summary page.
- [ ] The upload page tells admins to upload only the rows they are adding or changing.
- [ ] A provenance reference held by another court gives a row-numbered validation error, not a 500.
- [ ] A region or sub-jurisdiction name in the file that contains markup is shown as text in the error message, not rendered.
- [ ] The summary page's logs contain no court email addresses or phone numbers.
- [ ] The summary table has a caption and passes axe.

## Testing

- Unit tests for the new/overwrite classification, the totals, the database provenance check and the escaped error messages.
- Template test for the summary table: new and overwrite rows, totals, and both singular and plural wording.
- Extend the existing reference data upload E2E journey with a file that mixes new and existing IDs, and check the totals and the overwrite row before confirming.

**Size:** 1–1.5 days. **Depends on:** nothing.

Part of #1078.


## Comments

No comments on this issue.

