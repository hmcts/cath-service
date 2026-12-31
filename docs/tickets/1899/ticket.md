# #1899: Reduce SonarCloud maintainability issues on master (961 open)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:task
**Created:** 2026-12-07T12:17:12Z
**Updated:** 2026-12-30T16:18:40Z

## Description

## Summary

Reduce the open **Maintainability** issues that SonarCloud reports on `master` for `hmcts.cath`.

- [Maintainability issues on master](https://sonarcloud.io/project/issues?id=hmcts.cath&branch=master&issueStatuses=OPEN%2CCONFIRMED&impactSoftwareQualities=MAINTAINABILITY)
- [Project overview](https://sonarcloud.io/summary/overall?id=hmcts.cath&branch=master)

As of 2026-12-07 there are **961 open maintainability issues**: 75 high, 408 medium and 478 low. 356 of them are in `apps/ui-baseline` (the UI baseline tooling) and 93 are in test files. The remaining 512 are in application code.

This is too much for one PR. Treat this ticket as the tracker and deliver it in small PRs, one per rule or per package.

## High severity (75)

| Count | Rule | Where |
|---|---|---|
| 60 | `typescript:S3776` Cognitive complexity above 15 | 16 in `apps/ui-baseline`. The worst in application code: `libs/list-types/magistrates-standard-list/src/email-summary/summary-builder.ts:30` (115), `libs/system-admin-pages/src/reference-data-upload/validation/validation.ts:7` (81), `apps/web/src/pages/(verified)/subscription-confirmation-preview/index.ts:101` (69), `libs/system-admin-pages/src/audit-log/middleware.ts:239` (68), `libs/list-types/crown-advanced-pdda-list/src/rendering/renderer.ts:10` (60), `apps/web/src/pages/(verified)/pending-subscriptions/index.ts:87` (56), `libs/list-types/magistrates-public-list/src/excel/excel-generator.ts:23` (43). The `summary-builder.ts` files across list types follow the same shape and could share a helper. |
| 7 | `typescript:S7761` Use `.dataset` over `getAttribute` | `apps/web/src/assets/js/filter-panel.ts`, `list-type-sensitivity.ts`, `search-autocomplete.ts` |
| 3 | `typescript:S7768` Use modern DOM methods (`before`/`after`) | `apps/web/src/assets/js/filter-toggle.ts`, `search-autocomplete.ts` |
| 2 | `typescript:S4123` `await` on a non-Promise | `libs/system-admin-pages/src/jurisdiction-management/service.ts:48, 64`. `validateJurisdictionFields` is synchronous, or is typed wrongly. Check which. |
| 1 | `typescript:S1994` Loop increment doesn't update the condition variable | `apps/ui-baseline/cath/journeys/third-party-subscriber.ts:85` |
| 1 | `typescript:S2004` Functions nested more than 5 levels deep | `libs/list-types/crown-daily-list/src/excel/excel-generator.ts:54` |
| 1 | `shell:S131` `case` with no default | `apps/postgres/start.sh:13` |

## Largest medium and low rules

| Count | Rule | Severity | Notes |
|---|---|---|---|
| 220 | `typescript:S9382` Promises awaited sequentially in a loop | Low | 172 in `apps/ui-baseline`, 17 in `libs/test-support`. Many are intentionally sequential (Playwright steps, ordered DB writes). Fix only where parallel is safe, and mark the rest Accepted. |
| 193 | `typescript:S7503` Async functions without async features | Medium | Same issues as in the reliability ticket. Fix them once. |
| 68 | `typescript:S3358` Nested ternaries | Medium | 36 in `apps/ui-baseline`, 24 in `apps/web` |
| 64 | `typescript:S7763` Use `export ... from` for re-exports | Low | Mechanical |
| 51 | `typescript:S5976` Group similar tests into parameterised tests (`it.each`) | Medium | Test files |
| 43 | `typescript:S4624` Nested template literals | Medium | |
| 39 | `typescript:S5906` Use the most specific assertion | Low | Test files |
| 29 | `typescript:S7781` `replaceAll()` over `replace()` with a global regex | Low | Same issues as in the reliability ticket |
| 24 | `typescript:S6594` `RegExp.exec()` over `String.match()` | Low | |
| 12 | `typescript:S2486` Exceptions should not be ignored | Low | Review each one. An empty `catch` can hide real failures. |

The rest is about 30 smaller rules with fewer than 20 issues each. See the SonarCloud link.

## Suggested order

1. All high severity issues in application code (the S3776 refactors need unit tests in place first).
2. `S2486` swallowed exceptions and `S4123` stray `await`. These can hide bugs.
3. Mechanical fixes, one PR per rule: `S7763`, `S7781`, `S6594`, `S7761`, `S7768`, `S3863`, `S6582`, `S6606`.
4. Medium readability rules, one package at a time: `S3358`, `S4624`.
5. Test-file rules: `S5976`, `S5906`.
6. `S9382`: fix the safe cases, mark the intentional ones Accepted.

## Decision needed: `apps/ui-baseline`

`apps/ui-baseline` is internal test tooling, not shipped code, and holds 356 of these 961 issues. Decide whether to add it to `sonar.exclusions` in `sonar-project.properties` or fix its issues. Make the same decision as in the reliability ticket.

## Acceptance criteria

- [ ] No high severity maintainability issues remain in application code on `master`.
- [ ] Each remaining medium or low issue is fixed or marked Accepted with a reason.
- [ ] The `apps/ui-baseline` decision is made and applied.
- [ ] Refactors keep behaviour unchanged. `yarn test`, `yarn lint` and the E2E suite pass, and complex functions have unit test coverage before they are refactored.
- [ ] The Maintainability rating on master stays at A, or improves to it.


## Comments

No comments on this issue.
