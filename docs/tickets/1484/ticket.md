# #1484: System Admin: Migration > Publications screen to move publications from OG CaTH to AI CaTH

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-11-16T12:17:35Z
**Updated:** 2026-11-30T16:29:30Z

## Description

Add a **Publications** tile under the System Admin **Migration** tile (see #1483). The screen lets a System Admin move publications from OG CaTH (PIP) to AI CaTH:
- artefact records from the database
- artefact and publication files from blob storage, including flat file publications

Depends on the SDS to CFT connectivity spike (#1482). Related: #657, #977, #1485 (Sync Status).

## How it works
- **Migrate all publications:** moves every artefact and its files.
- **Migrate by date range:** moves only publications whose content or display dates fall between two chosen dates.
- **Migrate by source system:** a multi-select for SNL, COMMON_PLATFORM, CP_CATH, PDDA, MANUAL_UPLOAD and others. It can be combined with the date range.
- **Migrate an individual publication:** search OG CaTH by artefact ID, preview its details and files, and migrate just that one record with its blob files. This is useful for fixing failures or mismatches from #1485.
- **Dry run:** runs the migration with the selected options (all, date range, source system, individual publication) and validates and maps every record, but writes nothing. The result shows how many records would be migrated, skipped or fail, with the validation errors listed and downloadable as a CSV. Dry runs appear in the run history with a grey **Dry run** tag.
- **Check for new data:** shows how many publications or files are not yet in AI CaTH since the last run, without migrating anything.
- **Confirmation:** a confirmation page shows the number of artefacts and files, and their total size, before the migration starts.
- **Running in the background:**
  - The migration runs as a background job, so the page doesn't time out.
  - Records that already exist are skipped or updated, so a run can be repeated safely.
  - Each record is written to the database only after its file has been copied and checked against the size or hash of the original, so there are no orphan records.
  - Mapping covers list type, location, sensitivity, language and display dates. Locations that can't be mapped are reported as failures.
  - Expired publications are excluded unless the admin chooses to include them.
- **Audit:** every run is written to the audit log, recording who ran it, the options chosen and the counts.

## Page layout (GOV.UK Design System)
- **Summary panel:**
  - artefacts, publication files and flat files in OG CaTH compared with AI CaTH
  - a breakdown by source system
  - a "new data available" count
  - when the last run happened
- **Options form:**
  - radios for "All publications", "Publications between dates" or "Individual publication" (an artefact ID search, then a preview of its details and files)
  - checkboxes for source systems
  - a checkbox to include expired publications
  - a **Dry run** button, a **Start migration** button and a **Check for new data** button
- **Run history table:**
  - when each run started and who ran it
  - the filters used
  - a status tag (green Completed, blue In progress, red Failed, orange Completed with errors)
  - the counts for artefacts and files migrated, skipped and failed
- **Failure details:** a list of failed records with the reason (for example missing blob, unmapped location, invalid payload), and a **Download CSV** link.

## Acceptance criteria
- Only System Admins can see and use the Migration > Publications tile.
- A dry run validates the selected records and reports what would be migrated or would fail, without writing any data.
- Migrating all, by date range, by source system, by date range and source system together, and an individual publication all work.
- Database records and blob files, including flat files, are migrated together, and every file is checked against the original.
- Running the same migration again creates no duplicates.
- Run history and failures are shown, and the audit log is updated.
- The page meets the WCAG 2.2 AA accessibility standard, and validation errors use the GOV.UK error summary.



## Comments

No comments on this issue.
