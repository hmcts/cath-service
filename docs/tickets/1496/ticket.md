# #1496: System Admin: Test Data Clean-up screen to find and remove test data from AI CaTH

**State:** OPEN
**Assignees:** alao-daniel
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-11-16T13:16:09Z
**Updated:** 2026-12-01T12:07:29Z

## Description

Add a **Test Data Clean-up** tile to System Admin, under **Migration**. It lets a System Admin find and remove test data from AI CaTH, for example test records created by automated tests, or test data that came across from OG CaTH (PIP) during migration.

Related: #1483, #1484, #1485.

## Existing code to reuse
- `libs/test-support` already has a `DELETE /test-support/cleanup` route. It deletes records by prefix, requires a prefix of at least 5 characters, and covers:
  - artefacts, subscriptions and users
  - locations, list types and media applications
  - third-party users, jurisdictions and regions
- That route only works outside production. Move its logic into a shared service, so this screen and the existing route both use it.

## How it works
- **Search criteria:**
  - a prefix (at least 5 characters), matched against user email or provenance ID, location name and so on, as in the existing cleanup
  - optional filters for data type, a created date range, and source system for publications
- **Preview first:**
  - The screen lists the counts for each data type, with a sample of the matching records, before anything is deleted.
  - Nothing is deleted until the admin confirms on a warning page.
- **Approval:**
  - Confirming on the warning page does not delete anything. It creates a clean-up request with the status **Pending approval**, storing the criteria and the preview counts.
  - At least one other System Admin must approve the request before the clean-up runs. The admin who raised the request cannot approve it.
  - The approver sees the criteria and the preview counts, and can approve or reject the request.
  - If the request is not approved, it stays blocked and nothing is deleted. A rejected request is closed and cannot be run.
  - The clean-up runs only after approval, and it deletes records that match the criteria at that point.
- **What gets deleted:**
  - database records, including the subscriptions linked to users and the artefacts linked to locations
  - the matching publication files in blob storage, including flat files
- **Safety:**
  - Deletion is permanent, so the warning page asks the admin to type the prefix again to confirm.
  - Every request, approval, rejection and run is written to the audit log, recording who raised it, who approved or rejected it, the criteria used and the counts deleted.
  - Any deletion that affects OG CaTH, or a reverse migration (#1492), is out of scope.
- **Production:**
  - Agree in refinement whether this screen is available in PROD, for test records that came across from PIP PROD, or only in non-prod.
  - If it is available in PROD, put it behind a LaunchDarkly flag (#1494).
- **To agree in refinement:**
  - whether pending requests expire after a set time
  - whether the clean-up runs straight away when it is approved, or the requester starts it after approval
  - what happens if the counts at run time differ from the preview counts

## Page layout (GOV.UK Design System)
- A search form, then a summary list of the counts for each data type and a table of sample records, with a **Delete test data** button.
- A warning page with an input to type the prefix again, then a confirmation panel saying the request has been sent for approval.
- A list of clean-up requests waiting for approval, where another System Admin can view a request and approve or reject it.
- A confirmation panel showing what was deleted once an approved clean-up has run.
- A history table of past clean-up requests, showing the status, who raised it, who approved or rejected it, and the counts deleted.

## Acceptance criteria
- Only System Admins can see and use the screen.
- The screen always shows a preview, and nothing is deleted until the admin confirms by typing the prefix again.
- No data is deleted until at least one System Admin, other than the requester, approves the request. Requests that are pending or rejected delete nothing.
- Matching database records and blob files are deleted, and the counts shown match what was deleted.
- Every request, approval, rejection and run is audited, and the page meets the WCAG 2.2 AA accessibility standard.


## Comments

No comments on this issue.
