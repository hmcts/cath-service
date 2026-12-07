# #1483: System Admin Migration > Users (including Subscriptions) - Plan

## 1. Technical Approach

### What already exists (from #1482)

- The **Migration** tile is already on the System Admin dashboard (`apps/web/src/pages/(system-admin)/system-admin-dashboard/en.ts`, href `/migration`). The `/migration` page (`apps/web/src/pages/(system-admin)/migration/`) is a tile page behind `requireRole([USER_ROLES.SYSTEM_ADMIN])` with one tile, "Check PIP connection". This ticket adds a second tile, **Users (including subscriptions)**. It does not add a new dashboard tile.
- `libs/pip-api-client` holds the PIP connection: a client-credentials token (`requestAccessToken` from `@hmcts/third-party-user`), the allowed hosts `pip-data-management.<env>.platform.hmcts.net` and `pip-account-management.<env>.platform.hmcts.net`, and an outbound request with a timeout. It has no typed data endpoints and no token cache.
- The web pod mounts `AZURE_TENANT_ID`, `PIP_API_CLIENT_ID` / `_SECRET` (PIP frontend's client, `pip-frontend-id` / `pip-frontend-pwd`) and `PIP_DATA_MANAGEMENT_SCOPE` / `PIP_ACCOUNT_MANAGEMENT_SCOPE` (`apps/web/helm/values.yaml`). **Decided:** CaTH keeps calling PIP with PIP frontend's credentials in every environment, PROD included (Decision 5).

### Source contract: `GET /migration-support/account` (pip-account-management)

Taken from the pip-account-management OpenAPI spec (`/v3/api-docs`, checked locally on port 6969). **Confirm that it's deployed to AAT before Phase 6.**

- **Query:** `lastSignedInDateFrom`, `lastSignedInDateTo` (both optional, `format: date`, inclusive). A user with no `lastSignedInDate` is filtered on their OG created date. It returns 400 when a date is invalid or From is after To, and 401/403 on auth failures. The call uses a bearer token.
- **Response:** one unpaged array of `UserWithSubscriptions`:
  - `userId` (uuid), `userProvenance` (`CFT_IDAM | CRIME_IDAM | PI_AAD | THIRD_PARTY | SSO`), `provenanceUserId` (required), `email`, `roles`, `forenames`, `surname`, `createdDate`, `lastVerifiedDate`, `lastSignedInDate`
  - `subscriptions[]`: `channel` (`EMAIL | API_COURTEL`), `searchType` (`LOCATION_ID | CASE_NUMBER | CASE_NAME | LIST_TYPE`), `searchValue`, `caseNumber`, `caseName`, `locationName`, `lastUpdatedDate`
  - `subscriptionListType`: `listType[]` (names), `listLanguage[]`. **This is per user, the same shape as AI CaTH's `subscription_list_type`.**
- **What it doesn't have:** pagination, a count endpoint, search by email or user ID, or a "since" filter. Every count, dry run and individual lookup fetches the full (optionally date-filtered) set and works on it in CaTH.
- **`createdDate` is returned, though the OpenAPI spec doesn't list it.** PIP hides it from the spec with `@Schema(hidden = true)` on `PiUser`, but Jackson still serialises it.

### Architecture decisions

1. **A new lib, `libs/migration` (`@hmcts/migration`)**, split into:
   - `run/`: a generic run model (lock, heartbeat, tallies, failures, CSV, audit). It is keyed by `area`, so #1484 (`PUBLICATIONS`) and #1485 (`SYNC_STATUS`) can reuse it without schema changes.
   - `users/`: the user and subscription pipeline (source interface, pure mapping, target writes, runner).
   The pages live in `apps/web/src/pages/(system-admin)/`. Shared status and reason labels live in `libs/migration/src/locales/`.

2. **The source sits behind a one-method interface (`UserSource`)** that mirrors the contract above. It's an interface so that tests, local dev and E2E can use a fixture:
   ```ts
   interface UserSource {
     fetchUsers(filter: { lastSignedInFrom?: string; lastSignedInTo?: string }): Promise<SourceUser[]>; // subscriptions embedded
   }
   ```
   - Everything else is pure functions over the returned array, in `users/source-selection.ts`:
     - `countSource(users)`: users plus subscriptions
     - `findSourceUser(users, query)`: case-insensitive email match, or exact `userId`
   - `fixture-source.ts` (in `libs/migration`) returns static, deterministic data in the contract's shape. It is used by unit tests, local dev and E2E. It is selected only when `MIGRATION_USER_SOURCE=fixture`, and is refused when `NODE_ENV=production` unless `ENABLE_TEST_SUPPORT=true`, the same guard `apps/web/src/app.ts` uses for test-support routes.
   - `http-source.ts` (in `libs/migration`) adapts `getMigrationUsers(filter)`, added to `@hmcts/pip-api-client` (`account-management.ts`), which calls `GET /migration-support/account`. `pip-api-client` must not depend on `migration`, so there is no cycle. The contract is known, so this part is no longer blocked. It still has to be proven against AAT.
   - `createUserSource()` returns `undefined` when the source isn't configured. The page then shows a "not configured" state (the same approach as `isConfigured()` in `migration-connection-check`). The http source counts as configured only when `PIP_ACCOUNT_MANAGEMENT_URL`, `PIP_ACCOUNT_MANAGEMENT_SCOPE`, `PIP_API_CLIENT_ID`, `PIP_API_CLIENT_SECRET` and `AZURE_TENANT_ID` are all set (see Configuration in section 2).

3. **Background job: the repo has no job or queue mechanism.** The only async pattern is fire-and-forget in-process (`processPublication(...).catch(...)` in `libs/api/src/blob-ingestion/repository/service.ts`), with no durability or locking. `apps/crons` runs scripts as Kubernetes CronJobs (`SCRIPT_NAME`, `concurrencyPolicy: Forbid`), but it has no PIP secrets mounted and needs a Flux HelmRelease in another repo.

   **Recommended: run in-process in the web pod that accepted the request, with the lock, state and heartbeat in Postgres.**
   - **Start:** the controller inserts a `migration_run` row with `active_lock = 'MIGRATION'`. `active_lock` is `@unique` and nullable, so Postgres allows only one non-null row. A second insert fails with Prisma `P2002`, which becomes "a migration is already in progress". **The lock is global across areas (Decision 13):** a Users run blocks a Publications (#1484) run and vice versa, so OG CaTH only ever serves one migration at a time. This holds across every HPA pod and needs no partial index, advisory lock or Redis. Advisory locks were rejected because they are session-scoped, and the Prisma pg-adapter pool doesn't pin a session.
   - The controller then calls `runUserMigration(runId)` without awaiting it, and redirects (PRG). The page never waits.
   - **Heartbeat:** the owning pod writes `heartbeat_at` and `owner_pod` (`HOSTNAME`) every 30 s, and updates the tallies once per batch of 100 users.
   - **Pod dies (OOM, node loss, HPA scale-down without a clean stop):** the heartbeat stops. `recoverStaleRuns()` runs on every GET of the page and before every start. It does a conditional `updateMany` (`active_lock IS NOT NULL AND heartbeat_at < now() - 2 min`) that sets `FAILED` / `INTERRUPTED`, clears `active_lock` and writes the completion audit entry. The update is conditional, so if several pods race, only one changes the row. Records already written stay written (one transaction per user), and the admin starts the run again. Because runs are idempotent, the re-run skips what's already there.
   - **Clean stop (SIGTERM on deploy or scale-down):** `apps/web/src/server.ts` starts `stopActiveMigrationRuns()` as a tracked background task, which #1388's `registerGracefulShutdown` waits for before the process exits. The runner finishes its current user transaction, marks the run `INTERRUPTED` and releases the lock, giving up after 25 s, well inside the 120 s termination grace period.
   - **Trade-offs:** no new infrastructure, it runs where connectivity is already proven, and recovery is visible. The cost is that a long "all users" run can be cut short by HPA scale-down or a deploy, and has to be restarted (cheap, because of idempotency). It also shares the event loop with page traffic, so it makes one source call per run, processes users in batches of 100 with an `await` between batches, and does only light CPU work.
   - **Memory:** the contract is unpaged, so the full (filtered) user set is held in memory for the run. This is acceptable at OG CaTH's expected volume. Measure the AAT response size in Phase 6. If it's too big, ask PIP for paging. Don't build streaming ahead of that.
   - **Fallback (not built now):** `runUserMigration(runId)` doesn't depend on Express, so a later `apps/crons` script can pick up `QUEUED` runs and call the same function. That fallback is only worth adding if runs prove too long for web pods. It needs Flux, secret mounts and a schedule, which the #1482 T17 draft already contemplates.

4. **Idempotency comes from natural keys, not run bookkeeping.**
   - A user matches on `user.user_provenance_id` (`@unique`). New users are created with `user_id` set to the PIP user ID, so #1485 can match on ID. Existing AI CaTH users keep their own `user_id`.
   - Subscriptions use `createMany({ skipDuplicates: true })` against `@@unique([userId, searchType, searchValue])`.
   - List types use a union merge into `subscription_list_type` (one row per user, `list_type_ids Int[]`, `list_language String[]`).
   - Each user and their subscriptions are written in one interactive transaction, user first, so a user is never half-migrated.

5. **Mapping is pure and data-driven.** Reference data (location IDs, and list type `name` to `id`, with `deleted_at IS NULL`) is loaded once per run. List types are mapped by **name, never by numeric ID** (CLAUDE.md "List Type Implementation").

6. **Summary counts don't call PIP on page load.** OG CaTH counts come from the latest all-users run that has source totals (shown with "as at" times). "New data available" comes from the latest finished all-users dry run (Decision 10). AI CaTH counts are queried live. The page still loads when PIP is down, and PIP isn't hit on every view.

7. **Audit:** the request writes the start entry through the existing `auditLogMiddleware` (`req.auditMetadata = { shouldLog: true, action, entityInfo }`, the same pattern as `migration-connection-check`). The runner writes the completion entry, with counts, directly through `logAction` (the same pattern as `jurisdiction-management/service.ts`), using the actor fields stored on the run row.

### Run lifecycle

```mermaid
sequenceDiagram
  participant A as Admin (browser)
  participant W as Web pod (any of N)
  participant DB as Postgres
  participant S as UserSource (PIP / fixture)
  A->>W: POST /migration-users-confirm
  W->>DB: recoverStaleRuns(); INSERT migration_run (active_lock='MIGRATION')
  alt P2002 on active_lock
    W-->>A: redirect /migration-users (banner: migration already in progress)
  else inserted
    W-->>A: 302 /migration-users (run shows In progress)
    W->>DB: load reference data
    W->>S: fetchUsers(filter) (GET /migration-support/account, users + subscriptions)
    loop each batch of 100 users
      W->>W: map + plan (pure)
      W->>DB: per-user tx (skipped for DRY_RUN), tallies, failures, heartbeat
      W->>W: check failure threshold / stop signal
    end
    W->>DB: status, finished_at, active_lock=NULL
    W->>DB: audit_log "Migrate users run finished" + counts
  end
```

## 2. Implementation Details

TEMPLATE SOURCE: write fresh

### File structure

```
libs/migration/
├── package.json                 # @hmcts/migration, deps: @hmcts/postgres-prisma, @hmcts/pip-api-client,
│                                #   @hmcts/system-admin-pages (logAction, validateEmail), @hmcts/web-core (parseDate), papaparse
├── tsconfig.json
└── src/
    ├── index.ts                 # business logic + locale exports
    ├── locales/
    │   ├── en.ts                # status tags, mode/scope labels, failure reason labels, CSV headings
    │   └── cy.ts
    ├── run/
    │   ├── run-queries.ts       # create (lock), heartbeat, tally and skip reason increment, finish, find recent/by id, failures (count by reason, a reason's page, all)
    │   ├── failure-sections.ts  # findFailureSections: one section per reason, ordered, with the requested reason expanded and paged
    │   ├── run-lifecycle.ts     # acquireRun, recoverStaleRuns, deriveFinalStatus, stop registry for SIGTERM
    │   ├── failure-threshold.ts # isThresholdExceeded(tally) (pure)
    │   ├── failure-csv.ts       # buildFailureCsv(failures, t), papaparse with escapeFormulae
    │   └── run-audit.ts         # start entityInfo text + completion logAction
    └── users/
        ├── source.ts            # UserSource interface, SourceUser/SourceSubscription types (contract shape), SourceUnavailableError
        ├── source-factory.ts    # createUserSource(): http | fixture | undefined
        ├── source-selection.ts  # countSource, findSourceUser (pure, over the fetched array)
        ├── fixture-source.ts    # deterministic fixture (E2E-prefixed emails/IDs)
        ├── http-source.ts       # adapts @hmcts/pip-api-client getMigrationUsers
        ├── options-validation.ts# validateUserMigrationOptions(body, t) -> options | errors
        ├── mapping.ts           # mapUser, mapSubscription (pure), role/provenance/searchType/language tables
        ├── reference-data.ts    # loadReferenceData(): { locationIds: Set<number>, listTypeIdByName: Map }
        ├── target-queries.ts    # findUsersByProvenanceIds, findUsersByIds, writeMigratedUser (tx)
        ├── user-migration.ts    # runUserMigration(runId): MIGRATE / DRY_RUN pipeline
        ├── summary.ts           # getUserMigrationSummary(): AI counts live, OG counts from the latest all-users run,
                                 # would-migrate counts from the latest all-users dry run
        └── session.ts           # express-session augmentation: migrationUsers.pendingOptions

libs/pip-api-client/src/
├── token-cache.ts               # cache token in memory, refresh 60 s before expiry
└── account-management.ts        # getMigrationUsers(filter): GET {PIP_ACCOUNT_MANAGEMENT_URL}/migration-support/account
                                 # 429 Retry-After + 5xx backoff (3 tries), longer timeout than the connection check

libs/postgres-prisma/prisma/schema/migration.prisma   # new

apps/web/src/pages/(system-admin)/
├── migration/                   # add Users tile (en.ts, cy.ts, tests)
├── migration-users/             # summary panel, options form, run history
│   ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts
├── migration-users-confirm/     # counts (+ preview for individual), Confirm/Cancel
│   ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts
└── migration-users-run/
    └── [runId]/
        ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts   # run detail + failures
        └── failures.ts  failures.test.ts                                         # CSV download

apps/web/src/server.ts           # SIGTERM/SIGINT: await stopActiveMigrationRuns() before server.close
apps/web/package.json            # + "@hmcts/migration": "workspace:*"
tsconfig.json (root)             # + "@hmcts/migration": ["libs/migration/src"]
e2e-tests/tests/system-admin/migration-users.spec.ts
libs/test-support/src/routes/test-support/migration-runs.ts   # DELETE runs/users created from fixture (E2E cleanup)
helm/cath-service/values.preview.template.yaml                # MIGRATION_USER_SOURCE=fixture for preview E2E only
apps/web/helm/values.yaml, values.dev.yaml                    # PIP_ACCOUNT_MANAGEMENT_URL, MIGRATION_USER_SOURCE=http
apps/web/.env.example                                         # PIP_ACCOUNT_MANAGEMENT_URL=http://localhost:6969, MIGRATION_USER_SOURCE
```

`libs/migration` has no templates or assets, so it doesn't need `config.ts` or `moduleRoot` registration.

### Pages and routes

| URL | Method | Purpose |
|---|---|---|
| `/migration` | GET | Existing. Add the tile "Users (including subscriptions)" linking to `/migration-users` |
| `/migration-users` | GET | Calls `recoverStaleRuns()`, then renders the summary panel, the options form (disabled with an inset message while a run is active, or when the source is not configured) and the 20 most recent runs (`area='USERS'`, `mode IN ('MIGRATE', 'DRY_RUN')`) |
| `/migration-users` | POST | `action=dryRun` validates, then starts a `DRY_RUN` run and redirects to `/migration-users-run/:runId`. `action=start` validates, stores the options in the session and redirects to `/migration-users-confirm` |
| `/migration-users-confirm` | GET | Reads options from the session (otherwise redirects to `/migration-users`). Calls `fetchUsers(filter)` and shows `countSource` (a full fetch, see Risks). For an individual user, it filters with `findSourceUser` and also shows a summary list of the user and a table of their subscriptions |
| `/migration-users-confirm` | POST | `confirm`: acquires the lock and starts a `MIGRATE` run, clears the session and redirects to `/migration-users-run/:runId`. `cancel`: redirects to `/migration-users` |
| `/migration-users-run/:runId` | GET | Run detail: options, status tag, tallies (users and subscriptions), a "Why records were skipped" table, and the failed records: the count, a "Download all failures as CSV" link, and a `govukAccordion` (`rememberExpanded: false`) with one section per failure reason (see Failed records below). If the run is in progress, shows a "Refresh" link (no meta refresh, WCAG 2.2.1). `?reason=<CODE>&page=N` expands that reason's section at that page |
| `/migration-users-run/:runId/failures` | GET | `text/csv` attachment `migration-users-<runId>.csv` with every failure. With `?reason=<CODE>`, only that reason's failures, same columns, as `migration-users-<runId>-<reason-lowercase>.csv`; a reason with no failures in the run returns a 404 page |

Every handler is `[requireRole([USER_ROLES.SYSTEM_ADMIN]), handler]`. `runId` must be a UUID, otherwise it returns a 404 page.

**Form layout:** a radios fieldset "Which users do you want to migrate?" with these options:
- "All users"
- "Users who last signed in between dates", which conditionally reveals two `govukDateInput`s (`lastSignedInFrom`, `lastSignedInTo`). The hint reads: "Users who have never signed in are matched on the date their account was created." This label replaces the ticket's "Users created between dates", because the contract filters on `lastSignedInDate` (Decision 9)
- "Individual user", which conditionally reveals a `govukInput` "Email address or OG CaTH user ID" (`spellcheck: false`, `autocomplete: "off"`)

The buttons are **Dry run** (first in the DOM, so pressing Enter takes the safe action) and **Start migration** (`govuk-button--warning`). The conditional reveals work without JS, because they're all shown.

The individual preview is on the confirmation page rather than inline. That avoids a third submit button inside the radios, which would hijack Enter (Decision 11).

**Why records were skipped:** below the counts table, a `govukTable` captioned "Why records were skipped" with the columns Reason, Users and Subscriptions (both `format: "numeric"`). It is shown only when at least one record was skipped. A reason with nothing skipped is left out, a zero in the other column shows as `0`, and rows follow a fixed order. The labels are shared in `libs/migration/src/locales/{en,cy}.ts` (`skipReasons`); the failures CSV is unchanged.

| Reason code | Label | Counted when |
|---|---|---|
| `THIRD_PARTY` | Third-party account (not migrated, managed separately) | A third-party user (provenance `THIRD_PARTY` or a third-party role), and every subscription of that user |
| `ALREADY_IN_AI_CATH` | Already in AI CaTH | A user whose provenance ID is already in AI CaTH (including one who signed in during the run), or a subscription whose search type and value the AI CaTH user already has, or that `createMany({ skipDuplicates })` did not create |
| `NON_EMAIL_CHANNEL` | Non-email channel (API_COURTEL) | A subscription on a channel other than `EMAIL` |
| `DUPLICATE_IN_OG_CATH` | Duplicate in OG CaTH | The same mapped search type and value a second time for one user |
| `USER_NOT_MIGRATED` | User was not migrated | Every subscription of a user that failed (mapping, `USER_ID_CONFLICT` or `WRITE_FAILED`), whatever the subscription would otherwise have done |

Every skipped user and subscription gets exactly one reason, in every mode, so for each record type the reason counts add up to the `skipped` tally. `batch-tally.ts` `countUser` derives `skipped` from the reasons, so the two cannot drift.

**Failed records:** one accordion section per failure reason in the run, in the order of `failureReasons` in `libs/migration/src/locales/en.ts`, with an unknown code last, shown as its code. The heading is the reason label (an `h3`) and the summary its count ("1 record", "3 records"). Each section has a "Download these failures as CSV" link (`failures?reason=<CODE>`, with the reason in visually hidden text), then a `govukTable` with a visually hidden caption naming the reason and the columns OG CaTH user ID, Record type, Search type and Search value. There is no Reason column, because the section is the reason. Detail is shown only when at least one of the reason's failures has one, worked out from the whole reason, so the column doesn't change while paging; only `UNMAPPED_ROLE`, `UNMAPPED_PROVENANCE` and `USER_INVALID` set it. A reason with more than 50 failures has its own `govukPagination` (with a landmark label naming the reason). Page links are `/migration-users-run/<runId>?reason=<CODE>&page=N[&lng=cy]#failures-<reason-kebab>`; the fragment is a span in the section heading, so the browser lands on the section. The requested section is expanded at the requested page, clamped to its pages; every other section is collapsed at page 1, and a reason not in the run is ignored. `countFailuresByReason` (`groupBy` on `reason`, counting `detail`) gives the sections, then `findFailuresPageByReason` reads one page per reason; the index `(run_id, reason, created_at)` serves both. Without JavaScript every section is shown open.

**Status tags (`govukTag`):** Completed `--green`, In progress `--blue`, Failed `--red`, Completed with errors `--orange`. Dry runs show a separate `--grey` "Dry run" tag in the Type column, so the status keeps its own colour. Every tag has a text label, so meaning isn't carried by colour alone. Failed runs show the reason text (for example "Stopped: too many failures", "Interrupted", "OG CaTH could not be reached").

### Database schema (`libs/postgres-prisma/prisma/schema/migration.prisma`)

```prisma
model MigrationRun {
  runId               String    @id @default(uuid()) @map("run_id") @db.Uuid
  area                String    @db.VarChar(30)                      // USERS (later PUBLICATIONS, SYNC_STATUS)
  mode                String    @db.VarChar(20)                      // MIGRATE | DRY_RUN
  options             Json                                           // typed per area, e.g. { scope, lastSignedInFrom, lastSignedInTo, query }
  status              String    @db.VarChar(30)                      // IN_PROGRESS | COMPLETED | COMPLETED_WITH_ERRORS | FAILED
  failureReason       String?   @map("failure_reason") @db.VarChar(50) // SOURCE_UNAVAILABLE | THRESHOLD_EXCEEDED | INTERRUPTED | UNEXPECTED_ERROR
  activeLock          String?   @unique @map("active_lock") @db.VarChar(30) // 'MIGRATION' while running; one global lock across areas
  ownerPod            String?   @map("owner_pod") @db.VarChar(255)
  heartbeatAt         DateTime? @map("heartbeat_at")
  startedByUserId     String    @map("started_by_user_id") @db.VarChar(255)
  startedByEmail      String    @map("started_by_email") @db.VarChar(255)
  startedByRole       String    @map("started_by_role") @db.VarChar(50)
  startedByProvenance String    @map("started_by_provenance") @db.VarChar(50)
  startedAt           DateTime  @default(now()) @map("started_at")
  finishedAt          DateTime? @map("finished_at")

  tallies  MigrationRunTally[]
  skips    MigrationRunSkip[]
  failures MigrationFailure[]

  @@index([area, startedAt])
  @@map("migration_run")
}

model MigrationRunTally {
  runId       String @map("run_id") @db.Uuid
  recordType  String @map("record_type") @db.VarChar(30) // USER | SUBSCRIPTION (later ARTEFACT | FILE)
  sourceTotal Int?   @map("source_total")
  migrated    Int    @default(0)                       // DRY_RUN: would migrate
  skipped     Int    @default(0)
  failed      Int    @default(0)

  run MigrationRun @relation(fields: [runId], references: [runId], onDelete: Cascade)

  @@id([runId, recordType])
  @@map("migration_run_tally")
}

model MigrationRunSkip {
  runId      String @map("run_id") @db.Uuid
  recordType String @map("record_type") @db.VarChar(30)
  reason     String @db.VarChar(50)                     // skip reason code, labelled from locale files
  count      Int    @default(0)                         // per record type, the counts add up to migration_run_tally.skipped

  run MigrationRun @relation(fields: [runId], references: [runId], onDelete: Cascade)

  @@id([runId, recordType, reason])
  @@map("migration_run_skip")
}

model MigrationFailure {
  failureId      String   @id @default(uuid()) @map("failure_id") @db.Uuid
  runId          String   @map("run_id") @db.Uuid
  recordType     String   @map("record_type") @db.VarChar(30)
  sourceId       String   @map("source_id") @db.VarChar(255)
  parentSourceId String?  @map("parent_source_id") @db.VarChar(255) // the OG user ID, for a subscription failure
  reason         String   @db.VarChar(50)                           // reason code, labelled from locale files
  detail         String?  @db.Text                                  // e.g. "locationId 9999", "listType FOO_LIST"
  createdAt      DateTime @default(now()) @map("created_at")

  run MigrationRun @relation(fields: [runId], references: [runId], onDelete: Cascade)

  @@index([runId, createdAt])
  @@map("migration_failure")
}
```

- `options` is `Json`, so #1484 can add source systems and "include expired" without a migration. Each area parses it with its own function in TypeScript.
- `migration_run_skip` is added by its own migration, `20261130143629_add_migration_run_skip`. Each batch upserts its reason counts with `increment` in the same transaction as the tally increment (`run-queries.ts` `incrementTallies`), so the stored counts always add up. It is generic in `run/`, so #1484 can record its own reason codes. Deleting a run cascades to it, so the E2E cleanup route still removes everything.
- The migration is generated with `yarn db:migrate:dev` into `apps/postgres/prisma/migrations/`. There are no changes to `user`, `subscription` or `subscription_list_type`.
- There's no `updated` column, because changes to existing users are recorded per user instead (Decision 6). Subscription and list type changes are recorded per user in `migration_run_user`.
- `migration_failure` stores **no migrated-user email or name** (Decision 14). It holds only the OG user ID, the subscription's search type and value, and the reason. The on-screen failures table and the CSV show the same. Admins look a user up by ID through the individual-user search. The admin who started the run is still stored on `migration_run` (`started_by_email`), as other system admin actions are.

### Mapping (agreed, against the `/migration-support/account` contract)

| From OG CaTH | To AI CaTH | Otherwise |
|---|---|---|
| Role `VERIFIED`, `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC`, `INTERNAL_ADMIN_LOCAL` | Same value (`libs/account/src/roles.ts`) | |
| Role `INTERNAL_SUPER_ADMIN_CTSC` / `_LOCAL` | | Fail `UNMAPPED_ROLE` (AI CaTH has no super admin role, and the run must not silently change privilege) |
| Third-party roles (`GENERAL_THIRD_PARTY`, `VERIFIED_THIRD_PARTY_*`), or provenance `THIRD_PARTY` | | Skip (counted): AI CaTH models third parties separately (`libs/third-party-user`) |
| Provenance `PI_AAD`, `CFT_IDAM`, `CRIME_IDAM`, `SSO` | Same value (#1032 is already in code: `libs/account/src/repository/model.ts`) | Fail `UNMAPPED_PROVENANCE` |
| SSO admin users (provenance `SSO`) | **Migrated** with their OG role, so their subscriptions carry over (Decision 7c). AI CaTH overwrites the role from SSO groups at their next sign-in, which is expected | |
| `provenanceUserId`, `email`, `forenames`/`surname`, `lastSignedInDate` | `user_provenance_id`, `email`, `first_name`/`surname`, `last_signed_in_date` | Missing email: fail `USER_INVALID` (`provenanceUserId` is required by the contract) |
| `userId` | `user_id` for new users | Already used by a different AI CaTH user: fail `USER_ID_CONFLICT` |
| `createdDate`, `lastVerifiedDate` | `created_date`, `last_verified_date` (Decision 9). `last_verified_date` drives the inactive-accounts job's media re-verification emails and deletions, so it must carry OG CaTH's date, not the migration time | Missing or invalid: left out, so the column's `now()` default applies |
| Search type `LOCATION_ID` | `LOCATION_ID`, if `searchValue` exists in `location.location_id` (the IDs are the same in both systems, Decision 12) | Fail `LOCATION_NOT_FOUND`. Never remapped |
| Search type `CASE_NUMBER` / `CASE_NAME` | Same search type, `searchValue`, `case_number` / `case_name` carried over | |
| Search type `LIST_TYPE` | | Fail `UNMAPPED_SEARCH_TYPE`. AI CaTH has no list-type-wide subscription. The user and their other subscriptions still migrate (Decision 8a) |
| Channel `EMAIL` | Migrated | `API_COURTEL`: skip (counted). AI CaTH's `subscription` has no channel column (Decision 8b) |
| `subscriptionListType.listType[]` (names) | IDs via `list_types.name`, merged into `subscription_list_type.list_type_ids`. Hidden list types are included (Decision 8c), soft-deleted ones are not | An unknown or soft-deleted name is recorded as failure `LIST_TYPE_NOT_FOUND` against the user, and the other list types are still merged |
| `subscriptionListType.listLanguage[]` | `ENGLISH` / `WELSH` merged into `list_language` | Fail `UNMAPPED_LANGUAGE` |

The tables live in `mapping.ts` as `const` maps at the top of the module, so a refinement change is a one-line edit.

### Content (en.ts / cy.ts)

Every user-facing string goes in en.ts and cy.ts:
- Page-specific strings are co-located with each page.
- Shared strings live in `libs/migration/src/locales/{en,cy}.ts`: status labels, Dry run tag, mode and scope labels, failure and stop reasons, CSV headings, "OG CaTH could not be reached", and "A migration is already in progress, started by {email} at {time}".
- Welsh uses the repo placeholder `[WELSH TRANSLATION REQUIRED: '...']` where no translation exists.
- The `/migration` tile gets en/cy entries.
- CSV headings and reason labels follow the requester's locale.

### Configuration

`pip-api-client` has no base URL for any PIP API today. The connection check takes the URL the admin types in, checks the host against `pip-apis.ts`, and picks the scope from the host. A background run has no typed URL, so it needs one from config.

| Variable | Kind | Value |
|---|---|---|
| `PIP_ACCOUNT_MANAGEMENT_URL` | **New**, plain `environment` value (not a secret) | Helm `apps/web/helm/values.yaml`: templated as below. `values.dev.yaml`: the staging host. Local `apps/web/.env.example`: `http://localhost:6969` |
| `PIP_ACCOUNT_MANAGEMENT_SCOPE` | Existing Key Vault secret | Unchanged |
| `PIP_API_CLIENT_ID` / `_SECRET`, `AZURE_TENANT_ID` | Existing Key Vault secrets (PIP frontend's client, Decision 5) | Unchanged |
| `MIGRATION_USER_SOURCE` | **New**, plain `environment` value | `http` or `fixture`. Unset means not configured |

This uses the same PIP environment-name mapping as `B2C_CUSTOM_DOMAIN`, and no segment for PROD:

```yaml
PIP_ACCOUNT_MANAGEMENT_URL: 'https://pip-account-management.{{ if ne .Values.global.environment `prod` }}{{ get (dict `aat` `staging` `perftest` `test`) .Values.global.environment | default .Values.global.environment }}.{{ end }}platform.hmcts.net'
```

- **`getMigrationUsers` reads `PIP_ACCOUNT_MANAGEMENT_SCOPE` directly.** It doesn't look the scope up through `getPipApiScope(host)`. The host allowlist in `pip-apis.ts` protects against SSRF from URLs typed into the form, which doesn't apply to a URL set in config. The host lookup would also reject `localhost:6969`.
- **Local dev needs real tokens.** pip-account-management validates the bearer token, so a local run against `localhost:6969` uses the same credentials and scope as AAT. These are already loaded from the `cath-aat` Key Vault when `LOCAL_DEV=true`, so only the URL and `MIGRATION_USER_SOURCE=http` are added to `.env`. Local pip-account-management is configured for AAT/staging, so it accepts these tokens (confirmed 2026-11-30). No scope override is needed. Local E2E keeps `MIGRATION_USER_SOURCE=fixture`, so it doesn't need PIP running.
- **The endpoint's app-role requirement is unconfirmed.** If PIP restricts `/migration-support/account` to an app role, PIP frontend's client needs it, or the call returns 403 even with a valid token. The connection check doesn't prove this. The first AAT dry run does.
- **The PROD host has no environment segment:** `https://pip-account-management.platform.hmcts.net` (confirmed 2026-11-30). The template drops the segment for `prod`, as `CATH_API_URL` does.

### API endpoints

There are no new public API endpoints. The only new route is a test-support API route (`migration-runs.ts`, non-production only) for E2E cleanup.

## 3. Error Handling & Edge Cases

| Scenario | Behaviour |
|---|---|
| Source not configured (no credentials, or `MIGRATION_USER_SOURCE` unset) | The page renders an inset "Migration from OG CaTH is not configured in this environment" with no form. POSTs return the same page |
| Source unavailable when counting (confirm page, individual search) | Re-render with an error summary "OG CaTH could not be reached. Try again later." (no href) and an `console.error` with host and status only |
| Source unavailable mid-run (timeout, 5xx after 3 retries with backoff, honouring `Retry-After` on 429) | `SourceUnavailableError` aborts the run: `FAILED` / `SOURCE_UNAVAILABLE`. Records written so far stay. Re-running is safe |
| 401/403 from the source | Treated as unavailable, with reason detail "not authorised". This is a config issue, so retrying won't help |
| Partial failure (some users or subscriptions fail mapping or writing) | The run carries on. Failures are written to `migration_failure`, and the final status is `COMPLETED_WITH_ERRORS` |
| Failures pass the threshold | Stop: `FAILED` / `THRESHOLD_EXCEEDED` (Decision 2) |
| Concurrent start (two admins, double-click, two pods, or a Publications run from #1484) | `P2002` on `active_lock` redirects to `/migration-users` with the "already in progress" banner, naming the area that's running. Dry runs take the same lock, so their counts can't be skewed by a live run |
| OG CaTH returns 400 for the date filter | Shouldn't happen after CaTH's own validation. If it does, treat it as `UNEXPECTED_ERROR` and log the status without the query values |
| Pod dies mid-run | The heartbeat goes stale and `recoverStaleRuns()` marks the run `FAILED` / `INTERRUPTED` on the next page load or start, then releases the lock and writes the completion audit |
| SIGTERM (deploy, scale-down) | Finishes the current user transaction, marks `INTERRUPTED` and releases the lock |
| Unexpected exception in the runner | Caught at the top of the runner: `FAILED` / `UNEXPECTED_ERROR`, lock released, audit written, error logged without PII |
| Individual user not found in OG CaTH | Field error on `#individualQuery`: "No user found in OG CaTH with that email address or user ID" |
| Email matches more than one PIP user (different provenances) | Field error: "More than one user has this email address. Search by user ID instead." |
| User already exists in AI CaTH (same `user_provenance_id`) | User counted as skipped and left untouched. Missing subscriptions are added and existing ones skipped. List types are union-merged |
| PIP user ID already used by a different AI CaTH user | Fail `USER_ID_CONFLICT`. Nothing is written for that user |
| A user signs in during the run (race on `user_provenance_id`) | `P2002` inside the user transaction is retried once as "exists" |
| Subscription location not in AI CaTH | That subscription fails `LOCATION_NOT_FOUND`. The user and their other subscriptions still migrate |
| Subscription list type not in AI CaTH | That subscription fails `LIST_TYPE_NOT_FOUND` |
| Empty selection (no users in range) | Confirm shows 0 and Confirm is still allowed. The run completes with zero tallies |
| Session lost before confirm | GET/POST `/migration-users-confirm` redirects to `/migration-users` |
| Unknown or non-UUID `runId` | 404 page |
| CSV injection (emails or details starting with `=`, `+`, `-`, `@`) | `Papa.unparse(..., { escapeFormulae: true })` |
| Large volumes | The source is unpaged, so the run holds the full filtered set in memory and processes it in batches of 100. Failures are paginated on screen. The size is measured in AAT before PROD (see Risks) |

### Validation (server-side, `novalidate`, GOV.UK error summary + inline messages)

- **Scope:** required. "Select which users you want to migrate" (`#scope`).
- **Date range** (only when scope is `DATE_RANGE`). Use `parseDate` from `@hmcts/web-core`, which accepts 1- or 2-digit day and month. Don't reuse `admin-pages` `validateDate`: it rejects single-digit day and month, against GOV.UK guidance.
  - Both dates are required: "Enter the date users last signed in from" / "Enter the date users last signed in to".
  - Partial dates: "The date users last signed in from must include a month" (highlight the missing field).
  - Real dates: "The date users last signed in from must be a real date".
  - Not in the future: "The date users last signed in from must be today or in the past".
  - From not after To: "The date users last signed in from must be the same as or before the date users last signed in to" (`#lastSignedInFrom-day`).
  - Sent to OG CaTH as `yyyy-mm-dd` (`lastSignedInDateFrom` / `lastSignedInDateTo`). The range is inclusive, and OG CaTH applies the boundaries.
- **Individual user** (only when scope is `INDIVIDUAL`):
  - Required: "Enter an email address or user ID".
  - Trimmed, at most 254 characters.
  - If it contains `@`, check with `validateEmail` (exported by `@hmcts/system-admin-pages`): "Enter an email address in the correct format, like name@example.com".
  - Otherwise it must be a UUID: "Enter a user ID in the correct format".
- Re-render with `data: req.body`, so input is kept.

### Idempotency guarantees

- Re-running the same options creates no duplicate users (`user_provenance_id` is unique) and no duplicate subscriptions (the composite unique plus `skipDuplicates`).
- The list type merge is a set union.
- A crash between two users loses nothing and duplicates nothing.

## 4. Acceptance Criteria Mapping

| AC | How it's met | How it's verified |
|---|---|---|
| Only System Admins can see and use Migration > Users | The tile is on `/migration` (already system-admin-only). Every new handler is `[requireRole([SYSTEM_ADMIN]), …]` | Controller unit tests assert the middleware arrays. In E2E, an internal admin is redirected from `/migration-users` |
| A dry run validates and reports without writing data | `DRY_RUN` runs the same map and plan steps and skips `writeMigratedUser`. Only `migration_run`, tally and failure rows are written | A unit test asserts no `user`/`subscription`/`subscription_list_type` calls in dry run. In E2E, a dry run shows the counts, and AI CaTH user counts in the summary don't change |
| Migrate all, by date range, individual, and see what new data is available, with correct counts | One runner, with filters from `options-validation.ts`. "New data available" shows the latest all-users dry run's would-migrate counts (Decision 10) | Unit tests per scope against the fixture source with exact expected tallies. E2E asserts exact counts from the fixture |
| Re-running creates no duplicates | Natural-key idempotency (section 3) | Unit tests on second-run behaviour. In E2E, a second "all users" run reports all users and subscriptions skipped and 0 migrated |
| Run history and failures shown, audit log updated | History table, run detail, CSV, start plus completion audit entries | Template tests for every status tag and the failures table. CSV unit test. In E2E, the Audit Log Viewer shows "Migrate users" and "Migrate users run finished" entries |
| WCAG 2.2 AA, GOV.UK error summary | GOV.UK macros, fieldset/legend, linked error summary, tag text, no meta refresh, Dry run as the default button | Axe (`wcag22aa`) at each page in the E2E journeys. Template tests for the error summary and `href`s |

## 5. Test Scenarios

There is one scenario per user journey. Each has a matching task in `tasks.md` (marked `[S#]`). Unit tests live in `libs/migration`, controller tests and `.njk.test.ts` template tests (`createTestEnvironment` / `render` from `@hmcts/test-support`, Cheerio structure assertions, en/cy key parity) live in `apps/web`, and E2E lives in `e2e-tests/tests/system-admin/migration-users.spec.ts`.

| # | Journey | Unit | Template | E2E |
|---|---|---|---|---|
| S1 | A System Admin reaches Migration > Users, and other roles can't | `requireRole` arrays on every handler | `/migration` renders 2 tiles with en/cy and `lngParam` | Journey B: internal admin redirected |
| S2 | Dry run of all users and a date range reports would-migrate, skip and fail counts and writes nothing | Runner in `DRY_RUN` makes no target writes. Tallies and failures recorded | Run detail with the Dry run tag, tallies and failures table | Journey A |
| S3 | Migrate all users through the confirmation page, then see the completed run | Lock acquire, runner `MIGRATE`, `deriveFinalStatus`, completion audit | Confirm page counts. History row tags (all 4 statuses + Dry run) | Journey A |
| S4 | Migrate by date range, including date validation errors | `validateUserMigrationOptions`: required, partial, unreal, future, From after To, inclusive boundaries | Error summary links and inline date errors. Conditional reveal markup | Journey A (validation errors along the way) |
| S5 | Migrate an individual user: search, not found, ambiguous email, preview, migrate | Query validation, `findSourceUser` outcomes (email case-insensitive, user ID, none, several) | Confirm page summary list and subscriptions table. Not-found error | Journey B |
| S6 | The summary panel shows what a dry run of all users would migrate | `getUserMigrationSummary`: would-migrate counts from the latest finished all-users dry run; out of date once a migration has run since; ignored while in progress, when it failed, or for a date range or individual dry run; OG CaTH "as at" counts from the latest all-users run with source totals | Summary panel with "as at" times, the would-migrate text and the "Run a dry run of all users" text. No Check for new data form | Journey A (after the dry run, and after the migration) |
| S7 | Re-running a migration creates no duplicates | Existing user skipped, `skipDuplicates`, list type union, `P2002` race retry | | Journey A (second run, all skipped) |
| S8 | Review run history, failure details, CSV download and audit entries | `buildFailureCsv` headings, en/cy, `escapeFormulae`. `findFailureSections`: reason order with unknown codes last, per-reason paging and clamping, an invalid reason ignored, `hasDetail` from the whole reason. A reason's CSV, and 404 for a reason not in the run. Audit `entityInfo` text | An accordion section per reason in order, no Reason column, Detail column present and absent, only the requested section expanded, pagination only in a section with more than 50, a CSV link per section, empty state, Welsh | Journey A (sections, a section's rows, a section's CSV and the full CSV, a reason link opening its section, Audit Log Viewer) |
| S9 | Source unavailable before or during a run (not named in the AC) | Retry/backoff then `SOURCE_UNAVAILABLE`. 401/403 path | "Could not be reached" error, "not configured" state | |
| S10 | A second admin tries to start while a run is active (not named in the AC) | `P2002` maps to already-running. Form disabled while active | Banner and disabled form | |
| S11 | Pod dies or is stopped mid-run, and the run is recoverable (not named in the AC) | `recoverStaleRuns` conditional update, SIGTERM stop, audit on recovery | Failed tag with "Interrupted" reason | |
| S12 | Failures pass the threshold and the run stops (not named in the AC) | `isThresholdExceeded` boundaries. Runner stops with `THRESHOLD_EXCEEDED` | Failed tag with "Stopped: too many failures" | |
| S13 | Records that can't map: unmapped role or provenance, third party, non-email channel, missing location or list type, ID conflict (not named in the AC) | `mapUser` / `mapSubscription` table-driven tests. User still migrated when one subscription fails | Reason labels en/cy | Journey A (fixture includes a missing location) |
| S14 | Welsh and accessibility across the journey | en/cy key parity | Welsh render for each template | Axe and a `?lng=cy` check inline in journeys A and B |

**E2E journeys (two tests, serial, because they share the per-area lock):**
- **A:** "system admin dry runs, migrates all users and re-runs without duplicates @nightly". Login, then dashboard > Migration > Users. Submit with no option (error summary), date range From after To (error), Welsh check, axe. Dry run all and poll the run page until Completed with errors, checking exact counts and the four failure sections in order. Open the `LOCATION_NOT_FOUND` section and check its row, download its CSV and the full CSV, then open `?reason=UNMAPPED_ROLE` and check its section is expanded with the Detail column. Back on `/migration-users`, New data available shows the dry run's would-migrate counts (6 users and 7 subscriptions). Start migration, confirm the counts, then poll until done, and New data available now asks for a dry run of all users. Run again and assert 0 migrated, all skipped. Finally, the Audit Log Viewer shows the entries.
- **B:** "system admin migrates an individual user @nightly". Search for an unknown email (error), then a valid fixture user ID. The confirm page preview shows the subscriptions. Confirm and poll until Completed. Axe and Welsh on the confirm page. Sign in as an internal admin and get redirected from `/migration-users`.
- Cleanup goes through the new test-support route (fixture-created users, subscriptions and runs) in `afterAll` and `global-teardown.ts`.

## 6. Risks

- **The contract is unpaged.** `GET /migration-support/account` returns every user with their subscriptions in one response. The confirm page, every run and the individual-user lookup all do a full fetch:
  - The confirm page and individual lookup fetch inside the request, so a large data set could hit the request timeout.
  - The run holds the full set in memory.
  
  Measure the AAT response time and size in Phase 6. If it's too slow, the fallback is to show counts from the latest dry run on the confirm page, and to ask PIP for paging and email/userId filters. Don't build either ahead of the measurement.
- **The contract may not be in AAT yet.** It's been checked against a local pip-account-management only. Mapping correctness can't be proven until an AAT dry run of all users returns real data.
- **The borrowed identity is a decision, not a risk to resolve here.** The web pod calls PIP as PIP frontend (`pip-frontend-id`) in every environment, PROD included (Decision 5). Any DPIA or approval still open under #1482 (T19) remains a gate for PROD, but it's not tracked in this ticket.
- **Login identity.** Migrated users are only useful if AI CaTH sign-in yields the same `user_provenance_id` that OG CaTH stored (the B2C object ID for PI_AAD, the IDAM ID for CFT_IDAM, the Entra OID for SSO). If any of these differ, users get a second account on first sign-in.
- **LIST_TYPE subscriptions will all fail.** AI CaTH has no equivalent, so every one becomes `UNMAPPED_SEARCH_TYPE`. Subscription failures don't count towards the threshold, but a large number will make the failure CSV noisy. The AAT dry run will show how many there are.
- **Long runs on autoscaled pods** can be interrupted. This is mitigated by idempotency and visible recovery, and the crons fallback is available if it becomes a problem.
- **The global lock serialises #1484 behind this.** A long Users run blocks Publications migration until it finishes, which is intended (Decision 13).

## 7. Decisions (agreed 2026-11-30)

1. **Failure handling:** carry on. Record each failure with a reason. A user still migrates if one of their subscriptions fails, and the run ends `COMPLETED_WITH_ERRORS`. Source-level errors (unreachable, 401/403) stop the run immediately.
2. **Failure threshold:** stop with `THRESHOLD_EXCEEDED` when failed users exceed **10% of processed users once at least 100 have been processed**, or **500 failed users in total**, whichever comes first. Subscription failures don't count. The values are constants in `failure-threshold.ts`. Dry runs never stop on the threshold.
3. **Alerting:** a GOV.UK notification banner on `/migration-users` for the latest run when it's Failed or Completed with errors, plus a structured `console.error` (run ID, status, counts, no PII) that App Insights collects. No email and no App Insights alert rule.
4. **Source contract:** `GET /migration-support/account` on pip-account-management (section 1). No pagination, counts or search, so CaTH fetches and filters.
5. **Identity:** keep PIP frontend's credentials (`pip-frontend-id`) in every environment, PROD included.
6. **Re-runs (revised 2026-12-07):** OG CaTH is the source of truth for subscriptions and list type preferences. A re-run makes an existing AI CaTH user's EMAIL-channel LOCATION_ID, CASE_NUMBER and CASE_NAME subscriptions, list types and languages match OG CaTH, adding what is missing and removing what OG CaTH no longer has. Subscriptions of other search types (CASE_ID, CASE_URN) are left alone. A subscription that fails to map is never removed while OG CaTH still has it. Names and role are updated to OG CaTH's too. The email is never overwritten, because the user signs in to AI CaTH with it. Differences are reported by field name only (Decision 14).
7. **Roles and provenance:**
   - a. `INTERNAL_SUPER_ADMIN_*`: fail and report (`UNMAPPED_ROLE`).
   - b. Third-party users: skipped (counted).
   - c. SSO admin users: **migrated**, so their subscriptions carry over. Their role is overwritten from SSO groups at sign-in.
8. **Subscriptions:**
   - a. OG CaTH has no `CASE_ID`/`CASE_URN`. `LOCATION_ID`, `CASE_NUMBER` and `CASE_NAME` map directly. `LIST_TYPE` fails and is reported (`UNMAPPED_SEARCH_TYPE`).
   - b. `API_COURTEL` is skipped and counted.
   - c. Hidden list types are migrated.
9. **Date range:** filters on OG CaTH `lastSignedInDate` (or the created date when the user has never signed in), inclusive, through the contract's query params. The radio is labelled "Users who last signed in between dates". Migrated users keep OG CaTH's `createdDate` and `lastVerifiedDate` (corrected 2026-12-03 after review: the contract does return `createdDate`, and AI CaTH does have `last_verified_date`).
10. **New data available (Check for new data removed; New data available comes from the latest all-users dry run, decided 2026-11-30).** There is no `CHECK` mode or Check for new data button. It duplicated a dry run, which also fetches and maps every OG CaTH user, and its count included records that can never migrate (failing `LIST_TYPE` or missing-location subscriptions), so it never reached 0. The summary's "New data available" row shows the USER and SUBSCRIPTION `migrated` tallies of the latest all-users dry run that finished (`COMPLETED` or `COMPLETED_WITH_ERRORS`): "{users} users and {subscriptions} subscriptions would be migrated, from the dry run of all users at {time} by {admin}". A dry run in progress, a failed one (it stopped part way) and a date-range or individual one don't count. Once a migration of any scope has started after that dry run, or when there is no such dry run, it shows "Run a dry run of all users to see what would be migrated", because the figure would be out of date. Only one run holds the lock at a time, so a migration started after the dry run has finished after it or is still running.
11. **Individual-user preview:** on the confirmation page, not inline. The lookup filters the full fetch by email (case-insensitive) or user ID.
12. **Location IDs:** the same in both systems. A missing ID fails with `LOCATION_NOT_FOUND` and is never remapped.
13. **Lock scope:** global. Only one migration of any area runs at a time.
14. **Retention and PII:** migrated users' emails and names are not stored in `migration_failure` or written to the CSV. Only the OG user ID, the subscription search type and value, and the reason are kept.
15. **Run history:** lists migrations and dry runs (`mode IN ('MIGRATE', 'DRY_RUN')`). Check runs were removed (Decision 10); the filter stays so any `CHECK` row left in an environment's database from before the removal is not listed.
16. **Skip reasons shown on the run page (decided 2026-11-30).** Every skip records a reason code (`migration_run_skip`), shown in a "Why records were skipped" table on `/migration-users-run/:runId`.
17. Failures shown in an accordion per reason, each paged and downloadable (decided 2026-11-30)

## 8. CLARIFICATIONS NEEDED

None outstanding. Phase 6 confirms in AAT that the contract is deployed, and measures its response time and size.
