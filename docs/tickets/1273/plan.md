# Technical Plan: #1273 CaTH Cron Trigger - Manage Artefacts and Refresh Views

TEMPLATE SOURCE: n/a

**Base branch:** `feature/353-media-reporting-cron` (PR #1182, open). Branch this ticket off it so the `pip-team-email` mount, `GOVUK_NOTIFY_API_KEY`, `ENV_NAME` and the env display-name map from #1182 are reused, not duplicated. Rebase onto `master` once #1182 merges.

**Scope of this PR:** cath-service only. The cnp-flux-config CronJobs are a later, separate PR.

## 1. Technical Approach

### What exists today

**Crons runner**
- `apps/crons/src/index.ts` loads Key Vault secrets, then dynamically imports `./${SCRIPT_NAME}.js` and awaits its default export. If a script throws, `main()` rejects and the process exits 1 (`index.ts:50-55`). That gives a failed Job in Kubernetes and an App Insights record.
- Existing scripts are thin wrappers over lib functions. Examples: `expired-artefacts.ts`, `clear-audit.ts`, `purge-user-archive.ts`. Each one:
  - uses a `[Prefix]` log line
  - closes connections in a `finally`, via `closeConnections()` (Redis + Prisma, `close-connections.ts`) or `prisma.$disconnect()`
  - collects per-item failures, then throws at the end so the Job is marked failed (`expired-artefacts.ts:20-22`)
- `apps/crons/helm/values.yaml`:
  - `SCRIPT_NAME: 'example'`, a placeholder `schedule`, `concurrencyPolicy: Forbid` and `activeDeadlineSeconds: 3600`.
  - It already mounts `GOVUK_NOTIFY_API_KEY`, `REDIS_URL` and `DATABASE_URL`.
  - `values.yaml.test.ts` asserts that `SCRIPT_NAME` stays `example`, because the umbrella chart runs the crons job every 5 minutes on preview/pipeline. Real crons run only from their own HelmRelease in **cnp-flux-config** (`apps/cath`).

**NoMatch**
- `libs/publication/src/no-match-location.ts` exports `buildNoMatchLocationId`, `getLocationIdForNoMatch` and `isNoMatchLocationId`. The prefix const `NO_MATCH_PREFIX = "NoMatch"` is module-private.
- `artefact.location_id` is `String` (`libs/postgres-prisma/prisma/schema/base.prisma:14`). Blob ingestion stores `NoMatch<courtId>` when reference data has no match (`libs/api/src/blob-ingestion/validation.ts:74`). It then skips PDF generation and notifications for these artefacts (`libs/api/src/blob-ingestion/repository/service.ts:50-54`).
- The only other consumer is the subscription-schedule query, which filters NoMatch rows out (`libs/publication/src/subscription-schedule/queries.ts:54`).
- **Nothing in CaTH reports NoMatch artefacts today.** There is no admin page, no email and no template ID for it in `libs/govuk-notify/src/template-ids.ts`. The blob-explorer pages list artefacts by location but have no NoMatch view.

**Materialised views**
- Migrations live in `apps/postgres/prisma/migrations/` (56 entries), not `libs/postgres-prisma`.
- None of them contain `MATERIALIZED`, `VIEW` or `sdp_`. `sdp_mat_view_artefact` and `sdp_mat_view_location` do not exist in CaTH.
- Raw SQL usage elsewhere:
  - ``tx.$executeRaw`LOCK TABLE ...` `` inside an interactive `$transaction` (`libs/system-admin-pages/src/jurisdiction-management/queries.ts:87`)
  - `prisma.$queryRaw` (`libs/publication/src/repository/queries.ts:332`)
  - batch `$transaction([...])` (`libs/publication/src/artefact-archive/queries.ts:31`)
- The CaTH Terraform (`infrastructure/postgres.tf`) has **no SDP role or grant**. In legacy, `pip-data-management/infrastructure/tf-db-flexible.tf:41-60` creates an SDP login role and grants it `SELECT` on exactly these two views. The views exist only so the Secure Data Platform (SDP) can read them.
- **#630 (merged in PR #1901, 2026-12-08) owns creating the views and the SDP access.** It adds four materialised views (`sdp_mat_view_artefact`, `sdp_mat_view_location`, `sdp_mat_view_pi_user`, `sdp_mat_view_subscription`) in the migration `20261204120000_add_sdp_materialised_views`. The SDP role and its `GRANT SELECT` are applied by `apps/postgres/start.sh`, and the SDP secrets live in the `cath-sdp-{env}` Key Vault. Its "Out of scope" section says: *"Refreshing materialised views on a schedule (can be addressed in a follow-up if SDP requires it)"*. That follow-up is this ticket. So **this ticket must not create the views**; it only refreshes them, and depends on #630.

### Legacy behaviour (parity target)

`pip-cron-trigger` has two separate triggers with separate schedules:

| Legacy trigger | Calls | Does |
|---|---|---|
| `NO_MATCH_ARTEFACTS` | `POST data-management /publication/no-match/reporting` | `SELECT * FROM artefact WHERE location_id LIKE '%NoMatch%'`. If the result is not empty, it maps each row to `{artefactId, provenance, locationId with the prefix stripped}`. It then posts to `publication-services /notify/unidentified-blob`, which sends **one email to the PI team** (`notify.pi-team-email`) using Notify template `BAD_BLOB_EMAIL` `0fbd150f-ff5b-49f0-aa34-6a6273901ceb`. The personalisation is `array_of_ids` (each entry `"<locationId> - <provenance> (<artefactId>)"`) and `env_name`. A Notify failure is logged and swallowed. Nothing is deleted. |
| `REFRESH_VIEWS` | `POST data-management /view/refresh`, then `POST account-management /view/refresh` (user and subscription views, also in scope here) | `ViewService.refreshView()` runs `REFRESH MATERIALIZED VIEW sdp_mat_view_artefact` and then `... sdp_mat_view_location`. Each runs as its own `@Transactional @Modifying` native query. The first failure propagates. |

Several Notify template IDs are shared between CaTH and legacy (for example the inactive-user and media account-deletion templates), so CaTH sends from the same Notify service. That means `BAD_BLOB_EMAIL` should be usable as-is. This needs confirming.

### Answers found in legacy (checked against each repo's `origin/master`, 2026-12-03)

| Question | Legacy answer | Source |
|---|---|---|
| What happens to NoMatch artefacts | One email to the PI team listing them; artefacts are not changed. Query is `location_id LIKE '%NoMatch%'`, with no `display_to` filter. If none are found, no email is sent. | `pip-data-management` `PublicationReportingService.reportNoMatchArtefacts`, `ArtefactRepository.findAllNoMatchArtefacts` |
| Email recipient | `notify.pi-team-email` ← env `PI_TEAM_EMAIL` ← **Key Vault secret `pip-team-email`** | `pip-publication-services` `NotificationService`, `charts/pip-publication-services/values.yaml` |
| Template and personalisation | `BAD_BLOB_EMAIL` `0fbd150f-ff5b-49f0-aa34-6a6273901ceb`. `array_of_ids` = list of `"<locationId> - <provenance> (<artefactId>)"` (prefix stripped). `env_name` = `ENV_NAME` (`global.environment`) mapped to a display name: `prod`→`Production`, `stg`→`Staging`, `test`→`Test`, `ithc`→`ITHC`, `demo`→`Demo`, `sbox`→`Sandbox`, `local`→`Local`. | `UnidentifiedBlobEmailGenerator`, `Templates`, `models/Environments` |
| Notify failure | Logged at error and swallowed (returns `""`); the trigger still succeeds. | `pip-data-management` `PublicationServicesService.sendNoMatchArtefactsForReporting` |
| One or two jobs | Two CronJobs, both running the `pip/cron-trigger` image: `pip-data-management-no-match-artefacts-cron` and `pip-refresh-views-cron`. | `sds-flux-config` `apps/pip/` |
| Schedules (UTC) | Prod: NoMatch `0 1 * * *`, refresh `0 2 * * *`, split across the 00/01 clusters on alternating days (`0,2,4,6` / `1,3,5`). Staging: both at `0 8 * * *`. So, **daily**, refresh an hour after NoMatch. | `sds-flux-config` `apps/pip/*/prod|stg/0[01].yaml` |
| Which views are refreshed | One `REFRESH_VIEWS` trigger refreshes **all four**: data-management `sdp_mat_view_artefact` then `sdp_mat_view_location`, then account-management `sdp_mat_view_pi_user` and `sdp_mat_view_subscription`. | `pip-cron-trigger` `RefreshTrigger`, `pip-account-management` `UserRepository`/`SubscriptionRepository` |
| Who reads the views | SDP, via a dedicated login role with `SELECT` on the views only. Both data-management and account-management do this. | `pip-data-management` and `pip-account-management` `infrastructure/` |

Not answerable from legacy: the actual PI team address, and whether `0fbd150f-...` is live with those fields in the Notify service CaTH's API key belongs to. Legacy code references it on master, which is strong evidence but not proof.

### Strategy

- Put the business logic in `@hmcts/publication`, in two new domain folders.
- Add **two thin cron scripts**, one per legacy trigger, selected by `SCRIPT_NAME`. Two scripts because:
  - legacy ran two triggers on two schedules
  - the view refresh depends on an unresolved question, so it should be shippable or droppable on its own
  - a failure in one should not mark the other's Job as failed

| SCRIPT_NAME | Lib function | Behaviour |
|---|---|---|
| `no-match-artefacts` | `reportNoMatchArtefacts()` | Query artefacts whose `locationId` starts with the NoMatch prefix. If there are none, log and return. Otherwise send one unidentified-blob email to the PI team. |
| `refresh-views` | `refreshSdpViews()` | Refresh `sdp_mat_view_artefact`, `sdp_mat_view_location`, `sdp_mat_view_pi_user`, `sdp_mat_view_subscription`, in that order (legacy order). Each refresh is attempted independently. Throw if any failed. |

**What to do with the NoMatch artefacts (ticket open question 2) — resolved by legacy:** email the PI team using `BAD_BLOB_EMAIL`; do not delete or change the artefacts. This is legacy behaviour, and the project default is pip parity.

**The views (ticket open question 1) — resolved by #630:** the views are wanted (SDP reads them), but #630 creates them. This ticket only refreshes them, so there is no migration here. `refresh-views` cannot run until #630's migration is deployed. Either merge #630 first, or ship the NoMatch script first and the refresh script once #630 lands. The two-script split allows either.

**Scope of the refresh:** the ticket's AC2 names only the two data-management views, but legacy refreshed all four and #630 creates all four. Refreshing only two would leave the user and subscription views stale for ever, because nothing else refreshes them. The recommendation is to refresh all four (see clarification 3).

### Key considerations

- **The ticket says "contains", the helpers use a prefix.** Legacy used `LIKE '%NoMatch%'`. CaTH only ever writes the prefix form (`buildNoMatchLocationId`), so `startsWith` returns the same rows and can use a B-tree prefix scan. Filter in the database with `locationId: { startsWith: NO_MATCH_PREFIX }`. Export `NO_MATCH_PREFIX` from `no-match-location.ts` so the prefix has one source. This is a real consumer, not an export added for tests. Use `getLocationIdForNoMatch` to strip the prefix in the email, as legacy did.
- **Expired NoMatch artefacts.** Legacy's report query has no `display_to` filter. In CaTH, the `expired-artefacts` cron archives and deletes expired artefacts, so stale NoMatch rows age out on their own. Keep legacy parity: no extra filter.
- **The email goes to one recipient.** It goes through `sendNotifyEmail`, which applies the Redis rate limit, `STANDARD` = 10/day by default. A once-daily run is well within that. The script must use `closeConnections()` so the Redis client is closed.
- **Recipient: `pip-team-email` already exists in the `cath` Key Vaults** (confirmed by the user, 2026-12-03). PR #1182 (media application reporting, open) mounts it in the crons chart as `MEDIA_APPLICATION_REPORT_RECIPIENT_EMAIL`. Mount the secret **once** and share the alias: both reports go to the same PI team, and mounting one secret twice under two aliases in the same Key Vault block is likely to clash in the CSI secret provider. Decided: one mount, renamed on this branch from #1182's `MEDIA_APPLICATION_REPORT_RECIPIENT_EMAIL` to `PI_TEAM_EMAIL` (legacy name), used by both reports.
- **`env_name`**: PR #1182 adds `ENV_NAME: "{{ .Values.global.environment }}"` to the crons chart and a short-name → display-name map (`prod`→Production, `aat`→AAT, `demo`→Demo, `perftest`→Perftest, else raw, `Local` when unset), mirroring legacy `convertEnvironmentName`. Reuse that map rather than writing a second one (DRY). If #1182 has not merged when this is implemented, add the same `ENV_NAME` line and put the map somewhere both can import (e.g. `@hmcts/govuk-notify`), then tell #1182.
- **"Transactional and modifying context"** is Spring wording (`@Transactional @Modifying`). In Postgres, a single `REFRESH MATERIALIZED VIEW` statement already runs atomically in its own implicit transaction. Use one ``prisma.$executeRaw`REFRESH MATERIALIZED VIEW ...` `` per view. That is parameter-free tagged-template SQL, so there is no injection surface. Wrapping each statement in `$transaction([...])` would only be for appearances. Do not wrap both in one transaction, because that would make a location refresh failure roll back a good artefact refresh.
- **Non-concurrent refresh.** Use plain `REFRESH` (legacy parity). It takes an `ACCESS EXCLUSIVE` lock on the view only, not on the base tables, so ingestion is unaffected. SDP readers block for the few seconds the refresh takes. `CONCURRENTLY` would need a unique index on each view. Not needed for YAGNI reasons.

## 2. Implementation Details

### 2.1 File structure

```
libs/publication/src/
├── no-match-location.ts                 # export NO_MATCH_PREFIX (currently private)
├── no-match-reporting/
│   ├── queries.ts                       # findNoMatchArtefacts()
│   ├── queries.test.ts
│   ├── service.ts                       # reportNoMatchArtefacts()
│   └── service.test.ts
├── sdp-views/
│   ├── queries.ts                       # refreshSdpView(view) for the four SDP views
│   ├── queries.test.ts
│   ├── service.ts                       # refreshSdpViews()
│   └── service.test.ts
└── index.ts                             # export reportNoMatchArtefacts, refreshSdpViews

libs/govuk-notify/src/template-ids.ts    # GOVUK_NOTIFY_TEMPLATE_ID_UNIDENTIFIED_BLOB

apps/crons/src/
├── no-match-artefacts.ts                # SCRIPT_NAME=no-match-artefacts
├── no-match-artefacts.test.ts
├── refresh-views.ts                     # SCRIPT_NAME=refresh-views (needs #630 deployed)
└── refresh-views.test.ts

```

There are no page, template or locale files. The email is sent only to the internal team using the existing English-only legacy template, so no Welsh content is involved.

`@hmcts/publication` does not depend on `@hmcts/govuk-notify` today, so add `"@hmcts/govuk-notify": "workspace:*"`. This creates no cycle: `govuk-notify` depends only on `email-rate-limit`, which depends on `redis`.

### 2.2 Modules

**`no-match-reporting/queries.ts`**
- `findNoMatchArtefacts(): Promise<NoMatchArtefact[]>` runs `prisma.artefact.findMany({ where: { locationId: { startsWith: NO_MATCH_PREFIX } }, select: { artefactId, provenance, locationId }, orderBy: { lastReceivedDate: "asc" } })`.
- The ordering only makes the email deterministic.

**`no-match-reporting/service.ts`**
- `reportNoMatchArtefacts(): Promise<NoMatchReport>`:
  1. Read the PI team address (`PI_TEAM_EMAIL`) and `GOVUK_NOTIFY_API_KEY`. Throw if either is missing. Do this up front so a misconfigured release fails on its first run, not only on the first day a NoMatch exists.
  2. `findNoMatchArtefacts()`. If the result is empty, return `{ found: 0, emailSent: false }`.
  3. Call `sendNotifyEmail({ apiKey, templateId: GOVUK_NOTIFY_TEMPLATE_ID_UNIDENTIFIED_BLOB, emailAddress, personalisation: { array_of_ids, env_name } })`. Each `array_of_ids` entry is `` `${getLocationIdForNoMatch(locationId)} - ${provenance} (${artefactId})` ``.
  4. Return `{ found, emailSent: true }`.
- A Notify error is caught, logged at error level (message only), and swallowed: the function returns `{ found, emailSent: false }` and the Job succeeds. This is legacy parity (decided 2026-12-03). DB errors and missing config still propagate.

**`apps/crons/src/no-match-artefacts.ts`**
- `try`: call `reportNoMatchArtefacts()`, then log either `[NoMatchArtefacts] Found N NoMatch artefact(s); unidentified blob email sent` or `[NoMatchArtefacts] No NoMatch artefacts found`.
- `catch`: log `[NoMatchArtefacts] Failed: <message>` with the message only (no email address or payload), then rethrow.
- `finally`: `closeConnections()`.

**`sdp-views/queries.ts`**
- `SDP_VIEWS` constant: the four view names in legacy order.
- `refreshSdpView(view)` runs ``prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW ${view}`)``. Identifiers cannot be bound as parameters, so this is safe only because `view` is typed as the `SDP_VIEWS` union and never comes from input. Alternatively, four literal `$executeRaw` calls avoid `Unsafe` entirely; pick that if a reviewer objects.

**`sdp-views/service.ts`**
- `refreshSdpViews(): Promise<ViewRefreshResult[]>` refreshes each view in `SDP_VIEWS` in order, catching each one separately. It returns `{ view, error? }[]`. This follows the `archiveExpiredArtefacts` pattern: collect failures, let the script decide.

**`apps/crons/src/refresh-views.ts`**
- Log `[RefreshViews] Refreshed <view>` for each success and `[RefreshViews] Failed to refresh <view>: <message>` for each failure.
- If any failed, throw `N view(s) failed to refresh`.
- `finally`: `prisma.$disconnect()`. There is no Redis here, but `closeConnections()` is also safe: `closeRedisClient` is a no-op when the client was never opened. Use `closeConnections()` for consistency.

### 2.3 Infrastructure / config

- `apps/crons/helm/values.yaml`:
  - Leave `SCRIPT_NAME: 'example'` and the placeholder schedule unchanged.
  - Mount `pip-team-email` once, shared with PR #1182 (see section 1, Key considerations), and extend `values.yaml.test.ts` with the secret/alias pair if this ticket adds the mount.
  - `ENV_NAME: "{{ .Values.global.environment }}"` in the chart, from #1182 or added here if #1182 has not merged.
- **cnp-flux-config** (`apps/cath`, separate PR, outside this repo): add two HelmReleases following the `cath-clear-audit-cron` layout (base file sets `SCRIPT_NAME`; `<env>/00.yaml` and `<env>/01.yaml` set the schedule):
  - `cath-crons-no-match-artefacts`: `SCRIPT_NAME=no-match-artefacts`, daily at 01:00 UTC (legacy prod). Split across clusters with CaTH's day-of-month convention: `0 1 1-31/2 * *` (00) and `0 1 2-30/2 * *` (01).
  - `cath-crons-refresh-views`: `SCRIPT_NAME=refresh-views`, daily at 02:00 UTC with the same split. Only once #630 is deployed in that environment.

### 2.4 Database schema changes

None. The four materialised views are created by #630. This ticket depends on #630 for `refresh-views` only.

Checked against #630 after it merged (PR #1901), with no changes needed on this branch:
- **View names:** `SDP_VIEWS` in `libs/publication/src/sdp-views/queries.ts` matches the four views the migration creates.
- **Owner:** `REFRESH MATERIALIZED VIEW` must be run by the view owner. The postgres pod (which runs the migration) and the crons release both connect with the `postgres-url` secret, so they use the same role.
- **Populated on create:** the views are created without `WITH NO DATA`, so the first refresh works.
- **SDP grants:** a refresh keeps the view's grants, and `start.sh` re-applies them on every postgres pod start.
- **View definitions:** the merged artefact view includes the `artefact_archive` union and `is_archived` (legacy V1.19), and the location view follows legacy's columns, so the earlier concern no longer applies.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| No NoMatch artefacts | Log the zero count, send no email, exit 0 (legacy parity). |
| PI team address or `GOVUK_NOTIFY_API_KEY` missing | Throw before querying. The script logs and rethrows, and the Job fails. |
| DB query fails | Propagates. The script logs the message only and rethrows. The Job fails and App Insights records it. |
| Notify or rate-limit error | Logged at error level and swallowed; the Job succeeds (legacy parity). The App Insights error log is the only trace, so the log line must name the failure clearly: `[NoMatchArtefacts] Unidentified blob email failed to send: <message>`. |
| Artefact with a non-prefixed "NoMatch" substring | Cannot occur: only `buildNoMatchLocationId` writes the marker. The query uses `startsWith`. |
| Large NoMatch backlog | One email with a list. Notify personalisation lists have no small cap, and the expired-artefacts cron bounds the backlog. No batching (YAGNI). |
| One view refresh fails | The remaining views are still refreshed. Every outcome is logged and the script throws at the end. |
| View does not exist (#630 not yet deployed in that environment) | The refresh rejects with "relation does not exist". It is logged as a refresh failure and the Job fails. |
| Concurrent runs | `concurrencyPolicy: Forbid`. A refresh is idempotent anyway. |
| Logging | Log counts, view names and error messages only. Never log the PI team address or the email personalisation. |
| Connections | Always closed in `finally`, so the process can exit. |

## 4. Acceptance Criteria Mapping

| AC | Implementation | Verified by |
|---|---|---|
| 1. Retrieve all artefacts whose `location_id` contains "NoMatch", run on a schedule | `findNoMatchArtefacts()` with `startsWith: NO_MATCH_PREFIX`, called by `no-match-artefacts` script; schedule in cnp-flux-config | `queries.test.ts` asserts the where/select; `service.test.ts` asserts the email payload; `no-match-artefacts.test.ts` asserts wiring; flux CronJob reviewed in the flux PR |
| 2a/2b. Refresh `sdp_mat_view_artefact` and `sdp_mat_view_location` | `refreshSdpViews()` + `refresh-views` script (also refreshes the two user/subscription views, pending clarification 3). Views come from #630 | `sdp-views/*.test.ts` assert the exact SQL and order; `refresh-views.test.ts`; manual run of `SCRIPT_NAME=refresh-views yarn workspace @hmcts/crons dev` against a local DB with #630's migration applied |
| 2c. Transactional and modifying context | Each `REFRESH` is a single statement, so it runs atomically in an implicit transaction (see 1, Key considerations) | Covered by the queries tests; noted in PR |
| 3. Log and handle errors | Per-script `try/catch/finally`; per-view failure isolation; non-zero exit on failure | Script and service failure-path tests (section 5) |

## 5. Test Scenarios

All tests are unit tests using Vitest and the AAA pattern, with `@hmcts/postgres-prisma`, `@hmcts/govuk-notify` and lib functions mocked. E2E tests are not needed: there is no user-facing page, and Playwright cannot drive a CronJob.

**`libs/publication/src/no-match-location.test.ts`**
- T1: `NO_MATCH_PREFIX` equals `"NoMatch"`, and `buildNoMatchLocationId` output starts with it.

**`libs/publication/src/no-match-reporting/queries.test.ts`**
- T2: `findNoMatchArtefacts` calls `prisma.artefact.findMany` with `locationId: { startsWith: "NoMatch" }`, selects `artefactId`, `provenance` and `locationId`, and orders by `lastReceivedDate`.
- T3: returns the rows Prisma returns.

**`libs/publication/src/no-match-reporting/service.test.ts`**
- T4: returns `{ found: 0, emailSent: false }` and does not call `sendNotifyEmail` when there are no NoMatch artefacts.
- T5: sends one email to the PI team address with the unidentified-blob template ID, and `array_of_ids` entries formatted as `"<id without prefix> - <provenance> (<artefactId>)"`.
- T6: sets `env_name` from `ENV_NAME`, and defaults to `"Local"` when it is unset.
- T7: throws, without querying, when the PI team address is missing.
- T8: throws, without querying, when `GOVUK_NOTIFY_API_KEY` is missing.
- T9: when `sendNotifyEmail` rejects, logs the error, does not throw, and returns `{ found: N, emailSent: false }`.

**`apps/crons/src/no-match-artefacts.test.ts`**
- T10: logs the found count and that the email was sent, then calls `closeConnections` once.
- T11: logs "No NoMatch artefacts found" when `found` is 0.
- T12: when `reportNoMatchArtefacts` rejects, it logs the prefixed error message, rethrows, and still calls `closeConnections`.

**`libs/publication/src/sdp-views/queries.test.ts`**
- T13: `refreshSdpView` executes `REFRESH MATERIALIZED VIEW <view>` for a given view.
- T14: `SDP_VIEWS` lists the four views in legacy order (artefact, location, pi_user, subscription).

**`libs/publication/src/sdp-views/service.test.ts`**
- T15: refreshes all four views in order and returns four successes.
- T16: still refreshes the remaining views when the first refresh fails, and returns that failure.
- T17: returns only the failed view when a later refresh fails.

**`apps/crons/src/refresh-views.test.ts`**
- T18: logs each refreshed view, resolves, and closes connections.
- T19: logs each failure with the view name, throws a summary error, and still closes connections.

**`apps/crons/helm/values.yaml.test.ts`**
- T20: the existing `values.yaml.test.ts` assertions (including #1182's) still pass; no new mount is added.

**Manual verification** (local DB, #630's migration applied)
- T21: after inserting a new artefact, `SCRIPT_NAME=refresh-views` runs cleanly and `SELECT count(*)` on `sdp_mat_view_artefact` includes the new row.

## 6. CLARIFICATIONS NEEDED

Checked against legacy pip and decided with the user on 2026-12-03.

**Resolved**
- **Views:** #630 creates them; this ticket only refreshes them.
- **NoMatch outcome:** email the PI team with template `1b69b2a0-33e0-4cce-9e9e-1f612b1ddd35` (replaces legacy `BAD_BLOB_EMAIL` `0fbd150f-ff5b-49f0-aa34-6a6273901ceb`); artefacts unchanged.
- **Notify failure:** follow legacy; log and swallow, Job succeeds.
- **Recipient:** Key Vault secret `pip-team-email`, which already exists in the `cath` Key Vaults. Share the mount with PR #1182.
- **Scope of the refresh:** all four views. #355 (the parent) only names the artefact and location views, and #630 defers refresh, so nothing else covers the user and subscription views. Amend AC2 on #1273 to list all four.
- **Jobs and schedules:** two CronJobs, daily at 01:00 UTC (NoMatch) and 02:00 UTC (refresh).

- **Release order with #630:** cath-service changes first; flux later. #630 is merged (PR #1901), but the `refresh-views` CronJob must not be added to flux until #630's migration is deployed in that environment.
- **Recipient mount:** reuse #1182's existing `pip-team-email` mount, renamed to `PI_TEAM_EMAIL` on this branch; do not add a second mount.
- **Notify template:** `1b69b2a0-33e0-4cce-9e9e-1f612b1ddd35` (chosen by the user; legacy used `BAD_BLOB_EMAIL` `0fbd150f-ff5b-49f0-aa34-6a6273901ceb`).

**Still open**
- None blocking implementation. Before the flux PR: confirm #630 is deployed, and check the template in the Notify dashboard.
