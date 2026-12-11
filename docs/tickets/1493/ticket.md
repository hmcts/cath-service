# #1493: Migration: daily cron job to move new users and subscriptions from OG CaTH to AI CaTH

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-11-16T13:09:22Z
**Updated:** 2026-12-03T14:47:21Z

## Description

Add a scheduled job that runs once a day and moves any new users and subscriptions from OG CaTH (PIP) to AI CaTH. This keeps the two systems in step during the migration period, without a System Admin having to trigger it by hand.

Depends on the SDS to CFT connectivity spike (#1482). It reuses the migration logic from the Users screen (#1483). Related: #1485 (Sync Status).

## How it works
- **Where it runs:** a new job in `apps/crons`, deployed as a Kubernetes CronJob. The schedule is set in Flux for each environment, for example once a day out of hours (the exact time is to be agreed).
- **What it picks up:**
  - users created since the last successful run
  - subscriptions added since the last successful run, including new subscriptions for users who were migrated earlier
  - the last successful run time is stored so nothing is missed if a run fails
- **How it moves data:**
  - it uses the same validation, mapping and duplicate checks as #1483, so running it again creates no duplicates
  - users are migrated before their subscriptions
- **Failures:** the same rule as #1483: carry on past single failures up to a threshold to be agreed in refinement, then stop.
- **Visibility:**
  - each run appears in the #1483 run history with the source shown as "Scheduled"
  - each run is written to the audit log
  - failures are logged to Application Insights with an alert
- **Switching it off:** a feature flag or config setting turns the job off, for example after cut-over or during a reverse migration (#1492).

## Acceptance criteria
- The job runs on the configured schedule and migrates only users and subscriptions that are new since the last successful run.
- Running it again, or after a failed run, creates no duplicates and misses no records.
- Each run appears in the Migration > Users run history with its counts and failures, and failures raise an alert.
- The job can be switched off by config without a code change.

## Comments

No comments on this issue.
