# #1492: System Admin: Migration > Reverse Users (including Subscriptions) screen to move user data from AI CaTH back to OG CaTH

**State:** OPEN
**Assignees:** josh-uk
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-11-16T13:00:06Z
**Updated:** 2026-12-01T14:16:19Z

## Description

Add a **Reverse Users** screen under the System Admin **Migration** tile (see #1483, #1484). The screen lets a System Admin feed users and their subscriptions from AI CaTH back into OG CaTH (PIP) if needed, for example as a rollback if AI CaTH has a problem during cut-over, or so users created in AI CaTH since the migration also exist in OG CaTH.

This is the reverse of #1483. Publications are covered separately in #1795.

Depends on the SDS to CFT connectivity spike (#1482). Unlike the forward migration, this needs **write** access to the PIP databases, so the spike must cover that too. Related: #1485 (Sync Status), #1497 (Court IDs), #1498 (Reports).

## How it works
- **Data type:** users, including their subscriptions.
- **Scope:** all records, or records created or changed between two chosen dates.
- **Dry run:** runs the migration with the selected options (all or date range) and validates and maps every record to the PIP formats, but writes nothing to OG CaTH. The result shows how many records would be migrated, skipped or fail, with the validation errors listed and downloadable as a CSV. Dry runs appear in the run history with a grey **Dry run** tag.
- **Confirmation:** this writes into a live system, so a warning page shows the counts and asks the admin to confirm before the run starts.
- **Running in the background:**
  - The migration runs as a background job, so the page doesn't time out.
  - Records that already exist are skipped or updated, so a run can be repeated safely.
  - Data is mapped back to the PIP formats.
  - Records that came from OG CaTH and have not changed are skipped.
- **Audit:** every run is written to the audit log, recording who ran it, the options chosen and the counts.

## Page layout (GOV.UK Design System)
- **Warning text** at the top explaining that this writes data into OG CaTH.
- **Summary panel:** users and subscriptions in AI CaTH that are missing from OG CaTH or differ from it, taken from the latest dry run of all records, with when the last reverse users run happened.
- **Options form:**
  - radios for all records or a date range
  - a **Dry run** button and a **Start reverse migration** button
- **Run history table:**
  - when each run started and who ran it
  - the options used
  - a status tag (green Completed, blue In progress, red Failed, orange Completed with errors)
  - the counts migrated, skipped and failed
- **Failure details:** a list of failed records with the reason, and a **Download CSV** link.

## Acceptance criteria
- Only System Admins can see and use the Migration > Reverse Users screen.
- A dry run validates the selected users and subscriptions and reports what would be migrated or would fail, without writing any data to OG CaTH.
- Users and their subscriptions can be migrated back to OG CaTH using the options above.
- A run can't start until the admin confirms it, and running it again creates no duplicates in OG CaTH.
- Run history and failures are shown, and the audit log is updated.
- The page meets the WCAG 2.2 AA accessibility standard, and validation errors use the GOV.UK error summary.



## Comments

No comments on this issue.
