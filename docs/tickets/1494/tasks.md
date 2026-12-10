# Tasks: #1494 LaunchDarkly kill switches for outbound channels

## Implementation Tasks

### Shared lib
- [x] Create `libs/feature-flags`. It needs:
  - `package.json`: `@hmcts/feature-flags`, exports `.` only, the standard scripts, and `@launchdarkly/node-server-sdk` pinned to `9.13.1`
  - `tsconfig.json`
  - `src/index.ts`
- [x] Add `"@hmcts/feature-flags": ["libs/feature-flags/src"]` to the root `tsconfig.json` paths.
- [x] Move `libs/system-admin-pages/src/feature-flags/launch-darkly.ts` to `libs/feature-flags/src/launch-darkly.ts`, then:
  - read `CATH_LD_KEY` when called, not when the module loads
  - cache the `init` promise so only one client is created
  - keep the client when initialisation times out
  - add a `fallback` argument to `isFeatureEnabled`, defaulting to `false`
  - add an internal `evaluateFlag` using `variationDetail`, which returns `{ value, isFallback }`
  - catch errors thrown by `variation`
  - add `closeFeatureFlags()`
- [x] Add `libs/feature-flags/src/outbound-channel.ts` with:
  - the `OUTBOUND_CHANNEL` constants (`cath-send-subscription-emails`, `cath-send-third-party-publications`, `cath-send-courtel`, `cath-send-media-application-emails`)
  - the `OUTBOUND_FLAG_DEFAULT` fallback (`on` or `off`, with unset or invalid treated as `off`) for the first three channels; `cath-send-media-application-emails` always falls back to `true`
  - `canSendOnChannel(channel, logContext)`, which uses the `{ kind: "service", key: "cath-service" }` context and logs `[OutboundSuppressed]` with `reason: "flag-off" | "flag-unavailable"`
- [x] Export `isFeatureEnabled`, `closeFeatureFlags`, `OUTBOUND_CHANNEL` and `canSendOnChannel` from `src/index.ts`.
- [x] Write `launch-darkly.test.ts`, scenarios 1 to 6: no key, flag value, init timeout reuses the client, concurrent init, `variation` throws, close and re-init.
- [x] Write `outbound-channel.test.ts`, scenarios 7 to 10a: flag on, flag off logged, unavailable with default off, unavailable with `OUTBOUND_FLAG_DEFAULT=on`, account emails fall back to send.

### Re-point the existing caller
- [x] In `libs/system-admin-pages`:
  - delete `src/feature-flags/`
  - remove the `isFeatureEnabled` export from `src/index.ts`
  - drop the LaunchDarkly dependency from `package.json` and add `@hmcts/feature-flags: workspace:*`
- [x] Update `pages/third-party-subscribers/[id]/subscriptions/manage/index.ts` and `index.test.ts` to import and mock `@hmcts/feature-flags` (scenario 19).

### Gate the sending points
- [x] In `libs/notifications`:
  - add the dependency
  - in `notification-service.ts`, gate `sendLocationAndCaseSubscriptionNotifications` and `sendListTypePublicationNotifications` after the recipients are resolved (and only when there are some), returning `skipped: n`, `sent: 0` and `notifiedUserIds: []`
  - gate `sendSubscriptionDeletedNotification` after its empty check
- [x] Write unit tests in `notification-service.test.ts`, scenarios 11 to 13. Each covers flag on, flag off (`sendEmail` not called) and no recipients (flag not asked). Mock `@hmcts/feature-flags` as `true` in the existing tests.
- [x] In `libs/third-party-subscription-fulfilment`, add the dependency and gate `sendPublicationToThirdParties` (after `findSubscribers`, before `buildContentPart`) and `sendPublicationDeletionToThirdParties` (after `findSubscribers`).
- [x] Write unit tests in `fulfilment/service.test.ts`, scenarios 14 and 15: flag on, flag off (no `sendRequest`, no flat-file load) and no subscribers.
- [x] In `libs/legacy-third-party-fulfilment`, add the dependency and gate `sendThirdPartyPublications` and `sendThirdPartyDeletion` after `findSubscribersByListType`, before `buildPushHeaders`. Write no push log row when suppressed.
- [x] Write unit tests in `src/service.test.ts`, scenarios 16 and 17: flag on, flag off (no `pushWithRetry`, no push log) and no subscribers.
- [x] Add a `vi.mock("@hmcts/feature-flags")` returning `true` to the existing suites that now reach the gates: `libs/publication` processing tests, `libs/system-admin-pages/src/delete-court`, and the `apps/web` remove-list and upload-summary tests if they don't already mock the sending libs.
  - Not needed: every one of these suites already mocks the sending libs (`@hmcts/notifications`, `@hmcts/third-party-subscription-fulfilment`, `@hmcts/legacy-third-party-fulfilment`, `@hmcts/notification`), so none reach the real gate. All pass unchanged.
- [x] In `libs/notification`, add the dependency and gate `sendMediaRejectionEmail`, `sendMediaNewAccountEmail` and `sendMediaDuplicateAccountEmail` with `cath-send-media-application-emails`. Return without calling Notify when suppressed. Leave `sendSystemAdminNotification` ungated.
- [x] Write unit tests in `govuk-notify-service.test.ts` (scenario 17a): flag on calls Notify, flag off doesn't and resolves without throwing. Mock `@hmcts/feature-flags` as `true` in the existing media-applications approve/reject tests if they reach the real lib.
  - The approve/reject tests mock `@hmcts/notification`, so no extra mock was needed.

### Crons
- [x] Add `@hmcts/feature-flags: workspace:*` to `apps/crons/package.json`, and call `closeFeatureFlags()` in the `finally` of `apps/crons/src/index.ts`, catching and logging any close error.
- [x] Check whether PR #1306 has merged. If it has, rebase onto it: call `closeFeatureFlags()` alongside its `closeConnections()`, and keep its crons and api helm secrets (Courtel, Notify, Redis, storage) next to the new LaunchDarkly secret.
  - Not merged (PR #1306 still open): no rebase needed. Built against master; whichever PR merges second does the rebase.
- [x] Write `apps/crons/src/index.test.ts` (scenario 18): `closeFeatureFlags` is called after a successful script run and again after a script throws.

### Helm and config
- [x] Add the `cath-ld-sdk-key` secret (alias `CATH_LD_KEY`) and `OUTBOUND_FLAG_DEFAULT: 'off'` to `apps/web/helm/values.yaml`, `apps/api/helm/values.yaml` and `apps/crons/helm/values.yaml`.
- [x] Add `cath-ld-sdk-key` to the `cath-web` keyVaults list in `helm/cath-service/values.preview.template.yaml`, and check that `apps/web/helm/values.yaml.test.ts` passes.
- [x] Add `OUTBOUND_FLAG_DEFAULT=on` to both `webServer` commands in `e2e-tests/playwright.config.ts`, and add it to the local `.env`.

### Out-of-repo prerequisites (track, not code)
- [ ] Check that the Flux overlays in `cnp-flux-config` don't override the new helm values.
- [ ] Create the four boolean flags by hand in the LaunchDarkly project, and set each environment's value: the first three off until cut-over, `cath-send-media-application-emails` on. List them in the PR description and the cut-over runbook (see plan, "LaunchDarkly flag setup").
- [x] Gate the inactive-account emails in `processInactiveAccounts` with a new `cath-send-inactive-account-emails` channel that follows `OUTBOUND_FLAG_DEFAULT`. Check once per run, only when a step has a user to email. When suppressed, skip the email steps and media-deletion (keep the account); admin and IDAM deletions still run.
- [x] Gate the media application report in `runMediaApplicationReport` with `cath-send-media-application-emails`. When suppressed, neither send the report nor delete applications.
- [x] Rename the `cath-send-account-emails` flag key to `cath-send-media-application-emails` (`ACCOUNT_EMAILS` to `MEDIA_APPLICATION_EMAILS`).
- [ ] In LaunchDarkly, create `cath-send-media-application-emails` (Test on, Production on) and `cath-send-inactive-account-emails` (Test on, Production off). Archive `cath-send-account-emails` once no deployed code reads it.
- [ ] Cut-over runbook: suspend `pip-account-management-inactive-verification-cron` on both production clusters in `sds-flux-config` in the same window as turning `cath-send-inactive-account-emails` on.

### Verify
- [ ] Run `yarn lint:fix`, `yarn test`, and `yarn test:e2e` (the notification specs still pass with `OUTBOUND_FLAG_DEFAULT=on`).
  - `yarn lint:fix` and `yarn test` done. `yarn test:e2e` not run in this session.
- [ ] After deploying to AAT: check `CATH_LD_KEY` is present in the web, api and crons pods. Turn each flag off, upload, and check for an `[OutboundSuppressed]` trace in App Insights and that nothing was sent. Turn it on and check that it sends.
