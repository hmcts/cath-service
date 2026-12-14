# #1349: Communication banner: frontend changes, user communication table and new GET endpoint

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** OgechiOkelu
**Labels:** 
**Created:** 2026-11-05T11:12:43Z
**Updated:** 2026-12-09T15:24:52Z

## Description

**PROBLEM STATEMENT**
When communications are sent out to CaTH users (e.g. after an incident/release), the communication is sent out to all CaTH users. There is a need to implement a solution that supports the grouping of CaTH users by jurisdiction/role such that communication can be sent out to specific user groups as needed. This ticket is raised as part 1 of the implementation of the communication banner epic which focuses on the creation of a new table to hold the communication data, a new endpoint to fetch the data from the new table which will be returned to the frontend for processing and fetching the communication data from the backend which is to be displayed on selected frontend pages. It covers the implementation the agreed solution from the investigative ticket PUB-3332: Investigate - CaTH Communications Banner for various User Groups. The solution to be implemented is documented in [Confluence](https://hmcts.atlassian.net/browse/PUB-3332). A prototype has been created to show how this can work: 
[PUB-3332 Prototype for banner communication display by KianKwa · Pull Request #646 · hmcts/pip-account-management](https://github.com/hmcts/pip-account-management/pull/646) 
[PUB-3332 Prototype for banner communication display by KianKwa · Pull Request #1748 · hmcts/pip-frontend](https://github.com/hmcts/pip-frontend/pull/1748) 


**AS A** Service Manager
**I WANT** to create a communication banner
**SO THAT** i can send communication to specific CaTH user groups
 

**ACCEPTANCE CRITERIA**
- A new table is created in account-management to store the communication data.
- The communication data can be one of the following types:
1. For all users
2. For users with selected roles
3. For users with selected user provenances
4. For selected venues only
5. For venues with selected sub-jurisdictions only

- A new endpoint is created in account-management to get all communication data from the new table created in account-management.
- The communication banner is created and will be displayed for the following use cases
1. For all CaTH users
2. For user role type on the dashboard pages
3. For user provenance type on the dashboard pages
4. For venue type on summary-of-publications page
5. For jurisdiction type on all summary-of-publications pages for venues matching the sub-jurisdiction.

- The communication data is retrieved from the backend and displayed on selected frontend pages as follows:
1. For communications aimed for all users, the banner needs to be shown on every pages.
2. For communications aimed for selected user roles, the banner needs to be shown on the dashboard page only after the user signed in.
3. For communications aimed for selected user provenances, the banner needs to be shown on the dashboard page only after the user signed in.
4. For communications aimed for selected venues, the banner needs to the displayed on the summary-of-publications pages for these venues.
5. For communications aimed for selected jurisdictions, the banner needs to the displayed on the summary-of-publications pages for these venues if it has the same sub-jurisdiction.



## Comments

No comments on this issue.
