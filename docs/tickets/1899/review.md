# Code Review: #1899 Reduce SonarCloud maintainability issues on master

Branch: `feature/1899-sonar-maintainability`. 19 commits, 276 files, +7194 / -4291. Reviewed commit by commit against `master`.

## Summary

This is a behaviour-preserving refactor for SonarCloud maintainability rules. The ui-baseline exclusion, the S3776 refactors, the S2486/S6551/S5869 fixes, the mechanical rules and the test-file rules are all in place. It follows the Decisions in `plan.md`:

- ui-baseline is excluded.
- The #1898-owned rules are left alone.
- The crown daily Excel column mapping is unchanged.
- S107 now takes an options object.
- `flatMapHearings` and `extractDailyCauseListCaseSummary` are shared.

I read every source change for behaviour drift. I found no change to error ordering, status codes, redirect targets, session mutations, Excel column order or rendered view models. Writes that were sequential are still sequential.

The strongest evidence is a direct check. I took HEAD's characterisation tests from the S3776 commits (32 test files) and ran them against **master's unchanged source** in a separate worktree. All of them pass, apart from the one file that tests a module that is new on this branch. So the tests pin the old behaviour, rather than restating the new code.

The work cannot be marked done yet. Four of the five acceptance criteria can only be confirmed by a post-merge SonarCloud scan, by manual Accept actions in the SonarCloud UI, or by a green E2E run. Also, the whole ticket sits on one 276-file branch, while the ticket asks for small PRs.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **The whole ticket is on one branch, but the ticket asks for small PRs** (`docs/tickets/1899/ticket.md:21`, `plan.md` "Strategy")
   - **Impact**: The ticket says: "This is too much for one PR... deliver it in small PRs, one per rule or per package". The plan's PR 0-17 sequence agrees. As one PR, 276 files touch notifications, publication processing, verified subscription journeys and admin uploads. One revert would take all of them out together, and each PR description cannot list the Sonar keys it closes.
   - **Recommendation**: Each commit already maps to one plan step, so split the branch into PRs along those commits. Cherry-pick per commit; the S3776 commits are independent. If the team chooses one PR anyway, record that on the ticket.

2. **AC "No high severity maintainability issues remain in application code on master" is partial** (see the AC section)
   - **What is missing**: All 55 planned targets are changed. I checked every file from `plan.md` 2.1/2.2 against the diff, and none is untouched. But only a SonarCloud scan of master can confirm that the cognitive complexity of each function is now 15 or less. `tasks.md:68` is still unchecked.

3. **AC "Each remaining medium or low issue is fixed or marked Accepted with a reason" is partial**
   - **What is missing**: None of the planned Accept actions have been done in SonarCloud:
     - `S7785` on `apps/web/src/assets/js/web.ts:32` (`tasks.md:23`)
     - `S7787` side-effect imports and intentional `S6571` (`tasks.md:85`)
     - the final sweep of remaining issues (`tasks.md:106`)

     The `S9382` re-check is ticked, but the rule needs looking at again after merge.

4. **AC "Refactors keep behaviour unchanged. yarn test, yarn lint and the E2E suite pass..." is partial**
   - **What is missing**: Unit tests and lint pass, and characterisation coverage is confirmed (see Testing below). But the E2E suite has not been shown green. The local run had 63 passed and 7 failed:
     - 5 fail the same way on master, including the non-strategic upload AST and both subscription-notification journeys. These are the journeys this branch refactors (`tasks.md:56`, `tasks.md:61`).
     - 2 test-data-cleanup tests fail because the local DB is missing a table.

     Before merge, a CI E2E run is needed with the subscription and non-strategic upload journeys passing, or each one marked as a known failure on master.

5. **AC "The Maintainability rating on master stays at A" is partial**
   - **What is missing**: This can only be confirmed by a post-merge SonarCloud scan (`tasks.md:107`). Removing debt cannot lower the rating, so the risk is low, but it is not evidenced yet.

## 💡 SUGGESTIONS

1. **`flatMapHearings` now tolerates missing arrays where some builders used to throw** (`libs/list-types/common/src/email-summary/flat-map-hearings.ts:5-7`)
   - Before this change, the COP, ET, civil, family, civil-and-family and magistrates-public/standard builders iterated `courtRoom`, `session`, `sittings` and `hearing` directly, so a malformed payload threw a `TypeError`. Now it gives an empty summary. COP's `mapReportingRestrictions` (`libs/list-types/cop-daily-cause-list/src/rendering/renderer.ts`) changes the same way. The plan approved this helper, and schema validation runs upstream, so there is no practical effect on valid data. Still, it is a lenient-on-error change. Mention it in the PR description so nobody relies on the old throw.

2. **The characterisation tests were not committed separately** (`plan.md` Strategy: "Those tests go in as a separate commit, so a reviewer can see them pass against the unchanged code")
   - Every S3776 commit mixes tests and refactor. I ran the check myself (results in Testing). When splitting into PRs, commit the tests first so CI shows them green on the old code.

3. **New helper signatures use `any`** (`libs/test-support/src/routes/test-support/list-types.ts:65`, `:81`, plus `toListTypeData` and `toAllowedProvenance`)
   - The `any` was already there in the inline code. The refactor turned it into function parameters, which makes it more visible. A small `ListTypeSeedInput` interface would remove it. This is a test-support route, so the risk is low.

4. **`overflow-wrap: anywhere` needs Safari 15.4 or later** (`apps/web/src/assets/css/dashboard.scss:5`)
   - It is spec-equivalent to `word-break: break-word`. On older Safari, long tokens in the audit-log table will not wrap. The page is system-admin only, so this is acceptable. Keeping `word-break: break-word` as a fallback line would keep the old behaviour there, but it may re-raise `css:S1874`.

5. **Record the ui-baseline decision on #1898 and #1899** (`tasks.md:5`). This is listed as a task and is still open.

## ✅ Positive Feedback

- **Behaviour preserved in the risky areas I checked:**
  - Reference-data validation keeps its error order: per-row errors, then in-file provenance, names and Welsh names, then DB, sub-jurisdiction and region (`libs/system-admin-pages/src/reference-data-upload/validation/validation.ts`).
  - `extractEntityInfo` keeps its Map insertion order and its overwrite semantics.
  - `generateDetails` keeps its part order.
  - Blob-ingestion validation keeps the same error order and the same DB call order.
  - `validateForm` keeps the order fullName, email, employer, file, terms.
- **Sequential writes stay sequential**, with comments explaining why:
  - case subscriptions: `subscription-confirmation-preview/index.ts:216`, `pending-subscriptions/index.ts:189`
  - reverse-user writes: `libs/migration/src/reverse-users/writer.ts` `writeUpdates`
  - DB duplicate lookups: `findDatabaseDuplicates`
  - test-support seeding: `list-types.ts:49`

  No new `Promise.all` was introduced.
- **The crown daily Excel mapping is unchanged.** `buildCaseRow` keeps "Sitting at" from `sitting.time` and "Hearing time" from `timeMarkingNote`, as decided. The magistrates-standard Excel row is still 26 columns (4 + 13 + 9 empty or offence).
- **The S6606/S6582 optional-chain changes are safe.** In each `x?.p !== y` rewrite, `y` is always defined. For example, `id` is always a string in `manage-third-party-subscriptions/index.ts` and `manage-third-party-subscriber-oauth-config/index.ts`, and `path` is a string in `takeFormErrors`. Every `??=` target is an object, promise or credential singleton.
- **The Set conversions are membership-only.** `STEP_ORDER` stays an array and only the local `steps` became a Set (`libs/system-admin-pages/src/court-maintenance/journey.ts`).
- **Removing `import "@hmcts/web-core"` from `apps/web/src/app.ts` is safe.** The package is still value-imported at `apps/web/src/app.ts:66`, so the type augmentation still loads. `tsc --noEmit` on apps/web passes.
- **Top-level await is correct:**
  - In `apps/crons/src/index.ts:53` it stays inside the `import.meta.url` guard, and the package is ESM.
  - `apps/postgres/prisma/seed.ts:12` behaves the same, including disconnect on success and failure.
  - In `migrate-subscriptions.ts:51`, `process.exit(1)` inside `catch` still skips `finally`, as `.catch().finally()` did before.
- **`apps/postgres/start.sh` passes `sh -n` and `shellcheck -s sh`.** In a temp directory, the loop exported the regular file and the file symlink, and skipped `..data`, a sub-directory and a directory symlink. That matches the old nested-`if` logic.
- **The `startPublicationProcessing` options object** (`libs/api/src/blob-ingestion/repository/service.ts:53`, `:99`, `:173`) maps each argument onto the same `processPublication` call. The flat-file caller still omits `jsonData` and `payloadSizeBytes`.
- **S2486 logging avoids sensitive data:**
  - The media-account pages log only `error.message`, with no applicant name or email.
  - `files/[filename].ts` logs only the error message, and the filename is regex-validated anyway.
  - The OAuth test asserts that the token is not in the logged calls (`libs/api/src/middleware/oauth-middleware.test.ts`).
  - The jsonwebtoken and jwks-rsa messages that reach this log contain only expected issuer and audience config and the token `kid`, never claims.
- **The `it.each` conversions are careful.** Titles use `$name`, `$status` and `$error`. The test count never fell in any package (checked with `vitest list`, master against HEAD, for all 54 changed test files). Some cases gained assertions: the excel `ACCESS_DENIED` case now also asserts `sendSpy` is not called.
- **CLAUDE.md conventions are followed:**
  - Module ordering puts consts first, then exports, then private helpers in use order, with types at the bottom.
  - Imports use `.js`.
  - There are no generic utils files: `form-field-values.ts` and `flat-map-hearings.ts` are named for what they do.
  - New exports (`toArray`, `parseOptionalBoolean`, `toFormText`, `flatMapHearings`, `extractDailyCauseListCaseSummary`) are all consumed by other packages, not exported only for tests.
  - No Welsh was added to admin pages.
- **Biome is clean** on all 270 changed or added files.

## Test Coverage Assessment

These are the results of `yarn turbo test --continue --force -- --coverage`. Vitest does not print a coverage report when a test fails. So I measured apps/web separately with `vitest run --coverage --exclude src/server.test.ts`: 481 files and 4904 tests passed.

The only failures were the two known pre-existing ones: `apps/web/src/server.test.ts` ("should register graceful shutdown", EADDRINUSE) and `apps/ui-baseline/package.test.ts`.

Statement coverage ("All files" row) for each changed workspace:

| Workspace | Stmts % | Workspace | Stmts % |
|---|---|---|---|
| apps/crons | 94.89 | libs/list-types/family-daily-cause-list | 85.71 |
| apps/postgres | 96.29 | libs/list-types/ftt-lands-registration-tribunal-weekly-hearing-list | 100 |
| apps/web | 97.24 | libs/list-types/ftt-rpt-weekly-hearing-list | 100 |
| libs/admin-pages | 99.46 | libs/list-types/ftt-tax-chamber-weekly-hearing-list | 100 |
| libs/api | 99.41 | libs/list-types/grc-weekly-hearing-list | 100 |
| libs/auth | 96.33 | libs/list-types/iac-daily-list | 92.47 |
| libs/azure-blob | 100 | libs/list-types/interim-applications-daily-cause-list | 96.42 |
| libs/excel-generation | 100 | libs/list-types/london-administrative-court-daily-cause-list | 90.47 |
| libs/feature-flags | 100 | libs/list-types/magistrates-adult-court-list | 95.72 |
| libs/govuk-notify | 100 | libs/list-types/magistrates-public-adult-court-list | 100 |
| libs/inactive-accounts | 100 | libs/list-types/magistrates-public-list | 100 |
| libs/legacy-third-party-fulfilment | 100 | libs/list-types/magistrates-standard-list | 98.41 |
| libs/list-search-config | 100 | libs/list-types/pht-weekly-hearing-list | 100 |
| libs/list-types/administrative-court-daily-cause-list | 100 | libs/list-types/rcj-standard-daily-cause-list | 95.23 |
| libs/list-types/ast-daily-hearing-list | 100 | libs/list-types/send-daily-hearing-list | 100 |
| libs/list-types/business-and-property-division-rolls-building-daily-cause-list | 97.40 | libs/list-types/siac-poac-paac-weekly-hearing-list | 100 |
| libs/list-types/care-standards-tribunal-weekly-hearing-list | 97.61 | libs/list-types/sscs-daily-hearing-list | 100 |
| libs/list-types/cic-weekly-hearing-list | 100 | libs/list-types/upper-tribunal-administrative-appeals-chamber-daily-hearing-list | 100 |
| libs/list-types/civil-and-family-daily-cause-list | 93.10 | libs/list-types/upper-tribunal-lands-chamber-daily-hearing-list | 100 |
| libs/list-types/civil-daily-cause-list | 90.90 | libs/list-types/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list | 100 |
| libs/list-types/common | 93.75 | libs/list-types/utiac-jr-daily-hearing-list | 92.59 |
| libs/list-types/cop-daily-cause-list | 90.24 | libs/list-types/utiac-statutory-appeal-daily-hearing-list | 86.27 |
| libs/list-types/court-of-appeal-civil-daily-cause-list | 94.44 | libs/list-types/wpafcc-weekly-hearing-list | 100 |
| libs/list-types/crown-advanced-pdda-list | 97.54 | libs/location | 95.07 |
| libs/list-types/crown-daily-list | 97.93 | libs/migration | 98.79 |
| libs/list-types/crown-firm-list | 97.27 | libs/notifications | 95.34 |
| libs/list-types/daily-cause-list-common | 98.32 | libs/pdda-html-upload | 100 |
| libs/list-types/et-daily-list | 95.23 | libs/pip-api-client | 96.75 |
| libs/list-types/et-fortnightly-list | 96.61 | libs/public-pages | 100 |
| libs/list-types/et-list-common | 100 | libs/publication | 98.04 |
| libs/redis | 96.87 | libs/subscriptions | 96.78 |
| libs/system-admin-pages | 96.54 | libs/test-data-cleanup | 100 |
| libs/test-support | 97.82 | libs/third-party-subscription-fulfilment | 100 |
| libs/web-core | 94.53 | | |

No workspace is below 80%. The lowest are family-daily-cause-list at 85.71% and utiac-statutory-appeal at 86.27%.

**Characterisation-test check.** I made a git worktree at `master` and copied in HEAD's versions of the 32 test files changed in commits `db764644c` to `dead03aef`, leaving out `flat-map-hearings.test.ts`. I then ran them against master's source:

- **Passed: 18 packages and 1089 tests.** These include:
  - subscription-confirmation-preview, pending-subscriptions and location-name-search (apps/web, 162 tests)
  - reference-data validation, csv-parser and audit-log middleware (82)
  - public-pages `validateForm` (38)
  - publication processing (355)
  - notification-service (71)
  - s3-upload (11)
  - all the summary-builder, renderer and Excel tests
- **Failed: 1 file**, `daily-cause-list-common/src/email-summary/summary-builder.test.ts`. That module only exists on this branch, so the failure is expected.

So the new tests describe master's behaviour, and the refactored code meets the same contract.

## Acceptance Criteria Verification

- [~] **No high severity maintainability issues remain in application code on `master`.** All 55 planned high targets are changed:
  - S4123: `libs/system-admin-pages/src/jurisdiction-management/service.ts:48,64`
  - S131/S1066: `apps/postgres/start.sh:13-21`
  - S2004: `libs/list-types/crown-daily-list/src/excel/excel-generator.ts:56,68,83`
  - S7761/S7768: `apps/web/src/assets/js/filter-panel.ts:50-51`, `search-autocomplete.ts:43-78`, `filter-toggle.ts:94`, `list-type-sensitivity.ts:7`
  - S3776: all 41 files in `plan.md` 2.2

  ui-baseline's 18 are removed by the exclusion. This can only be confirmed by a post-merge SonarCloud re-scan (`tasks.md:68`).
- [~] **Each remaining medium or low issue is fixed or marked Accepted with a reason.** The fixes are in commits `7a6ca2d43` to `cf02db709`. The Accept actions in the SonarCloud UI are not done: `tasks.md:23`, `:85`, `:106`. The S7503, S7781, S9072, S7758 and S7773 overlaps are for #1898 to close. This can only be confirmed by manual Accept actions and a post-merge re-scan.
- [x] **The `apps/ui-baseline` decision is made and applied.** It is decided in `plan.md` Decisions #1 and applied in `sonar-project.properties:9-10`, in both `sonar.exclusions` and `sonar.test.exclusions`. Recording it on #1898 and #1899 (`tasks.md:5`) and the post-merge zero-count check (`tasks.md:9`) are follow-ups.
- [~] **Refactors keep behaviour unchanged. `yarn test`, `yarn lint` and the E2E suite pass, and complex functions have unit test coverage before they are refactored.** Unit tests pass apart from the 2 known pre-existing failures. Biome is clean. The characterisation tests pass against master's source (see above). The E2E suite has not been shown green: 7 local failures, including the subscription and non-strategic upload journeys that also fail on master (`tasks.md:56`, `:61`, `:108`).
- [~] **The Maintainability rating on master stays at A, or improves to it.** This can only be confirmed by a post-merge SonarCloud scan (`tasks.md:107`).

Tally: 1 met, 4 partial, 0 not met.

## Next Steps

- [ ] Split the branch into the per-rule or per-package PRs the ticket asks for, with test commits first in each S3776 PR. Otherwise, get the team to agree to one PR and record that on #1899.
- [ ] Get a green CI E2E run. In particular, check the subscription and non-strategic upload journeys pass, or have them signed off as failing on master as well.
- [ ] After merge, re-scan SonarCloud and confirm 0 high-severity issues outside ui-baseline, 0 ui-baseline issues and rating A.
- [ ] In SonarCloud, mark Accepted with reasons: S7785 (`web.ts:32`), S7787, intentional S6571, and anything left after the final sweep. Re-check S9382.
- [ ] Record the ui-baseline decision on #1898 and #1899.
- [ ] Optional: note the `flatMapHearings` leniency in the PR description, and type the test-support seed input.

## Overall Assessment

**NEEDS CHANGES**

The code itself is sound and I found no behaviour regressions. The rating is NEEDS CHANGES because four acceptance criteria are only partly met. Each depends on SonarCloud scans and Accept actions or on a green E2E run, and none of that has happened yet. The single 276-file branch also goes against the ticket's small-PR delivery. No code fixes are needed before re-review.
