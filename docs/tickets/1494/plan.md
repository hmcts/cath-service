# Technical Plan: #1494 Migration: LaunchDarkly kill switches for outbound emails, third-party and Courtel

TEMPLATE SOURCE: n/a

## 1. Technical Approach

While OG CaTH (PIP) and AI CaTH run side by side, each outbound channel in AI CaTH gets a LaunchDarkly kill switch. The check sits at the entry function of each channel in the libs, so every app that calls the channel (web, api, crons) is covered and no caller in `apps/` changes.

### Architecture decisions

1. **New shared lib `@hmcts/feature-flags`** (`libs/feature-flags`). Move the LaunchDarkly helper out of `libs/system-admin-pages/src/feature-flags/launch-darkly.ts` into it. `system-admin-pages` then depends on it like the sending libs do. The LaunchDarkly SDK dependency moves with it and is pinned (`9.13.1`, the version currently resolved from `^9.7.0`).
2. **Five channels, one flag each.** Each flag is checked inside the lib that owns the channel:

   | Flag | Channel | Gated functions |
   |---|---|---|
   | `cath-send-subscription-emails` | GOV.UK Notify subscriber emails | `sendLocationAndCaseSubscriptionNotifications`, `sendListTypePublicationNotifications`, `sendSubscriptionDeletedNotification` (`libs/notifications/src/notification/notification-service.ts`) |
   | `cath-send-third-party-publications` | OAuth third-party subscriber pushes | `sendPublicationToThirdParties`, `sendPublicationDeletionToThirdParties` (`libs/third-party-subscription-fulfilment/src/fulfilment/service.ts`) |
   | `cath-send-courtel` | Legacy Courtel push | `sendThirdPartyPublications`, `sendThirdPartyDeletion` (`libs/legacy-third-party-fulfilment/src/service.ts`) |
   | `cath-send-media-application-emails` | Media application emails | `sendMediaRejectionEmail`, `sendMediaNewAccountEmail`, `sendMediaDuplicateAccountEmail` (`libs/notification/src/govuk-notify-service.ts`); the media application report in `runMediaApplicationReport` (`libs/media-reporting/src/media-application-report/report-service.ts`) |
   | `cath-send-inactive-account-emails` | Inactive-account verification, sign-in and deletion emails | `processInactiveAccounts` (`libs/inactive-accounts/src/inactive-accounts/service.ts`), checked once per run |

   **The media-application-emails flag works differently from the others.** Media application emails are only sent when an admin acts in AI CaTH. OG CaTH never sees that action, so these emails are not duplicates. The flag is there so the channel can be turned off if needed, not to stop duplicates during the parallel run. Its fallback is therefore fixed at `true` (send), and it does not read `OUTBOUND_FLAG_DEFAULT`. Otherwise a LaunchDarkly outage, or a missing key, would mean a media applicant never hears that they were approved or rejected, from either system. The approve and reject pages keep their current behaviour (`extractNotifyError`). A suppressed email is treated like a successful send, so the admin action still completes.

   The media application report is under the same flag: it covers only AI CaTH's applications, which are not migrated, so it is not a duplicate of OG CaTH's report. When suppressed, the run returns before the CSV is built and **does not delete** any applications, so the next run still has them.

   **`cath-send-inactive-account-emails` is duplicate-prone, so it follows `OUTBOUND_FLAG_DEFAULT`.** OG CaTH's `pip-account-management-inactive-verification-cron` runs in production (`sds-flux-config`, daily at 08:01 across the two clusters) and sends the same three emails to the same migrated users. It is a separate flag from `cath-send-media-application-emails` because the two need opposite values during the parallel run: media application emails on, inactive-account emails off. The check is made lazily, once per run, only when a step has a user to email. When suppressed, the verification and sign-in emails are skipped, and the media-deletion step is skipped too, so the account is kept: that step emails before it deletes, and deleting without the warning cannot be undone. Admin and IDAM deletions send no email and still run. This flag was added after the original plan: the inactive-accounts cron (#351) was merged after #1494 was written. The flag key was originally `cath-send-account-emails`; it was renamed to `cath-send-media-application-emails` so it can't be confused with the inactive-account emails.

   `sendSystemAdminNotification` (delete-court notifications to other system admins) is not gated. It is an internal admin email triggered in AI CaTH, not an account email.

   Deletions go through the same flag as publications. This was agreed in refinement. The acceptance criteria say "nothing is sent on that channel". Also, a recipient that was never sent a publication by AI CaTH must not receive a delete for it.
3. **Check once per batch, not once per recipient.** Each gated function asks LaunchDarkly once, after it has worked out its recipients and before it builds any payload. Building a payload means reading blobs, calling Notify `prepareUpload` and building multipart bodies. This gives:
   - one LaunchDarkly call per publication per channel
   - the same answer for every recipient in a batch, so a flag flip never splits a batch
   - one suppression log line per batch, which includes the recipient count

   When there are no recipients, the function returns early without asking LaunchDarkly, so the logs don't fill up with "suppressed" lines for nothing.
4. **Not gated at `@hmcts/govuk-notify` (`sendNotifyEmail`).** That layer can't tell one channel from another: account, system-admin and subscription emails all pass through it. It would also mean one LaunchDarkly call and one log line per recipient.
5. **A fixed service context for evaluation.** The kill switches are evaluated against `{ kind: "service", key: "cath-service" }`. The existing radio-button flag keeps its per-user context.
6. **Per-environment switching comes from LaunchDarkly environments.** Each environment's Key Vault holds the SDK key for the matching LaunchDarkly environment (aat, demo, ithc, perftest, prod). Flipping a flag in LaunchDarkly takes effect within seconds, because the SDK streams flag changes. No deployment is needed.

### Fail-safe default

- `isFeatureEnabled(flagKey, contextKey, fallback = false)` gets an optional `fallback` argument. It is used when:
  - there is no key
  - initialisation failed or timed out
  - the flag doesn't exist in LaunchDarkly

  The existing caller keeps `false`.
- The three duplicate-prone channels (subscription emails, third-party, Courtel) take their fallback from a single env var, `OUTBOUND_FLAG_DEFAULT` (`on` or `off`). It defaults to `off` when unset. Refinement agreed that all three share this one default. `cath-send-media-application-emails` always falls back to `true` (see Architecture decision 2).
  - Until cut-over, outbound sends fail to "not send", which is what the ticket suggests.
  - After cut-over, the default is flipped to `on` by changing a helm value. No code change is needed.
  - The same variable lets local dev and the Playwright `webServer` (which have no LaunchDarkly key) keep sending to the Notify test key, so the existing notification E2E specs keep passing.

### Client lifecycle per process

- **One client per process.** The client is created on first use and the `init` promise is cached, which fixes a race in the current helper. Today, concurrent first calls can each create a client, and a failed init sets `client = null` without closing it. That leaks a streaming connection and makes every later call wait another 5 seconds.
- **Behaviour during a LaunchDarkly outage.** The helper waits for `waitForInitialization({ timeout: 5 })` once. If that times out, it keeps the client. The SDK keeps reconnecting in the background, and `variation` returns the fallback until it connects.
- **Read env vars when called.** `CATH_LD_KEY` and `OUTBOUND_FLAG_DEFAULT` are read when the helper is called, not when the module loads. In web and api, `getPropertiesVolumeSecrets()` only sets env vars from Key Vault after the static imports have run (see the comment in `apps/web/src/app.ts:84`). The current helper captures `process.env.CATH_LD_KEY` when the module loads, so it would see an empty key even once the secret is mounted.
- **Web and api** keep the client for the life of the process. There's no shutdown hook today, and none is needed (YAGNI).
- **Crons** run as short-lived Kubernetes CronJob processes. `closeFeatureFlags()` is exported and called in the `finally` of `apps/crons/src/index.ts`, next to `monitoring?.flush()`. This lets the process exit cleanly instead of hanging on the open streaming connection. Each run initialises its own client and is limited by the 5-second timeout.

### Who runs each sending point

| Sending point | web | api | crons |
|---|---|---|---|
| `processPublication`, which covers subscription emails, Courtel and OAuth third-party | `manual-upload-summary`, `non-strategic-upload-summary` | blob ingestion (`libs/api/src/blob-ingestion/repository/service.ts`) | display-from and scheduled list-type runs, once #1306 merges |
| Courtel and OAuth deletion | `remove-list-confirmation`; delete-court (`libs/system-admin-pages/src/delete-court/service.ts`) for OAuth only | none | none |
| Subscription-deleted email | delete-court | none | none |
| System-admin email (not gated) | delete-court | none | none |
| Media account emails (`cath-send-media-application-emails`) | `media-applications/[id]/approve.ts`, `reject.ts` | none | none |

**Dependency on PR #1306 (open, not merged).** #1306 (#1272) adds `apps/crons/src/display-from-subscriptions.ts` and `scheduled-list-type-subscriptions.ts`. Both send subscription emails, and display-from also sends Courtel pushes, through the same lib functions. It also adds `COURTEL_API_URL` and `COURTEL_CERTIFICATE` to the api and crons helm values. Because the gates live in the libs, those crons are covered with no extra code. Whichever PR merges second has to:
- rebase `apps/crons/src/index.ts` and `apps/crons/helm/values.yaml`, keeping both sets of secrets
- call `closeFeatureFlags()` alongside #1306's `closeConnections()`, in the same `finally`

If #1306 hasn't merged when this ticket is built, crons get the key and the client close only, and "flags work in crons" is checked by unit test.

## 2. Implementation Details

### New lib: `libs/feature-flags`

```
libs/feature-flags/
├── package.json          # @hmcts/feature-flags, exports "." only (no pages/assets/routes, so no config.ts)
├── tsconfig.json
└── src/
    ├── index.ts
    ├── launch-darkly.ts           # moved helper: client lifecycle, isFeatureEnabled, closeFeatureFlags
    ├── launch-darkly.test.ts
    ├── outbound-channel.ts        # OUTBOUND_CHANNEL flag keys, canSendOnChannel()
    └── outbound-channel.test.ts
```

`launch-darkly.ts`:
- `isFeatureEnabled(flagKey: string, contextKey: string, fallback = false): Promise<boolean>`
- `evaluateFlag(flagKey, context, fallback)`, used internally by `outbound-channel.ts`. It returns `{ value, isFallback }`, so a suppression log can say whether the flag was off or LaunchDarkly was unavailable. It uses `variationDetail`: `reason.kind === "ERROR"`, or no client at all, counts as unavailable.
- `closeFeatureFlags(): Promise<void>` closes the client and resets the cached promise.

`outbound-channel.ts`:

```typescript
export const OUTBOUND_CHANNEL = {
  SUBSCRIPTION_EMAILS: "cath-send-subscription-emails",
  THIRD_PARTY_PUBLICATIONS: "cath-send-third-party-publications",
  COURTEL: "cath-send-courtel",
  MEDIA_APPLICATION_EMAILS: "cath-send-media-application-emails"
} as const;

// Returns false, and logs "[OutboundSuppressed]", when the channel is off or LD is unavailable and the fallback is off
export async function canSendOnChannel(channel: OutboundChannel, logContext: Record<string, unknown>): Promise<boolean>;
```

The suppression log is a single `console.warn`. App Insights already collects console output (`setAutoCollectConsole(true, true)` in `@hmcts-cft/cloud-native-platform` MonitoringService), so it can be searched by cloud role (web, api or crons):

```
[OutboundSuppressed] { channel: "cath-send-courtel", reason: "flag-off" | "flag-unavailable", artefactId, recipientCount, operation: "publish" | "delete" }
```

`logContext` must never contain emails or names. It only carries IDs and counts.

### Moves and edits

| File | Change |
|---|---|
| `libs/system-admin-pages/src/feature-flags/launch-darkly.ts` | Delete, since it moves to the new lib |
| `libs/system-admin-pages/src/index.ts` | Remove the `isFeatureEnabled` export. Nothing outside the lib imports it. |
| `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/subscriptions/manage/index.ts` and its `.test.ts` | Import and mock `@hmcts/feature-flags` instead of the relative path |
| `libs/system-admin-pages/package.json` | Drop `@launchdarkly/node-server-sdk`; add `@hmcts/feature-flags: workspace:*` |
| `libs/notifications/src/notification/notification-service.ts` | Gate the three subscriber functions. When suppressed, return `{ totalSubscriptions: n, sent: 0, failed: 0, skipped: n, errors: [], notifiedUserIds: [] }`. `sendSubscriptionDeletedNotification` just returns. |
| `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts` | Gate after `findSubscribers`, before `buildContentPart` or `deliverToSubscriber` |
| `libs/legacy-third-party-fulfilment/src/service.ts` | Gate after `findSubscribersByListType`, before `buildPushHeaders` or `pushWithRetry`. Write no `legacy_third_party_push_log` row when suppressed. |
| `libs/notification/src/govuk-notify-service.ts` | Gate the three media account email functions with `cath-send-media-application-emails`. When suppressed, return without calling Notify. |
| `package.json` for `notifications`, `notification`, `third-party-subscription-fulfilment`, `legacy-third-party-fulfilment` and `apps/crons` | Add `@hmcts/feature-flags: workspace:*` |
| `tsconfig.json` (root) | Add the path `"@hmcts/feature-flags": ["libs/feature-flags/src"]` |
| `apps/crons/src/index.ts` | Call `closeFeatureFlags()` in `finally`. This is composition only. |
| `e2e-tests/playwright.config.ts` | Add `OUTBOUND_FLAG_DEFAULT=on` to both `webServer` commands |

`libs/publication/src/processing/service.ts` doesn't change. `processPublication` already calls the gated lib functions, and its existing `skipNotifications` and `skipThirdPartyPush` options stay as they are.

### Helm and Key Vault

The Key Vault secret is `cath-ld-sdk-key`, in the `cath` vault (confirmed in refinement). It is loaded into the existing env var name that the helper reads:

```yaml
- name: cath-ld-sdk-key
  alias: CATH_LD_KEY
```

`OUTBOUND_FLAG_DEFAULT: 'off'` goes in `environment`.

| File | Change |
|---|---|
| `apps/web/helm/values.yaml` | Add the secret and the env var |
| `helm/cath-service/values.preview.template.yaml` (`cath-web` list) | Add the same secret. `apps/web/helm/values.yaml.test.ts` fails the build if the two lists drift apart. |
| `apps/api/helm/values.yaml` | Add the secret and the env var. Preview `cath-api` doesn't override `keyVaults`, so it inherits these. |
| `apps/crons/helm/values.yaml` | Add the secret and the env var. Preview `cath-crons` inherits them in the same way. |
| `values.dev.yaml` (web and api) | No change. Local runs have no key and use `OUTBOUND_FLAG_DEFAULT` from `.env`, so they don't change behaviour depending on the AAT LaunchDarkly environment. |

- **Finding:** the helper reads `CATH_LD_KEY`, but no helm values file loads a secret into it today. The existing radio-button flag therefore always gets `false` when deployed. This ticket fixes that for web, api and crons.
- **Out of repo:** the Flux overlays in `cnp-flux-config/apps/cath` need checking in case they override `keyVaults` or `environment`.

### LaunchDarkly flag setup (manual, out of repo)

The code only reads flags. The five flags have to be created by hand in the LaunchDarkly project (dashboard → Flags → Create flag, boolean), and their value set in each LaunchDarkly environment. Nothing in this repo does this: there is no Terraform or script for LaunchDarkly. The only flag so far, `third-party-subscriptions-radio-buttons` (#301), was also created by hand.

| Flag | Value until cut-over | Value after cut-over |
|---|---|---|
| `cath-send-subscription-emails` | off | on |
| `cath-send-third-party-publications` | off | on |
| `cath-send-courtel` | off | on |
| `cath-send-media-application-emails` | on | on |
| `cath-send-inactive-account-emails` | off (on in LaunchDarkly Test) | on, in the same window as suspending OG CaTH's `pip-account-management-inactive-verification-cron` on both production clusters |

This list goes in the PR description and the cut-over runbook. If a flag is never created, the code treats it as unavailable and uses the fallback, so the duplicate-prone ones are safe by default.

### No database schema changes

Suppression is recorded as one structured `[OutboundSuppressed]` log line per batch in App Insights. It is not written to the database (agreed in refinement). Neither table fits:
- **`audit_log`** is the system-admin user-action log. `userId`, `userEmail`, `userRole` and `userProvenance` are all required, and API blob ingestion and crons have no user.
- **`notification_audit_log`** has one row per subscriber per publication and covers subscription emails only. Writing `Suppressed` rows would add a row for every subscriber on every publication for the whole parallel run, and would still leave third-party, Courtel and account emails with nothing.

The log line can be searched by channel, artefact and cloud role, which is enough to trace the cut-over.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| `CATH_LD_KEY` unset | No client is created. The outbound fallback (`OUTBOUND_FLAG_DEFAULT`) is used. Suppressions are logged with `reason: "flag-unavailable"`. |
| LaunchDarkly unreachable at startup | The first evaluation waits up to 5 seconds, once per process. After that, `variation` returns the fallback until the SDK reconnects. |
| LaunchDarkly drops out after initialising | The SDK keeps serving the last flag values it received. This is SDK behaviour and needs no code. |
| Flag not created in LaunchDarkly | `variationDetail` returns the fallback with an `ERROR` reason, which is logged as `flag-unavailable`. |
| `variation` throws | Caught in `launch-darkly.ts`, and the fallback is returned. A flag check must never throw into a send path. Callers like `processPublication` run some channels fire-and-forget, and an exception there would be swallowed with a misleading error. |
| Invalid `OUTBOUND_FLAG_DEFAULT` value | Treated as `off`, which is the safe direction. |
| Flag flipped while a batch is sending | The check happens once per batch, so a batch that has started finishes. The next batch sees the new value. |
| Partial sends | Unchanged. The existing per-recipient retry and failure handling (`sendNotifyEmailWithRetry`, `withRetry`, `pushWithRetry`) only runs once the gate has passed. |
| Retries or replay of suppressed messages | None. A suppressed message is dropped on purpose, because OG CaTH owns that channel. There is no outbox. If a channel is off in both systems during cut-over, its messages are lost. That is a runbook risk, and out of scope. |
| Crons exit | `closeFeatureFlags()` runs in `finally`, so the process doesn't hang on the open stream. A close error is caught and logged. |
| PII | Suppression logs carry only artefact IDs, channel, operation and counts, never emails. |

## 4. Acceptance Criteria Mapping

| AC | How it is met | How it is checked |
|---|---|---|
| Each channel can be switched on or off in AI CaTH from LaunchDarkly per environment, without a deployment | There are three flag keys. Each environment has its own SDK key from its own Key Vault. The SDK streams updates. | Unit tests for each gate with the flag on and off. Manual check in AAT: flip the flag, upload, then look at App Insights and Notify. |
| When a flag is off, nothing is sent on that channel and the suppression is logged | Every gated function returns before building a payload, and `canSendOnChannel` logs `[OutboundSuppressed]` | For each sending point, unit tests assert that the sender (`sendEmail`, `deliverToSubscriber` via `sendRequest`, `pushWithRetry`) is not called and that the log was written |
| The flags work in web, api and crons | The gates live in the libs those apps share. `CATH_LD_KEY` is wired in all three helm charts. Crons close the client. | The helm parity test, a crons `index.test.ts` asserting `closeFeatureFlags` is called, and a manual check of the env vars in AAT pods |
| Unit tests cover the flag on, the flag off and LaunchDarkly being unavailable | See section 5 | `yarn test` |

## 5. Test Scenarios

All are Vitest unit tests, in AAA style and co-located with the code.

**`libs/feature-flags/src/launch-darkly.test.ts`** (mocks `@launchdarkly/node-server-sdk`)
1. With no `CATH_LD_KEY`, it returns the fallback and never calls `init`.
2. With an initialised client, it returns the flag value and passes the context key through.
3. When `waitForInitialization` rejects, it returns the fallback and keeps the client, so `init` is called only once over two calls.
4. Concurrent first calls create a single client.
5. When `variation` throws, it returns the fallback.
6. `closeFeatureFlags` closes the client, and the next call initialises a new one.

**`libs/feature-flags/src/outbound-channel.test.ts`**
7. With the flag on, it returns true and logs nothing.
8. With the flag off, it returns false and logs `[OutboundSuppressed]` with `reason: "flag-off"` and the given context.
9. When LaunchDarkly is unavailable and `OUTBOUND_FLAG_DEFAULT` is unset, it returns false and logs `reason: "flag-unavailable"`.
10. When LaunchDarkly is unavailable and `OUTBOUND_FLAG_DEFAULT=on`, it returns true.
10a. For `MEDIA_APPLICATION_EMAILS`, when LaunchDarkly is unavailable, it returns true whatever `OUTBOUND_FLAG_DEFAULT` is set to.

**Sending points** (each mocks `@hmcts/feature-flags` `canSendOnChannel`). Every gated function gets three cases: flag on (sent), flag off (not sent, suppression requested), and no recipients (flag not asked). The "LaunchDarkly unavailable" case is covered once in scenarios 9 and 10. At the call sites it looks the same as `false`, so repeating it there would test the mock.

11. `notification-service.test.ts`: `sendLocationAndCaseSubscriptionNotifications`. With the flag off it returns `skipped: n`, `sent: 0` and `notifiedUserIds: []`, and `sendEmail` isn't called.
12. `notification-service.test.ts`: `sendListTypePublicationNotifications`, with the same cases.
13. `notification-service.test.ts`: `sendSubscriptionDeletedNotification`, with the same cases.
14. `fulfilment/service.test.ts`: `sendPublicationToThirdParties`. With the flag off, `sendRequest` isn't called and the flat file isn't loaded.
15. `fulfilment/service.test.ts`: `sendPublicationDeletionToThirdParties`, with the same cases.
16. `legacy-third-party-fulfilment/src/service.test.ts`: `sendThirdPartyPublications`. With the flag off, `pushWithRetry` isn't called and no push log row is written.
17. `legacy-third-party-fulfilment/src/service.test.ts`: `sendThirdPartyDeletion`, with the same cases.
17a. `libs/notification/src/govuk-notify-service.test.ts`: the three media account email functions. With the flag on, Notify is called. With the flag off, Notify isn't called and the function resolves without throwing.

**Composition**
18. `apps/crons/src/index.test.ts`: `closeFeatureFlags` is called after the script runs, and again when the script throws.
19. `manage/index.test.ts`, the existing radio-button tests, keep passing with the new mock path.

**Existing suites**
- Current tests for `notifications`, `publication`, both fulfilment libs and `delete-court` will now reach the real helper. With no key they get `false`, and send assertions fail. Add `vi.mock("@hmcts/feature-flags")` returning `true` where those suites expect sends.

**E2E:** no new E2E test.
- E2E can't control LaunchDarkly: CI and local runs have no key, and the flags live in a hosted service.
- The behaviour that matters (a gated call or not) is covered by unit tests.
- The only E2E work is to set `OUTBOUND_FLAG_DEFAULT=on` in the Playwright `webServer` command, so that `subscription-notifications.spec.ts`, `blob-ingestion-notifications.spec.ts` and the upload specs keep sending to the Notify test key.

## 6. Refinement decisions

1. **Media application emails** get their own flag, `cath-send-media-application-emails`, covering the three media account emails and the media application report. Its fallback is always "send". System-admin notifications are not gated.
2. **Fallback:** subscription emails, third-party, Courtel and inactive-account emails share `OUTBOUND_FLAG_DEFAULT`, which is `off` until cut-over.
3. **Audit:** App Insights logs only, with no database writes (see "No database schema changes").
4. **Flag keys:** `cath-send-subscription-emails`, `cath-send-third-party-publications`, `cath-send-courtel`, `cath-send-media-application-emails` and `cath-send-inactive-account-emails`. They are created by hand in LaunchDarkly (see "LaunchDarkly flag setup").
5. **Key Vault secret:** `cath-ld-sdk-key`, loaded as `CATH_LD_KEY`.
6. **Courtel from the API:** PR #1306 adds the Courtel secrets to the api and crons helm values. Nothing more is needed here beyond the rebase note under "Who runs each sending point".
7. **Deletions** use the same flag as publications.

## 7. Notes

- **#1484 (publication migration).** The kill switches won't protect a bulk migration. Once a channel is switched on in AI CaTH, any artefact that #1484 creates through `processPublication` would send subscription emails, third-party pushes and Courtel pushes for publications that OG CaTH already sent. #1484 has to write artefacts without calling `processPublication`, or pass `skipNotifications` and `skipThirdPartyPush`. This is noted here only. Nothing has been added to #1484.

- **Cut-over runbook step: flip `OUTBOUND_FLAG_DEFAULT` to `on`.** Once OG CaTH has stopped sending on all four duplicate-prone channels, change `OUTBOUND_FLAG_DEFAULT` to `on` in the web, api and crons helm values. Until then, a LaunchDarkly outage or a missing key stops subscription, third-party and Courtel messages in AI CaTH, and with OG CaTH already off, nothing is sent from either system. This is a named step in the cut-over runbook, not a later tidy-up. The switch is one variable for all four channels, so flip it only after OG CaTH is off for every one of them. If channels are cut over at different times, leave it `off` and rely on the LaunchDarkly flags being on until the last channel has moved. `cath-send-media-application-emails` is not affected, because it always falls back to send.

## 8. CLARIFICATIONS NEEDED

None outstanding.
