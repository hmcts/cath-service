# Technical plan: #1351 Manage user communication data (System Admin)

Part 3 of the communication banner epic. #1349 (PR #1992, branch `feature/1349-communication-banner`, still OPEN) adds the `user_communication` table, the `@hmcts/user-communication` lib and the banner display. This ticket adds the System Admin pages that view, create, update and delete those rows.

**Hard dependency:** this work builds on #1349. None of its files (`user-communication.prisma`, the migration, `libs/user-communication/`) exist on `master` or on the current branch (`feature/1382-et-updates`). Implementation must branch from `feature/1349-communication-banner`, or wait until PR #1992 merges and branch from `master`. Do not recreate the table or lib here.

## 1. Technical Approach

### Strategy

The ticket is written for legacy CaTH, where `pip-frontend` calls `pip-account-management` over HTTP. cath-service has a different shape. #1349 already decided how the legacy terms map here, and this plan follows those decisions:

| Ticket term | cath-service equivalent |
|---|---|
| "account-management" CRUD endpoints | Exported CRUD functions in `@hmcts/user-communication` (`libs/user-communication/src/user-communication/`), called in-process by the web app. There is no separate account-management service. `user_communication` sits in cath-service's own Postgres |
| System Admin Dashboard tile | A new entry in `tiles` in `apps/web/src/pages/(system-admin)/system-admin-dashboard/en.ts` and `cy.ts` |
| "the new page" | A list page plus add/change/delete pages under `apps/web/src/pages/(system-admin)/` |
| System Admin only | `requireRole([USER_ROLES.SYSTEM_ADMIN])` on every GET and POST, as on every existing `(system-admin)` page |

### Architecture decisions

**1. No HTTP API. The CRUD "endpoints" are lib functions.**
The web app never calls `apps/api` for its own data. Every existing system-admin CRUD flow (region data, jurisdiction data, user management, third-party subscribers) calls lib functions that use Prisma in-process. `apps/api` serves external publishers behind OAuth, and test-support. #1349 recorded the same decision for the read path ("Resolved 2026-12-09: no HTTP GET endpoint is built"). An HTTP layer would add service-to-service auth, a second failure point and duplicate validation, and nothing would consume it. The AC "new endpoints ... to perform CRUD operations" is met by `findAllCommunications`, `findCommunicationById`, `createCommunication`, `updateCommunication` and `deleteCommunication` in the lib (Clarification 1).

**2. Business logic in the lib, pages in `apps/web`.**
Following CLAUDE.md, controllers, templates and `en.ts`/`cy.ts` are co-located in `apps/web/src/pages/(system-admin)/`. Validation, form normalisation, target-label resolution and Prisma access go in `libs/user-communication`. Controllers only parse the request, call the lib, and render or redirect.

**3. One form page for both add and change.**
Add and change ask for the same fields. A single page, `/user-communication-details`, handles both. With no `id` it creates. With `?id=<uuid>` it loads the row and updates it. This avoids duplicating a template and its content files across two directories. The `?id=` query style follows `region-data-modify`.

**4. A single form with conditional reveals, not one question per page.**
The data is one row: a type, a target list that depends on the type, an English message and an optional Welsh message. The form is a `govukRadios` for the type, with a conditional reveal per type holding that type's target input, then two `govukCharacterCount` textareas. Conditional reveals degrade without JavaScript: all target inputs are shown, and the server ignores inputs that don't belong to the chosen type. This is an internal admin tool used by a small number of trained users, so one page keeps the edit flow short. This follows the existing internal-tool precedent: `region-data-update` and `configure-list-type-enter-details` group fields on one page. If design wants one question per page, the lib functions don't change, only the page split (Clarification 5).

**5. Target inputs per type**

| Type (`COMMUNICATION_TYPES`) | Input | Stored in |
|---|---|---|
| `ALL_USERS` | none | none |
| `USER_ROLE` | checkboxes from `USER_ROLES` (`VERIFIED`, `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC`, `INTERNAL_ADMIN_LOCAL`) | `user_roles` |
| `USER_PROVENANCE` | checkboxes: `CFT_IDAM`, `CRIME_IDAM`, `PI_AAD`, `SSO` | `user_provenances` |
| `VENUE` | text input for comma-separated location IDs, checked against the database (assumption, Clarification 4) | `location_ids` |
| `JURISDICTION` | checkboxes of all sub-jurisdictions from `getAllSubJurisdictions()` in `@hmcts/location`, labelled in the current locale | `sub_jurisdiction_ids` |

On save, the service writes only the target array for the chosen type and sets the other three to `[]`. When a row changes from `VENUE` to `ALL_USERS`, it doesn't keep stale location IDs. The #1349 queries filter on type as well as array, so stale data wouldn't show a banner, but it would confuse the list page.

**6. List page shows readable targets, resolved in batch.**
The list page shows type, target, English message, Welsh message and last updated, with Change and Delete links. Location IDs are turned into names with one `getLocationsByIds(allIdsAcrossRows)` call. Sub-jurisdiction IDs are turned into names with one `getAllSubJurisdictions()` call. Role and provenance codes are turned into labels from the page's `en`/`cy` content. This avoids N+1 queries (`.claude/rules/backend.md`). An ID that no longer resolves, such as a deleted court, is shown as the raw ID with a "(not found)" suffix rather than dropped. Rows are ordered by `createdAt` ascending, which is the order the banners render in.

**7. Audit logging through the existing middleware.**
`auditLogMiddleware` already logs every SYSTEM_ADMIN POST. Each successful mutation sets `req.auditMetadata = { shouldLog: true, action, entityInfo }` with three new `AuditLogAction` values in `libs/system-admin-pages/src/audit-log/logger.ts`: `CREATE_USER_COMMUNICATION`, `UPDATE_USER_COMMUNICATION` and `DELETE_USER_COMMUNICATION`. `entityInfo` holds the row id and type, not the message text, so the audit log doesn't copy large free text.

**8. No schema change.**
The #1349 model already holds everything the form captures. `communicationType` stays `VarChar(20)`, validated against `COMMUNICATION_TYPES` in the lib. `.claude/rules/backend.md` prefers Prisma enums, but changing #1349's column is out of scope, and no schema in the repo uses Prisma enums (#1349 decision 7). If review insists on an enum, it should be raised on PR #1992 before that PR merges.

### Key considerations
- **Cache staleness.** #1349 caches `ALL_USERS` messages per pod for `USER_COMMUNICATION_CACHE_TTL_MS` (default 60 s). After a create, update or delete, an all-users banner can take up to one TTL to change on each pod. Targeted banners aren't cached and change at once. This plan accepts that and does not add cross-pod invalidation (YAGNI). The success page says changes to all-user messages can take up to a minute to appear (Clarification 6).
- **Messages are plain text.** They are rendered with Nunjucks autoescape on the banner (#1349) and in the list table. The list must use `govukTable` `text` cells or escaped `{{ }}`. Never use `| safe` on message content. The Change and Delete links are built in the template, not as HTML strings in the controller, which differs from `region-data-list`.
- **Length limit.** 1,000 characters for each message. This matches the existing test-support route from #1349 (`MAX_MESSAGE_LENGTH = 1_000`). It is an assumption (Clarification 3).
- **Welsh.** System admin pages get full `en`/`cy` content. Locale comes from `res.locals.locale`, and redirects keep `?lng=cy`. Welsh strings that aren't yet translated use the `[WELSH TRANSLATION REQUIRED: '...']` placeholder convention.
- **IDs are UUIDs (`@db.Uuid`).** Passing a non-UUID string to Prisma for a `@db.Uuid` column throws an error rather than returning null. So every `id` from the query string is checked against a UUID regex before any query, and an invalid id is treated as not found.

## 2. Implementation Details

### TEMPLATE SOURCE

TEMPLATE SOURCE: write fresh

pip-frontend `master` has no user-communication management view. The upstream prototypes (hmcts/pip-frontend#1748, hmcts/pip-account-management#646) are open and cover only showing the banner (`GET /comm`). They were used only as a reference for the data model (`UserComm`, `CommType`). No sibling page is a migration source. The pages follow the in-repo system-admin CRUD conventions (`region-data-*`, `delete-user-confirm/[userId]`, `location-metadata-success`).

### File structure

```
libs/user-communication/                         # EXISTS from #1349 (@hmcts/user-communication)
├── package.json                                 # add "@hmcts/location": "workspace:*", "@hmcts/account": "workspace:*" (USER_ROLES)
└── src/
    ├── index.ts                                 # add CRUD and management exports (below)
    └── user-communication/
        ├── model.ts                             # add COMMUNICATION_PROVENANCES, UserCommunicationInput, UserCommunicationRecord
        ├── management-queries.ts                # NEW: Prisma CRUD
        ├── management-queries.test.ts           # NEW
        ├── validation.ts                        # NEW: parseCommunicationForm + validateCommunication
        ├── validation.test.ts                   # NEW
        ├── management-service.ts                # NEW: list with resolved targets, get, save (create/update), remove
        └── management-service.test.ts           # NEW

libs/system-admin-pages/src/audit-log/logger.ts  # add 3 AuditLogAction values

apps/web/src/pages/(system-admin)/
├── system-admin-dashboard/en.ts, cy.ts          # add tile
├── system-admin-dashboard/index.test.ts         # assert tile present
├── user-communication-management/               # NEW: list page
│   ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts
├── user-communication-details/                  # NEW: add (no id) / change (?id=)
│   ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts
├── user-communication-delete/                   # NEW: confirm delete (?id=)
│   ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts  index.njk.test.ts
└── user-communication-success/                  # NEW: confirmation (operation from session)
    ├── index.ts  index.njk  en.ts  cy.ts  index.test.ts

apps/web/package.json                            # "@hmcts/user-communication" already added by #1349

e2e-tests/tests/system-admin/
├── user-communication-management.spec.ts        # NEW: journey tests
└── system-admin-dashboard.spec.ts               # add tile to tileData
```

The new management code goes in separate `management-*.ts` files. The #1349 `queries.ts` and `service.ts` hold the hot-path banner reads and the cache, so the two concerns stay apart and #1349's files are not churned.

### Lib API (`@hmcts/user-communication`)

`model.ts` additions:
```typescript
export const COMMUNICATION_PROVENANCES = ["CFT_IDAM", "CRIME_IDAM", "PI_AAD", "SSO"] as const;
export const MAX_MESSAGE_LENGTH = 1_000;

export interface UserCommunicationInput {
  communicationType: CommunicationType;
  message: string;
  welshMessage: string | null;
  userRoles: string[];
  userProvenances: string[];
  locationIds: number[];
  subJurisdictionIds: number[];
}

export interface UserCommunicationRecord extends UserCommunicationInput {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}
```

`management-queries.ts` (all use explicit `select`):
| Function | Prisma call | Notes |
|---|---|---|
| `findAllCommunications()` | `findMany({ orderBy: { createdAt: "asc" } })` | small table, no pagination (Clarification 7) |
| `findCommunicationById(id)` | `findUnique({ where: { id } })` | returns `null` if missing |
| `createCommunication(input)` | `create({ data, select: { id } })` | |
| `updateCommunication(id, input)` | `update({ where: { id }, data })` | P2025 → returns `null` |
| `deleteCommunication(id)` | `delete({ where: { id } })` | P2025 → returns `null` |

`validation.ts`:
- `parseCommunicationForm(body)` → `UserCommunicationInput` (raw). It trims messages, turns an empty Welsh message into `null`, turns checkbox values that arrive as `string | string[] | undefined` into arrays, and splits `locationIds` on commas and whitespace.
- `validateCommunication(input)` → `Promise<FormError[]>`, where `FormError = { field: string; code: string }`. The controller maps `code` to localised text (`t.errors[code]`) and `field` to `href: "#<field>"`. The lib stays locale-free.

`management-service.ts`:
- `listCommunications()` → rows plus `targets: { kind: "role" | "provenance" | "location" | "subJurisdiction"; value: string; name?: string; welshName?: string; isFound: boolean }[]`. It makes at most one location query and one sub-jurisdiction query for the whole list.
- `getCommunication(id)` → `UserCommunicationRecord | null`. It returns `null` for a non-UUID id.
- `saveCommunication(body, id?)` → `{ errors: FormError[] } | { id: string }`. It parses, validates, keeps only the chosen type's target array, then creates or updates. An update of a missing row returns a `notFound` error code.
- `removeCommunication(id)` → `boolean`.

Exports added to `src/index.ts`: `COMMUNICATION_PROVENANCES`, `MAX_MESSAGE_LENGTH`, the types above, and `listCommunications`, `getCommunication`, `saveCommunication`, `removeCommunication`. The raw query functions stay internal (CLAUDE.md: don't export just to test). The "CRUD endpoints" for the AC are these service functions.

### Pages

All pages: `requireRole([USER_ROLES.SYSTEM_ADMIN])` on GET and POST, a back link, `en`/`cy` co-located, locale from `res.locals.locale`, and `?lng=cy` kept on redirects.

| Route | GET | POST |
|---|---|---|
| `/user-communication-management` | `listCommunications()`. H1 "User communication management". Inset/intro text. "Add communication" button (link styled as button) to `/user-communication-details`. `govukTable` with columns Type, Sent to, Message (English), Message (Welsh), Last updated, Actions (Change / Delete links with visually hidden context, e.g. "Change<span class="govuk-visually-hidden"> communication 2</span>"). Empty state: "There are no user communications." | none |
| `/user-communication-details` | No `id`: empty form, H1 "Add a user communication". `?id=`: `getCommunication(id)`. Missing → `404`. Prefilled form, H1 "Change user communication" | `saveCommunication(req.body, id)`. Errors → re-render with error summary, inline errors and the user's input kept. Success → set `session.userCommunication = { operation: "created" \| "updated" }`, set `req.auditMetadata`, redirect to `/user-communication-success` |
| `/user-communication-delete` | `?id=` required. Missing or invalid → `404`. `govukSummaryList` of the communication. H1 "Are you sure you want to delete this communication?" Yes/No radios | No selection → re-render with error. "no" → redirect to `/user-communication-management`. "yes" → `removeCommunication(id)`. If already gone → `404`. Otherwise set session operation `"deleted"`, set audit metadata, redirect to success |
| `/user-communication-success` | Read and then delete `session.userCommunication.operation`. Missing → redirect to the list. `govukPanel` with "Communication added / updated / deleted", a cache note, and links "Manage user communications" and "Return to dashboard" | none |

Form fields on `/user-communication-details` (ids used for error `href`s):
- `communicationType`: radios. Labels: "All users", "Users with a specific role", "Users from a specific sign-in provider", "Users viewing a specific court or tribunal", "Users viewing courts in a specific jurisdiction". Conditional reveal per type holds:
  - `userRoles`: checkboxes
  - `userProvenances`: checkboxes
  - `locationIds`: text input, hint "Enter one or more location IDs, separated by commas"
  - `subJurisdictionIds`: checkboxes, sorted by name in the current locale
- `message`: `govukCharacterCount`, `maxlength: 1000`, label "Message in English"
- `welshMessage`: `govukCharacterCount`, `maxlength: 1000`, label "Message in Welsh (optional)", hint "If you leave this blank, Welsh users will see the English message"
- Button: "Save communication" on add, "Save changes" on change. A Cancel link goes back to the list.

Session namespacing: `interface UserCommunicationSession { userCommunication?: { operation: "created" | "updated" | "deleted" } }`, declared in the lib `model.ts` and exported. The audit middleware's `*Errors` session-key heuristic is not triggered, because errors are rendered, not stored in the session.

### Dashboard tile

Append the tile to `tiles` in `system-admin-dashboard/en.ts` and `cy.ts`:
```typescript
{
  title: "User Communication Management",
  description: "View, create, update and remove communication banners for groups of users",
  href: "/user-communication-management"
}
```
The title follows the ticket. The description is an assumption (Clarification 2). The Welsh title and description use translation placeholders.

### API endpoints

None in `apps/api` (see decision 1). The #1349 test-support `POST /test-support/user-communications` stays as it is. E2E seeds through the UI, so no new test-support route is needed.

### Database schema changes

None. This plan uses `UserCommunication` (`user_communication`) from #1349 as it stands: `id uuid`, `communication_type varchar(20)`, `message text`, `welsh_message text?`, `user_roles text[]`, `user_provenances text[]`, `location_ids int[]`, `sub_jurisdiction_ids int[]`, `created_at` and `updated_at`, with an index on `communication_type`. No migration. If Clarification 8 adds an active date range, add `display_from`/`display_to` columns in a migration on this ticket.

## 3. Error Handling & Edge Cases

### Validation (`validateCommunication`) — error codes and English text
| Field | Rule | Code | Message |
|---|---|---|---|
| `communicationType` | required, in `COMMUNICATION_TYPES` | `typeRequired` | Select who should see this communication |
| `userRoles` | type `USER_ROLE`: at least one, each in `USER_ROLES` | `rolesRequired` | Select at least one user role |
| `userProvenances` | type `USER_PROVENANCE`: at least one, each in `COMMUNICATION_PROVENANCES` | `provenancesRequired` | Select at least one sign-in provider |
| `locationIds` | type `VENUE`: at least one | `locationsRequired` | Enter at least one location ID |
| `locationIds` | each a positive integer | `locationsInvalid` | Location IDs must be numbers, separated by commas |
| `locationIds` | each exists (one `getLocationsByIds` call) | `locationsNotFound` | No court or tribunal found for location ID {ids} |
| `subJurisdictionIds` | type `JURISDICTION`: at least one, each exists | `subJurisdictionsRequired` | Select at least one jurisdiction |
| `message` | required after trim | `messageRequired` | Enter a message in English |
| `message` | at most 1,000 characters | `messageTooLong` | Message in English must be 1,000 characters or fewer |
| `welshMessage` | optional, at most 1,000 characters | `welshMessageTooLong` | Message in Welsh must be 1,000 characters or fewer |

Tampered values are rejected the same way as missing ones: an unknown type, a role or provenance not on the list, or a sub-jurisdiction ID that doesn't exist. Checks for a type's target only run when that type is selected. Inputs for other types are ignored and cleared.

### Other error paths
- **Not a system admin.** `requireRole` redirects: CTSC and local admins go to `/admin-dashboard`, everyone else to sign-in. This applies to every GET and POST, including a direct POST.
- **Invalid or unknown `id`** on change or delete: `404` (`errors/404`). The UUID check runs first to avoid a Prisma error on the `uuid` column.
- **Row deleted between GET and POST** (concurrent admins): update or delete returns `null` (P2025) → `404`. A double-submitted delete behaves the same way.
- **Double submit on add**: Post/Redirect/Get limits repeats. No idempotency key (YAGNI). A duplicate can be deleted from the list.
- **Success page reached directly or refreshed**: no session operation → redirect to the list.
- **Database failure**: unhandled errors from the lib reach the global error handler (`errors/500`). The page doesn't catch errors itself, apart from the specific P2025 mapping above. The banner read path from #1349 already contains its own failures.
- **Location later deleted**: the row keeps the ID, the list shows "<id> (not found)", and editing the row fails `locationsNotFound` until the ID is removed. The admin has to clean it up on purpose.
- **XSS**: messages are output escaped everywhere. A template test asserts that a `<script>` message renders as text.
- **Long messages in the table**: rendered in full. The table wraps text, so there is no truncation.

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | Verified by |
|---|---|---|
| 'User Communication Management' tile on System Admin Dashboard | New `tiles` entry in dashboard `en.ts`/`cy.ts` → `/user-communication-management` | dashboard `index.test.ts`, `system-admin-dashboard.spec.ts` tile list, journey E2E clicks the tile |
| Only System Admin can access the routes | `requireRole([USER_ROLES.SYSTEM_ADMIN])` on GET and POST of all four new pages | controller tests assert `GET[0]`/`POST[0]` is the role guard for SYSTEM_ADMIN only. E2E scenario 2 (CTSC admin redirected) |
| View all current user communication data | List page uses `listCommunications()` with resolved targets | service and controller tests, list `index.njk.test.ts`, E2E scenario 1 |
| Add new user communication data | `/user-communication-details` POST → `saveCommunication` → `createCommunication` | validation, service and controller tests, E2E scenario 1 |
| Update existing user communication data | `/user-communication-details?id=` POST → `updateCommunication` | service and controller tests, E2E scenario 1 (change message, check the banner updates) |
| Delete user communication data | `/user-communication-delete?id=` confirm → `deleteCommunication` | service and controller tests, E2E scenario 1 |
| New "endpoints" in account-management for CRUD | `@hmcts/user-communication` CRUD functions (in-process; no HTTP, per #1349 decision). Clarification 1 | `management-queries.test.ts`, `management-service.test.ts` |

## 5. Test Scenarios

E2E (`e2e-tests/tests/system-admin/user-communication-management.spec.ts`), one test per journey. The test creates its own court through `createTestLocation`. Messages are prefixed with the E2E test prefix, so #1349's `test-data-cleanup` removes leftover rows. The test uses type `VENUE` on its own court, so it is parallel-safe and needs no isolated project, unlike `ALL_USERS` or `USER_ROLE`, which affect other tests.

1. **System admin manages a communication end to end @nightly**
   SSO system admin login → dashboard shows the tile → click it → list page (axe) → "Add communication" → submit empty: error summary shows the type and English message errors → choose "specific court" with no ID: `locationsRequired` → enter an unknown ID: `locationsNotFound` (axe on the error state) → enter the test court ID and an English and Welsh message → success panel → list shows the row with the court name → check Welsh with `?lng=cy` on the list → open `summary-of-publications?locationId=<id>` and the banner shows the message → Change → edit the message → success → banner shows the updated text → Delete → submit with no selection: error → "No" returns to the list with the row still there → Delete → "Yes" → success → the list no longer shows the row, and summary-of-publications shows no banner. Keyboard: tab to and activate the Change link.
2. **Non-system-admin cannot reach user communication management**
   SSO CTSC admin login → admin dashboard has no tile → go to `/user-communication-management` → redirected to `/admin-dashboard`.

Unit and template tests (Vitest, AAA, co-located):
- `validation.test.ts`: each error code above, one `it` each. Ignoring and clearing other types' inputs. Normalising `string` and `string[]` checkbox values. Comma and whitespace location parsing. An empty Welsh message becomes `null`.
- `management-queries.test.ts`: each query's Prisma call and `select`. P2025 → `null` on update and delete. Other errors are rethrown.
- `management-service.test.ts`: batched resolution (one location call for multiple rows). Unresolved IDs are marked `isFound: false`. A non-UUID id → `null` with no Prisma call. Save create vs update. Validation errors short-circuit the save.
- Controller `index.test.ts` for each page: role guard. Render data. Redirects with and without `lng=cy`. 404s. Session operation set and cleared. `auditMetadata` set only on a successful mutation.
- `index.njk.test.ts` (list, details, delete): table rows and the empty state. Change and Delete links with visually hidden text. Message escaping. Conditional reveal markup and checked state on change. Error summary, inline errors and kept values. Welsh rendering. `en`/`cy` key parity.
- `system-admin-dashboard/index.test.ts`: the new tile and its href.

## 6. CLARIFICATIONS NEEDED

1. ~~**"Endpoints in account-management".**~~ **Resolved 2026-12-10:** no HTTP endpoint. CRUD is provided as in-process lib functions in `@hmcts/user-communication`, extending #1349's resolved decision (docs/tickets/1349/plan.md:366) from the read path to create/update/delete. cath-service has no separate account-management service and nothing external consumes this data. If an external consumer needs it later, add OAuth-protected routes in `apps/api` as thin wrappers over the same service functions.
2. **Tile description and page content.** The ticket gives only the tile title. Assumed description: "View, create, update and remove communication banners for groups of users". All page headings, labels, hints and error messages in this plan are assumptions and need content design sign-off. Welsh needs translation.
3. **Message length.** Assumed at most 1,000 characters for each language, matching the #1349 test-support limit. Is there an agreed limit?
4. **Venue selection UX.** Assumed a comma-separated location ID text input, checked against the database, because a communication can target several venues and there are too many courts for checkboxes. Alternatives: the existing location autocomplete, adding one venue at a time, or one venue per communication. Which does the Confluence solution specify?
5. **Single form vs one question per page.** Assumed one form with conditional reveals and no check-answers page, following existing internal system-admin tools. Confirm, or ask for a type → targets → message → check answers flow.
6. **Cache delay for all-user banners.** Changes to `ALL_USERS` messages take up to `USER_COMMUNICATION_CACHE_TTL_MS` (60 s) per pod to show, because of #1349's cache. Is that acceptable for incident comms, or is cross-pod invalidation (for example via Redis) needed?
7. **Volume and pagination.** Assumed a small number of active communications (tens), so the list has no pagination, search or filtering.
8. **Scheduling and expiry.** Neither the prototype nor #1349 has a display-from or display-to date, so a banner stays until someone deletes it. Is scheduling or expiry in scope here or a later ticket?
9. **Role and provenance labels.** The labels shown for `VERIFIED`, `INTERNAL_ADMIN_CTSC`, `INTERNAL_ADMIN_LOCAL`, `SYSTEM_ADMIN`, `CFT_IDAM`, `CRIME_IDAM`, `PI_AAD` and `SSO` are assumptions ("Verified media user", "CTSC admin", "Local admin", "System admin", "CFT IdAM", "Crime IdAM", "Media account (B2C)", "Single sign-on (SSO)"). Confirm.
10. **Dependency on #1349.** This work needs PR #1992 merged, or this ticket branched from `feature/1349-communication-banner`. Confirm which. The current branch, `feature/1382-et-updates`, is unrelated.
