# Code Review: Issue #1895

Move system admin E2E journeys (delete court, third party user, audit log, list types, reference data) to the nightly build.

Reviewed on 2026-12-16 against the uncommitted working tree on `fix/1880-key-vault-secrets-startup`. Scope is limited to `e2e-tests/` and `docs/tickets/1895/`. The #1880 work in `apps/`, `libs/`, `yarn.lock` and `docs/tickets/1880`/`2029` in the same tree was not reviewed.

## Summary

The change appends ` @nightly` to 18 `test(...)` titles in 4 spec files in `e2e-tests/tests/system-admin/`:

| File | Lines changed |
|---|---|
| `delete-court.spec.ts` | 57, 148 |
| `third-party-subscriber.spec.ts` | 25 |
| `audit-log-viewer.spec.ts` | 12 |
| `reference-data-upload.spec.ts` | 137, 219, 381, 402, 478, 574, 787, 808, 902, 984, 1177, 1198, 1346, 1500 |

`manage-list-types.spec.ts` and `reference-data-management.spec.ts` were already fully `@nightly` and are untouched, which is correct.

`git diff --stat -- e2e-tests` shows 18 insertions and 18 deletions across the 4 files. Every changed line is a title string. No other code changed. The change matches the plan line for line and does what the ticket asks.

The real issue is not in the diff. **The scheduled nightly on master failed today** (run 49745148341, 2026-12-16 07:35 UTC: 2 failed, 268 passed). Both failures are in `court-maintenance.spec.ts` ("adds a court or tribunal", "updates a court or tribunal"), which came in with #1874 (`ad930fab0`). The ticket names this exact risk: if nightly is red, the moved journeys effectively lose E2E coverage. The PR has also not been opened, so the `run-nightly` label check in tasks.md has not happened yet.

## 🚨 CRITICAL Issues

None. No acceptance criterion is marked `[ ]`.

## ⚠️ HIGH PRIORITY Issues

1. **AC 3 is only partly met: "they pass on the nightly build" is not proven for this change.**
   - **What is missing:** No nightly run has been made with these titles. The PR does not exist yet, so the `run-nightly` label has not been added (tasks.md, the last two items are unchecked).
   - **Evidence so far:** `test:e2e:all` runs every test, tagged or not, so all 18 moved tests already ran in today's scheduled nightly and passed. For example, from the run log: `[151/277] audit-log-viewer.spec.ts:12:3 ... apply filters`, `[155/277] delete-court.spec.ts:57:3`, `[156/277] delete-court.spec.ts:148:3`, `[179/277] reference-data-upload.spec.ts:137:5`. The only failures were the 2 `court-maintenance` tests. A title change cannot change behaviour, so the risk is low, but the AC asks for a nightly pass on this change.
   - **Recommendation:** Open the PR, add the `run-nightly` label and record the run ID in the PR description.

2. **Nightly on master is red right now, and this change makes these 18 tests depend on it.**
   - **Impact:** After merge, regressions in delete court, third party subscriber, audit log viewer, add jurisdiction / sub-jurisdiction / region, and reference data upload only show up in nightly. Nightly is currently failing on `court-maintenance.spec.ts:87` and `:231` after 2 retries each. While it stays red, a new failure in a moved journey is easy to miss, because the Slack alert already fires every night.
   - **Recommendation:** Get `court-maintenance.spec.ts` fixed or triaged (separate ticket, owned by #1874) before or alongside this merge. At least link the failure in the PR so the reviewer accepts the risk knowingly. This is the "Confirm nightly status" task in tasks.md, which is still unchecked, and the first question in plan.md section 6, which is still open.

## 💡 SUGGESTIONS

1. **Record the PR-build coverage trade-off in the PR description.** In PR mode, `--grep-invert "@nightly" --list tests/system-admin/` now lists 5 tests in 4 files: location-metadata, mi-report, system-admin-dashboard, and test-data-cleanup x2. The 18 removed tests included every axe check that ran on PR builds for `/add-jurisdiction`, `/add-sub-jurisdiction` and `/add-region` (`reference-data-upload.spec.ts:381`, `:787`, `:1177`), plus the delete-court axe checks inside `delete-court.spec.ts:57`. The ticket asks for this, so it is not a defect. Still, say it explicitly so plan.md section 6, question 3 ("Is that acceptable?") gets a recorded answer rather than an implicit yes.
2. **Answer the three open questions in plan.md section 6** (nightly stability, `run-nightly` label, coverage gap) and tick or strike the matching tasks in tasks.md. Otherwise the ticket docs look unfinished.
3. Optional: a feature change to these journeys now needs a manual `run-nightly` label to get E2E feedback before merge. A short line in the e2e README, or in the PR template under "Nightly E2E tests", listing system admin reference data, delete court, third party subscriber and audit log as nightly-only would help reviewers remember. Low priority.

## ✅ Positive Feedback

- The diff is exactly what the ticket asks for: 18 title-only edits. The only executable change is the appended tag (AC 4).
- Tag placement matches the repo convention. All 208 `@nightly` occurrences under `e2e-tests/tests` sit at the end of the title string, with none mid-title. The 4 files use title-level tags, like their other tests, rather than introducing a describe-level tag.
- No title collisions. The full `--list` counts match the plan's baseline: delete-court 3, third-party-subscriber 1, audit-log-viewer 1, manage-list-types 4, reference-data-upload 84, reference-data-management 9. In `reference-data-upload.spec.ts`, tagged titles went from 70 to 84, which accounts for all 14.
- Biome check passes on all 4 changed files.
- No hidden dependencies:
  - None of the affected files use `describe.serial`, `describe.configure` or `beforeAll`. Of all system-admin specs, only `blob-explorer.spec.ts` uses `beforeAll`, and it is unrelated.
  - `global-setup.ts:60-63` seeds reference data itself (`seedAllReferenceData()`), so no remaining PR test relies on data created by the moved add-jurisdiction, add-region or upload tests.
  - `test-data-cleanup.spec.ts:168,212` visits `/audit-log-viewer` directly with its own filters. It does not depend on `audit-log-viewer.spec.ts`.
  - `system-admin-dashboard.spec.ts:34` only checks that the Audit Log Viewer tile links correctly.
- No other references to the titles. Nothing in CI, code or config greps for these titles. The only hit is `requirements/seed.sql`, which is board tracking data and not a test input.

## Test Coverage Assessment

**Unit coverage:** N/A. No app or lib code changed. No `libs/*` or `apps/*` workspace is touched by #1895, and `e2e-tests` has no unit coverage.

| Workspace | Statement coverage |
|---|---|
| All `apps/*`, `libs/*` | N/A, no app/lib code changed |

**E2E listing evidence** (run 2026-12-16):

| Spec | PR mode (`--grep-invert "@nightly" --list`) | Full (`--list`) |
|---|---|---|
| delete-court | Total: 0 tests in 0 files | Total: 3 tests in 1 file |
| third-party-subscriber | Total: 0 tests in 0 files | Total: 1 test in 1 file |
| audit-log-viewer | Total: 0 tests in 0 files | Total: 1 test in 1 file |
| manage-list-types | Total: 0 tests in 0 files | Total: 4 tests in 1 file |
| reference-data-upload | Total: 0 tests in 0 files | Total: 84 tests in 1 file |
| reference-data-management | Total: 0 tests in 0 files | Total: 9 tests in 1 file |

In PR mode, Playwright prints its "No tests found" hint ("You may need to escape symbols...") for each file, which is the expected pass condition (plan.md section 3).

**What PR builds lose:** 18 tests. These are all of the system admin E2E coverage for delete court, third party subscriber, audit log viewer, add jurisdiction / sub-jurisdiction / region, and reference data CSV upload, including their inline axe checks. Coverage now depends on nightly, which is red today (see HIGH 2).

**Other categories:**
- Security: N/A. No runtime code, credentials or config changed.
- Accessibility: no product change. The only effect is that the axe checks above move to nightly only (Suggestion 1).
- Performance: N/A, apart from a positive effect: PR E2E runs get shorter. `third-party-subscriber` alone allows a 120s timeout.
- GOV.UK Design System: N/A. No templates or content changed.

## Acceptance Criteria Verification

- [x] Every test in the files above has `@nightly` in its title.
  - `delete-court.spec.ts:57`, `:148`; `third-party-subscriber.spec.ts:25`; `audit-log-viewer.spec.ts:12`; `reference-data-upload.spec.ts:137, 219, 381, 402, 478, 574, 787, 808, 902, 984, 1177, 1198, 1346, 1500`. These were already tagged: `manage-list-types.spec.ts:38, 121, 175, 212` and `reference-data-management.spec.ts:33, 58, 75, 122, 165, 195, 213, 249, 271`. A grep for `test(` lines without `@nightly` across the 6 files returns only `test.describe(` lines.
- [x] `yarn test:e2e` (the PR and master command) no longer runs any test from these files. Check with `yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/<file>`, which should list no tests.
  - `e2e-tests/package.json:7` (`--grep-invert "@nightly"`). All 6 files print `Total: 0 tests in 0 files` (table above).
- [~] `yarn test:e2e:all` still runs them, and they pass on the nightly build.
  - "Still runs them" is met: the full `--list` counts are unchanged (3/1/1/4/84/9). The tests passed under `test:e2e:all` in scheduled nightly run 49745148341 (e.g. `audit-log-viewer.spec.ts:12`, `delete-court.spec.ts:57`, `:148`, `reference-data-upload.spec.ts:137`), but that run used the old titles.
  - Missing: a nightly run on this change (the `run-nightly` label on the PR). Also, the overall nightly build is red because of `court-maintenance.spec.ts:87`, `:231`. See HIGH 1 and 2.
- [x] Test logic is unchanged. Only the tags change.
  - `git diff --stat -- e2e-tests`: 18 insertions, 18 deletions in 4 files. Every `-`/`+` pair differs only by the ` @nightly` suffix (e.g. `audit-log-viewer.spec.ts:12`, `third-party-subscriber.spec.ts:25`).

## Next Steps

- [ ] Open the PR and add the `run-nightly` label. Confirm the 18 moved tests pass and record the run ID (HIGH 1).
- [ ] Get the `court-maintenance.spec.ts:87`/`:231` nightly failure fixed or triaged, and link it in the PR (HIGH 2).
- [ ] Confirm the PR's standard E2E job is green and its test count dropped by 18.
- [ ] Answer the open questions in plan.md section 6 and update tasks.md (Suggestion 2).
- [ ] Commit only the 4 `e2e-tests/` files and `docs/tickets/1895/`, not the #1880 changes in the same working tree.

## Overall Assessment

**NEEDS CHANGES**

The code change itself is correct, complete and title-only. No code edits are needed. The assessment is NEEDS CHANGES only because AC 3 is partly met: nobody has yet run nightly on this change, and nightly on master is red today. Once a `run-nightly` run on the PR passes for the moved tests, and the court-maintenance failure is triaged, this can be approved without touching the diff.
