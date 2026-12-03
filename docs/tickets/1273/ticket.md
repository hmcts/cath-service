# #1273: CaTH Cron Trigger - Manage Artefacts and Refresh Views

**State:** OPEN
**Assignees:** alao-daniel
**Author:** junaidiqbalmoj
**Labels:** 
**Created:** 2026-10-28T10:38:27Z
**Updated:** 2026-12-03T10:27:04Z

## Description

Split from #355.

I want the application to manage artefacts and refresh materialised views based on scheduled triggers,
so that the data remains up-to-date and artefacts are processed efficiently.

**Acceptance Criteria:**

1. NoMatch Artefacts Retrieval:
The system should retrieve all artefacts where the location_id contains the string "NoMatch".
This query should be executed using a scheduled trigger.

2. Refresh Materialised Views:
The system should refresh the sdp_mat_view_artefact materialized view to ensure artefact data is up-to-date.
The system should refresh the sdp_mat_view_location materialized view to ensure location data is up-to-date.
Both refresh operations should be executed in a transactional and modifying context.

3. Error Handling:
The system should log and handle any errors encountered during the execution of these queries or refresh operations.

**Technical Notes:**
- Implement as script(s) in `apps/crons/src/` run through the existing crons entrypoint (`SCRIPT_NAME`).
- Reuse the existing NoMatch helpers in `@hmcts/publication` (`isNoMatchLocationId` etc.).
- The CronJob(s) and schedule must be configured in **cnp-flux-config** (`apps/cath`), not sds-flux-config. The schedule in `apps/crons/helm/values.yaml` is only a placeholder.

**Open questions:**
- `sdp_mat_view_artefact` and `sdp_mat_view_location` do not currently exist in the CaTH schema (they come from the legacy pip-data-management service). Confirm whether they need to be created as part of this ticket (Prisma migration), or whether the refresh requirement can be dropped.
- What should happen to the retrieved NoMatch artefacts (report/notify, or just log)?


## Comments

No comments on this issue.
