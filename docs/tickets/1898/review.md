# Code Review: Issue #1898

## Summary

This ticket fixes the SonarCloud reliability issues on `master`. All the work is uncommitted in the working tree on `fix/1898-sonar-reliability`: 153 modified files and 1 new test file (`libs/notification/src/report-email-config.test.ts`). The work covers all 228 application-code issues in `sonar-issues.tsv`:

- **S8786 (ReDoS, 6 sites):** each one is rewritten as a linear string operation or a linear regex.
- **S9383 (4 sites):** fixed with `void`.
- **S9072 and S5845:** both test assertions are fixed, and each can now fail.
- **S7773 (2 sites) and S7758 (3 sites):** fixed, plus the 4th S7758 site in `apps/ui-baseline`.
- **S7781 (10 sites):** converted to `replaceAll` with string arguments.
- **S7503 (201 sites):** `async` removed, or `return await` added for Prisma. 5 sites are left to mark Accepted.
- **`apps/ui-baseline`:** excluded in `sonar-project.properties`.

I checked behaviour preservation by differential fuzzing in Node, comparing the old regexes with the new code:

| Function | Inputs | Mismatches |
|---|---|---|
| `compactMeridiem`, both modes | 500k random strings, plus all 24h x {00, 15, 30} ICU outputs | 0 |
| `toLocalDateTimeString` | 300k random dates across the full ±8.64e15 ms range, including `+YYYYYY` and `-YYYYYY` years | 0 |
| `serviceUrl` | 200k strings | 0 |

- **`trimEnd` vs `\s`:** they strip exactly the same characters across the whole BMP.
- **Email regex:** the new pattern accepts nothing the old one rejected. The only strings it newly rejects have a leading dot, a trailing dot or an empty (`..`) domain label, as decision 3 intends. On `a@` + 50k dots it takes 0.01 ms. The old pattern took about 240 ms at 20k.

Typecheck (`tsc --noEmit`) passes for all 19 changed workspaces, `yarn lint` passes, and Biome reports nothing on the changed files. On the rerun of the full test and coverage suite, all 82 tasks passed.

There are no critical defects. What blocks the ticket is the acceptance criteria that can only be closed after merge (the Sonar re-analysis and the Accepted marking), and the pre-merge `PI_TEAM_EMAIL` check, which is still outstanding.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

1. **AC 1 is only partly met: the SonarCloud rating cannot be verified until after merge.**
   - Every high and medium issue in application code has a code fix:
     - S8786: `libs/inactive-accounts/src/inactive-accounts/notifications.ts:77-79`, `libs/list-types/common/src/conversion/validators.ts:14`, `libs/list-types/magistrates-public-list/src/rendering/renderer.ts:171`, `libs/list-types/magistrates-standard-list/src/rendering/renderer.ts:300`, `libs/system-admin-pages/src/court-maintenance/validation.ts:12`, `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts:180-186`
     - S9383: `libs/system-admin-pages/src/audit-log/middleware.ts:82,95,108,113`
     - S9072: `apps/web/src/assets/js/select_all.test.ts:374`
     - S5845: `apps/api/src/server.test.ts:83-84`
     - S7773: `libs/list-types/common/src/rendering/crown-utilities.ts:82-83`
   - The `apps/ui-baseline` high and medium issues (S7688, S8786) are removed by the exclusion at `sonar-project.properties:9-10`.
   - **Impact:** nobody can confirm "rating D to A" until SonarCloud re-analyses `master`.
   - **Recommendation:** after merge, check the Reliability rating on `master` and record the result on the ticket before closing it.

2. **AC 2 is only partly met: 5 S7503 issues still need to be marked Accepted in SonarCloud, and nobody has been named to do it.**
   - The sites are:
     - `libs/migration/src/reverse-users/fixture-target.ts:162` (`addPiUser`), `:224` (`updateAccount`), `:241` (`postSubscription`) and `:264` (`putListTypes`)
     - `libs/migration/src/users/user-migration.ts:69` (`async function* inBatches`)
   - The reasons given in `tasks.md` are sound:
     - The `OgCathTarget` interface returns `Promise<…>`, and its `PipUnavailableError` throws must surface as rejections.
     - `inBatches` has to be an async generator to fit its `AsyncIterable` contract.
   - `tasks.md` still has "Confirm who has SonarCloud permission" and "List the Accepted sites in the PR description" unchecked.
   - **Recommendation:** name the person who will mark them, and put the file, line and reason table in the PR description. Mark them straight after the first analysis that includes these changes.

3. **The tightened email validation has not had its pre-merge check, and it reaches further than the plan described.**
   - The plan (section 3, Clarifications) requires checking `PI_TEAM_EMAIL` in each environment before merge. `tasks.md:12` is still unchecked.
   - If any environment's value has a leading, trailing or doubled dot in the domain, `getPiTeamRecipient()` will start throwing (`libs/notification/src/report-email-config.ts:23-24`), and the media application report emails will stop.
   - The tightening also now applies to the System Admin court-maintenance form (`libs/system-admin-pages/src/court-maintenance/validation.ts:12`). That site was added in `tasks.md:24` and is not in plan section 3.
   - **Impact:** an existing court whose stored email is in one of the newly rejected shapes can no longer be re-saved through "update court" until the email is corrected.
   - **Recommendation:**
     - Check `PI_TEAM_EMAIL` in local, AAT, demo, perftest and ITHC.
     - Run a quick query on stored location metadata emails for `@.`, `..` or a trailing `.`.
     - Call out all three affected paths (Excel upload, PI team report email, court maintenance) in the PR description.

## 💡 SUGGESTIONS

1. **The updated `callHandler` test helpers now resolve even if a middleware never calls `next()`.**
   - Affected files:
     - `apps/web/src/pages/(admin)/non-strategic-upload-success/index.test.ts:14`
     - `apps/web/src/pages/(system-admin)/configure-list-type-success/index.test.ts:9`
     - `apps/web/src/pages/(system-admin)/delete-list-type-success/index.test.ts:9`
   - `Promise.resolve(handler(...)).then(resolve)` fixes the hang for sync final handlers. But it also means a middleware that blocks the request without calling `next` (for example a role check that denies) lets the next handler in the chain run, which Express would not do.
   - This is harmless today, because `requireRole` is mocked to always call `next`. It would hide a regression if someone later writes an "unauthorised" test with this helper.
   - **Approach:** resolve on `next()`. For the last handler in the array, also resolve when its return settles.

2. **The timing assertions (`< 100 ms`) in unit tests could be flaky on loaded CI agents.**
   - Affected tests:
     - `libs/list-types/common/src/conversion/validators.test.ts:50`
     - `libs/notification/src/report-email-config.test.ts:66`
     - `libs/system-admin-pages/src/court-maintenance/validation.test.ts:129`
     - `libs/list-types/common/src/rendering/date-formatting.test.ts`, the two "return quickly" cases in the `compactMeridiem` block starting at `:183`
   - The safety margin is large: the linear code takes about 0.01-1 ms, and the old regex took more than 1 s at 50k. The risk is low, but a 500 ms threshold would keep the regression signal and remove almost all flake risk.

3. **Module ordering in `libs/list-types/common/src/rendering/date-formatting.ts:58`.** The new exported `compactMeridiem` sits after the private `formatTo12Hour` (`:45`). CLAUDE.md asks for exported functions first. The file already broke this rule, but moving `compactMeridiem` above `formatTo12Hour` avoids making it worse.

4. **New tests in `validators.test.ts:25-56` have no AAA structure.** They follow the file's existing style, but `.claude/rules/testing.md` asks for Arrange/Act/Assert in unit tests (the "no AAA comments" rule only applies to template tests). Adding the comments, or splitting Act from Assert, is a consistency fix.

5. **The email regex now lives in three places:** `validators.ts:14`, `report-email-config.ts:3` and `court-maintenance/validation.ts:12`. Decision 2 avoids a cross-lib dependency, which is reasonable. A short comment on each naming the other two would keep them from drifting the next time someone changes one of them.

6. **Non-null assertions.** `codePointAt(0)!` appears at `libs/auth/src/cft-idam/token-client.ts:55`, `libs/auth/src/crime-idam/token-client.ts:55` and `apps/ui-baseline/core/compare/file-compare.ts:319`. They are correct, because `split("")` and `[...letters]` never yield empty strings. `?? 0` would satisfy strict typing without the `!`. This is cosmetic.

7. **PR shape.** The plan (section 1) calls for five PRs (1, 2, 3a-3d, 4), but all 154 files are in one working tree. Either split them as planned (the S7503 work is mechanical, but 90 `apps/web` controllers is a lot to review alongside the regex changes), or update the plan to say one PR. The regex and test-fix changes (PR 1 scope) deserve a focused review on their own.

8. **A flaky test outside this change.** `apps/ui-baseline/src/runs.test.ts` ("should keep a run it took over stored as queued…") failed once under full parallel load and passed twice in isolation. The only `apps/ui-baseline` change here is `core/compare/file-compare.ts:319`, so it is unrelated. It is worth a separate ticket.

## ✅ Positive Feedback

- **Regex rewrites are exactly equivalent.** The recursive `dropZeroMinutes` branch in `compactMeridiem` (`date-formatting.ts:64`) is more faithful than the plan's sketch. It correctly reproduces the old chained second regex for inputs like `" :00 am"`, and there is a test pinning that case.
- **`toLocalDateTimeString`** works without depending on the string length, so it handles extended-year ISO strings. The tests now cover `.100`, `.010`, `.001`, `.500` and midnight (`service.test.ts:231-235`).
- **`server.test.ts:83-84`** now asserts outside the mocked `listen` and checks `process.exit` was not called, so the test can genuinely fail. `select_all.test.ts:374` uses `.resolves` correctly. The ticket's suggestion of `.rejects` was wrong, and the implementation rightly ignored it.
- **The audit-log rejection tests** (`middleware.test.ts:669-723`) prove three things for each of json, send, render and redirect: the error is logged, the original response method still runs, and there is no unhandled rejection. They also add a regression test for the `replaceAll` path mapping (`:422`).
- **Prisma `return await`** keeps execution eager, rather than silently making queries lazy. Callers' `.rejects` tests keep working.
- **No caller relied on a Promise return.** `tsc` passes everywhere. No production code chains `.then`, `.catch` or `.finally` on a handler that is now sync. No test uses `.rejects` on a handler whose `async` was removed. `readAll` keeps its `Promise<OgUser[]>` interface contract by using `Promise.resolve` (`fixture-target.ts:154`).
- **UTF-8 and BOM coverage:** `parseJwt` has UTF-8 and base64url tests in both IdAM clients, and `csv-parser` is tested with and without a BOM. This is good evidence that the `codePointAt` change preserves behaviour.
- **The unused `EMAIL_PATTERN` export was removed** (`libs/list-types/common/src/index.ts:31`), in line with the CLAUDE.md rule against exporting helpers only for tests.
- **Only S7781 sites with literal patterns were converted**, so no `$` replacement semantics changed. The capture-group sites (`$1 $2`) were left alone.

## Test Coverage Assessment

- **Unit tests:** good. Every regex change has input-table tests covering the matched inputs, the edge cases and a pathological input. The behavioural fixes (audit log, server port, select-all) have assertions that can fail. Both magistrates renderers have GMT and BST on-the-hour and non-zero-minute cases.
- **E2E tests:** none added. That is appropriate, because there are no route, page, content or journey changes (plan section 5). The existing suite is the regression net.
- **Accessibility tests:** not applicable. There are no template or UI changes.
- **Test run:** `yarn test:coverage` was run twice:
  - First run: 29 of 82 tasks ran before `@hmcts/ui-baseline` stopped the run with the unrelated flaky `runs.test.ts` test.
  - Rerun with `turbo test --continue -- --coverage`: all 82 tasks passed. The failing ui-baseline test also passed twice in isolation.

**Statement coverage per changed workspace** (from the rerun):

| Workspace | Statements |
|---|---|
| @hmcts/web | 96.62% |
| @hmcts/api | 97.05% |
| @hmcts/postgres | 96.29% |
| @hmcts/ui-baseline | 97.98% |
| @hmcts/account | 100% |
| @hmcts/admin-pages | 99.04% |
| @hmcts/auth | 96.34% |
| @hmcts/inactive-accounts | 100% |
| @hmcts/legacy-third-party-fulfilment | 100% |
| @hmcts/list-types-common | 94.16% |
| @hmcts/magistrates-public-list | 100% |
| @hmcts/magistrates-standard-list | 98.06% |
| @hmcts/location | 95.07% |
| @hmcts/migration | 98.78% |
| @hmcts/notification | 98.24% |
| @hmcts/notifications | 93.64% |
| @hmcts/publication | 98.00% |
| @hmcts/subscriptions | 96.78% |
| @hmcts/system-admin-pages | 96.14% |
| @hmcts/third-party-subscription-fulfilment | 100% |
| @hmcts/third-party-user | 99.01% |

Every changed workspace is above 80%.

## Acceptance Criteria Verification

- [~] **No high or medium reliability issues remain on `master`, and the Reliability rating moves from D to A.**
  - **Done:** every high and medium application-code issue has a code fix:
    - `libs/inactive-accounts/src/inactive-accounts/notifications.ts:77-79`
    - `libs/list-types/common/src/conversion/validators.ts:14`
    - `libs/list-types/magistrates-public-list/src/rendering/renderer.ts:171`
    - `libs/list-types/magistrates-standard-list/src/rendering/renderer.ts:300`
    - `libs/system-admin-pages/src/court-maintenance/validation.ts:12`
    - `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts:180-186`
    - `libs/system-admin-pages/src/audit-log/middleware.ts:82,95,108,113`
    - `apps/web/src/assets/js/select_all.test.ts:374`
    - `apps/api/src/server.test.ts:83-84`
    - `libs/list-types/common/src/rendering/crown-utilities.ts:82-83`

    The `apps/ui-baseline` high and medium issues are removed by `sonar-project.properties:9-10`.
  - **Missing:** confirmation of the rating on SonarCloud. That can only happen after merge and re-analysis.
- [~] **Low issues are fixed, or marked Accepted in SonarCloud with a reason (e.g. Express handler signatures).**
  - **Done:** all 10 S7781 sites are fixed (for example `libs/auth/src/cft-idam/token-client.ts:51`, `libs/system-admin-pages/src/audit-log/middleware.ts:171-172`). All 3 S7758 sites are fixed (`libs/auth/src/cft-idam/token-client.ts:55`, `libs/auth/src/crime-idam/token-client.ts:55`, `libs/system-admin-pages/src/reference-data-upload/parsers/csv-parser.ts:28`). 196 of the 201 S7503 sites are fixed, either by removing `async` (for example `libs/admin-pages/src/manual-upload/validation.ts:33`) or by adding `return await` (for example `libs/subscriptions/src/repository/queries.ts`).
  - **Missing:** the 5 remaining S7503 sites (`libs/migration/src/reverse-users/fixture-target.ts:162,224,241,264` and `libs/migration/src/users/user-migration.ts:69`) still need to be marked Accepted in SonarCloud with reasons. That can only happen after merge, and nobody has been named to do it.
- [x] **The `apps/ui-baseline` decision is made and applied.**
  - The exclusion is applied in `sonar-project.properties:9` (`sonar.exclusions`) and `:10` (`sonar.test.exclusions`), as decision 1 requires.
  - The note in the PR and the cross-reference from the maintainability ticket are still to do (`tasks.md:54`). They are process steps, not part of this criterion.
- [x] **`yarn test` and `yarn lint` pass, behaviour is unchanged, and regex changes come with unit tests for the inputs they match.**
  - `yarn lint` passes, and all 82 test tasks pass.
  - Behaviour equivalence is proven by fuzzing, apart from the deliberate email tightening that plan decision 3 sanctions.
  - Regex tests for each change:
    - `libs/inactive-accounts/src/inactive-accounts/notifications.test.ts:63-79`
    - `libs/list-types/common/src/conversion/validators.test.ts:25-56`
    - `libs/notification/src/report-email-config.test.ts:26-75`
    - `libs/system-admin-pages/src/court-maintenance/validation.test.ts:92-140`
    - `libs/list-types/common/src/rendering/date-formatting.test.ts:183-249`
    - `libs/third-party-subscription-fulfilment/src/fulfilment/service.test.ts:227-236`

## Next Steps

- [ ] Check `PI_TEAM_EMAIL` in each environment, and the stored court and location metadata emails, against the tightened regex (HIGH 3).
- [ ] Decide on the PR split (5 PRs per the plan, or 1), and write the PR description(s). Include:
  - the tightened email validation and the three paths it affects
  - the Accepted-sites table
  - a note that `apps/ui-baseline` still runs as a hosted parity check
- [ ] Name the person with SonarCloud permission to mark the 5 Accepted S7503 sites.
- [ ] Optionally address suggestions 1-4: the `callHandler` behaviour, the timing thresholds, the function order, and AAA in `validators.test.ts`.
- [ ] Commit, push and open the PR(s).
- [ ] After merge, confirm on SonarCloud that `master` has no high or medium reliability issues and a rating of A, mark the 5 sites Accepted, and update the maintainability ticket to apply the same exclusion.

## Overall Assessment

**NEEDS CHANGES**

The code is correct and well tested. I found no behaviour regressions apart from the deliberate, documented email tightening. The verdict is NEEDS CHANGES only because two acceptance criteria are partly met (both close only after merge) and because the `PI_TEAM_EMAIL` and court-email check has to happen before merge. There are no code changes I would block on.

## Fixes Applied (2026-12-31)

| Item | Status |
|---|---|
| Suggestion 1: `callHandler` helpers | Fixed. The three helpers now move on only when `next()` is called, and a handler that returns without calling `next()` ends the chain, as in Express. |
| Suggestion 2: timing assertions | Fixed. The thresholds are now 500 ms. On the same inputs the old regexes take about 1.3–1.5 s, so these tests still catch a regression. |
| Suggestion 3: module ordering | Fixed. The private `formatTo12Hour` now comes after all the exports in `date-formatting.ts`. |
| Suggestion 4: AAA in `validators.test.ts` | Fixed. The new email cases now have Arrange/Act/Assert. |
| Suggestion 5: three copies of the email regex | Each copy now has a "Keep in step with" comment naming the other two. Merging them into one shared function is a separate decision. |
| Suggestion 6: non-null assertions | Fixed. They are now `?? 0` in both token clients and in `file-compare.ts`. |
| Suggestion 7: PR shape | Open. The user still has to decide. |
| Suggestion 8: `runs.test.ts` flake | Out of scope; it needs a separate ticket. |
| High 1–3 | Open. These are the pre-merge `PI_TEAM_EMAIL` and court-email checks, and the post-merge SonarCloud rating check and Accept marking. None can be fixed in code. |

After the fixes, lint is clean. Tests pass in `apps/web` (the three helper suites), `list-types/common`, `notification`, `system-admin-pages`, `auth`, `ui-baseline` and both magistrates list types. `yarn build` passes (79/79).
