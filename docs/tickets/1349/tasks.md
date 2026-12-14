# Tasks: #1349 Communication banner: user communication table, data access and frontend display

## Implementation Tasks

### Schema
- [x] T1. Create `libs/postgres-prisma/prisma/schema/user-communication.prisma` with the `UserCommunication` model from plan §2. The table is `user_communication` with snake_case `@map`s, the arrays default to `[]`, and there is an `@@index([communicationType])`.
- [x] T2. Run `yarn db:migrate:dev --name add_user_communication` and commit `apps/postgres/prisma/migrations/<timestamp>_add_user_communication/migration.sql`. Run `yarn db:generate`. Do not touch `generate-seed-sql.ts` or `seed.ts`.

### Lib `@hmcts/user-communication`
- [x] T3. Scaffold `libs/user-communication/`: `package.json` (`"."` export only, `vitest run`, dependency `@hmcts/postgres-prisma`) and `tsconfig.json`. Add `"@hmcts/user-communication": ["libs/user-communication/src"]` to the root `tsconfig.json` paths and `"@hmcts/user-communication": "workspace:*"` to `apps/web/package.json`. Run `yarn install`.
- [x] T4. `src/user-communication/model.ts`: `COMMUNICATION_TYPES` const, `CommunicationType`, `CommunicationMessage`.
- [x] T5. `src/user-communication/queries.ts`: `findAllUsersCommunications`, `findCommunicationsForUser` (OR branches only for defined role and provenance, no query when neither is set), `findCommunicationsForLocation` (JURISDICTION branch only when sub-jurisdictions exist). Use `select` message/welshMessage and `orderBy` createdAt asc. Add `queries.test.ts` with mocked Prisma, covering scenario S6.
- [x] T6. `src/user-communication/message-cache.ts`: `createTtlCache(load, ttlMs)` with in-flight promise sharing, a 1 s load timeout and a short negative cache for failures (see Fixes applied). Read the TTL from `USER_COMMUNICATION_CACHE_TTL_MS` (default 60000, `0` disables, invalid falls back). Add `message-cache.test.ts` using fake timers, covering scenario S7.
- [x] T7. `src/user-communication/service.ts`: `getAllUsersMessages` (cached rows), `getUserMessages` and `getLocationMessages`. Add localisation with Welsh to English fallback and trim/drop of blank messages. Catch errors, log without user data, and return `[]`. Add `service.test.ts` covering scenarios S4 and S5 (fallback and blank handling).
- [x] T8. `src/communication-banner-middleware.ts`: set `res.locals.communicationMessages` from `getAllUsersMessages(res.locals.locale || "en")` and always call `next()`. Add `communication-banner-middleware.test.ts` covering scenario S4.
- [x] T9. `src/index.ts`: export `communicationBannerMiddleware`, the three service functions, `COMMUNICATION_TYPES` and the types.

### Shared layout (web-core)
- [x] T10. Add `communicationBanner: { title: "Important" }` to `libs/web-core/src/locales/en.ts` and `{ title: "Pwysig" }` to `cy.ts`. Create `libs/web-core/src/views/components/communication-banner.njk` (one `govukNotificationBanner`, `titleId: "communication-banner-title"`, one autoescaped `<p class="govuk-body">` per message, nothing rendered when the list is empty or undefined). Add `communication-banner.njk.test.ts` covering scenario S5: escaping, multiple messages in one banner and in order, Welsh title, absent when empty or undefined, locale key parity.
- [x] T11. `libs/web-core/src/views/layouts/base-template.njk`: override `{% block main %}`, reproduce the govuk `<main>` element (`mainClasses`, `mainLang`, `mainAttributes`), include the partial first, then the existing `{% block content %}`. Extend `base-template.njk.test.ts`: `main#main-content` is still present, the banner is inside `main` before the page content, and it still renders when a child template overrides `content`.

### Web app composition and controllers
- [x] T12. `apps/web/src/pages/(public)/summary-of-publications/index.ts`: after the `getLocationById` guard, pass `communicationMessages: [...(res.locals.communicationMessages ?? []), ...(await getLocationMessages(location, locale))]`. Extend `index.test.ts`: venue and jurisdiction messages are appended, only the all-users messages render when the lookup returns `[]`, and there is no lookup on the `/400` paths.
- [x] T13. `apps/web/src/app.ts`: dynamically import `communicationBannerMiddleware` from `@hmcts/user-communication` and register it after `sessionTimeoutMiddleware`, before the page routers and error handlers.
- [x] T14. `apps/web/src/pages/(verified)/account-home/index.ts`: append `getUserMessages(req.user, locale)` to `communicationMessages`. Extend the controller tests: messages are appended, and the page renders when the lookup returns `[]`.
- [x] T15. Make the same change in `(admin)/admin-dashboard/index.ts` and `(system-admin)/system-admin-dashboard/index.ts`, using `res.locals.locale` for banner messages. Extend both `index.test.ts` files the same way as T14.
- [x] T16. Run a manual local check. Insert ALL_USERS, USER_ROLE and VENUE rows with the SQL in plan §2 and confirm the banners show and disappear as expected (with `USER_COMMUNICATION_CACHE_TTL_MS=0`), in `en` and `?lng=cy`. Then delete the rows.

### Test support
- [x] T17. `libs/test-support/src/routes/test-support/user-communications.ts`: `POST` creates a row. Return 400 for an unknown `communicationType` or an empty `message`, and 201 with `{ id }` otherwise. Add a co-located test covering scenario S8.
- [x] T18. `libs/test-support/src/test-data-cleanup.ts` and `routes/test-support/cleanup-stale.ts`: delete `user_communication` rows whose `message` starts with the prefix. Extend their tests to cover scenario S8.

### E2E
- [x] T19. Add `createTestUserCommunication()` to `e2e-tests/utils/test-support-api.ts` (it prefixes the message). In `e2e-tests/playwright.config.ts`, add an `isolated` project (`testMatch: "isolated/**"`, not fully parallel, `workers: 1`, and no `dependencies`, because Playwright ignores `--grep-invert` for dependency projects), add `testIgnore` for `isolated/**` to `chromium`, and add `USER_COMMUNICATION_CACHE_TTL_MS=0` to both web server commands. `test:e2e` and `test:e2e:all` run chromium and then isolated as separate invocations through `run-with-credentials.js --sequential-projects=chromium,isolated`.
- [x] T20. `e2e-tests/tests/summary-of-publications-communication-banner.spec.ts`: one journey for scenario S3, using a test sub-jurisdiction and courts A, B and C, with the VENUE and JURISDICTION banners, Welsh and axe checks.
- [x] T21. `e2e-tests/tests/isolated/communication-banner.spec.ts`: one journey for scenario S1 (all-users banner on `/`, `/search`, a summary page and a 404, plus Welsh, English fallback and axe) and one journey for scenario S2 (role and provenance banners on account-home and system-admin-dashboard only, plus Welsh and axe). Use `expect(...).toPass` polling longer than the TTL when running against a deployed URL.
- [x] T22. `e2e-tests/tests/verified-user/account-home.spec.ts`: scope the "no banner" and "Important"/"Pwysig" region assertions to the verified banner's text so that live communications do not break them (scenario S9).

### Finish
- [x] T23. From the repo root, run `yarn lint:fix`, `yarn test` and `yarn test:coverage` (above 80% on the new lib), then `yarn test:e2e` for the new specs. Confirm the migration applies cleanly from an empty DB with `yarn db:drop` then `yarn db:migrate`.


## Verification notes (2026-12-09)
- `yarn db:drop` + `yarn db:migrate` was not run, to avoid wiping the local DB. The migration was applied with `db:migrate:dev` and the table was checked with `\d`.
- Running E2E locally, the system-admin step of the isolated S2 journey needs `SSO_TEST_SYSTEM_ADMIN_*` credentials, which are not set locally. The rest of the journeys pass.
- `apps/web/src/server.test.ts` fails locally only because git-ignored dev certificates exist in `apps/web/certs`. This is unrelated to this change.

## Fixes applied (2026-12-10)
Fixes for the findings in `review.md`:
- CRITICAL 1: removed `dependencies: ["chromium"]` from the `isolated` project and gave it `workers: 1`. `run-with-credentials.js` takes `--sequential-projects=chromium,isolated` and runs one `playwright test --project=<name> --pass-with-no-tests` invocation per project, in order, with the same filters. Both always run, and the exit code reports a failure in either. `test:e2e`, `test:e2e:all` and `test:e2e:headed` use it. The isolated run writes `junit-results-isolated.xml`, `playwright-report/isolated/` and `test-results/isolated/` (via `E2E_OUTPUT_NAME`). The CI report steps now read `junit-results*.xml`. `--list --grep-invert "@nightly"` now lists 89 tests (87 chromium + 2 isolated), with none tagged `@nightly`. It listed 289 before.
- HIGH 1: every all-users assertion in `isolated/communication-banner.spec.ts` now polls for `ALL_USERS_TIMEOUT_MS`. The deployed test timeout went up to 360 s.
- HIGH 2: `createTtlCache` now takes a `fallback`. It rejects a load that takes longer than 1 s, and after a failure it serves the fallback (`[]`) for `min(ttl, 10 s)` before retrying. Covered by fake-timer unit tests.
- HIGH 3 (Welsh `hiddenTitleSuffix`): not done. The placeholder stays until the translation arrives.
- HIGH 4: `base-template.njk` leaves the banner out when `errors`, `error` or `errorList` is set. These are the variables pages use to gate `govukErrorSummary`. Covered by base-template tests.
- Suggestion 1: the middleware is now registered after the location and public-pages API routers. The `app.test.ts` ordering test was updated.
- Suggestion 2: summary-of-publications runs `getLocationMessages` in parallel with `getLocationMetadataByLocationId`.
- Suggestion 3: added a test that `mainClasses`, `mainLang` and `mainAttributes` reach `<main>`. `renderChild` now uses cheerio `load`.
- Suggestion 4 (`lang="en"`): skipped, because it is a site-wide issue.
- Suggestion 5: dropped the `CommunicationType` and `CommunicationMessage` exports from `index.ts`.
- Suggestion 6: the test-support POST now rejects a `message` or `welshMessage` longer than 1,000 characters.
