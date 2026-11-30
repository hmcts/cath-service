# #1483: System Admin: Migration > Users (including Subscriptions) screen to move user data from OG CaTH to AI CaTH

**State:** OPEN
**Assignees:** josh-uk
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-11-16T12:13:58Z
**Updated:** 2026-11-30T09:45:15Z

## Description

Add a new **Migration** tile to the System Admin dashboard, with a **Users (including Subscriptions)** tile under it. The screen lets a System Admin move user data, including subscriptions, from OG CaTH (PIP) to AI CaTH.

Depends on the SDS to CFT connectivity spike (#1482). Related: #1484 (Publications), #1485 (Sync Status).

## How it works
- **Migrate all users:** moves every user and their subscriptions.
- **Migrate by date range:** moves only users created between two chosen dates. It uses GOV.UK date inputs, and the From date must not be after the To date.
- **Migrate an individual user:** search OG CaTH by email or user ID, preview the user and their subscriptions, and migrate just that one record. This is useful for fixing failures or mismatches from #1485.
- **Dry run:** runs the migration with the selected options (all, date range, individual user) and validates and maps every record, but writes nothing. The result shows how many records would be migrated, skipped or fail, with the validation errors listed and downloadable as a CSV. Dry runs appear in the run history with a grey **Dry run** tag.
- **Check for new data:** shows how many users and subscriptions exist in OG CaTH but not yet in AI CaTH since the last run, without migrating anything.
- **Confirmation:** a confirmation page shows how many records will be moved before the migration starts.
- **Running in the background:**
  - The migration runs as a background job, so the page doesn't time out.
  - Records that already exist are skipped or updated, so a run can be repeated safely.
  - Subscriptions are migrated after their user.
  - Mapping includes role, provenance (for example PI_AAD, see #1032), and subscription channel and list types.
- **Audit:** every run is written to the audit log, recording who ran it, the options chosen and the counts.

## Page layout (GOV.UK Design System)
- **Summary panel:**
  - users and subscriptions in OG CaTH compared with AI CaTH
  - a "new data available" count
  - when the last run happened and who ran it
- **Options form:** radios for "All users", "Users created between dates" (the date inputs appear when chosen) or "Individual user" (an email or user ID search, then a preview of the user and subscriptions), then a **Dry run** button, a **Start migration** button and a **Check for new data** button.
- **Run history table:**
  - when each run started and who ran it
  - the options used
  - a status tag (green Completed, blue In progress, red Failed, orange Completed with errors)
  - the counts migrated, skipped and failed
- **Failure details:** a list of failed records with the reason, and a **Download CSV** link.

## To decide in refinement
- **Failure handling:** if a single user (or their subscriptions) fails to migrate, should the run stop or carry on and alert on the failure?
- **Failure threshold:** one suggestion is to carry on past individual failures but stop the run automatically once failures pass a threshold, for example a number or a percentage of records. The threshold value is to be agreed in refinement.
- **Alerting:** how admins are told about failures, for example a banner on the page, an email, or an alert in Application Insights.

## Acceptance criteria
- Only System Admins can see and use the Migration > Users tile.
- A dry run validates the selected records and reports what would be migrated or would fail, without writing any data.
- Migrate all, migrate by date range, migrate an individual user, and check for new data all work, and the counts are correct.
- Running the same migration again creates no duplicate users or subscriptions.
- Run history and failures are shown, and the audit log is updated.
- The page meets the WCAG 2.2 AA accessibility standard, and validation errors use the GOV.UK error summary.




## Comments

No comments on this issue.
