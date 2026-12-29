# #1895: Move system admin E2E journeys (delete court, third party user, audit log, list types, reference data) to the nightly build

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-12-07T11:58:10Z
**Updated:** 2026-12-16T08:49:44Z

## Description

## Summary

Move the following system admin E2E journeys to the nightly build. They should no longer run on the PR or master builds.

- Delete Court
- Manage Third Party User
- Audit Log Viewer
- Manage List Types
- Manage Jurisdiction Data
- Manage Region Data
- Manage Location Jurisdiction and Region Data

## How nightly works today

- PR and master builds run `yarn workspace e2e-tests run test:e2e`, which is `--grep-invert "@nightly"` (`e2e-tests/package.json`, `.github/workflows/job.e2e-test.yml`).
- The nightly build (`.github/workflows/nightly.yml`) runs `test:e2e:all`, which includes `@nightly` tests. It can also be run on a PR by adding the `run-nightly` label.

So a test moves to nightly when `@nightly` is added to its title.

## Tests to change

All files are in `e2e-tests/tests/system-admin/`.

| Journey | Spec file | Tests that still run on PR/master |
|---|---|---|
| Delete Court | `delete-court.spec.ts` | `user can complete delete court journey with validation checks`, `user can clear blocking publications and subscriptions then delete the court` |
| Manage Third Party User | `third-party-subscriber.spec.ts` | `system admin can create, manage and delete a third party subscriber` |
| Audit Log Viewer | `audit-log-viewer.spec.ts` | `system admin can view audit log list and apply filters` |
| Manage List Types | `manage-list-types.spec.ts` | None. All 4 tests are already `@nightly` |
| Manage Jurisdiction Data | `reference-data-upload.spec.ts` ("Add Jurisdiction" and "Add Sub Jurisdiction" describes) | `should complete full jurisdiction creation flow from form to success`, `should load the page with all form fields`, `should meet WCAG 2.2 AA standards`, `should display success page with all navigation links`, and the same 4 for sub-jurisdiction |
| Manage Region Data | `reference-data-upload.spec.ts` ("Add Region" describe) | `should complete full region creation flow from form to success`, `should load the page with all form fields`, `should meet WCAG 2.2 AA standards`, `should display success page with all navigation links` |
| Manage Location Jurisdiction and Region Data | `reference-data-upload.spec.ts` ("Reference Data Upload End-to-End Flow" describe) | `should complete full upload flow from upload to confirmation`, `should accept valid CSV file` |

`reference-data-management.spec.ts` (jurisdiction and location jurisdiction create, modify and delete) is already fully `@nightly`.

## Acceptance criteria

- [ ] Every test in the files above has `@nightly` in its title.
- [ ] `yarn test:e2e` (the PR and master command) no longer runs any test from these files. Check with `yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/<file>`, which should list no tests.
- [ ] `yarn test:e2e:all` still runs them, and they pass on the nightly build.
- [ ] Test logic is unchanged. Only the tags change.

## Risks and dependencies

- **Nightly is currently failing (#1455).** Once these tests move, regressions in these journeys will only show up in the nightly run. If nightly stays red, these journeys effectively have no E2E coverage. Fix #1455 first, or at the same time.
- Changes to these features should run the nightly suite before merging. Add the `run-nightly` label to the PR.


## Comments

No comments on this issue.

