# #1492: System Admin Migration > Reverse Users (including Subscriptions) - Plan

This is the reverse of #1483. It moves users and their subscriptions from AI CaTH back into OG CaTH (PIP). Read `docs/tickets/1483/plan.md` first: this plan reuses its run model and only describes what changes or is new.

PIP behaviour quoted here was read from `pip-account-management` at hmcts/pip-account-management#653 (branch commit `d6df3eb8`, on `origin/master` `f4c8a0b7`). Paths are relative to `src/main/java/uk/gov/hmcts/reform/pip/account/management/` unless they say otherwise.

**Since 2026-12-03 (Decisions U17 and U18), every OG CaTH write goes through PIP's existing endpoints:** `POST /account/add/pi`, `PUT /account/provenance/{userProvenance}/{provenanceUserId}`, `POST /subscription` and `PUT /subscription/configure-list-types/{userId}`. hmcts/pip-account-management#652 (`POST /migration-support/account`) is closed and Decision U16 is superseded. The only PIP change is #653: `SYSTEM_ADMIN` joins the roles that may be the `x-requester-id` of a `PI_AAD` verified create.

## 1. Technical Approach

### Strategy

#1483 reads OG CaTH and writes AI CaTH. #1492 reads AI CaTH, reads OG CaTH once to see what's already there, and writes only the differences to OG CaTH through pip-account-management.

```
AI CaTH (Prisma, paged)  ──►  plan per user (pure: map + diff)  ──►  per user, sequential, at most 10 calls/s:
                                      ▲                               add/pi (missing only) → PUT provenance → POST subscription × n → PUT configure-list-types
OG CaTH full read (GET /migration-support/account, once per run, held as an in-memory index)
```

- **The source is AI CaTH.** Users matching the selection are read from Postgres in keyset pages of 100, with their subscriptions and `subscription_list_type`.
- **Only `VERIFIED` users are reverse-migrated.** Every admin is skipped, SSO admins included (Decision U13).
- **The target is OG CaTH, behind an `OgCathTarget` interface.** It has one read (`readAll`, the existing `getMigrationUsers` with no filter) and four writes, one per existing endpoint (Decision U17). An `http` implementation calls PIP. An in-memory `fixture` implementation that copies those endpoints' rules is used by unit tests, local dev and E2E.
- **The diff is done in CaTH, and a user is never created twice** (Decision U18). The full OG read gives every OG user with their role, subscriptions and list types, so CaTH decides per user with no per-user reads:
  - **missing** (no OG row for `(userProvenance, provenanceUserId)`): create it with `add/pi`, then set its sign-in and verified dates, add its subscriptions and set its list types
  - **matched**: never create it. Apply only later sign-in and verified dates, the missing subscriptions, the missing list types (sent as the union, because `configure-list-types` replaces the set), and AI CaTH's language when it differs (Decision U21)
  - **unchanged**: nothing is written
- **The requester check** (section 2): a `PI_AAD` create needs the running system admin's OG CaTH user ID as `x-requester-id`. It's found in the one OG read, before any write, and only when the plan holds a `PI_AAD` create.
- **A dry run is required before a real run** (Decision U7). It runs the same AI read, OG read, mapping, diff and requester check, and makes **no PIP write**: there's no dry-run endpoint. It predicts PIP's outcome from the read and PIP's own rules (`ProvenanceValidator`, email present and at most 254 characters, existing provenance ID, the requester rule). "Start reverse migration" is allowed only when a dry run that finished in the last hour had exactly the same options.
- **No deletes** (Decision U2). An OG record with no AI match stays as it is. No subscription is replaced and no list type or language is removed.

### What's reused from #1483, and what's refactored

The run, history, failure and skip handling are the same in both areas, so they move from `users/` and the #1483 controllers into `run/` and shared views. **#1483's behaviour and markup don't change.** Its existing unit and template tests are the regression net for the extraction. Their assertions stay as they are, and only imports and mocks change where a function moved.

| Piece | Today (#1483) | After |
|---|---|---|
| Global `active_lock`, heartbeat, stale recovery, SIGTERM stop, `deriveFinalStatus`, threshold, audit, CSV, failure sections | `run/` | Unchanged, reused as is |
| The run loop: heartbeat timer, lost-lock check, source totals, batch tallies and failures, threshold, stop, yield, finish, `toStopReason`, PII-free logging | `users/user-migration.ts` `runUserMigration` | `run/run-executor.ts` `executeRun(runId, pipeline)`. Users and reverse users each supply a `RunPipeline` (`prepare` gives totals and an async iterable of batches; `processBatch` returns counts, failures, processed and an optional `stopReason`) |
| Start: acquire the lock, fire and forget, then log a crash | `startUserMigration` | `run/run-lifecycle.ts` `startRun(area, request, execute)` |
| Tallies (`countUser`, `addCounts`, `addSkipCounts`), `RECORD_TYPE` | `users/batch-tally.ts`, `users/mapping.ts` | `run/batch-tally.ts`. Both areas have USER and SUBSCRIPTION record types. `SkipReason` widens to `string` |
| Run view, status tag classes, skip-reason rows, report with failure sections, failure CSV for a run, recent runs | `users/run-report.ts` | `run/run-report.ts`, parameterised by a `MigrationArea` (below) |
| History row, count lines, latest-run banner, active-run text and link, failure-section view model (hrefs, pagination) | #1483 controllers | `run/run-views.ts`, so the two areas' controllers stay thin |
| "Latest finished all-scope dry run, out of date once a migration of the same area has started since" | `users/summary.ts` `toWouldMigrate` | `run/run-summary.ts` `findLatestDryRunTotals(area)` |
| Date-range validation (`parseDate`, partial and unreal dates, future dates, From after To, London today) | `users/options-validation.ts` | `run/date-range-validation.ts` `validateDateRange(input, fields, messages)`. Users keep `lastSignedInFrom`/`To`, and reverse uses `changedFrom`/`To` |
| `SourceUnavailableError` | `users/source.ts` | `run/pip-unavailable-error.ts` `PipUnavailableError` (the same reasons). For reverse users, PIP is the target, so "source" would mislead |
| Templates for the history table, run status, tallies, skip-reasons table, failures accordion, and date input | Inline in the #1483 `.njk` files | Nunjucks macros in `libs/migration/src/views/migration/`, imported by both areas' pages |
| Run page labels (tallies, skip reasons, failures, accordion, pagination) and history labels | Page `en.ts`/`cy.ts` | `libs/migration/src/locales/{en,cy}.ts` (`runPage`, `history`), because two pages now share them (the CLAUDE.md "shared content" exception) |
| PIP request plumbing (base URL, scope, token cache, timeout, retry policy, request headers, logging) | Inside `getMigrationUsers` | `pip-api-client/src/account-management-request.ts`, which `getMigrationUsers` and the four writes in `account-writes.ts` share |

`MigrationArea` (`run/migration-area.ts`) is what the generic report and view code needs from an area:

```ts
interface MigrationArea {
  code: string;                       // "USERS" | "REVERSE_USERS"
  recordTypes: string[];              // ["USER", "SUBSCRIPTION"]
  runPath: string;                    // "/migration-users-run" | "/migration-reverse-users-run"
  failureReasonOrder: string[];
  skipReasonOrder: string[];
  labels: (t: MigrationLocale) => { failureReasons: Record<string, string>; skipReasons: Record<string, string>; userIdHeading: string; sourceTotal: string };
  describeOptions: (options: unknown, t: MigrationLocale) => string;
}
```

`runPagePath(area, runId)` looks the path up by area code. Then the "already in progress" inset on either area's page links to the active run, whichever area it belongs to. Today #1483 links only a USERS run, so this is a small improvement to #1483.

### Architecture decisions

1. **Run in-process in the web pod, under the global lock** (same as #1483 Decisions 3 and 13). The area code is `REVERSE_USERS`. A Users run blocks a Reverse Users run, and the other way round. So CaTH never races itself against OG CaTH.
2. **One OG read per run, in memory.** `readAll` calls `getMigrationUsers({}, "background")`. The result is indexed by `(userProvenance, provenanceUserId)` only, as an exact, case-sensitive match. That's the same match as PIP's `findExistingByProvenanceId` (`database/UserRepository.java:22-24`). There's no email index, because email isn't a matching key in either system (Decision P16).
   - The index keeps **every** OG row per identity, each with its `userId`, `roles`, `lastSignedInDate`, `lastVerifiedDate`, subscription keys and list types. `pi_user` has no unique constraint on the identity, and PIP's own lookup by it (`findByProvenanceUserIdAndUserProvenance`, an `Optional`) fails with a 500 when there are two, so an identity with two rows fails as `OG_ACCOUNT_DUPLICATED` and nothing is written for it.
   - It isn't updated after a write. AI CaTH's `user_provenance_id` is unique and each user is read once per run, so no identity is written twice in a run, and the next run reads OG CaTH afresh.
3. **One user at a time, sequential, at most 10 requests a second** (`MIN_REQUEST_INTERVAL_MS = 100` in `reverse-users/writer.ts`, applied before every call), honouring `Retry-After` on 429 (Decision U6). The stop signal and lock loss are checked between users.
4. **Retries follow what PIP does with a resend** (Decision P11, restored by U17):
   - `POST /account/add/pi` is **never retried after an outcome CaTH can't see** (timeout, network error, 5xx): PIP's duplicate check (`ProvenanceUserIdValidator`) is a read then an insert with no unique constraint, so a resend could create a second account. The run stops `SOURCE_UNAVAILABLE`, and the next run's fresh read decides what happened. Only a 429, which PIP refused before doing anything, is retried (`RETRY_POLICY.CREATE`).
   - `PUT /account/provenance`, `POST /subscription` and `PUT configure-list-types` are retried on 429, 5xx, timeouts and network errors (3 attempts, backoff of at least 1 s): setting a date or a set again is the same write, and PIP replaces a same-key subscription (`SubscriptionService.duplicateSubscriptionHandler`).
5. **Failures that affect every record stop the run; failures about one user are tallied:**
   - 401/403 on any call: `SOURCE_UNAUTHORISED` (the token's `APPROLE_api.request.admin`, or a requester's role).
   - A `PI_AAD` create whose requester PIP can't find (404): `REQUESTER_NOT_OG_ADMIN`.
   - 400, any other unexpected status, or a 201 from `add/pi` with neither one created ID nor an errored entry: `UNEXPECTED_ERROR`, because CaTH sent or read something wrong.
   - Unreachable after retries (or an uncertain create): `SOURCE_UNAVAILABLE`.
   - `ERRORED_ACCOUNTS` on `add/pi` (PIP always answers 201): the user fails `REJECTED_BY_OG_CATH`, with PIP's fixed-text `errorMessages` as the detail.
   - 404 on a PUT or the subscription POST (the OG user went since the read): the user fails `WRITE_FAILED` "OG CaTH account not found"; what was already written stays.
   - When the run stops part-way through a page, the users already written are tallied and the user in flight isn't.
6. **Per user, in order:** `add/pi` (missing users only), `PUT /account/provenance` with `lastSignedInDate` and/or `lastVerifiedDate` (when there's a date to set), one `POST /subscription` per missing subscription, then `PUT configure-list-types` (when something is new).
   - Before a real run writes a user, the runner re-reads them from AI CaTH, so a user deleted mid-run isn't recreated in OG CaTH. A dry run doesn't re-read.
7. **Audit:** the start entry goes through `auditLogMiddleware`, and the completion entry through `logRunFinished`, with new `AuditLogAction` values (section 2). The same pattern as #1483. The start entry of a `MIGRATE` also records the run ID of the dry run that passed the gate.
8. **Writes are on in non-prod only** (Decision U8). `apps/web/helm/values.yaml` sets `MIGRATION_REVERSE_TARGET` with a template condition on `.Values.global.environment`: `http` for aat, demo, perftest and ithc, and empty, meaning not configured, for prod. Preview and E2E use the fixture. Local `.env` defaults to the fixture.
9. **A matching dry run in the last hour gates every start** (Decision U7). `reverse-users/dry-run-gate.ts` runs on the server for both GET and POST of the confirm page, not just in the UI.
10. **Roles, email and names are never updated** for a matched user (Decisions U9, U11, U12): `PUT /account/provenance` accepts only `lastSignedInDate` and `lastVerifiedDate`, and CaTH sends only those.

### Run lifecycle

```mermaid
sequenceDiagram
  participant A as Admin
  participant W as Web pod
  participant DB as Postgres (AI CaTH)
  participant P as OgCathTarget (PIP / fixture)
  A->>W: POST /migration-reverse-users-confirm (confirm)
  W->>DB: checkDryRunGate(options): finished dry run, same options, < 1 hour, no MIGRATE since
  alt gate fails
    W-->>A: re-render the confirm page with the reason and a link to run a dry run (no lock, no audit)
  else gate passes
    W->>DB: recoverStaleRuns(); INSERT migration_run (area REVERSE_USERS, active_lock)
    alt P2002
      W-->>A: redirect /migration-reverse-users (already in progress banner)
    else acquired
      W-->>A: 302 /migration-reverse-users-run/:runId
      W->>DB: count selection (source totals), load reference data
      W->>P: readAll() (GET /migration-support/account), build OG index
      W->>DB: requester check: the run's admin (startedByUserId → SSO provenance ID)
      opt the admin is not an OG CaTH admin
        W->>DB: page the selection's VERIFIED PI_AAD users; any planned create → FAILED REQUESTER_NOT_OG_ADMIN, nothing written
      end
      loop each keyset page of 100 AI CaTH users
        loop each user (stop and lock checked first)
          W->>W: map + diff against index (pure)
          opt MIGRATE and something to write
            W->>DB: re-read the user
            W->>P: add/pi (missing only) → PUT provenance → POST subscription × n → PUT configure-list-types
          end
        end
        W->>DB: tallies, skips, failures, heartbeat; threshold and stop checks
      end
      W->>DB: finish (status, active_lock = NULL), audit "Reverse migrate users run finished"
    end
  end
```

## 2. Implementation Details

TEMPLATE SOURCE: write fresh

### File structure

```
libs/migration/
├── package.json                     # + "./config" export; build: "tsc && cp -r src/views dist/"
└── src/
    ├── config.ts                    # NEW: moduleRoot (views), testSupportRoutes
    ├── index.ts                     # + reverse users exports, generic run exports
    ├── locales/en.ts, cy.ts         # + reverseUsers, runPage, history, areaInProgress (below)
    ├── views/migration/             # NEW: shared Nunjucks macros
    │   ├── run-history.njk          #   migrationRunHistory(history, labels): table, tags, count lines, View links
    │   ├── run-detail.njk           #   migrationRunStatus, migrationRunTallies, migrationRunSkipReasons, migrationRunFailures
    │   └── date-range.njk           #   migrationDateInput(field, legend, ...) (the #1483 dateInput macro)
    ├── test-support-routes/test-support/
    │   └── migration-fixture-target.ts   # NEW: GET state, POST seed the signed-in admin, DELETE reset (404 unless the target is fixture)
    ├── run/
    │   ├── batch-tally.ts           # MOVED from users/
    │   ├── date-range-validation.ts # EXTRACTED from users/options-validation.ts
    │   ├── migration-area.ts        # NEW: MigrationArea, runPagePath
    │   ├── pip-unavailable-error.ts # MOVED + renamed from users/source.ts
    │   ├── run-executor.ts          # EXTRACTED from users/user-migration.ts; exports toStopReason (also maps RunStoppedError)
    │   ├── run-stopped-error.ts     # NEW: RunStoppedError(stopReason), for a stop that is not PIP being unavailable
    │   ├── run-report.ts            # EXTRACTED from users/run-report.ts (generic over MigrationArea)
    │   ├── run-summary.ts           # EXTRACTED from users/summary.ts
    │   ├── run-views.ts             # EXTRACTED from the #1483 controllers
    │   ├── run-lifecycle.ts         # + startRun; STOP_REASON + REQUESTER_NOT_OG_ADMIN
    │   ├── run-queries.ts           # findLatestRun: + mode, status set and exact `options` match; + hasRunStartedSince(area, mode, since)
    │   ├── run-audit.ts             # + REVERSE_USERS completion action
    │   └── (failure-csv, failure-sections, failure-threshold, unique-violation unchanged; FailureRow.ogUserId renamed userId)
    ├── users/                       # #1483, slimmed: area.ts (USERS_AREA) replaces run-report.ts; user-migration.ts
    │                                # becomes a RunPipeline; summary.ts uses run-summary; options-validation uses date-range-validation
    └── reverse-users/               # NEW
        ├── area.ts                  # REVERSE_USERS_AREA (code, labels, reason orders, describeOptions, runPath)
        ├── options-validation.ts    # validateReverseUserMigrationOptions, parseReverseUserMigrationOptions, toSelectionWindow
        ├── dry-run-gate.ts          # DRY_RUN_MAX_AGE_MS, checkDryRunGate(options, now) -> ready | blocked with a reason
        ├── ai-cath-source.ts        # countSelection(options), findSelectionPage(options, afterUserId, take), findUserForWrite(userId)
        ├── reference-data.ts        # locationNameById, listTypeNameById (including soft-deleted rows, for the name only)
        ├── og-cath-list-types.ts    # OG_CATH_LIST_TYPES: the PIP ListType allowlist (below)
        ├── mapping.ts               # pure: tables, toPiUser, toPipSubscription, toPipListTypes
        ├── og-cath-index.ts         # buildOgCathIndex(users), findOgUsers: every row per identity, with role, subscription keys, list types
        ├── planning.ts              # pure: planReverseUser(aiUser, index, reference) -> skip | fail | unchanged | write (create or ogUserId), isMediaCreate
        ├── requester.ts             # pure: resolveMediaCreateRequester(adminIdentity, index) -> og-admin (OG user ID) | not-og-admin
        ├── og-cath-target.ts        # OgCathTarget interface, OgUser and write result types
        ├── target-factory.ts        # createOgCathTarget(): http | fixture | undefined (production guard)
        ├── http-target.ts           # adapts getMigrationUsers and the four writes of account-writes.ts
        ├── fixture-target.ts        # in-memory fake OG CaTH (seeded, resettable, addFixtureOgCathAdmin) with the existing endpoints' rules
        ├── writer.ts                # writeUser(plan, context): one user's paced calls in order, PIP's answers -> counts; createPacer
        ├── reverse-migration.ts     # startReverseUserMigration + the RunPipeline
        ├── summary.ts               # getReverseUserMigrationSummary()
        └── session.ts               # SessionData.migrationReverseUsers.pendingOptions

libs/pip-api-client/src/
├── account-management-request.ts    # NEW: shared request (GET/POST/PUT, path, query, body, headers, RETRY_POLICY) -> typed outcome
├── account-management.ts            # getMigrationUsers, now built on the shared request (behaviour unchanged)
└── account-writes.ts                # NEW: createPiUser, updatePiUserLastSignedIn, createPipSubscription, configurePipListTypes (below)

libs/system-admin-pages/src/audit-log/logger.ts   # + 3 AuditLogAction values
libs/test-support/src/routes/test-support/
├── migration-runs.ts                # + optional `area` (scopes the run delete and the user prefix)
├── users.ts                         # POST accepts optional createdDate, lastSignedInDate, lastVerifiedDate
└── subscriptions.ts                 # POST accepts optional dateAdded, caseName, caseNumber

apps/web/src/
├── app.ts                           # + migration moduleRoot in modulePaths; mount testSupportRoutes inside the test-support guard
└── pages/(system-admin)/
    ├── migration/                   # + third tile
    ├── migration-users/             # use shared macros/views (markup unchanged)
    ├── migration-users-run/[runId]/ # use shared macros/views (markup unchanged)
    ├── migration-reverse-users/                 # index.ts index.njk en.ts cy.ts index.test.ts index.njk.test.ts
    ├── migration-reverse-users-confirm/         # index.ts index.njk en.ts cy.ts index.test.ts index.njk.test.ts
    └── migration-reverse-users-run/[runId]/     # index.ts index.njk en.ts cy.ts index.test.ts index.njk.test.ts failures.ts failures.test.ts

apps/web/helm/values.yaml            # + MIGRATION_REVERSE_TARGET: http unless global.environment is prod
apps/web/helm/values.yaml.test.ts    # + the prod condition and the preview fixture override
helm/cath-service/values.preview.template.yaml    # + MIGRATION_REVERSE_TARGET: "fixture"
apps/web/.env.example                # + MIGRATION_REVERSE_TARGET=fixture, with a warning about http
e2e-tests/tests/system-admin/migration-reverse-users.spec.ts
e2e-tests/utils/test-support-api.ts  # + reverse seed, fixture-target get/reset/admin seed, area-scoped cleanup
e2e-tests/playwright.config.ts       # + MIGRATION_REVERSE_TARGET=fixture in both webServer commands
```

`libs/migration` gains templates, so it now needs `config.ts` with `moduleRoot`, registered in `apps/web/src/app.ts` `modulePaths` (`configureGovuk` adds `<moduleRoot>/views`). It also needs a build step that copies `src/views` to `dist/`, as `web-core` does.

### Pages and routes

| URL | Method | Purpose |
|---|---|---|
| `/migration` | GET | Existing. A third tile, "Reverse users (including subscriptions)", after Users, linking to `/migration-reverse-users` |
| `/migration-reverse-users` | GET | `recoverStaleRuns()`, then: warning text at the top, the summary panel, the options form (replaced by an inset while any area's run is active or when the target isn't configured), and the 20 most recent `REVERSE_USERS` runs. Also the latest-run banner for Failed or Completed with errors (#1483 Decision 3) |
| `/migration-reverse-users` | POST | `action=dryRun`: validate, start a `DRY_RUN` and redirect to its run page. `action=start`: validate, store the options in the session, redirect to `-confirm` |
| `/migration-reverse-users-confirm` | GET | The warning page. With no options in the session, redirect back. Shows the selection and live AI CaTH counts for it, then runs `checkDryRunGate`. **Gate passes:** the gating dry run's figure, `govukWarningText`, and Confirm/Cancel. **Gate fails:** the reason (below) and a "Go back and run a dry run" link to `/migration-reverse-users` (keeping `lng`), with **no Confirm button**. **No PIP call**, so it can't time out |
| `/migration-reverse-users-confirm` | POST | `cancel` redirects back. `confirm` runs `checkDryRunGate` again. If it fails (for example, the hour ran out while the page was open), the page re-renders in its blocked state, with no lock and no audit. If it passes, it acquires the lock, starts `MIGRATE`, clears the session and redirects to the run page. Already running: redirect back with the banner |
| `/migration-reverse-users-run/:runId` | GET | Shared run detail macros: status and Dry run tags, details, tallies, "Why records were skipped", failures accordion per reason with paging, "Refresh" while in progress. `?reason=&page=` as in #1483. 404 unless the run is a `REVERSE_USERS` run with a UUID ID |
| `/migration-reverse-users-run/:runId/failures` | GET | CSV `migration-reverse-users-<runId>[-<reason>].csv`, the same rules as #1483 |
| `/test-support/migration-fixture-target` | GET, POST, DELETE | Test-support only (mounted inside the `ENABLE_TEST_SUPPORT` guard). GET returns `{ target: "fixture", users }`. POST gives the signed-in admin (from the session, through their AI CaTH SSO provenance ID) an OG CaTH account in the fixture as an SSO `SYSTEM_ADMIN`, as signing in to OG CaTH would. DELETE resets to the seed, which drops that admin. All return 404 unless `createOgCathTarget()` is the fixture |

Every page handler is `[requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`.

**Layout:** the warning text, banner, error summary and summary list are full width. The form is two-thirds (Decision U3). The history table has no "Started by" column, and its counts are plain text, one per line (the shared `migrationRunHistory` macro).

**Form:** a radios fieldset "Which records do you want to migrate back to OG CaTH?":
- "All records"
- "Records created or changed between dates", which reveals two `govukDateInput`s (`changedFrom`, `changedTo`) with the hint in the content table below.

The buttons are **Dry run** first, then **Start reverse migration** (`govuk-button--warning`), the same order as #1483, so Enter takes the safe action. Start always leads to the confirm page, which explains if the gate isn't met.

### The dry-run gate (`reverse-users/dry-run-gate.ts`)

```ts
export const DRY_RUN_MAX_AGE_MS = 60 * 60 * 1000;
```

`checkDryRunGate(options, now)` returns `ready` (with the dry run), or `blocked` with one reason, checked in this order:

1. **`NO_MATCHING_DRY_RUN`:** there's no `REVERSE_USERS` `DRY_RUN` with status `COMPLETED` or `COMPLETED_WITH_ERRORS` whose `options` exactly equal the pending options (Postgres jsonb equality). It takes the latest such run by `startedAt`. In-progress and failed dry runs never count, and neither does a dry run with other options.
2. **`MIGRATION_SINCE`:** a `REVERSE_USERS` `MIGRATE` has `startedAt` later than that dry run's `startedAt`. Only one run holds the lock, so this is "after it finished". A forward `USERS` run doesn't count.
3. **`DRY_RUN_TOO_OLD`:** the dry run's `finishedAt` is earlier than `now - DRY_RUN_MAX_AGE_MS`. Exactly 60 minutes is still allowed.

The confirm controller calls it in both GET and POST, and passes `now` in, so tests are deterministic. The gate is the only route to `startRun` for `MIGRATE`. There's no other `MIGRATE` path, and the dry run itself isn't gated.

**Confirm page figures:**
- "Users selected in AI CaTH" and "Subscriptions selected in AI CaTH" are live counts.
- When the gate passes, "Would be written to OG CaTH" shows the gating dry run's `migrated` tallies, its time and who ran it.
- When it's blocked, the row is replaced by the reason text (content table).

**Summary panel:** the rows are:
- "Missing from OG CaTH or different": "{users} users and {subscriptions} subscriptions, from the dry run of all records at {time} by {admin}"
- "Last reverse migration": "{time} by {admin} ({status})"

The first row comes from `findLatestDryRunTotals("REVERSE_USERS")`, the latest finished (`COMPLETED`/`COMPLETED_WITH_ERRORS`) `ALL`-scope dry run. When none exists, or once a `REVERSE_USERS` `MIGRATE` has started after it, it reads "Run a dry run of all records to see what is missing from OG CaTH" (Decision U1). The panel has no one-hour rule: it's information, not a gate.

### Selection and the date range (no schema change)

AI CaTH has no `updated_at` on `user`, `subscription` or `subscription_list_type`. **Recommendation: filter on existing columns and don't change the schema.** A user is selected when any of these falls in the range:
- `user.created_date`
- `user.last_signed_in_date`
- a `subscription.date_added`

The range is inclusive London dates, converted to `[from 00:00 Europe/London, to+1 00:00 Europe/London)` in UTC.

Why this is defensible:
- Every AI CaTH sign-in updates `last_signed_in_date`. B2C, CFT IDAM, Crime IDAM and SSO all go through `createOrUpdateUser`.
- Every user-made change needs a signed-in session.
- A new subscription has its own `date_added`.
- The whole selected user is diffed against OG CaTH, so including a user who didn't change costs nothing; it's skipped as unchanged.

The gap: a user can change a list type or language in a session whose sign-in falls *before* the range, then sign in again *after* it. That change isn't selected. The hint says so, and "All records" always catches it, because the diff is cheap and writes only differences. Adding `updated_at` columns to three core tables, plus triggers or Prisma `@updatedAt` on every write path, isn't worth it for that gap.

The query is a Prisma `findMany` with `OR` across the three conditions (the last via `subscriptions: { some: { dateAdded } }`), ordered by `userId`, keyset paged by `userId > after`, `take: 100`, including `subscriptions` and `subscriptionListTypes`. `countSelection` runs the same `where`.

### Mapping back to PIP formats (`reverse-users/mapping.ts`)

The tables are `const` maps at the top of the module, as in #1483.

| From AI CaTH | To OG CaTH (`PiUser` / `Subscription` / `SubscriptionListType`) | Otherwise |
|---|---|---|
| Role `VERIFIED` | `roles: "VERIFIED"` on `add/pi`, for new users only. A matched user's role is never sent or changed (Decision U9) | |
| Role `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC`, `INTERNAL_ADMIN_LOCAL` | | Skip `ADMIN_ACCOUNT`, with every subscription of that user, SSO admins included (Decision U13) |
| Any other role | | Fail `USER_INVALID` (detail `role`) |
| Third-party users | | Out of scope by construction: they live in `third_party_user` (`libs/third-party-user`), not `user` |
| Provenance `PI_AAD`, `CFT_IDAM`, `CRIME_IDAM` | The same value. All provenance IDs are valid sign-in identities in OG CaTH, Crime IDAM included (Decision U10). A missing `PI_AAD` user is created with the running admin as requester (Decision U17) | Any other value, including `SSO` on a VERIFIED user: fail `UNMAPPED_PROVENANCE`. PIP's `ProvenanceValidator.checkRoles` refuses a VERIFIED SSO user |
| `user_provenance_id` | `provenanceUserId` on `add/pi`, and in the `PUT /account/provenance` path (URL-encoded) | Blank: fail `USER_INVALID` |
| `email` | `email` on `add/pi`, for **new users only**. A matched user's email is never sent, compared or checked (Decision U12) | A new user with a missing email, or one over 254 characters: fail `USER_INVALID`, which is PIP's `ConditionalEmailValidator` rule, so the dry run predicts it. PIP also checks the email is well formed (Apache Commons `EmailValidator`); CaTH doesn't copy that, so such a user shows as `REJECTED_BY_OG_CATH` in the real run only |
| `first_name`, `surname` | `forenames`, `surname`, for **new users only**. Never compared or sent for matched users (Decision U11) | |
| `user_id` | Not sent: `PiUser.userId` is `@GeneratedValue` and `insertable = false`. PIP returns the new ID in `CREATED_ACCOUNTS[0]`, which CaTH uses for that user's later calls (Decision P6) | |
| `last_signed_in_date` | `lastSignedInDate` by `PUT /account/provenance` after the create, because `add/pi` sets it to now (Decision U14). For a matched user, only when more than a minute later than OG's: the PUT sets whatever it's sent. Sent as whole UTC seconds (`Instant.parse`, `DateTimeHelper`) | Null in AI CaTH: not sent, and PIP's "now" stands for a new user |
| `created_date` | Not carried: `add/pi` sets it to now, and the PUT accepts only `lastSignedInDate` and `lastVerifiedDate` | |
| `last_verified_date` | `lastVerifiedDate` in the same `PUT /account/provenance`, with the same rules as `last_signed_in_date`: always for a new user (`add/pi` sets it to now), and for a matched user only when more than a minute later than OG's (Decision U20) | |
| Subscription `LOCATION_ID` | `POST /subscription` with `channel: "EMAIL"`, `searchType: "LOCATION_ID"`, `searchValue`, `userId` (the OG user ID, also the `x-requester-id`), `locationName` from AI CaTH `location.name`. IDs are the same in both systems (#1483 Decision 12) | Not a known AI CaTH location: fail `LOCATION_NOT_FOUND` |
| Subscription `CASE_NUMBER` / `CASE_NAME` | The same search type with `searchValue`, plus `caseNumber` / `caseName`, the same body PIP frontend sends (`SubscriptionService.createSubscriptionPayload`) | |
| Any other search type (for example legacy `CASE_ID`) | | Fail `UNMAPPED_SEARCH_TYPE`. PIP's check constraint allows only `LOCATION_ID`, `LIST_TYPE`, `CASE_NUMBER` and `CASE_NAME` (`src/main/resources/db/migration/V1.23__remove_caseId_and_urn_subscriptions.sql`), and any other value is a 400. The user and their other subscriptions still migrate |
| Channel | Always `EMAIL` (AI CaTH has no channel column) | |
| `list_type_ids` | Names via `list_types.name` (looked up by ID within this environment, never a hard-coded ID), kept only if the name is in `OG_CATH_LIST_TYPES`, with **no renaming** (Decision U19). `PUT configure-list-types` replaces the set, so CaTH sends the **union** of OG's values and AI's, only when AI adds something (Decision P12) | No `list_types` row: fail `LIST_TYPE_NOT_FOUND`. A name not in `OG_CATH_LIST_TYPES`: fail `LIST_TYPE_NOT_IN_OG_CATH`, naming the AI CaTH list type. The rest are still sent |
| `list_language` `ENGLISH` / `WELSH` | The same values, in the same union | Fail `UNMAPPED_LANGUAGE` |

**`OG_CATH_LIST_TYPES`** (`reverse-users/og-cath-list-types.ts`) is a `const` set of the constant names of the pip-data-models `ListType` enum (`src/main/java/uk/gov/hmcts/reform/pip/model/publication/ListType.java`).
- **Why CaTH filters:** PIP doesn't validate list types. `SubscriptionListType.listType` is a plain `List<String>` in a `text[]` column (`model/subscription/SubscriptionListType.java:44-47`). So anything CaTH sends is stored, and an AI-only name would sit in OG CaTH matching nothing.
- **No list type renaming (Decision U19).** The two names that differ between the systems (`CROWN_ADVANCED_PDDA_LIST` / `CROWN_ADVANCE_PDDA_LIST`, `INTERIM_APPLICATIONS_DAILY_CAUSE_LIST` / `INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST`) are being fixed at source, so the migration doesn't map them. Until then they fail as `LIST_TYPE_NOT_IN_OG_CATH`.
- **Which version:** the names come from the pip-data-models version pip-account-management pins, `2.3.63` at `build.gradle:195`.
- **Deprecated constants are excluded** (`isDeprecated = true`, for example `CIC_DAILY_HEARING_LIST`), and they fail as `LIST_TYPE_NOT_IN_OG_CATH`. PIP strips deprecated names from `subscription_list_type` in its own migrations (`V1.11`, `V1.12`), so writing them back would undo that (Decision P15).
- A header comment names the source file and version.

### What "missing", "differs" and "unchanged" mean (`reverse-users/planning.ts`)

**A user is matched** on `(userProvenance, provenanceUserId)` in the OG index, as an exact match.
- **Missing:** no OG row. Create it with `add/pi`, then set its sign-in date, add its subscriptions and set its list types.
  - Email isn't checked against other OG users. PIP has no email uniqueness rule for verified users, and an email match isn't a sign-in identity in either system (Decision P16).
- **More than one OG row:** fail `OG_ACCOUNT_DUPLICATED` ("{n} OG CaTH accounts"), and nothing is written. PIP's `PUT /account/provenance` looks the identity up with an `Optional` and fails with a 500, and which row a subscription belongs to would be a guess.
- **Matched, with something to add** (Decision U18). Never created again. Only these are written:
  - AI `lastSignedInDate` or `lastVerifiedDate` more than one minute later than OG's (or OG's is null). The read returns whole seconds in UTC (`PiUser.java:99`), so the minute tolerance absorbs the precision and time zone round trip, and users don't "differ" forever.
  - A mapped subscription OG lacks.
  - A mapped list type or language OG's set lacks (then the union is sent).
- **Fields that are never compared or written for an existing user:** names (Decision U11), email (Decision U12), role (Decisions U9 and U12).
- **Unchanged:** matched, and none of the above. Nothing is written, and the user is skipped as `ALREADY_IN_OG_CATH` with their known subscriptions.
- **A matched OG row with no `userId`:** fail `WRITE_FAILED` ("OG CaTH account has no user ID"); no write could name it.

**`OG_ACCOUNT_NOT_VERIFIED` is removed** (Decision P14, superseded 2026-12-03). Every OG CaTH admin is SSO: PIP's `ProvenanceValidator` requires it, and the user confirmed it. A reverse-migrated user is always `VERIFIED` with `PI_AAD`, `CFT_IDAM` or `CRIME_IDAM` provenance, and is matched on `(provenance, provenanceUserId)`, so it can never match an admin account. The guard was dead code.

**A subscription** is keyed by `(searchType, searchValue)` against all of the matched OG user's subscriptions. That's the key PIP replaces on (`SubscriptionService.duplicateSubscriptionHandler`). Only subscriptions the read shows are missing are sent, so the replacement never happens. With no deletes, the only outcomes are:
- **missing:** send it
- **already there:** skip `ALREADY_IN_OG_CATH`, not sent
- **can't map:** fail

There is no "differs": the key is the subscription.

**List types and languages:** `PUT configure-list-types` replaces the user's whole set, creating the row when there's none (`SubscriptionListTypeService.configureListTypesForSubscription`). So CaTH sends the union of OG's values and the new ones, only when something is new, and nothing is ever narrowed. A change a user makes in OG CaTH between the read and the PUT would be lost; the window is one user's calls, and the next run doesn't put it back (P12).

### The requester check (`reverse-users/requester.ts`, `reverse-migration.ts`)

PIP lets a `PI_AAD` `VERIFIED` user be created only when the `x-requester-id` is an OG CaTH `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC` or `INTERNAL_SUPER_ADMIN_CTSC` (`AccountAuthorisationService.userCanCreateAccount`, with `SYSTEM_ADMIN` added by hmcts/pip-account-management#653). CFT IDAM and Crime IDAM creates need no requester, and CaTH sends none.

- **Who:** the admin who started the run. `migration_run.startedByUserId` is their AI CaTH user ID; their AI CaTH `user` row is SSO, with `userProvenanceId` = their Entra object ID (`findAdminIdentity`).
- **How:** `resolveMediaCreateRequester` looks up `(SSO, that provenance ID)` in the run's OG index, so there's no extra PIP call. A row with one of the three roles gives the `x-requester-id`: that row's OG `userId`.
- **When:** in `prepare`, before any write, in a dry run too. When the admin is an OG CaTH admin, the run goes on. When not, CaTH pages the selection's VERIFIED `PI_AAD` users (`findMediaSelectionPage`) and plans each one; if any is a create, the run stops `REQUESTER_NOT_OG_ADMIN` with nothing written ("Your account is not in OG CaTH, or is not an admin there. Sign in to OG CaTH, then run this again."). If none is, no requester is needed and the run goes on.
- **Belt and braces:** the writer refuses a `PI_AAD` create with no OG CaTH admin (a media user added to AI CaTH after the check), and a 404 from `add/pi` for the requester, with the same stop reason. Users already written are tallied.

### Counting

The tally shape is unchanged: `USER` and `SUBSCRIPTION`, each with migrated, skipped and failed. In a dry run, migrated means would migrate. A written user is counted from PIP's answers (`writer.ts`):

| What happened | User | Its subscriptions sent | Its other subscriptions |
|---|---|---|---|
| Every call succeeded (or a dry run) | migrated | migrated | known to OG: skipped `ALREADY_IN_OG_CATH`; can't map: failed |
| `add/pi` gave `ERRORED_ACCOUNTS` | failed `REJECTED_BY_OG_CATH`, PIP's `errorMessages` joined with `; ` as the detail | every subscription of the user skipped `USER_NOT_MIGRATED` | |
| A PUT or subscription POST gave 404 | failed `WRITE_FAILED` "OG CaTH account not found" | the ones already written migrated; the rest skipped `USER_NOT_MIGRATED` | as in the first row |

- A user with only a missing subscription, list type or later date is migrated.
- List types aren't tallied: the run model has `USER` and `SUBSCRIPTION` tallies only, and a list-type tally would change the shared run page and #1483. A list type that can't map is still a `LIST_TYPE` failure row against the user.
- A user with nothing to write is counted from the plan (`planning.ts` `countPlanned`): skipped (`ADMIN_ACCOUNT`, or `ALREADY_IN_OG_CATH` when unchanged), or failed in CaTH (mapping, `OG_ACCOUNT_DUPLICATED`) with all their subscriptions skipped `USER_NOT_MIGRATED`.
- A subscription is skipped with exactly one reason: `ALREADY_IN_OG_CATH`; `ADMIN_ACCOUNT` or `USER_NOT_MIGRATED`, following the user; or `NO_LONGER_IN_AI_CATH`.
- PIP's rejections count towards the failure threshold like any other failed user.

Skip reasons (`REVERSE_USERS`), in display order:

| Code | Label |
|---|---|
| `ADMIN_ACCOUNT` | Admin account (created by OG CaTH at sign-in) |
| `ALREADY_IN_OG_CATH` | Already in OG CaTH and unchanged |
| `NO_LONGER_IN_AI_CATH` | Removed from AI CaTH during the run |
| `USER_NOT_MIGRATED` | User was not migrated |

Failure reasons (`REVERSE_USERS`), in display order:

| Code | Label |
|---|---|
| `UNMAPPED_PROVENANCE` | Sign-in provider has no equivalent in OG CaTH |
| `USER_INVALID` | User record is incomplete or too long |
| `OG_ACCOUNT_DUPLICATED` | OG CaTH has more than one account for this sign-in |
| `LOCATION_NOT_FOUND` | Location does not exist in AI CaTH |
| `UNMAPPED_SEARCH_TYPE` | Subscription type has no equivalent in OG CaTH |
| `LIST_TYPE_NOT_FOUND` | List type does not exist in AI CaTH |
| `LIST_TYPE_NOT_IN_OG_CATH` | List type does not exist in OG CaTH |
| `UNMAPPED_LANGUAGE` | List language has no equivalent in OG CaTH |
| `REJECTED_BY_OG_CATH` | OG CaTH rejected the record |
| `WRITE_FAILED` | Could not be saved to OG CaTH |

New stop reason (shared `stopReasons`): `REQUESTER_NOT_OG_ADMIN`, "Your account is not in OG CaTH, or is not an admin there. Sign in to OG CaTH, then run this again." (Welsh placeholder).

Failure rows hold one of these, and no email or name (Decision U3):
- the **AI CaTH user ID** (`source_id`)
- `searchType:searchValue` for a subscription
- the list type name or language

`detail` holds one of these:
- the mapping detail
- for a rejected user, PIP's `errorMessages` joined with `; `, cut to the column length. They're the validators' fixed messages (for example "Invalid email provided. Should not be null, empty or badly formed."), never an email or name; the rest of each `ERRORED_ACCOUNTS` entry echoes the user's email and names, and is dropped (Decision P17)
- "OG CaTH account not found", or "{n} OG CaTH accounts"

It never holds a 4xx response body. The CSV and table heading for the ID column is "AI CaTH user ID" (`labels().userIdHeading`).

### PIP API client functions (`libs/pip-api-client/src/account-writes.ts`)

Four functions on PIP's existing endpoints, with the same token and scope as `getMigrationUsers` (Decision U3). Every one needs the token's `APPROLE_api.request.admin` (`@IsAdmin` on `AccountController`, `SubscriptionController` and `SubscriptionListTypeController`). For background runs only, never inside a web request. Each attempt has 15 s.

| Function | Request | Requester | Retry | Result |
|---|---|---|---|---|
| `createPiUser(user, { requesterId })` | `POST /account/add/pi`, body `[{ userProvenance, provenanceUserId, email, roles, forenames?, surname? }]`: one user, no `userId` or dates | `x-requester-id` only when given (PI_AAD) | `RETRY_POLICY.CREATE`: 429 only | 201 → `created` (exactly one UUID in `CREATED_ACCOUNTS`) or `rejected` (`ERRORED_ACCOUNTS[*].errorMessages`, strings only); 404 with a requester → `requester-not-found`; a 201 with neither → `unexpected-response` |
| `updatePiUserDates(provenance, id, dates)` | `PUT /account/provenance/{p}/{id}` (encoded), body with the given `lastSignedInDate` and `lastVerifiedDate`, each `"yyyy-MM-ddTHH:mm:ssZ"` | none | repeatable | 200 → `written`; 404 → `not-found` |
| `createPipSubscription(subscription)` | `POST /subscription`, body `{ channel, searchType, searchValue, userId, caseNumber?, caseName?, locationName? }` | `subscription.userId` | repeatable | 201 → `written`; 404 → `not-found` |
| `configurePipListTypes(userId, { listType, listLanguage })` | `PUT /subscription/configure-list-types/{userId}`, body `{ userId, listType, listLanguage }` | `userId` | repeatable | 200 → `written`; 404 → `not-found` |

Every function also returns `unauthorised` (401/403), `unexpected-response` (400 or another status; the 4xx body is never read), `unavailable` (after retries, or no token) or `not-configured`. Logs carry the host, method, path **template** and reason only: never an ID, header, email or body.

`account-management-request.ts` takes the method (`GET`, `POST`, `PUT`), request headers and a `retryPolicy` (`REPEATABLE` by default, or `CREATE`). `getMigrationUsers` keeps its `interactive`/`background` limits, and its tests pass unchanged.

**Removed:** `upsertMigrationUsers`, `migration-users-upsert.ts`, `MAX_MIGRATION_UPSERT_USERS` and their tests: the batches of 100, the `dryRun` POST and the outcome mapping that served #652. CaTH calls no other pip-account-management write endpoint, and no DELETE (Decision U2).

### The target interface and fixture (`reverse-users/og-cath-target.ts`, `fixture-target.ts`)

```ts
interface OgCathTarget {
  readAll(): Promise<OgUser[]>;
  createUser(user: OgUserCreate, requesterId: string | undefined): Promise<OgCreateResult>; // created | rejected | requester-not-found
  updateDates(userProvenance: string, provenanceUserId: string, dates: OgUserDates): Promise<OgWriteResult>; // written | not-found
  createSubscription(subscription: OgSubscriptionCreate): Promise<OgWriteResult>;
  configureListTypes(userId: string, listTypes: OgListTypes): Promise<OgWriteResult>;
}
// Every method throws PipUnavailableError when the run cannot go on
```

- **`createOgCathTarget()`** reads `MIGRATION_REVERSE_TARGET`:
  - `http` only when `isMigrationUsersSourceConfigured()` (the same five env vars)
  - `fixture` only when `NODE_ENV !== "production"` or `ENABLE_TEST_SUPPORT === "true"`, the guard #1483 uses; refused and logged otherwise
  - anything else, including the empty string prod renders, is `undefined`, which means not configured
- **The http target** passes `created`, `rejected`, `requester-not-found`, `written` and `not-found` through, and throws `PipUnavailableError` for the rest: `not-configured` → `not-configured` (`SOURCE_UNAVAILABLE`), `unauthorised` → `not-authorised` (`SOURCE_UNAUTHORISED`), `unavailable` → `unreachable` (`SOURCE_UNAVAILABLE`), `unexpected-response` → `unexpected-response` (`UNEXPECTED_ERROR`).
- **The fixture target is an in-memory fake OG CaTH** in module state, seeded with deterministic `E2E_REVERSE_`-prefixed users. It copies the existing endpoints, each rule commented with its source. Besides the `OgCathTarget` methods it has `updateAccount`, `postSubscription` and `putListTypes` in PIP's own shapes, so its rules can be tested with requests CaTH never sends:
  - **create:** a generated user ID and all three dates set to now; always answered (no 400) once authorised, with `rejected` and the validators' fixed messages for `SYSTEM_ADMIN`, a blank provenance ID, the `ProvenanceValidator` rule, an existing provenance ID (`ProvenanceUserIdValidator`), and an email that's missing, over 254 characters or badly formed. An unknown provenance or role enum is a 400
  - **#653's rule:** a `PI_AAD` `VERIFIED` create needs a requester whose fixture role is `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC` or `INTERNAL_SUPER_ADMIN_CTSC`. Another role is a 403 (`not-authorised`), an unknown requester `requester-not-found`, and no header PIP's 404, which the http target reads as `unexpected-response`
  - **`PUT /account/provenance`:** only `lastSignedInDate` and `lastVerifiedDate`, each an `Instant.parse` value, set as sent (earlier or later); any other key or value is a 400; an unknown identity `not-found`; two rows for the identity a 500, so `unreachable`
  - **`POST /subscription`:** needs a verified requester (403 otherwise; an unknown one is the same 404 as an unknown user); replaces a same-key subscription with a new ID; a search type that isn't a PIP `SearchType` is a 400
  - **`configure-list-types`:** needs a verified requester equal to the path user (403 otherwise); replaces the whole set, creating the row when there's none
  - **`addFixtureOgCathAdmin({ provenanceUserId, email, roles? })`:** the running admin's OG CaTH account, an SSO `SYSTEM_ADMIN` by default, once per identity. The test-support POST uses it for E2E; reset drops it
- **The seed** holds an unchanged and a changed CFT IDAM user, an OG-only media user, and two rows for `E2E_REVERSE_duplicate` (PIP's known limit: a sign-in racing a create). The legacy PI_AAD admin is gone with `OG_ACCOUNT_NOT_VERIFIED`.
- **State lives in one process.** That's correct for local dev, local E2E and preview, which all run one web replica. Production refuses the fixture. The test-support route seeds, resets and inspects it.
- **E2E never writes to real OG CaTH:**
  - Preview and the Playwright webServer set `MIGRATION_REVERSE_TARGET=fixture`.
  - The spec's `beforeAll` calls `GET /test-support/migration-fixture-target` and throws unless it returns `{ target: "fixture" }`. That route returns 404 for the `http` target, so a misconfigured environment fails before any run starts.

### Database schema

**No schema changes and no migration.**
- `migration_run.area` and `mode` are strings, so `REVERSE_USERS` needs no enum change.
- The tallies and skips already have the record types that are needed. `migration_failure.record_type` is a string.
- `migration_failure.source_id` holds the AI CaTH user ID, because AI CaTH is the source for this area.
- The gate uses the existing `options` `Json`, `status`, `startedAt` and `finishedAt` columns, and the existing `(area, started_at)` index.

Only the `migration.prisma` header comment changes ("Runs that move data between OG CaTH (PIP) and AI CaTH"). Confirm `yarn db:migrate:dev` generates nothing.

### Audit (`libs/system-admin-pages/src/audit-log/logger.ts`)

The new values are:
- `MIGRATE_REVERSE_USERS = "Reverse migrate users"`
- `MIGRATE_REVERSE_USERS_DRY_RUN = "Reverse migrate users dry run"`
- `MIGRATE_REVERSE_USERS_RUN_FINISHED = "Reverse migrate users run finished"`

Add the last to `COMPLETION_ACTION_BY_AREA` under `REVERSE_USERS`. The start `entityInfo` comes from `describeRunStartForAudit(runId, mode, options)` (the scope and dates). For `MIGRATE` it also carries the gating dry run's ID.

### Configuration

| Variable | Kind | Value |
|---|---|---|
| `MIGRATION_REVERSE_TARGET` | **New**, plain `environment` value | `http` or `fixture`. Anything else is not configured |
| `PIP_ACCOUNT_MANAGEMENT_URL`, `PIP_ACCOUNT_MANAGEMENT_SCOPE`, `PIP_API_CLIENT_ID`/`_SECRET`, `AZURE_TENANT_ID` | Existing (#1483) | Unchanged. The same host and token for reads and writes |

**Per environment** (Decision U8):

| Where | Setting | Result |
|---|---|---|
| `apps/web/helm/values.yaml` | ``MIGRATION_REVERSE_TARGET: '{{ if ne .Values.global.environment `prod` }}http{{ end }}'``, the same backtick-literal condition `CATH_API_URL` uses, with a comment saying PROD is enabled only by an agreed change at cut-over | `http` for aat, demo, perftest and ithc. Empty, so not configured, for prod. Flux deploys this chart as `cath-web` in every environment, so the condition covers Flux too |
| `helm/cath-service/values.preview.template.yaml` | `MIGRATION_REVERSE_TARGET: "fixture"`, with a comment. Preview deploys with `GLOBAL_ENVIRONMENT="aat"` (`.github/workflows/job.helm-deploy.yml:118`), so without this override it would inherit `http` and write to OG CaTH staging | `fixture` |
| `e2e-tests/playwright.config.ts` | `MIGRATION_REVERSE_TARGET=fixture` in both webServer commands | `fixture` |
| `apps/web/.env.example` | `MIGRATION_REVERSE_TARGET=fixture`, with the warning below | `fixture` |
| PROD | Only through a config change agreed with the PIP team at cut-over, for example removing the condition or setting the value in the Flux prod overlay | Off until then |

`apps/web/helm/values.yaml.test.ts` asserts two things:
- `values.yaml` holds exactly that condition, so a plain `http` can't slip in and turn PROD on.
- The preview template sets `fixture`.

**`.env.example` warning:** local `PIP_ACCOUNT_MANAGEMENT_URL=http://localhost:6969` uses AAT credentials. Local pip-account-management is configured for staging, so `MIGRATION_REVERSE_TARGET=http` locally **writes to OG CaTH staging data**. The example therefore defaults to `fixture` and says so.

### Content

Shared strings go in `libs/migration/src/locales/{en,cy}.ts`:
- `reverseUsers`: scopes, `failureReasons`, `skipReasons`, `userIdHeading: "AI CaTH user ID"`, `sourceTotal: "Selected in AI CaTH"`
- `runPage` and `history` labels, moved from the #1483 pages with the same English text
- `areaInProgress`: `{ USERS: "users", REVERSE_USERS: "users back to OG CaTH", PUBLICATIONS: "publications", SYNC_STATUS: "sync status" }`

`alreadyRunning` uses `areaInProgress` instead of `area.toLowerCase()`, so "OG CaTH" keeps its capitals. #1483's message text is unchanged.

Page-specific strings are below in English. In `cy`, every string with no existing translation uses `[WELSH TRANSLATION REQUIRED: '...']`. The existing Welsh is kept for "Yn ôl", "Mae yna broblem" and "Crynodeb".

| Key | English |
|---|---|
| `pageTitle` | Reverse users (including subscriptions) |
| `topWarning` | A reverse migration writes users and subscriptions into OG CaTH, which is a live service. Records are created or updated, never deleted. |
| `summary.missingOrDifferent` / `.lastReverseMigration` | Missing from OG CaTH or different / Last reverse migration |
| `summary.fromDryRun(u, s, time, email)` | {u} users and {s} subscriptions, from the dry run of all records at {time} by {email} |
| `summary.needsDryRun` / `.noRunsYet` | Run a dry run of all records to see what is missing from OG CaTH / No reverse migrations yet |
| `formLegend` | Which records do you want to migrate back to OG CaTH? |
| `scopes.ALL` / `.DATE_RANGE` (shared) | All records / Records created or changed between dates |
| `dateRangeHint` | Includes users who were created, last signed in or added a subscription between these dates. To include every change, choose all records. |
| `dryRunButton` / `startButton` | Dry run / Start reverse migration |
| `validation.scopeRequired` | Select which records you want to migrate |
| `validation.changedFrom.*` / `.changedTo.*` | Enter the date records were created or changed from (to) / must include a … / must be a real date / must be today or in the past |
| `validation.fromAfterTo` | The date records were created or changed from must be the same as or before the date they were created or changed to |
| Confirm `pageTitle` | Check before you start the reverse migration |
| Confirm `selection.*` | Records selected / Users selected in AI CaTH / Subscriptions selected in AI CaTH / Would be written to OG CaTH |
| Confirm `selection.fromDryRun(u, s, time, email)` | {u} users and {s} subscriptions, from the dry run at {time} by {email} |
| Confirm `gate.NO_MATCHING_DRY_RUN` | You need to run a dry run with these options before you can start the reverse migration. |
| Confirm `gate.DRY_RUN_TOO_OLD` | The dry run with these options finished more than 1 hour ago. Run it again before you start the reverse migration. |
| Confirm `gate.MIGRATION_SINCE` | A reverse migration has started since the dry run with these options. Run a new dry run before you start the reverse migration. |
| Confirm `gate.backLink` | Go back and run a dry run |
| Confirm `warning` | This writes into OG CaTH, which is a live service. Users and subscriptions missing from OG CaTH are created, and users who differ are updated. Nothing is deleted. |
| Confirm buttons | Confirm and start reverse migration / Cancel |
| Run page `pageTitle`, `details.recordsSelected` | Reverse migration run / Records selected |
| `/migration` tile | Reverse users (including subscriptions) / Move users and their subscriptions from AI CaTH back to OG CaTH |

The "1 hour" in `gate.DRY_RUN_TOO_OLD` is written in the copy and not built from `DRY_RUN_MAX_AGE_MS`, so it reads naturally in Welsh. A unit test asserts `DRY_RUN_MAX_AGE_MS` is one hour, so the two can't drift apart without a failing test.

## 3. Error Handling & Edge Cases

| Scenario | Behaviour |
|---|---|
| Target not configured (`MIGRATION_REVERSE_TARGET` unset or empty, as in prod, or `http` without credentials), or fixture refused in production | The page shows the inset "Migration to OG CaTH is not configured in this environment." with no form. POSTs re-render the same and audit nothing |
| Start with no finished dry run of exactly these options | Confirm GET and POST show `gate.NO_MATCHING_DRY_RUN` and the link back, with no Confirm button. POST takes no lock and writes no audit |
| Matching dry run finished more than 1 hour ago | `gate.DRY_RUN_TOO_OLD`, same handling |
| A reverse migration started after the matching dry run | `gate.MIGRATION_SINCE`, same handling. So every re-run needs a fresh dry run |
| Matching dry run is in progress or failed | Not counted, so `NO_MATCHING_DRY_RUN` (or an older finished one is used, if there is one). A dry run stopped by the requester check is failed, so it never satisfies the gate |
| Gate passed on GET, expired before POST | POST re-checks and re-renders the blocked page |
| PIP unreachable or 5xx on the read (after 3 tries), or a token failure | Run `FAILED` / `SOURCE_UNAVAILABLE` ("OG CaTH could not be reached") before any write |
| The plan holds a `PI_AAD` create, and the admin who started the run isn't in OG CaTH, or isn't a `SYSTEM_ADMIN` or CTSC admin there | Run `FAILED` / `REQUESTER_NOT_OG_ADMIN` before any write, a dry run included: "Your account is not in OG CaTH, or is not an admin there. Sign in to OG CaTH, then run this again." |
| No `PI_AAD` create is planned | No requester is needed; the run goes on whoever started it |
| A media user joins the selection after the requester check, or PIP answers 404 for the requester | The run stops `REQUESTER_NOT_OG_ADMIN` at that user. Earlier users are tallied |
| 401/403 on the read or a write | Run `FAILED` / `SOURCE_UNAUTHORISED`. Earlier users' writes stay and are tallied; the user in flight isn't. Logged with the host, path template and status |
| `add/pi` puts the user in `ERRORED_ACCOUNTS` (always a 201) | The user fails `REJECTED_BY_OG_CATH` with PIP's fixed-text `errorMessages` as the detail, and their subscriptions are skipped `USER_NOT_MIGRATED`. The run goes on. The likely causes are a badly formed email (which the dry run can't predict) or a provenance ID created in OG CaTH since the read |
| `add/pi` times out, the network fails, or PIP answers 5xx | **Not retried**, because PIP may have created the account and a resend could create a second one. Run `FAILED` / `SOURCE_UNAVAILABLE`; earlier users are tallied. The next run's read shows whether the user exists, and then only adds what's missing |
| A PUT or subscription POST times out or answers 5xx | Retried 3 times with backoff, which is safe: the same date or set again, and PIP replaces a same-key subscription. Then `FAILED` / `SOURCE_UNAVAILABLE` |
| 400, another unexpected status, or a 201 from `add/pi` with neither one ID nor an error | Run `FAILED` / `UNEXPECTED_ERROR`: CaTH sent or read something wrong. For `add/pi` this is also an uncertain outcome, so it isn't retried |
| 429 | `Retry-After` is honoured (capped at 30 s), then the call carries on. A create is retried too: PIP refused it before doing anything |
| OG CaTH holds two rows for one sign-in | The user fails `OG_ACCOUNT_DUPLICATED` in the dry run and the real run, and nothing is written for it: PIP's PUT would 500 for that identity, and which row a subscription belongs to is a guess |
| User removed from OG CaTH during the run (for example by an OG inactivity job) | A 404 on a PUT or subscription POST: the user fails `WRITE_FAILED` "OG CaTH account not found"; what was written stays. The next run creates it again from AI CaTH |
| A user changes their list types in OG CaTH between the read and the PUT | Lost: `configure-list-types` replaces the set with the union CaTH read. The window is one user's calls |
| User deleted from AI CaTH mid-run | Before writing, `findUserForWrite` returns null: the user and their subscriptions are skipped `NO_LONGER_IN_AI_CATH`. The plan is rebuilt from the re-read, so a subscription deleted mid-run isn't created either |
| Names differ between AI and OG for an existing user | Ignored: not compared, not reported, not written (Decision U11) |
| Same email as another OG user | Not checked. The user is created if their provenance ID is missing (Decision P16) |
| List type ID with no `list_types` row / name not in `OG_CATH_LIST_TYPES` (including deprecated) / unknown language | `LIST_TYPE_NOT_FOUND` / `LIST_TYPE_NOT_IN_OG_CATH` / `UNMAPPED_LANGUAGE` against the user. The other list types are still sent. If nothing is new, no list-type call is made |
| Concurrent start (two admins, double click, two pods, or a forward Users run) | P2002 on `active_lock`: redirect with "A migration of {users / users back to OG CaTH} is already in progress, started by … at …", linking to that run's page in either area. Dry runs take the lock too |
| Stale run (pod died) | `recoverStaleRuns()` on page load and before every start marks it `FAILED` / `INTERRUPTED`, releases the lock and writes the completion audit (unchanged #1483 behaviour, now in the executor) |
| Lost lock (another pod recovered this run as stale) | The executor's heartbeat sees `count 0`, and `shouldStop()` turns true. The runner checks it between users, so two runs never write OG CaTH at once |
| SIGTERM | `stopActiveMigrationRuns()`: the runner finishes the user in hand and stops before the next, then the run is `INTERRUPTED` and the lock released within the grace period. A user's calls can take longer than the 25 s grace period when PIP is slow, and then the pod's stale run is recovered as `INTERRUPTED` |
| Failure threshold | `isThresholdExceeded` on failed users (10% after 100, or 500), PIP rejections included: `FAILED` / `THRESHOLD_EXCEEDED`. Dry runs never stop. Subscription failures don't count, but a 401/403 stops the run anyway (above) |
| Load | One OG read per run, then per user one call per thing to write, sequential, at most 10 calls a second, with `Retry-After` on 429 (Decision U6). A dry run makes no write call |
| Date range validation (`validateDateRange`) | Both dates are required, and a partial date names the missing parts. Each must be a real date, today or in the past, with From not after To (`#changedFrom-day`). An error summary with linked errors, inline messages, and input kept |
| Empty selection | The confirm page shows 0. With a matching dry run, Confirm is still allowed. The run completes with zero tallies and still makes the OG read |
| Session lost before confirm | Redirect to `/migration-reverse-users` |
| Unknown, non-UUID or other-area `runId` | 404 page (a `USERS` run ID on the reverse run page is a 404, and the other way round) |
| CSV injection | `escapeFormulae` (unchanged) |

## 4. Acceptance Criteria Mapping

| AC | How it's met | How it's verified |
|---|---|---|
| Only System Admins can see and use Migration > Reverse Users | The tile is on the system-admin-only `/migration`. Every new handler is `[requireRole([SYSTEM_ADMIN]), …]`. The fixture test-support route is mounted only under the test-support guard | Controller tests assert the middleware arrays. E2E: an internal admin is redirected from `/migration-reverse-users` |
| A dry run validates and reports what would migrate or fail, writing nothing to OG CaTH | `DRY_RUN` runs map, plan, diff and the requester check, and makes no PIP write. It predicts PIP's rules from the one read | Unit: a dry run makes no write call and no AI re-read, the fixture state is unchanged, and its figures equal the real run's except for what only PIP can reject. E2E: after the dry run, the fixture target's state is unchanged |
| Users and subscriptions can be migrated back with the options above | All records or date range, a matching dry run in the last hour, the warning page, then `MIGRATE` | Unit: planning and writer tests per outcome, runner tests with exact tallies. E2E: the fixture state shows the created CFT IDAM and media users with AI CaTH's sign-in dates and their subscriptions (the media user's list type under OG CaTH's name), and the existing user's later sign-in date, list-type union and missing subscription, with its surname unchanged and still one account |
| A run can't start until confirmed, and re-running creates no duplicates | Start goes only through the `-confirm` POST `confirm`, after `checkDryRunGate` passes on the server. Re-runs are safe because every run diffs against a fresh OG read: a matched user is never created again, only missing subscriptions are sent, and an uncertain create is never retried | Unit: confirm POST without `confirm`, or with a failing gate, never starts. A second run against the fixture writes only the still-rejected user's create attempt and changes nothing. E2E: Start before a dry run is blocked; the second run shows 0 migrated, and the fixture holds each user and subscription once |
| Run history and failures are shown, and the audit log is updated | Shared history and run detail macros, a failures accordion per reason, CSV, and start and completion audit entries | Template tests (all status tags, Dry run tag, failure sections, skip table). CSV unit test. E2E: Audit Log Viewer shows "Reverse migrate users" and "… run finished" |
| WCAG 2.2 AA, GOV.UK error summary | GOV.UK macros, warning text, fieldset and legend, a linked error summary, no meta refresh, Dry run as the default button | Axe (`wcag22aa`) on each page in the E2E journey, including the blocked confirm page and the failed requester-check run. Template tests for the error summary hrefs and inline errors |

## 5. Test Scenarios

**E2E tests are not written for this ticket (decided 2026-12-08)**, as for #1483: the migration is an admin-only task, so it is covered by unit, controller and template tests only. Any E2E journey below is historical.

There's one scenario per user journey or failure path. Each has tasks in `tasks.md` tagged `[S#]`.
- Unit tests are co-located in `libs/migration` and `libs/pip-api-client`.
- Controller and template tests are in `apps/web`. Template tests use `createTestEnvironment([pageDir, libs/web-core/src/views, libs/migration/src/views])` and `render` from `@hmcts/test-support`, with Cheerio structure assertions, `toHaveLength`, en/cy key parity and a Welsh render.
- E2E: none (see above).

| # | Journey | Unit | Template | E2E |
|---|---|---|---|---|
| S1 | A System Admin reaches Migration > Reverse users, and other roles can't | `requireRole` arrays on every new handler | `/migration` renders 3 tiles with `lngParam`, en/cy | Journey A (the end: internal admin redirected) |
| S2 | Dry run of a date range and of all records reports the counts and writes nothing | Pipeline in `DRY_RUN` makes no write call and doesn't re-read. Tallies and skips add up. Mapping failures and the predicted PIP rules recorded; a badly formed email is predicted as created | Run page: Dry run tag, "Would migrate", "Selected in AI CaTH" header | Journey A (fixture state unchanged after the dry run) |
| S3 | Migrate through the warning page: create missing, update differing, skip unchanged | `planReverseUser` per outcome: a new user's `add/pi` body (names, no ID or dates), then AI CaTH's sign-in date, its subscriptions and list types; a matched one's later sign-in date, missing subscriptions and the list-type union against its OG ID, never a create. List types renamed AI → OG. `writeUser`: the call order, `CREATED_ACCOUNTS[0]` used for every later call, pacing, `ERRORED_ACCOUNTS` → `REJECTED_BY_OG_CATH`, 404 → `WRITE_FAILED`. Also `startRun` and the completion audit | Warning page: warning text, selection rows, and the gating dry run's figure | Journey A |
| S4 | Date range selection and validation errors | `validateDateRange` (shared; the #1483 cases now run through it too). The `toSelectionWindow` London boundaries. `findSelectionPage` `where` covers created, signed in and subscription added, inclusive at both ends | Error summary links to `#changedFrom-day`, inline errors with highlighted parts, conditional reveal | Journey A (no option, From after To) |
| S5 | Re-running creates no duplicates | A second run on the same fixture target is `ALREADY_IN_OG_CATH` for every user except the still-missing rejected one, whose create is the only call, and changes nothing. A matched user is never sent to `add/pi`. An uncertain create is never retried | | Journey A (second run: 0 migrated, each user once) |
| S6 | The summary panel shows missing-or-different from the latest dry run of all records | `findLatestDryRunTotals`: the latest finished `ALL` dry run; out of date after a later `REVERSE_USERS` `MIGRATE`. It ignores in-progress, failed and date-range dry runs, and a forward `USERS` migration doesn't invalidate it. Both areas' summary tests | Summary rows: the figure, the "run a dry run" text, last reverse migration | Journey A (after the all-records dry run) |
| S7 | Review run history, failures, CSV and audit | Generic `run-report` with `REVERSE_USERS_AREA`: labels, reason order, "AI CaTH user ID" heading, a reason's CSV, 404 for another area's run. The start audit carries the gating dry run ID | Shared macros on the reverse pages: accordion per reason, Detail column present and absent, pagination over 50, CSV links, empty state, Welsh | Journey A (sections, a section's CSV, the full CSV, Audit Log Viewer) |
| S8 | OG CaTH rejects a user (not named in the AC) | Writer: `ERRORED_ACCOUNTS` → `REJECTED_BY_OG_CATH` with PIP's messages, the user's subscriptions `USER_NOT_MIGRATED`, nothing more written for the user, the run goes on. The email is never kept | `REJECTED_BY_OG_CATH` label en/cy | Journey A (the badly formed email is predicted in the dry run and rejected in the migration) |
| S9 | OG CaTH unreachable, unauthorised or answering wrongly (not named in the AC) | `account-writes.ts`: <br>- each URL, method, body, bearer token and requester header (none on `add/pi` without a requester, none on the PUT) <br>- dates as whole UTC seconds; provenance IDs encoded in the path, never logged <br>- `add/pi`: one created UUID, `ERRORED_ACCOUNTS` messages only, 404 with a requester → `requester-not-found`, a bad 201 → unexpected; timeouts, network errors and 5xx **not** retried; 429 retried after `Retry-After` <br>- the PUTs and subscription POST: 404 → `not-found`, 5xx and timeouts retried, `unavailable` after three <br>- 401/403 `unauthorised`; 400 unexpected, its body unread; path-template logging only <br>http target: each result to its `PipUnavailableError` reason <br>Runner: <br>- a read failure is `SOURCE_UNAVAILABLE` before any write <br>- a write failure stops `SOURCE_UNAUTHORISED`, `SOURCE_UNAVAILABLE` or `UNEXPECTED_ERROR`, with earlier users tallied and the user in flight not | Failed tag with the reason text; "not configured" inset | |
| S10 | A run of either area is already active (not named in the AC) | P2002 → already running on both areas. `runPagePath` links across areas. `areaInProgress` text | Inset with the link on both pages | |
| S11 | A pod dies, the lock is lost, or SIGTERM arrives mid-run (not named in the AC) | Executor: stale recovery, a lost lock or SIGTERM stops the run between users, the user in hand finished. `RunStoppedError` maps to its stop reason. #1483's existing runner tests are ported to the executor and pass | Failed tag with "Interrupted" | |
| S12 | Failures pass the threshold (not named in the AC) | The executor applies `isThresholdExceeded` for both areas. A reverse run stops with `THRESHOLD_EXCEEDED`, PIP rejections included | "Stopped: too many failures" | |
| S13 | Records that can't map, that OG would refuse, or that change mid-run (not named in the AC) | Table-driven `mapping` tests: <br>- all three admin roles skipped `ADMIN_ACCOUNT`, SSO included; another role is `USER_INVALID` <br>- SSO or unknown provenance is `UNMAPPED_PROVENANCE` <br>- `CASE_ID`, missing location <br>- list type with no row, not in `OG_CATH_LIST_TYPES`, or deprecated <br>- unknown language <br>- a new user's email missing or over 254 <br>- the `add/pi` body has no user ID or dates <br>- the two renamed list types sent under OG CaTH's names <br>Planning: <br>- `OG_ACCOUNT_DUPLICATED` for two OG rows, nothing written <br>- the minute tolerance on `lastSignedInDate`, never moved back <br>- names, email and role never compared or sent for a matched user <br>- a same-email different-provenance-ID user is created <br>- only missing subscriptions sent; the list-type union, only when something is new, and the row created when there's none <br>- AI CaTH's language replaces OG CaTH's when the sets differ (English to Welsh, both to one), the same set in another order is unchanged, and no AI language keeps OG's (U21) <br>Runner: `NO_LONGER_IN_AI_CATH`; a 404 mid-user is `WRITE_FAILED` | Reason labels en/cy, key parity | Journey A (admin skipped, `CASE_ID` fails, the duplicate fails in CaTH) |
| S14 | #1483 behaves exactly as before the refactor | Every existing `libs/migration` and `pip-api-client` test passes with its assertions unchanged; only imports and mocks move | Every existing `migration-users*` template test passes unchanged | The existing `migration-users.spec.ts` passes (with area-scoped cleanup and the lock wait) |
| S15 | Configuration and the E2E safety guard (not named in the AC) | `createOgCathTarget`: http, fixture, fixture refused in production, unset, empty string, http missing each credential. `values.yaml.test.ts`: the exact non-prod condition in `values.yaml`, and `fixture` in the preview template. The fixture-target route returns 404 unless the target is fixture, and its POST seeds only the signed-in SSO user. The fixture copies the existing endpoints: generated IDs and dates now, each `ERRORED_ACCOUNTS` message, #653's requester rule (allowed roles, 403, unknown, no header), the two date keys only, set as sent, subscription replacement and its verified requester, the list-type set replaced and its requester = path user | | Journey A `beforeAll` refuses to run unless the target is fixture |
| S16 | Welsh and accessibility across the journey | en/cy key parity for every new locale | A Welsh render of each new template | Axe and `?lng=cy` inline in Journey A |
| S17 | Start needs a matching dry run from the last hour (not named in the AC) | `checkDryRunGate` with an injected `now`: <br>- ready for a matching `COMPLETED` dry run, and for `COMPLETED_WITH_ERRORS` <br>- `NO_MATCHING_DRY_RUN` for mismatched options (scope, and each date), and for an in-progress or failed matching dry run <br>- `DRY_RUN_TOO_OLD` at 61 minutes, and ready at 59 and 60 <br>- `MIGRATION_SINCE` after a later `REVERSE_USERS` `MIGRATE` <br>- a later forward `USERS` run doesn't block <br>- `DRY_RUN_MAX_AGE_MS` is one hour <br>Confirm controller: GET and POST both call the gate; a blocked POST never calls `startRun` or the audit; POST re-checks after GET passed | Confirm page: each blocked reason shows its text and the back link with `lng`, with no Confirm button; the allowed state shows the figure and the Confirm button; Welsh | Journey A (Start before any dry run is blocked; Start after it is allowed) |
| S18 | The requester check for `PI_AAD` creates (not named in the AC) | `resolveMediaCreateRequester`: found as `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC` or `INTERNAL_SUPER_ADMIN_CTSC`; not in OG CaTH; found with a non-admin role; not SSO or gone from AI CaTH. Runner: each failing case stops `REQUESTER_NOT_OG_ADMIN` before any write, a dry run too; no `PI_AAD` create (an existing media user included) needs no admin; an admin found skips the media scan; a media user added after the check stops the run there, earlier users tallied. Writer: the admin's OG ID is the requester of a `PI_AAD` create only | `REQUESTER_NOT_OG_ADMIN` stop text en/cy | Journey A (a dry run fails with the message before the admin is seeded; the media user is created after) |

**E2E (one journey):** "system admin dry runs, migrates users back to OG CaTH and re-runs without duplicates @nightly".

1. **Before:**
   - Assert that the fixture target is active, and reset it (so the admin has no OG CaTH account yet).
   - Area-scoped cleanup.
   - Seed AI CaTH users through test-support with `createdDate`, `lastSignedInDate` and subscription `dateAdded` in **January 2001**, a window no other spec uses, so date-range counts are exact.
   - Seeds:
     - an unchanged user (matching the fixture's OG seed)
     - a changed user. Its AI last sign-in is later than OG's, it has a list type OG lacks, and one subscription is missing in OG. It also has a different surname, to prove names are ignored.
     - a new **CFT_IDAM** user with a `LOCATION_ID`, a `CASE_NUMBER` and a `CASE_ID` subscription
     - a new **PI_AAD** (media) user with a `LOCATION_ID` subscription and the `FAMILY_DAILY_CAUSE_LIST` list type
     - a CFT IDAM user the fixture holds two OG rows for, which CaTH fails as `OG_ACCOUNT_DUPLICATED`
     - a new CFT IDAM user with a badly formed email (`…@test`), which PIP rejects
     - an SSO `SYSTEM_ADMIN`
2. **Validation and Welsh:** dashboard, then Migration, then Reverse users. Submit with no option (error summary), and with From after To (error). Welsh check, then axe.
3. **Gate:** choose 1 Jan 2001 to the session's To date and Start reverse migration. The confirm page says a dry run is needed, has no Confirm button, and links back. Axe.
4. **Requester check:** a dry run of the range fails with "Your account is not in OG CaTH, or is not an admin there…", and the fixture is unchanged. Axe. Then `POST /test-support/migration-fixture-target` gives the signed-in admin an SSO `SYSTEM_ADMIN` account in the fixture.
5. **Dry run** of the range. Poll the run page until "Completed with errors", and check the exact counts (7 users: 4 would migrate, 2 skipped, 1 failed), the skip reasons and the `OG_ACCOUNT_DUPLICATED` and `UNMAPPED_SEARCH_TYPE` sections. GET the fixture state: unchanged.
6. **Start reverse migration.** The warning page shows the counts and the dry-run figure ("4 users and 5 subscriptions"), with axe and Welsh. Confirm, then poll, then check the counts (3 migrated, 2 skipped, 2 failed), including the `REJECTED_BY_OG_CATH` section with PIP's fixed text for the badly formed email and no email shown. Download its CSV and the full CSV. The fixture state shows:
   - the new CFT IDAM and media users with OG CaTH's own IDs and created dates, AI's sign-in dates and their subscriptions, and the media user's list type under OG CaTH's name
   - the changed user, still one account, with its later sign-in date, the list-type union and the missing subscription, with its OG surname unchanged
   - the duplicate's two rows untouched, and no rejected user
7. **Run the same range again:** a fresh dry run (the gate needs it after a migration), then Start and Confirm. 0 migrated, all skipped except the duplicate and the still-rejected user, and the fixture holds each record once.
8. **Dry run of all records**, then check that the summary panel shows the missing-or-different figure (a pattern, not exact, because "all records" includes other specs' users).
9. **Audit and access:** the Audit Log Viewer shows the entries. Sign in as an internal admin, and get redirected from `/migration-reverse-users`.

Two more things the spec needs:
- **Lock and cleanup with the forward spec:** both specs use the same admin and the global lock, so both call a new `waitForNoActiveMigration(page)` helper before starting a run, and clean up with an `area`-scoped `deleteMigrationTestData`. Without the area, one spec's cleanup can delete the other spec's in-progress run.
- **After:** cleanup, plus a fixture reset in `afterAll` and `global-teardown.ts`.

## 6. Risks

- **This writes to a live system, and the reverse migration can't undo itself.** With no deletes, a wrong mapping or diff puts bad users or subscriptions into OG CaTH that CaTH has no way to remove. Clean-up would be a manual PIP operation. The calls themselves send no email (Clarification 9), but every subscription written is live: OG CaTH emails the user when a matching publication arrives.
  - Mitigations:
    - writes are on in non-prod only
    - a dry run with the same options is required within the hour, and the warning page comes before every start
    - the dry run predicts PIP's own rules from the read (provenance and role, email present and length, existing provenance ID, the requester)
    - the threshold, and a stop on 401/403, an unexpected response, an uncertain create, and PIP unavailable after retries
    - sequential, rate-limited calls, one user at a time
  - Run a full AAT rehearsal (dry run, migrate, dry run, re-run) before PROD is enabled. Size the first PROD run from the AAT dry-run counts, and start it with a narrow date range.
- **The dry run can't see everything PIP checks.** It makes no PIP write, and PIP has no dry-run mode on these endpoints. A badly formed email (Apache Commons `EmailValidator`), a provenance ID created in OG CaTH since the read, or a server-side error only shows in the real run, as `REJECTED_BY_OG_CATH` or a stop. So the real run's figures can differ from the dry run's.
- **An uncertain create stops the run.** `add/pi` isn't retried after a timeout, network error or 5xx, because a resend could create a second account (PIP's duplicate check isn't atomic). One slow PIP response stops the whole run as `SOURCE_UNAVAILABLE`; the next run picks up where it left off, from a fresh read. That's the safe choice, but runs may need restarting while PIP is under load.
- **A user can be left part-written.** A user's calls aren't one transaction: if the run stops after `add/pi` and before its subscriptions, or the OG user goes mid-way, OG CaTH has some of it. The next run's read sees the account and adds only what's missing, so a re-run completes it, but a stopped run's tallies don't count that user.
- **A matched user's list types can lose a concurrent OG change.** `configure-list-types` replaces the set with the union CaTH read; a change in OG CaTH between the read and the PUT is overwritten. The window is one user's calls.
- **Writes are on in AAT, demo, perftest and ithc as soon as this merges** (Decision U8). Any System Admin there can write to that environment's OG CaTH, behind the gate and the warning page. Preview must keep its `fixture` override, because it deploys as `aat`. `values.yaml.test.ts` guards both.
- **Media creates need the admin to have signed in to OG CaTH.** The requester is the running admin's OG CaTH account, as an SSO `SYSTEM_ADMIN` or CTSC admin. An admin who has never signed in to OG CaTH (or isn't an admin there) can't run a reverse migration that creates a media user, a dry run included; the message says to sign in to OG CaTH first. OG CaTH's audit then shows that admin as the creator of every migrated media user.
- **Carrying the AI last sign-in date changes when OG CaTH's inactivity jobs act on a new IDAM user.**
  - PIP's scheduled jobs email CFT IDAM users after 118 days without a sign-in and delete them at 132 days. For Crime IDAM it's 180 and 208 days (`src/main/resources/application.yaml:121-124`, `service/account/InactiveAccountManagementService.java`).
  - With PIP's default "now", a new user would get the full period. With AI's date, a user who has been inactive in AI CaTH for 120 days can get an OG "sign in or lose your account" email soon after the run, and be deleted 12 days later.
  - That mirrors their real activity, which is the intent of the decision (Decision U14). But it's a real email, triggered by the run's data rather than the call.
  - Media (PI_AAD) users are judged on `lastVerifiedDate`, which CaTH also carries (Decision U20), so a created media user keeps its real re-verification and deletion dates, the same as in AI CaTH.
  - `createdDate` can't be carried: `add/pi` sets it to now, and the PUT doesn't accept it.
- **Two OG rows for one sign-in are possible outside CaTH's control.** `pi_user` has no unique constraint on `(user_provenance, provenance_user_id)`, and `add/pi`'s check is a read then an insert. So a user who signs in to OG CaTH at the moment CaTH creates them can end up with two rows. CaTH can't cause it with retries (a create isn't retried after an uncertain outcome) or re-runs (a matched user is never created). Once it has happened, CaTH fails that user as `OG_ACCOUNT_DUPLICATED` on every run. Only a PIP unique constraint closes it, which changes an existing table (raised with the PIP team).
- **Depends on hmcts/pip-account-management#653**, which isn't merged. Until it's merged and deployed, a `PI_AAD` create with a `SYSTEM_ADMIN` requester is a 403 and the run stops `SOURCE_UNAUTHORISED` (a CTSC admin requester works today). The dry run can't detect that: it predicts #653's rule.
- **Depends on #1482 for network write access.** The writes are behind the same `@IsAdmin` role as the #1483 read, so a working read means the role check passes. What only an AAT run proves is that the POSTs and PUTs are reachable and accepted from the cluster.
- **Provenance IDs go in a URL path.** `PUT /account/provenance/{p}/{id}` takes the ID URL-encoded. IDAM and B2C IDs are UUIDs, but an ID with a `/` would be `%2F`, which Spring's firewall can refuse with a 400; that run would stop `UNEXPECTED_ERROR`. Check AAT's Crime IDAM IDs.
- **Stacked on PR #1784, which isn't merged.** The refactor moves #1483 code (`run-executor`, `run-report`, `run-views`, `batch-tally`, the shared macros, and moving locale keys).
  - If #1784 changes in review, those moves conflict and must be redone.
  - Make the refactor the first commits on this branch, with no behaviour change and #1483's tests passing unchanged. Rebase onto `master` as soon as #1784 merges.
  - If #1784's review is still moving, raise the refactor as its own PR on top of #1784, so its reviewers see a pure refactor apart from the new feature.
  - Don't change #1483's URLs or markup.
- **The fixture target is single-process.** It's correct for local, local E2E and preview (one web replica), and production refuses it. If preview ever scales the web app, the E2E state checks become flaky.
- **The fixture copies PIP's rules by hand.** If PIP changes a rule, the fixture won't follow, and only the AAT rehearsal shows it. Each fixture rule names its source in a comment, so it can be re-checked. Its email check approximates Apache Commons `EmailValidator`.
- **The date range is an approximation** (section 2). "All records" is the reliable option, and the hint says so.
- **The unpaged OG read** is held in memory per run, the same as #1483. It's measured in AAT.
- **`OG_CATH_LIST_TYPES` drifts** whenever PIP adds or deprecates a list type. Until it's updated, a new type fails as `LIST_TYPE_NOT_IN_OG_CATH`, which shows on the run page rather than failing silently. The header comment names the pip-data-models version it came from.

### For the PIP team (not CaTH tasks)

CaTH calls both endpoints again (Decision U17), in the way their rules intend: each subscription and list-type write has the user's own OG CaTH ID as requester and in the body. Both are reported to the PIP team as findings, unchanged:

1. **Any verified requester can create a subscription for any user.** `userCanAddSubscriptions` checks `isSubscriptionUserMatch(subscription.getId(), requesterId)`. That returns `true` when the subscription isn't found (`service/authorisation/SubscriptionAuthorisationService.java:42-43`, `:145-160`). A new subscription has no ID, so the ownership check always passes, and `subscription.userId` is never compared with the requester.
2. **The list-type endpoints authorise one user and write another.** `userCanUpdateSubscriptions` checks the path `userId` (`SubscriptionAuthorisationService.java:108-120`). But `addListTypesForSubscription` and `configureListTypesForSubscription` read and save the body's `userId` (`service/subscription/SubscriptionListTypeService.java:31-53`). So a verified requester can overwrite another user's list types by putting that user's ID in the body.

## 7. Decisions

### Made by the user (2026-12-01)

- **U1.** No "Check for reverse data". The summary's missing-or-different figure comes from the latest finished dry run of all records, and reads "run a dry run" once a reverse migration has started since (the same rule as #1483 `users/summary.ts`).
- **U2.** No deletes. Create and update only, and no DELETE endpoint is used. OG records with no AI CaTH match are left as they are.
- **U3.** #1483's conventions:
  - PIP frontend's credentials and the same `PIP_ACCOUNT_MANAGEMENT_URL`, scope and token
  - the global lock across areas
  - no migrated-user email or name in failure rows or CSVs
  - skip reasons on the run page and failures in an accordion per reason
  - no "Started by" column in the history, with counts as plain text one per line
  - the banner, error summary and summary list full width, and the form two-thirds
- **U4.** A GOV.UK warning-text confirmation page before the run.
- **U5 (2026-12-01). `x-requester-id`:** the user's own new or matched OG CaTH ID on `POST /subscription` and `configure-list-types`. Confirmed by `SubscriptionAuthorisationService.java:36-52` and `:108-120`. There's no `PIP_MIGRATION_REQUESTER_ID` env var. (Superseded by U16 on 2026-12-02, **restored by U17 on 2026-12-03**, with one change: a `PI_AAD` create sends the running admin's OG CaTH ID, and CFT IDAM and Crime IDAM creates send none.)
- **U6 (2026-12-01). Load:** sequential writes, at most 10 a second, honouring 429 `Retry-After`. The first PROD run is sized from AAT dry-run counts.
- **U7 (2026-12-01). A dry run is required first.** "Start reverse migration" is allowed only when all of these hold:
  - a dry run finished (`COMPLETED` or `COMPLETED_WITH_ERRORS`) with exactly the same options
  - it finished within the last hour (`DRY_RUN_MAX_AGE_MS`)
  - no reverse migration has started since

  Otherwise the confirm page explains why and links back, with no Start. This is enforced on the server for GET and POST.
- **U8 (2026-12-01). Environments:** writes are on in non-prod only.
  - `apps/web/helm/values.yaml` uses a `global.environment` condition: `http` except in prod.
  - Preview overrides to `fixture`, so E2E never writes to real OG CaTH.
  - Local `.env` defaults to `fixture`.
  - PROD is enabled only by an agreed config change at cut-over.
- **U9 (2026-12-01). Roles are never updated:** the only migrated role is VERIFIED, and PIP only allows role updates for SSO users (`AccountAuthorisationService.java:84-97`, which also refuses any `x-requester-id`). The call isn't built, and a matched user's role is never sent.
- **U10 (2026-12-01). Sign-in IDs:** all provenances match between systems, Crime IDAM included. There's no Crime IDAM caveat.
- **U11 (2026-12-01). Names are ignored for existing OG CaTH users:** not compared, not reported, not written. `PUT /account/provenance` can't update them anyway (`AccountService.java:283-305`). New users are still created with their names. (Superseded in form by U16; in force again under U17.)
- **U12 (2026-12-01). "Differs" for an existing OG CaTH user** means only one of these:
  - AI CaTH `last_signed_in_date` is later than OG's, with the one-minute tolerance
  - AI CaTH has list types or languages that OG CaTH lacks

  Email and role are never compared or written.
- **U13 (2026-12-01). All admins are skipped,** SSO admins included, counted as `ADMIN_ACCOUNT` "Admin account (created by OG CaTH at sign-in)". Only `VERIFIED` users are reverse-migrated.
- **U14 (2026-12-01). Last sign-in date:** carried to new users by a `PUT /account/provenance` after the create, because `add/pi` overwrites it. In force again under U17 (U16 had sent it in the upsert). `createdDate` can't be carried this way.
- ~~**U16 (2026-12-02). Writes go through `POST /migration-support/account` (hmcts/pip-account-management#652); existing PIP endpoints are not used or changed.**~~ **Superseded by U17 (2026-12-03): #652 is closed.** It had removed the requester, created media users without one, retried every call, sent one call per 100 users, and used `dryRun=true`. All of that is undone: see U17 and U18.
- **U17 (2026-12-03). Writes use PIP's existing endpoints.** `PI_AAD` creates send the running system admin's OG CaTH user ID as `x-requester-id`, allowed by hmcts/pip-account-management#653 (#652 closed) (decided 2026-12-03). Consequences:
  - one user per `POST /account/add/pi`, with no `userId` or dates; `CREATED_ACCOUNTS[0]` is the new OG user ID (P6 restored)
  - `PUT /account/provenance` sets the sign-in date (U14 restored); `POST /subscription` and `PUT configure-list-types` have the user's own OG ID as requester (U5 restored)
  - a create is never retried after an uncertain outcome; the other three writes are (P11 restored)
  - the dry run makes no PIP write and predicts PIP's rules from the read
  - the requester check (section 2) runs before any write, a dry run included, only when the plan holds a `PI_AAD` create, and stops the run `REQUESTER_NOT_OG_ADMIN` when the admin isn't a `SYSTEM_ADMIN` or CTSC admin in OG CaTH. It costs no PIP call: the admin is found in the run's OG read by `(SSO, their AI CaTH provenance ID)`
  - every write still needs the token's `APPROLE_api.request.admin`: the existing token, `PIP_ACCOUNT_MANAGEMENT_URL` and scope
- **U18 (2026-12-03). Full design kept: create missing users; for existing users apply only a later sign-in date and missing subscriptions and list types; never create a user twice** (decided 2026-12-03). An identity with an OG row is never sent to `add/pi`; an identity with two OG rows fails `OG_ACCOUNT_DUPLICATED`, and nothing is written for it.
- **U20 (2026-12-03, after #1784's review). `lastVerifiedDate` is carried like `lastSignedInDate`,** in the same `PUT /account/provenance`: always for a new user, and for a matched user only when later. It drives media re-verification and deletion in both systems, so PIP's "now" on create would give a rolled-back media user a fresh verification period. #1483 carries OG CaTH's `createdDate` and `lastVerifiedDate` forward for the same reason. `createdDate` still can't be carried back: `add/pi` sets it to now and the PUT doesn't accept it.
- **U21 (2026-12-10, after testing). The language is replaced, not merged.** A user's language is one choice (English, Welsh or both) in both systems, so for a matched user AI CaTH's replaces OG CaTH's whenever the two differ as sets. Merging turned an English to Welsh change into "English and Welsh" in OG CaTH, and never applied a change from both to one. List types are still only added (U2). When AI CaTH has no language, OG CaTH's is kept. The run's users Excel shows a dropped language under "List languages removed from OG CaTH". Since #1483's sync (`165f7bec`), the forward run replaces AI CaTH's list types and language with OG CaTH's, so whichever direction runs last wins.

### Made in this plan (review before implementing)

- **P1. Reuse by refactor, not by copy.** The run loop, report, views, tallies, date validation and templates move into `run/` and shared macros (section 1). #1483's behaviour, URLs and markup are unchanged.
- **P2. Third-party users are out of scope by construction** (`third_party_user`). Admin skipping is now Decision U13.
- **P3. `lastSignedInDate` uses a one-minute tolerance** (section 2), because PIP returns whole seconds. Pushing a later date also keeps users active in AI CaTH from looking inactive to OG CaTH's clean-up jobs during a rollback.
- **P4. The date range filters on `created_date`, `last_signed_in_date` and `subscription.date_added`, with no schema change** (section 2).
- **P5. Idempotency comes from three things:** the full OG read and in-memory index, which keeps a matched user from ever being created again (U18); sending only subscriptions the read shows are missing (PIP would replace a same-key one anyway) and the list-type union; and never retrying an uncertain user create. It doesn't come from storing OG IDs in AI CaTH. (Superseded by U16, restored by U17.)
- **P6. One user per `POST /account/add/pi`**, because PIP generates the ID and the response lists IDs without saying which input each one belongs to. (Superseded by U16, restored by U17.)
- **P7. A fixture target (in-memory fake OG CaTH) that copies PIP's rules, with a production guard, a test-support reset and inspect route, and an E2E `beforeAll` guard.** No fixture *source* is needed, because the source is AI CaTH, which E2E seeds through test-support.
- **P8. Navigation:** a third tile on `/migration`. The URLs are `/migration-reverse-users`, `-confirm` and `-run/[runId]` (+ `/failures`). The run page is a separate URL per area, built from shared macros, so back links, the 404 for other areas, and #1483's URLs all stay right.
- **P10. The warning page makes no PIP call.** It shows live AI CaTH selection counts and the gating dry run's figure.
- **P11. Retry choice:** a user create isn't retried on an uncertain outcome (only on 429), but a subscription create is, and so are both PUTs. A retried user create is "caught" by the provenance validator only if the first attempt has committed. It can race an in-flight one, because there's no unique constraint. Even when caught, CaTH loses the generated ID. A retried subscription is replaced by PIP, so it's safe (section 1, decision 4). (Superseded by U16, restored by U17.)
- **P12. List types always go through `PUT configure-list-types`,** never `POST add-list-types`. Both fully replace the set, but `configure` updates in place and covers the no-row case, so there's no branch and the retry is a plain PUT. CaTH sends the union of OG's values and the new ones. (Superseded by U16, restored by U17.)
- **P13. Superseded by U20.** ~~`lastVerifiedDate` is never written.~~ AI CaTH does have `last_verified_date`. Dates are sent as whole UTC seconds, which `Instant.parse` accepts.
- ~~**P14. An OG match that isn't `VERIFIED` fails `OG_ACCOUNT_NOT_VERIFIED`, and isn't sent.**~~ **Removed 2026-12-03.** Every OG CaTH admin is SSO: the user confirmed it, and PIP's `ProvenanceValidator` requires it. The run only sends `VERIFIED` users with `PI_AAD`, `CFT_IDAM` or `CRIME_IDAM` provenance, matched on `(provenance, provenanceUserId)`, so it can never match an admin. The guard, its reason and its labels are gone.
- **P15. `OG_CATH_LIST_TYPES` excludes deprecated `ListType` constants,** because PIP removes them from subscriptions itself.
- **P16. No `EMAIL_CONFLICT` check.** It rested on a PIP uniqueness rule that doesn't exist: PIP looks verified users up by provenance ID, and its only email lookups are for admins (`AccountFilteringService.getAdminUserByEmailAndProvenance`). An AI CaTH user with a new provenance ID really is a different sign-in.
- **P17. An `ERRORED_ACCOUNTS` rejection keeps PIP's `errorMessages` as the failure detail, and nothing else from the response.** The messages are fixed strings, and the rest of the entry echoes PII. (Superseded by U16, restored by U17.)
- **P18. Two OG rows for one identity fail `OG_ACCOUNT_DUPLICATED`, with nothing written (2026-12-03).** PIP's `PUT /account/provenance` looks the identity up with an `Optional`, so it would 500 (and, retried, stop every run as `SOURCE_UNAVAILABLE`), and which row a subscription belongs to would be a guess.
- **P19. A 404 on a PUT or the subscription POST fails that user as `WRITE_FAILED` "OG CaTH account not found" (2026-12-03).** The OG user went since the read; the run goes on, and the next run creates it again.
- P9 (writes off by default) is replaced by Decision U8.
- **U15 (2026-12-01), superseded by U16, then by U17. PI_AAD (media) user creates wait on a PIP change.** PIP only lets a CTSC admin requester create `PI_AAD` verified users (`AccountAuthorisationService.java:54-63`). The user chose to ask PIP to allow the migration client instead, rather than use a CTSC admin account or drop media users permanently. Until PIP ships it:
  - a **missing** `PI_AAD` user is skipped with reason `MEDIA_USER_CREATE_PENDING_PIP` ("Media user, OG CaTH can't create it yet"), with all of their subscriptions. The dry run predicts it, and it doesn't count towards the failure threshold;
  - an **existing** `PI_AAD` user in OG CaTH is handled as normal: sign-in date, subscriptions and list types all use the user's own OG ID as requester, which PIP allows;
  - the behaviour sits behind one constant, `CAN_CREATE_MEDIA_USERS = false`, so enabling creates once PIP ships is a one-line change plus its tests. No `PIP_MIGRATION_REQUESTER_ID` env var (U5 stands).
  - **Superseded by U16 (2026-12-02), then U17 (2026-12-03):** missing media users are created with the running system admin as requester, which #653 allows. `CAN_CREATE_MEDIA_USERS` and `MEDIA_USER_CREATE_PENDING_PIP` stay removed; there's no media-user skip.
- **U19 (2026-12-03). No list type renaming.** The rename map added in the #652 rework is removed. The two names that differ between AI CaTH and OG CaTH are being fixed at source, so neither direction maps them; until then they fail as `LIST_TYPE_NOT_IN_OG_CATH` (reverse) and `LIST_TYPE_NOT_FOUND` (forward, #1483).

## 8. Clarifications

### Resolved

Rows 1–3, 5–8 and 11 describe the existing endpoints CaTH calls again under Decision U17. They were re-read at hmcts/pip-account-management#653 (`d6df3eb8`) on 2026-12-03.

| # | Question | Answer | Source |
|---|---|---|---|
| 1 | Does `POST /account/add/pi` keep the `userId` we send? | No. PIP generates it (`@GeneratedValue`, `insertable = false`). CaTH sends no `userId`, creates one user per call, and uses `CREATED_ACCOUNTS[0]` for that user's other calls. Users are matched across systems on `(userProvenance, provenanceUserId)` | PIP code `model/account/PiUser.java:44-47` |
| 2 | What must `x-requester-id` be? | The user's own OG CaTH ID for `POST /subscription` (verified requester) and `configure-list-types` (`requesterId == userId`, verified). On `add/pi`: for a `PI_AAD` verified user, an OG CaTH `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC` or `INTERNAL_SUPER_ADMIN_CTSC` (the running admin, found in the read); none for CFT IDAM and Crime IDAM. An unknown requester is a 404 (`getUser(...).orElseThrow`), another role a 403. No env var. Every write also needs `APPROLE_api.request.admin` on the token | User decisions (U5, U17), confirmed by PIP code `service/authorisation/AccountAuthorisationService.java` `userCanCreateAccount` (#653), `service/authorisation/SubscriptionAuthorisationService.java:36-52`, `:108-120`; `service/authorisation/AuthorisationCommonService.java:23-26` |
| 3 | Does `POST /subscription` reject duplicates or create copies? | Neither. It deletes the user's existing subscription with the same search type and value, then saves the new one. Re-sends can't duplicate. CaTH still sends only subscriptions the read shows are missing, because a resend replaces the row with a new ID | PIP code `service/subscription/SubscriptionService.java:43-55`, `:116-122` |
| 4 | Acceptable load and rate limit on live OG CaTH? | Sequential, at most 10 writes a second, honouring 429 `Retry-After`. The first PROD run is sized from AAT dry-run counts | User decision (U6) |
| 5 | Which `PiUser` fields does PIP ignore on create? | `addUsers` sets `lastVerifiedDate`, `lastSignedInDate` and `createdDate` to now for every user, and `userId` is generated. CaTH sends none of them, then sets `lastSignedInDate` with `PUT /account/provenance/{p}/{id}` as whole UTC seconds (`Instant.parse` accepts it). `lastVerifiedDate` and `createdDate` stay "now" | PIP code `service/account/AccountService.java:101-135` (`:106-109`); `service/helpers/DateTimeHelper.java:13-17` |
| 6 | Which keys does `PUT /account/provenance/{p}/{id}` accept? | Only `lastVerifiedDate` and `lastSignedInDate`. Any other key is a 400 "The field '%s' could not be updated", so names can't be updated (and are ignored, U11). CaTH sends only `lastSignedInDate` | PIP code `service/account/AccountService.java:283-305` |
| 7 | What does `add/pi` do for an existing provenance ID or a reused email? | It always returns HTTP 201 once authorised. Invalid users come back in `ERRORED_ACCOUNTS` with `errorMessages`, which CaTH records as `REJECTED_BY_OG_CATH`. There are four checks: <br>- An existing `(provenance, provenanceUserId)` is caught by `ProvenanceUserIdValidator` ("Invalid Provenance User Id provided, already exists."), an app-level read with no unique constraint, so it isn't atomic <br>- `SYSTEM_ADMIN` is refused <br>- `ProvenanceValidator`: VERIFIED must not be SSO, third-party roles must be `THIRD_PARTY`, and other roles must be SSO <br>- The email must be present, at most 254 characters and well formed (Apache Commons `EmailValidator`) <br>CaTH's dry run predicts all but the well-formedness. **Email has no uniqueness check,** so `EMAIL_CONFLICT` is removed (P16) | PIP code `controllers/account/AccountController.java:67-73`; `service/account/AccountService.java:111-127`; `validation/validator/ProvenanceUserIdValidator.java:18-26`; `database/UserRepository.java:22-24`; `validation/validator/ProvenanceValidator.java:17-24`; `validation/validator/ConditionalEmailValidator.java:22-32` |
| 8 | Which list type names does PIP accept? Does it validate them? | It doesn't validate them: they're stored as plain strings. CaTH sends only names in the pip-data-models `ListType` enum (non-deprecated, P15) and fails others as `LIST_TYPE_NOT_IN_OG_CATH`. Both `add-list-types` (delete, then save) and `configure-list-types` (update in place, or save) fully replace the user's set. CaTH uses `configure` always (P12) | PIP code `model/subscription/SubscriptionListType.java:44-47`; `service/subscription/SubscriptionListTypeService.java:31-53`; pip-data-models `model/publication/ListType.java` |
| 9 | Does creating a user, subscription or list types send email or start another side effect? | No. There are no notification calls in `addUsers`, `createSubscription` or the list-type service. OG's scheduled inactivity jobs still act on the dates CaTH writes (section 6) | PIP code `service/account/AccountService.java:101-135`; `service/subscription/SubscriptionService.java:43-55`; `service/subscription/SubscriptionListTypeService.java` |
| 10 | Are AI CaTH's provenance IDs valid sign-in identities in OG CaTH? | Yes, for every provenance, Crime IDAM included | User decision (U10) |
| 11 | Does PIP frontend's client have the app role for the write endpoints? | The writes need the same `APPROLE_api.request.admin` (`@IsAdmin`) as the #1483 read, so the role is covered wherever the read works. Network reachability of the write paths is still proven in AAT (task `[AAT]`) | PIP code `controllers/account/AccountController.java:40`, `controllers/subscription/SubscriptionController.java:41`, `controllers/subscription/SubscriptionListTypeController.java:30`, `controllers/MigrationSupportController.java:28` |
| 12 | Which environments may write to OG CaTH, and who approves PROD? | Non-prod only, through the helm condition. Preview and local use the fixture. PROD is enabled only by a config change agreed at cut-over | User decision (U8) |
| 13 | Should a reverse migration require a dry run with the same options first? | Yes. It needs a finished dry run with exactly the same options, within the last hour, and no reverse migration since. This is enforced on the server for the confirm GET and POST | User decision (U7) |
| 14 | Can roles be updated for migrated users? | No. `PUT /account/update/{userId}/{role}` allows SSO users only, with no `x-requester-id`, and every reverse-migrated user is VERIFIED and non-SSO. Roles are never updated | PIP code `service/authorisation/AccountAuthorisationService.java:84-97`; user decision (U9) |
| 15 | What does PIP do with two `pi_user` rows for one identity? | The read returns both. `PUT /account/provenance` uses `findByProvenanceUserIdAndUserProvenance`, an `Optional`, which fails with more than one row (a 500). CaTH fails such a user `OG_ACCOUNT_DUPLICATED` and writes nothing (P18) | PIP code `database/UserRepository.java:70`; `service/account/AccountService.java:283-286` |
| 16 | Can a reverse-migrated user match an OG CaTH admin? | No. Every OG CaTH admin is SSO, and the run sends only `VERIFIED` `PI_AAD`/`CFT_IDAM`/`CRIME_IDAM` users, matched on the provenance too. `OG_ACCOUNT_NOT_VERIFIED` is removed (P14) | User confirmation (2026-12-03); PIP code `validation/validator/ProvenanceValidator.java` |

### Open

1. **hmcts/pip-account-management#653 merged and deployed.** Until then a `PI_AAD` create with a `SYSTEM_ADMIN` requester is a 403 and the run stops `SOURCE_UNAUTHORISED`; a CTSC admin requester works today. The dry run predicts #653's rule, so it can't show this.
2. **PI_AAD (media) user creates.** Resolved 2026-12-01 as (c), ask PIP to change it (Decision U15); superseded 2026-12-02 by U16 (#652, closed); resolved 2026-12-03 by U17: the running system admin is the requester, allowed by #653.
