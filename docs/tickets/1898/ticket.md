# #1898: Fix SonarCloud reliability issues on master (274 open)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:task
**Created:** 2026-12-07T12:17:10Z
**Updated:** 2026-12-30T16:18:23Z

## Description

## Summary

Fix the open **Reliability** issues that SonarCloud reports on `master` for `hmcts.cath`.

- [Reliability issues on master](https://sonarcloud.io/project/issues?id=hmcts.cath&branch=master&issueStatuses=OPEN%2CCONFIRMED&impactSoftwareQualities=RELIABILITY)
- [Project overview](https://sonarcloud.io/summary/overall?id=hmcts.cath&branch=master)

As of 2026-12-07 there are **274 open reliability issues**: 27 high, 21 medium and 226 low. 71 of them are in `apps/ui-baseline` (the UI baseline tooling) and 2 are in test files. The rest are in application code.

## Breakdown by rule

| Count | Rule | Severity | Notes |
|---|---|---|---|
| 193 | `typescript:S7503` Async functions should use async features | Low | Mostly `async` page controllers with no `await` (`apps/web` 96, `libs/system-admin-pages` 31, `libs/subscriptions` 16). Remove `async`, or keep it where the Express route signature needs it and mark it Accepted. |
| 29 | `typescript:S7781` Use `replaceAll()` instead of `replace()` with a global regex | Low | Mechanical. |
| 25 | `shell:S7688` Use `[[` instead of `[` | High | All in `apps/ui-baseline/pip/*.sh` and `apps/ui-baseline/report/baseline-report.sh`. Only valid if the scripts run under bash, so check the shebang first. |
| 15 | `typescript:S8786` Regex can cause non-linear backtracking (ReDoS) | Medium | 10 in `apps/ui-baseline`. **Prioritise these 5 in application code**, which may run on user- or upload-supplied input: `libs/inactive-accounts/src/inactive-accounts/notifications.ts:77`, `libs/list-types/common/src/conversion/validators.ts:13`, `libs/list-types/magistrates-public-list/src/rendering/renderer.ts:171`, `libs/list-types/magistrates-standard-list/src/rendering/renderer.ts:299`, `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts:162` |
| 4 | `typescript:S9383` Promises should not be left unhandled | Medium | `libs/system-admin-pages/src/audit-log/middleware.ts:82, 95, 108, 113`: `logCompletionEntry(...)` is called without `await` or `.catch` in the `res.redirect`/`render`/`json`/`send` wrappers. It catches errors internally, but make that explicit (`void` or `.catch`) so a future change can't cause an unhandled rejection. |
| 4 | `typescript:S7758` Use Unicode-aware string methods | Low | |
| 2 | `typescript:S7773` Prefer `Number.parseInt` | Medium | `libs/list-types/common/src/rendering/crown-utilities.ts:82-83` |
| 1 | `typescript:S9072` Sync exception assertion given an async callback | High | `apps/web/src/assets/js/select_all.test.ts:374`. The assertion can pass without testing anything. Use `await expect(...).rejects`. |
| 1 | `typescript:S5845` Assertion compares incompatible types | High | `apps/api/src/server.test.ts:73` compares a `number` with a `string`, so the assertion can never be meaningful. |

## Suggested order

1. The ReDoS regexes in application code, the unhandled promises in the audit-log middleware, and the two broken test assertions. These could hide real defects.
2. Mechanical fixes: `replaceAll`, `Number.parseInt`, Unicode string methods.
3. `S7503` across controllers. Split it by package so PRs stay reviewable.
4. `apps/ui-baseline`. Decide whether to fix it or exclude it from analysis (see below).

## Decision needed: `apps/ui-baseline`

`apps/ui-baseline` is internal test tooling, not shipped code. Decide whether to add it to `sonar.exclusions` in `sonar-project.properties` or fix its issues. Excluding it removes 71 reliability issues (and 356 maintainability issues, see the maintainability ticket). Make the same decision in both tickets.

## Acceptance criteria

- [ ] No high or medium reliability issues remain on `master`, and the Reliability rating moves from **D** to **A**.
- [ ] Low issues are fixed, or marked Accepted in SonarCloud with a reason (e.g. Express handler signatures).
- [ ] The `apps/ui-baseline` decision is made and applied.
- [ ] `yarn test` and `yarn lint` pass, and behaviour is unchanged. Regex changes come with unit tests for the inputs they match.


## Comments

No comments on this issue.
