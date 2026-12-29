# Technical Plan: #1895 Move system admin E2E journeys to the nightly build

## 1. Technical Approach

### Strategy
Append ` @nightly` to the title of each test in the four affected spec files that does not already have it. PR and master builds run `yarn workspace e2e-tests run test:e2e`, which is `node run-with-credentials.js --grep-invert "@nightly"` (`e2e-tests/package.json` line 7, `.github/workflows/job.e2e-test.yml` line 126). The nightly build runs `test:e2e:all` (`.github/workflows/nightly.yml` line 281). It also runs on a PR when the `run-nightly` label is added (lines 96-97). Tagging the title is the only change needed.

### Decisions
- **Tag at test title level, not describe level.** 31 spec files tag individual `test(...)` titles. Only 3 files tag a `test.describe` title (`sjp-press-list.spec.ts`, `verified-user/sjp-public-list.spec.ts`, `api/pdda-html-s3-upload.spec.ts`). The four files in scope already use title-level tags on their other tests, so follow that. A describe-level tag would work, since Playwright's grep matches the full title path, but within these files it would leave a mix of tag styles.
- **Put the tag at the end of the title**, e.g. `"... with validation checks @nightly"`. Every existing tag in these files is placed this way.
- **Change no test logic, hooks or helpers.** This covers AC 4.

### Key considerations
- After this change, regressions in these journeys only show up in nightly runs. Nightly needs to be green for that coverage to mean anything (see Clarifications).
- I checked the ticket's table against the code. It matches: there are 18 untagged tests (2 + 1 + 1 + 14). `manage-list-types.spec.ts` and `reference-data-management.spec.ts` are already fully `@nightly`. The table has no missing or stale titles.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

There are no API, database, template or config changes. Only titles change, in `e2e-tests/tests/system-admin/`:

### `delete-court.spec.ts` (describe "Delete Court Journey")
| Line | Current title | New title |
|---|---|---|
| 57 | `user can complete delete court journey with validation checks` | `user can complete delete court journey with validation checks @nightly` |
| 148 | `user can clear blocking publications and subscriptions then delete the court` | `user can clear blocking publications and subscriptions then delete the court @nightly` |

### `third-party-subscriber.spec.ts` (describe "Third party subscriber")
| Line | Current title | New title |
|---|---|---|
| 25 | `system admin can create, manage and delete a third party subscriber` | `system admin can create, manage and delete a third party subscriber @nightly` |

### `audit-log-viewer.spec.ts` (describe "Audit Log Viewer")
| Line | Current title | New title |
|---|---|---|
| 12 | `system admin can view audit log list and apply filters` | `system admin can view audit log list and apply filters @nightly` |

### `reference-data-upload.spec.ts`
| Line | Describe path | Current title (append ` @nightly`) |
|---|---|---|
| 137 | Add Jurisdiction End-to-End Flow > Complete End-to-End Journey | `should complete full jurisdiction creation flow from form to success` |
| 219 | Add Jurisdiction End-to-End Flow > Add Jurisdiction Form Page | `should load the page with all form fields` |
| 381 | Add Jurisdiction End-to-End Flow > Add Jurisdiction Form Page | `should meet WCAG 2.2 AA standards` |
| 402 | Add Jurisdiction End-to-End Flow > Add Jurisdiction Success Page | `should display success page with all navigation links` |
| 478 | Add Sub Jurisdiction End-to-End Flow > Complete End-to-End Journey | `should complete full sub-jurisdiction creation flow from form to success` |
| 574 | Add Sub Jurisdiction End-to-End Flow > Add Sub Jurisdiction Form Page | `should load the page with all form fields` |
| 787 | Add Sub Jurisdiction End-to-End Flow > Add Sub Jurisdiction Form Page | `should meet WCAG 2.2 AA standards` |
| 808 | Add Sub Jurisdiction End-to-End Flow > Add Sub Jurisdiction Success Page | `should display success page with all navigation links` |
| 902 | Add Region End-to-End Flow > Complete End-to-End Journey | `should complete full region creation flow from form to success` |
| 984 | Add Region End-to-End Flow > Add Region Form Page | `should load the page with all form fields` |
| 1177 | Add Region End-to-End Flow > Add Region Form Page | `should meet WCAG 2.2 AA standards` |
| 1198 | Add Region End-to-End Flow > Add Region Success Page | `should display success page with all navigation links` |
| 1346 | Reference Data Upload End-to-End Flow > Complete End-to-End Journey | `should complete full upload flow from upload to confirmation` |
| 1500 | Reference Data Upload End-to-End Flow > File Upload Validation | `should accept valid CSV file` |

### No change
- `manage-list-types.spec.ts`: all 4 tests are already `@nightly`.
- `reference-data-management.spec.ts`: all 9 tests are already `@nightly`.

## 3. Error Handling & Edge Cases

- **Title collisions:** Playwright rejects duplicate titles within the same describe path. The new `should meet WCAG 2.2 AA standards @nightly` titles sit next to `... with validation errors @nightly` and `... on success page @nightly`, which are distinct. Repeated titles such as `should load the page with all form fields` sit under different describes, so they cannot collide. `--list` loads every file and would catch a collision.
- **Describe vs test tags:** no describe in these files is tagged. Tests are tagged per title, as described above.
- **Serial mode and shared setup:** none of the four files use `test.describe.serial` or `describe.configure`, and none have `beforeAll` or `afterAll`. Each describe has a `beforeEach` that only logs in (`authenticateSystemAdmin` / `loginWithSSO`). Test data uses the test prefix and is removed by global teardown. Moving these tests does not change setup for any test left on PR runs.
- **Other files depending on the titles:** none in code or CI. The titles and file names appear only in `requirements/seed.sql` and `requirements/migrations/*.sql` (board tracking data) and in this ticket's docs. These are not test inputs and need no update.
- **Empty `--list` exit code:** when nothing matches, `playwright test --list` prints `Error: No tests found.` / `Total: 0 tests in 0 files` and exits non-zero. Treat that output as the pass condition for AC 2.
- **Third-party subscriber timeout:** it uses `test.setTimeout(120_000)` and `testInfo.retry`. Both are unaffected by the title change.

## 4. Acceptance Criteria Mapping

| AC | Verification |
|---|---|
| Every test in the files has `@nightly` in its title | `grep -nE 'test(\.fixme)?\("' e2e-tests/tests/system-admin/{delete-court,third-party-subscriber,audit-log-viewer,manage-list-types,reference-data-upload,reference-data-management}.spec.ts \| grep -v '@nightly'` returns nothing (from the repo root) |
| PR/master command runs none of them | Run each from the repo root. Each must print `No tests found` / `Total: 0 tests`:<br>`yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/delete-court.spec.ts`<br>`yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/third-party-subscriber.spec.ts`<br>`yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/audit-log-viewer.spec.ts`<br>`yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/manage-list-types.spec.ts`<br>`yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/reference-data-upload.spec.ts`<br>`yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/reference-data-management.spec.ts` |
| `test:e2e:all` still runs them and they pass on nightly | `yarn workspace e2e-tests playwright test --list tests/system-admin/<file>` without the grep shows the same count as before (delete-court 3, third-party-subscriber 1, audit-log-viewer 1, manage-list-types 4, reference-data-upload 84 total incl. existing nightly, reference-data-management 9). Pass on the nightly run triggered by the `run-nightly` PR label. |
| Test logic unchanged | `git diff e2e-tests/` shows only title string edits on the 18 lines listed above |

Baseline, run on 2026-12-16 with `--grep-invert "@nightly" --list`: delete-court 2, third-party-subscriber 1, audit-log-viewer 1, manage-list-types 0, reference-data-upload 14, reference-data-management 0. That is 18 in total, which matches the ticket.

## 5. Test Scenarios

There are no new tests. The verification scenarios are:
1. For each of the six files, the PR-mode listing (`--grep-invert "@nightly" --list`) shows 0 tests.
2. For each file, the full listing (`--list`, no grep) shows the same test count as before the change. This proves nothing was dropped and no collision was introduced.
3. The grep check finds no untagged `test("` titles in the six files.
4. Biome lint passes on the changed files.
5. The PR's standard E2E job is green and no longer runs these tests (check the job's report or the test count).
6. Adding the `run-nightly` label to the PR runs `test:e2e:all`, and the 18 moved tests pass.

## 6. CLARIFICATIONS NEEDED

- **Nightly stability (#1455):** #1455 ("Fix failing Nightly Tests workflow (red every night since April)") is now **CLOSED**. Scheduled nightly runs passed on 11, 14 and 15 Dec, but **failed on 16 Dec 2026**, in the "E2E Tests (Including Nightly)" job. Should this PR wait until the cause of the 16 Dec failure is known? If it is flaky, these journeys would rely on a red build.
- **`run-nightly` label:** should the PR get the `run-nightly` label before merge to prove the 18 moved tests pass under `test:e2e:all`? Recommended yes, as the ticket says.
- **PR-build coverage gap:** after this change, the PR build has no E2E coverage of delete court, third-party subscriber, audit log, or add jurisdiction/sub-jurisdiction/region/reference data upload. Is that acceptable? The alternative is to keep one smoke-level happy path per journey on PR builds.
