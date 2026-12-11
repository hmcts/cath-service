# #1351: Add functionality to manage user communication data

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** OgechiOkelu
**Labels:** 
**Created:** 2026-11-05T11:35:31Z
**Updated:** 2026-12-10T11:51:22Z

## Description

**PROBLEM STATEMENT**
When communications are sent out to CaTH users (e.g. after an incident/release), the communication is sent out to all CaTH users. There is a need to implement a solution that supports the grouping of CaTH users by jurisdiction/role such that communication can be sent out to specific user groups as needed. This ticket is raised as part 3 of the implementation of the communication banner epic which focuses on the creation of a management tile in the System Admin Dashboard titled 'User Communication Management'. This tile initiates the end-to-end process that allows the System Admin to view and configure the communication banner data. It covers the implementation the agreed solution from the investigative ticket PUB-3332: Investigate - CaTH Communications Banner for various User Groups. The solution to be implemented is documented in [Confluence](https://hmcts.atlassian.net/browse/PUB-3332). A prototype has been created to show how this can work:
https://github.com/hmcts/pip-account-management/pull/646
https://github.com/hmcts/pip-frontend/pull/1748



**AS A** Service Manager
**I WANT** to create a communication banner
**SO THAT** i can send communication to specific CaTH user groups



**ACCEPTANCE CRITERIA**
- 'User Communication Management' tile is created in the System Admin Dashboard
- Only a System Admin is permitted to access the user communication management routes.
- The System Admin can view all current user communication data on the new page.
- The System Admin can add new user communication data using the new page.
- The System Admin can update existing user communication data using the new page.
- The System Admin can delete user communication data using the new page.
- The New endpoints created in account-management to perform CRUD operations on the user communication data in database.



## Comments

No comments on this issue.
