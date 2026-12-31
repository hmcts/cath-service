# Tasks: #1898 Fix SonarCloud reliability issues on master

## Implementation Tasks

### PR 1: ReDoS, unhandled promises, broken assertions

- [x] `libs/inactive-accounts/src/inactive-accounts/notifications.ts`: replace `url.replace(/\/+$/, "")` in `serviceUrl` with a trailing-slash loop
- [x] `notifications.test.ts`: add cases for no trailing slash, one, several, and an inner path with a trailing slash (scenario 1)
- [x] `libs/list-types/common/src/conversion/validators.ts`: replace `EMAIL_PATTERN` with the tightened linear regex `/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/`; remove the unused `EMAIL_PATTERN` re-export from `src/index.ts`
- [x] `validators.test.ts`: add the accept/reject table, including the newly rejected `a@b..c`, `a@.b.c` and `a@b.c.`, plus a pathological-input timing test (scenario 2)
- [x] `libs/notification/src/report-email-config.ts`: apply the same regex, and add the accept/reject tests through its public function (scenario 3)
- [ ] Check the `PI_TEAM_EMAIL` value in each environment against the tightened regex
- [x] `libs/list-types/common/src/rendering/date-formatting.ts`: add the exported `compactMeridiem(raw, { dropZeroMinutes })` helper and export it from `src/index.ts`
- [x] `date-formatting.test.ts`: add the default and `dropZeroMinutes` tables, covering U+202F, U+00A0, several spaces, no-whitespace uppercase, non-am/pm, empty and pathological input (scenario 4)
- [x] `libs/list-types/magistrates-public-list/src/rendering/renderer.ts`: use `compactMeridiem(raw, { dropZeroMinutes: true })` in `formatPublicationTime`
- [x] `libs/list-types/magistrates-standard-list/src/rendering/renderer.ts`: use `compactMeridiem(raw)` in `formatAmPmTime`
- [x] Both renderer test files: add or confirm on-the-hour and non-zero-minute sittings in GMT and BST (scenario 5)
- [x] `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts`: rewrite `toLocalDateTimeString` without a regex (slice the base and millis, then trim trailing zeros)
- [x] `service.test.ts`: extend the `it.each` with `.100`, `.010`, `.001`, `.500` with non-zero seconds, and midnight (scenario 6)
- [x] `libs/system-admin-pages/src/audit-log/middleware.ts`: prefix the four `logCompletionEntry(...)` calls with `void`; drop `async` from the returned middleware function
- [x] `middleware.test.ts`: when `logAction` rejects, check json, send, render-with-errors and redirect (logged, response still sent, no unhandled rejection) (scenario 7)
- [x] `apps/web/src/assets/js/select_all.test.ts`: change the "no select-all checkboxes" test to `await expect(loadSelectAllScript()).resolves.toBeUndefined()` (scenario 8)
- [x] `apps/api/src/server.test.ts`: type the port as `number | string`, move the assertion out of the `listen` mock to `toHaveBeenCalledWith("4000", expect.any(Function))`, and assert that `process.exit` was not called (scenario 9)
- [x] `libs/system-admin-pages/src/court-maintenance/validation.ts:11` (S8786, not in the original plan): apply the same tightened `EMAIL_REGEX` `/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/`, and add the accept/reject table plus the pathological-input test through `validateCourtDetails` in `validation.test.ts`
- [ ] Run `yarn test` and `yarn lint`; open PR 1, calling out the tightened email validation in the description

### PR 2: Mechanical fixes

- [x] `libs/list-types/common/src/rendering/crown-utilities.ts:82-83`: change `parseInt` to `Number.parseInt`
- [x] S7781: convert each `replace(/…/g, …)` site to `replaceAll`. Use a string argument for literal patterns, and keep the regex with `g` for classes, quantifiers and captures. Check that no `$` replacement is affected. Work from the SonarCloud issue list, package by package, as in plan 2.4. Done for the 10 S7781 sites in `sonar-issues.tsv` (the authoritative list); the other `replace(/…/g)` calls in plan 2.4 are not flagged by Sonar and were left as they are.
- [x] S7758: change `charCodeAt` to `codePointAt` in `libs/auth/src/cft-idam/token-client.ts`, `libs/auth/src/crime-idam/token-client.ts` and `libs/system-admin-pages/src/reference-data-upload/parsers/csv-parser.ts`
- [x] S7758: change `letter.charCodeAt(0)` to `letter.codePointAt(0)!` in `apps/ui-baseline/core/compare/file-compare.ts:319` (`byCell`)
- [x] Add or confirm tests for `parseJwt` with a UTF-8 payload (both clients), `csv-parser` with and without a BOM, and `formatPddaSittingTime` (scenario 10)
- [ ] Run `yarn test` and `yarn lint`; open PR 2

### PR 3: S7503 (one PR per package group)

- [x] Policy: fix every issue that can be fixed. Mark an issue Accepted only when fixing it would change behaviour (throw-before-return, interface signatures), and record the reason
- [ ] Confirm who has SonarCloud permission to mark issues Accepted
- [x] 3a `apps/web`: remove `async` from flagged controllers with no `await`, and drop the `Promise<…>` annotations
- [x] 3a: update the `callHandler` test helpers (manual-upload*, non-strategic-upload*, the `(system-admin)` list-type pages) to resolve when the handler result is not a Promise; convert any controller `.rejects` tests (for example `pending-subscriptions/index.test.ts:162`) or keep that handler `async` (scenario 11)
- [x] 3a: run the `apps/web` tests and lint (PR not opened yet)
- [x] 3b `libs/system-admin-pages`: same process; run the package tests (scenario 11) (PR not opened yet)
- [x] 3c `libs/subscriptions`: use `return await` for functions returning a Prisma promise; keep `async` where tests use `.rejects`; remove it elsewhere; run the package tests (scenario 11) (PR not opened yet)
- [x] 3d remaining packages: same process; run the tests (scenario 11) (PR not opened yet)
- [ ] Mark the remaining S7503 issues Accepted in SonarCloud (5 sites; none in apps/web):
  - `libs/migration/src/reverse-users/fixture-target.ts:162` `addPiUser`, `:224` `updateAccount`, `:241` `postSubscription`, `:264` `putListTypes`: the signature is required by the OgCathTarget interface (`Promise<OgWriteResult/OgCreateResult>`); the `PipUnavailableError` throw must surface as a rejection, and there is nothing to await
  - `libs/migration/src/users/user-migration.ts:69` `async function* inBatches`: must be an async generator, because the `AsyncIterable<T[]>` contract is consumed via `[Symbol.asyncIterator]()` in run-executor.ts
- [ ] List the Accepted sites (file, line, reason) in the PR 3 description

### PR 4: `apps/ui-baseline` (exclude)

- [x] Add `apps/ui-baseline/**` to `sonar.exclusions` and `sonar.test.exclusions` in `sonar-project.properties`
- [ ] Note in the PR that the excluded code still runs as a hosted parity check, and reference this ticket from the maintainability ticket so it applies the same exclusion
- [ ] Run `yarn test` and `yarn lint`; open PR 4

### Verify

- [ ] After all merges, check SonarCloud `master`: no high or medium reliability issues, Reliability rating A, and every remaining low issue Accepted with a reason
