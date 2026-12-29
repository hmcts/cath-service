# Code Review: Issue #1494

## Summary

The change adds a shared lib, `@hmcts/feature-flags`. It holds the LaunchDarkly helper moved out of `system-admin-pages` and a `canSendOnChannel` gate. The gate sits in four channels: subscription emails, OAuth third-party pushes, Courtel pushes and media account emails. Each gate runs once per batch, after the recipients are known and before any payload is built. There is one `[OutboundSuppressed]` warn line per suppressed batch. `CATH_LD_KEY` is wired into the web, api and crons helm values, and crons close the client in `finally`.

The library code is good. The init promise is cached, env vars are read when the helper is called, a client that times out is kept, `variationDetail` is wrapped so it never throws into a send path, and the `ERROR` reason drives the `flag-unavailable` log. All 7 changed workspaces pass their tests, typecheck and lint, and every one is above 80% statement coverage.

The problem is in deployment configuration, not in the code. `OUTBOUND_FLAG_DEFAULT: 'off'` is set only in the base chart values. Every pipeline-deployed environment inherits it, and nothing turns the channels on for the environments where the deployed E2E suite runs. This breaks deployed E2E as soon as it is merged (see CRITICAL 1).

Commands run:
- `vitest run --coverage` in each changed workspace
- `tsc --noEmit` for each changed package
- `biome check` on the changed paths
- the web helm parity test `apps/web/helm/values.yaml.test.ts`, which passes (9 tests)

## 🚨 CRITICAL Issues

### 1. Deployed E2E on preview and AAT fails once this merges, and the planned LaunchDarkly values keep it failing

**Files:**
- `apps/web/helm/values.yaml:58`
- `apps/api/helm/values.yaml:20`
- `apps/crons/helm/values.yaml:16`
- `helm/cath-service/values.preview.template.yaml` (no override)
- `helm/cath-service/values.template.yaml` (no override)
- `e2e-tests/playwright.config.ts:47-48`

**Problem.** I checked the claim myself and it holds:
- `job.helm-deploy.yml:115-131` deploys preview with `values.preview.template.yaml`, and aat, demo, ithc and perftest with `values.template.yaml`. Neither template sets `OUTBOUND_FLAG_DEFAULT`, so both inherit `'off'` from the subchart defaults.
- Preview mounts the **aat** Key Vault (`job.helm-deploy.yml:117`), so preview and AAT read the same `cath-ld-sdk-key`, and therefore the same LaunchDarkly environment.
- `workflow.main.yml:90-101` runs `e2e-stage` against AAT. `workflow.preview.yml:84-88` runs it against every PR preview.
- `job.e2e-test.yml:68` exports `GOVUK_NOTIFY_API_KEY`, so the Notify specs are **not** skipped.
- `playwright.config.ts:37` sets `webServer` to `undefined` when `deployedWebUrl` is set. The `OUTBOUND_FLAG_DEFAULT=on` added at lines 47-48 therefore only affects local and CI-service runs. It has no effect on deployed runs.
- These non-`@nightly` specs wait for a sent notification:
  - `e2e-tests/tests/api/subscription-notifications.spec.ts:126` and `:170`, through `waitForSentNotification` at `:57-63`, which expects `status === "Sent"`
  - `e2e-tests/tests/api/blob-ingestion-notifications.spec.ts:43`, which needs a row with `govNotifyId`
  - `e2e-tests/tests/admin/non-strategic-upload.spec.ts:288` also waits for a notification with `govNotifyId`
  - `manual-upload.spec.ts:363` is `@nightly` and is affected the same way

**What happens.**
- **Before the flags exist in LaunchDarkly:** the evaluation reason is `ERROR` (`FLAG_NOT_FOUND`), so `isFallback` is true. The fallback reads `OUTBOUND_FLAG_DEFAULT`, which is `'off'`. `notification-service.ts:852-855` returns `buildSuppressedResult` and no `notification_audit_log` row is written. The specs time out.
- **After the flags exist:** plan "LaunchDarkly flag setup" (`plan.md:204-209`) says to set `cath-send-subscription-emails` "off until cut-over" in every environment. That keeps the Test environment, which preview and AAT share, suppressing too.

The plan's own statement that "the existing notification E2E specs keep passing" (`plan.md:90`, `plan.md:286`) is only true for the local `webServer`.

**Impact.**
- This PR's own preview E2E check fails, and so does every later PR's.
- The AAT `e2e-stage` run on master fails on every merge.
- Promotion is not blocked, because it gates on smoke only (`workflow.main.yml:106-108`) and the smoke specs don't check notifications. But the E2E signal is lost until someone changes LaunchDarkly.
- Third-party and Courtel pushes are suppressed silently in non-prod too, which hides regressions there.

**Solution.** Pick one of these and record it in plan.md:
- **(a), preferred.** Set `OUTBOUND_FLAG_DEFAULT: "on"` in the `environment` block of `cath-web`, `cath-api` and `cath-crons` in both `helm/cath-service/values.preview.template.yaml` and `helm/cath-service/values.template.yaml`. These templates are used only by the pipeline. Prod is deployed by Flux from the base chart values, so it keeps `'off'`. If demo should behave like prod, resolve it per environment in `job.helm-deploy.yml`, as it already does for `ENABLE_TEST_SUPPORT`, rather than hard-coding it. Then extend `values.yaml.test.ts` to assert the template value, so this can't regress.
- **(b)** Make creating the three flags, with the Test environment set **on**, a merge prerequisite, and correct the plan table to give values per environment (on in the Test environment, off in prod until cut-over). This depends on LaunchDarkly state outside the repo, and still fails whenever the flags are missing, so (a) is safer.

Either way, the flag table in the PR description and runbook must not say "off" for the environment that preview and AAT use.

## ⚠️ HIGH PRIORITY Issues

### 1. ~~`cath-ld-sdk-key` must exist in every cath Key Vault before merge, or pods will not start~~ — RESOLVED: confirmed present in every cath Key Vault (aat, demo, ithc, perftest, prod)

**Files:**
- `apps/web/helm/values.yaml:129`
- `apps/api/helm/values.yaml:48`
- `apps/crons/helm/values.yaml:25`
- `helm/cath-service/values.preview.template.yaml:137`

The secret is not provisioned by Terraform: nothing in `infrastructure/*.tf` creates it. It was created by hand, like the PIP scopes. With the HMCTS chart's Key Vault CSI mount, a secret named in `keyVaults` that doesn't exist makes the pod fail to mount, and it stays in `ContainerCreating`.

This applies to:
- the aat vault, which preview also uses
- demo, ithc and perftest
- prod, which Flux deploys from these same base values

Note that ticket #301 records the key as `cath-ld-key` in `pip-ss-kv-stg`. That is a different secret name and a different vault from the `cath-ld-sdk-key` in `cath` that refinement agreed.

This can't be checked from code. Before merging, confirm that the secret exists in each `cath-<env>` vault, prod included. Also check the `cnp-flux-config` overlays: tasks.md:369 is still unchecked.

### 2. AC 1 is partial: the flags and per-environment SDK keys are outside the repo

The code reads the four keys (`libs/feature-flags/src/outbound-channel.ts:3-8`), and the SDK streams flag updates, so no deployment is needed to switch a channel. But the flags don't exist in LaunchDarkly yet (tasks.md:370 unchecked), and the per-environment SDK keys are unverified. From code alone this can only ever be partial.

### 3. AC 3 is partial: web, api and crons are wired, but not checked in a deployed environment

- The gates live in the shared libs.
- The key is wired in all three charts.
- Crons close the client (`apps/crons/src/index.ts:37`).

However:
- Crons send nothing today: the sending crons arrive with #1306, which isn't merged.
- tasks.md:373-375 shows that `yarn test:e2e` was not run, and the AAT pod and App Insights checks are not done.

"Works in crons" is shown by unit test only. This can't be fully met from code.

## 💡 SUGGESTIONS

1. **The subscription-emails flag is evaluated twice per publication.**
   - `sendPublicationNotificationsForArtefact` calls `sendLocationAndCaseSubscriptionNotifications` and then `sendListTypePublicationNotifications` (`libs/publication/src/processing/service.ts:664`, `:689`). Each one asks the flag (`notification-service.ts:852`, `:694`).
   - When suppressed, this gives two `[OutboundSuppressed]` lines per publication.
   - A flip between the two calls can split one publication: location subscribers are suppressed while list-type subscribers are sent. And because the suppressed result has `notifiedUserIds: []`, users who are both location and list-type subscribers get the list-type email.
   - This is acceptable for a kill switch, but say so in the runbook, or evaluate once in `sendPublicationNotificationsForArtefact` and pass the result down.
2. **Flat-file blob read before the gate.** `loadFlatFileAttachment` (`libs/publication/src/processing/service.ts:644`) downloads the flat file before either subscription gate runs, so a suppressed flat-file publication still reads the blob. Either move the read after the gate, or accept it and note it against plan decision 3 ("before it builds any payload").
3. **Some suppression logs have no traceable ID.**
   - Account-email suppressions log only `operation` (`libs/notification/src/govuk-notify-service.ts:30`, `:56`, `:81`).
   - `subscription-deleted` logs only `recipientCount` (`notification-service.ts:426`).
   - Add a non-PII identifier (the media application ID, or the location ID) so the cut-over trace can tie a line to an action.
4. **Race in `closeFeatureFlags`.** It sets `clientPromise = null` only after `await clientPromise` (`libs/feature-flags/src/launch-darkly.ts:35-37`). A `getClient()` call during that await gets the client that is about to close. Capture the promise into a local and clear the shared value first. This is low risk, because only crons call it, and only in `finally`.
5. **The existing radio-button flag now goes live.** Wiring `CATH_LD_KEY` means `third-party-subscriptions-radio-buttons` (`manage/index.ts:46`) is evaluated for real for the first time in deployed environments. Until now it has always been `false`, which means dropdown. Check its value in each LaunchDarkly environment before merging, so the manage page doesn't change unexpectedly.
6. **First-call init latency in web.** The first gated call in each pod waits for `waitForInitialization`, up to 5 seconds. API ingestion runs `processPublication` fire-and-forget (`libs/api/src/blob-ingestion/repository/service.ts:166`), so API latency is unaffected. Web upload-summary and remove-list requests may wait. If that shows up, start initialising at app startup. This is optional (YAGNI).
7. **Missing unit test for the throw case.** Add a single test that `canSendOnChannel` resolves (never rejects) when `evaluateFlag` rejects. It can't reject today, but the test locks in the "never throws into a send path" contract at the public surface.

## ✅ Positive Feedback

- **Client lifecycle is fixed properly** (`launch-darkly.ts:40-68`):
  - The init promise is cached, so concurrent first calls create one client.
  - A client that times out is kept instead of leaked.
  - The key is read when the helper is called, so it sees secrets that `getPropertiesVolumeSecrets` loads later.
- **Errors are handled in one place.** `evaluateFlag` uses `variationDetail` and treats an `ERROR` reason or a non-boolean value as unavailable. That cleanly separates `flag-off` from `flag-unavailable` in the log (`outbound-channel.ts:18`).
- **The gates are in the right place.** Every gate comes after the empty-recipient early return and before payload work:
  - `buildContentPart` in OAuth (`fulfilment/service.ts:47-58`)
  - `buildPushHeaders` and the push log in Courtel (`legacy-third-party-fulfilment/src/service.ts:75-85`)
  - `buildCaseValueMapFromSubscriptions` and the audit rows in Notify (`notification-service.ts:694-702`)
- **OAuth deletions no longer ask the flag for nothing.** They now return early when there are no subscribers (`fulfilment/service.ts:91-93`).
- **The suppressed result doesn't corrupt callers.** `buildSuppressedResult` reports `skipped: n, sent: 0, failed: 0`, so the `notificationsSent` and `notificationsFailed` counts in `processPublication` stay correct, and no `notification_audit_log` rows are written.
- **The media approve and reject flow still completes.** A suppressed account email resolves to `undefined`, as a successful send does, and the fallback for that channel is always send.
- **No PII in suppression logs.** Only IDs, counts, channel and operation are logged.
- **Correct dependency handling.**
  - The SDK is pinned to `9.13.1`.
  - Imports are ESM with `.js` extensions.
  - Module ordering follows CLAUDE.md.
  - The few comments explain why, not what.
  - `.turbo` and `coverage` are git-ignored.
- **Good tests.** They follow AAA and assert behaviour: the sender is not called, no push log is written and no flat file is loaded. They don't just assert that the mock was called. Each gated function has flag-on, flag-off and no-recipient cases.

## Accessibility and GOV.UK Design System

N/A. There are no UI, template or content changes.

## Test Coverage Assessment

**Unit tests.** All scenarios 1-19 from plan section 5 are present and passing:

| Workspace | Tests | Statements |
|---|---|---|
| `libs/feature-flags` | 19 passed | **100%** |
| `libs/notifications` | 147 passed | **92.69%** |
| `libs/notification` | 16 passed | **95.45%** |
| `libs/third-party-subscription-fulfilment` | 111 passed | **100%** |
| `libs/legacy-third-party-fulfilment` | 65 passed | **100%** |
| `libs/system-admin-pages` | 573 passed | **95.07%** |
| `apps/crons` | 18 passed | **84%** |

No workspace is below 80%.

**Flag on, off and unavailable:**
- On and off are covered at every sending point.
- Unavailable is covered once in `outbound-channel.test.ts:54-109`: default unset, invalid value, `on`, and account emails always sending.
- The LaunchDarkly failure modes are covered in `launch-darkly.test.ts`: no key, init timeout, init throws, `variationDetail` throws, `FLAG_NOT_FOUND`, and a non-boolean value.

**E2E.**
- No new specs, which is correct per the plan.
- `yarn test:e2e` has not been run (tasks.md:373-374).
- The deployed E2E suite will fail on preview and AAT (CRITICAL 1).

**Accessibility.** N/A, as there is no UI.

## Acceptance Criteria Verification

- [~] **Each channel (emails, third-party, Courtel) can be switched on or off in AI CaTH from LaunchDarkly for each environment, without a deployment.**
  - Done in code: the flag keys are in `libs/feature-flags/src/outbound-channel.ts:3-8`, and evaluation streams through `launch-darkly.ts:12-28`.
  - The SDK key is wired in `apps/web/helm/values.yaml:129`, `apps/api/helm/values.yaml:48` and `apps/crons/helm/values.yaml:25`.
  - **Missing, and outside the repo:** the flags are not yet created in LaunchDarkly. The Key Vault secret is confirmed in every environment. This can only be partial from code.
- [x] **When a flag is off, nothing is sent on that channel, and the suppression is logged.**
  - The gates are at:
    - `libs/notifications/src/notification/notification-service.ts:426`, `:694`, `:852`
    - `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts:47`, `:95`
    - `libs/legacy-third-party-fulfilment/src/service.ts:75`, `:107`
    - `libs/notification/src/govuk-notify-service.ts:30`, `:56`, `:81`
  - The suppression is logged at `libs/feature-flags/src/outbound-channel.ts:18`.
- [~] **The flags work in the web, API and crons apps.**
  - The gates are in the shared libs, and the key is wired in all three charts (references above).
  - Crons close the client at `apps/crons/src/index.ts:37`.
  - **Missing:** a check in a deployed environment (AAT pods, App Insights). Crons have no sending script until #1306 merges. This can only be partial from code.
- [x] **Unit tests cover the flag on, the flag off, and LaunchDarkly being unavailable.**
  - `libs/feature-flags/src/outbound-channel.test.ts:25-109`
  - `libs/feature-flags/src/launch-darkly.test.ts:38-180`
  - The per-sending-point on and off tests are in each workspace's `service.test.ts` and `notification-service.test.ts`, in the gate `describe` blocks.

## Next Steps

- [ ] Fix CRITICAL 1: set `OUTBOUND_FLAG_DEFAULT: "on"` for `cath-web`, `cath-api` and `cath-crons` in `values.preview.template.yaml` and `values.template.yaml`, or resolve it per environment in `job.helm-deploy.yml`. Add a parity or template assertion to `values.yaml.test.ts`.
- [ ] Correct the plan and PR flag table: the LaunchDarkly environment that preview and AAT use must be **on** for the three duplicate-prone flags. Only prod stays off until cut-over.
- [x] Confirm `cath-ld-sdk-key` exists in every `cath-<env>` Key Vault, prod included, before merge (HIGH 1). Confirmed.
- [ ] Check the `cnp-flux-config` overlays for `keyVaults` and `environment` overrides (tasks.md:369).
- [ ] Create the four flags in LaunchDarkly and set each environment's value (tasks.md:370).
- [ ] Confirm the value of `third-party-subscriptions-radio-buttons` in each LaunchDarkly environment (Suggestion 5).
- [ ] Run `yarn test:e2e` locally. After deploying, run the AAT checks: the key is in the pods, flipping each flag off produces an `[OutboundSuppressed]` trace, and flipping it on sends.
- [ ] Optionally, pick up Suggestions 1-4 and 7.

## Overall Assessment: NEEDS CHANGES

The code is correct, safe and well tested. The blocker is configuration. The base-chart `'off'` default flows into the preview and AAT pipeline deploys, and the deployed notification E2E specs need sends to happen there. The fix is small: helm template overrides, plus a corrected LaunchDarkly value table. The Key Vault secret is confirmed in every environment. Two ACs depend on work outside the repo and can only be partial from code.
