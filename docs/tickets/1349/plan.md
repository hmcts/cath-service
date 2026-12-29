# Technical plan: #1349 Communication banner: user communication table, data access and frontend display

Part 1 of the communication banner epic. This part covers the table, reading the data and showing banners. Creating and managing communications (the admin UI) is a later ticket.

Reference prototypes (both still open, used for reference only):
- Backend: hmcts/pip-account-management PR #646 (`UserComm` entity, `CommType` enum, `GET /comm`)
- Frontend: hmcts/pip-frontend PR #1748 (`UserComms` middleware with a 60 s cache, `UserCommService` grouping by type, a `communicationBanner` macro, per-page `pageBanner` blocks)

## 1. Technical Approach

### Strategy

The ticket is written for legacy CaTH, where `pip-frontend` calls `pip-account-management` over HTTP. cath-service has a different shape:

| Legacy term | cath-service equivalent |
|---|---|
| account-management table | New Prisma model in `libs/postgres-prisma/prisma/schema/user-communication.prisma`, table `user_communication` |
| account-management `GET /comm` endpoint | Exported query/service functions in a new `@hmcts/user-communication` lib, called in-process by the web app (see decision below) |
| `UserComms` app middleware | `communicationBannerMiddleware()` in the new lib, registered in `apps/web/src/app.ts` |
| `template.njk` `pageBanner` block | A `components/communication-banner.njk` partial included once by `libs/web-core/src/views/layouts/base-template.njk` |
| account-home / admin-dashboard / system-admin-dashboard | `apps/web/src/pages/(verified)/account-home`, `(admin)/admin-dashboard`, `(system-admin)/system-admin-dashboard` |
| summary-of-publications | `apps/web/src/pages/(public)/summary-of-publications` (one route, `?locationId=`) |
| user roles | `USER_ROLES` in `libs/account/src/roles.ts` (re-exported by `@hmcts/auth`): `VERIFIED`, `SYSTEM_ADMIN`, `INTERNAL_ADMIN_CTSC`, `INTERNAL_ADMIN_LOCAL`. The signed-in role is `req.user.role` (`libs/auth/src/user-profile.ts`) |
| user provenances | `CFT_IDAM`, `CRIME_IDAM`, `PI_AAD` (B2C media users), `SSO` (admins; set in `libs/auth/src/config/passport-config.ts`). The value is `req.user.provenance`. The valid list is `VALID_PROVENANCES` in `libs/system-admin-pages/src/user-management/validation.ts` |
| venue | `Location` (`locationId Int`, which is the OG location id) in `location.prisma`. `getLocationById()` in `@hmcts/location` already returns `subJurisdictions: number[]` |
| sub-jurisdiction | `SubJurisdiction` (`subJurisdictionId Int`, explicitly assigned in `libs/location/src/location-data.ts`, not autoincrement) |

### Architecture decisions

**1. No HTTP endpoint. The web app calls a lib function directly.**
The web app never calls `apps/api` over HTTP. Page controllers and middleware import lib functions that use Prisma in-process. Examples: `summary-of-publications/index.ts` uses `prisma.artefact.findMany` and `getLocationById` from `@hmcts/location`, and `app.ts` registers `restorePendingSubscriptionsMiddleware` and `auditLogMiddleware` from libs. `apps/api` serves external publishers and test-support, and its routes sit behind OAuth (`libs/api/src/middleware/oauth-middleware.ts`). An HTTP hop on every page render would add latency, a second point of failure and service-to-service auth, and nothing would gain from it. The "new GET endpoint" AC is therefore met by the lib's exported read functions (`findAllUsersCommunications`, `findCommunicationsForUser`, `findCommunicationsForLocation`). There is no separate account-management service to call: `user_communication` sits in cath-service's own Postgres alongside `user`. The only call to OG account-management (`libs/pip-api-client/src/account-management.ts`) is the one-off user migration, which this ticket does not touch. **Resolved 2026-12-09: no HTTP GET endpoint is built.** If part 2 or an external consumer needs one later, it would be `GET /user-communications` in `apps/api`, behind the existing OAuth, as a thin wrapper over the same lib function.

**2. Filter at the database, not in templates.**
The prototype fetches every communication on every page, groups them in a service, and filters them in Nunjucks (`user.roles in comm.roles`, a custom `isArrayElementsOverlapped` filter). Here each use case is one indexed Prisma query that returns only matching rows, as `.claude/rules/backend.md` requires ("NEVER fetch all records and filter in JavaScript"):
- all users: `communicationType = ALL_USERS`
- dashboards: `(USER_ROLE AND user_roles @> {role}) OR (USER_PROVENANCE AND user_provenances @> {provenance})`
- summary-of-publications: `(VENUE AND location_ids @> {locationId}) OR (JURISDICTION AND sub_jurisdiction_ids && {location's sub-jurisdictions})`

Templates get a flat, already-localised `communicationMessages: string[]`. They contain no matching logic.

**3. One shared partial in the base layout, fed by `res.locals`.**
`renderInterceptorMiddleware` (`libs/web-core/src/middleware/i18n/locale-middleware.ts`) merges `res.locals` into every `res.render`, including the 404 and 500 handlers. So:
- `communicationBannerMiddleware()` sets `res.locals.communicationMessages` to the ALL_USERS messages in the current locale. That covers "every page".
- The three dashboards and summary-of-publications append their targeted messages and pass `communicationMessages` in their render options, which override the local.
- `base-template.njk` includes the partial once.

Placement: 44 page templates override `{% block content %}`, and none override `main` or `beforeContent`. If the partial went inside `content`, those pages would lose it. If it went in `beforeContent`, as the prototype does, it would sit outside `<main>`, before the skip-link target, against GOV.UK guidance to place the banner at the top of the main content. Instead, `base-template.njk` overrides `{% block main %}`, reproduces govuk-frontend's `<main>` element (including `mainClasses`, `mainLang` and `mainAttributes`), includes the partial first, and then declares the existing `{% block content %}` inside it. Child templates that override `content` keep working, because nested blocks remain overridable. The cost is copying about three lines of govuk-frontend markup, which `base-template.njk.test.ts` guards (`main#main-content` still present).

**4. One banner per page, using the GOV.UK notification banner.**
All matching messages render as `<p class="govuk-body">` paragraphs inside a single `govukNotificationBanner`, as in the prototype. GOV.UK advises one notification banner per page. The neutral (blue, `role="region"`) variant is used. The title is "Important" / "Pwysig", from the web-core locales (`communicationBanner.title`). `titleId: "communication-banner-title"` is set explicitly, because account-home's verified banner already uses the macro's default `govuk-notification-banner-title` id, and two banners on one page would otherwise duplicate the id. Order: all-users messages first, then targeted ones, each group sorted by `createdAt` ascending.

**5. Cache only the all-users query.**
The all-users query runs on every request, so it is cached in memory per pod. The TTL comes from `USER_COMMUNICATION_CACHE_TTL_MS` (default `60000`, as in the prototype; `0` disables the cache). Concurrent misses share one in-flight promise. A load is abandoned after 1 s, and a failure is served as `[]` for up to 10 s (never longer than the TTL) before retrying, so a DB outage does not slow every page. Redis is not used: the data is tiny, the cache saves a DB round trip, and staleness of up to one TTL per pod is fine for incident comms (Clarification 9). Dashboard and summary-of-publications queries are not cached. Each is one indexed query on a small table, on pages that already make several queries.

**6. Store target lists as Postgres arrays, as the prototype does.**
`user_roles text[]`, `user_provenances text[]`, `location_ids integer[]` and `sub_jurisdiction_ids integer[]` live on one row, with no join tables. This mirrors the prototype and keeps the type-to-column mapping obvious. Prisma's `has` and `hasSome` map to `@>` and `&&`. The trade-off is no referential integrity: a deleted location's id stays in the array and simply never matches. Sub-jurisdictions are stored by id rather than by name, because their ids are fixed in `location-data.ts` and identical on every environment, and `getLocationById()` already returns ids. The prototype stored names (Clarification 8).

**7. Communication type is a `VarChar`, not a Prisma enum.**
No schema in the repo uses Prisma enums. `COMMUNICATION_TYPES` is a TS `as const` in the lib's `model.ts`. Writes come later, in the admin UI ticket, which is where value validation belongs.

### Key considerations
- Content is admin-authored data, not locale-file content. Welsh comes from a `welsh_message` column. If it is empty, the English message is shown (Clarification 2).
- Messages are plain text and are output via Nunjucks autoescape (`configure-govuk.ts` sets `autoescape: true`). Never use `| safe` (Clarification 3).
- The prototype has no active date range or expiry, so none is built here (Clarification 4). The queries sit in one file, so adding `display_from`/`display_to` later is a small change.
- Admin users get no language toggle (`translationMiddleware`). Both admin dashboards currently pick content from `req.query.lng`. Banner messages use `res.locals.locale` everywhere, for consistency.

### Prototype defects not to carry over
- In `summary-of-publications.njk`, the jurisdiction loop is nested inside `{% if userComms.venueType | length %}`, so jurisdiction banners only appear when a venue banner also exists.
- `user.roles in comm.roles` relies on `roles` being a string. Here we match on `req.user.role` at the database.
- The `/comm` endpoint is `@IsAdmin`, but the public pages need the data.
- The column name `sub-jurisdictions` contains a hyphen. Here it is `sub_jurisdiction_ids`.
- There is no English fallback when `welshMessage` is null, so a blank paragraph renders.

## 2. Implementation Details

### TEMPLATE SOURCE

> TEMPLATE SOURCE: write fresh (the banner is a shared partial/macro injected into existing pages, not a page of its own. Its only upstream equivalent is an unmerged prototype, hmcts/pip-frontend PR #1748, which is still OPEN. Use it as a reference only: `gh pr diff 1748 --repo hmcts/pip-frontend`. The backend prototype is hmcts/pip-account-management PR #646, also open: `gh pr diff 646 --repo hmcts/pip-account-management`. Read both diffs. They show the data model (UserComm, CommType) and the display rules.)

Decision: **write fresh.** No template is ported from pip-frontend. PR #1748 and PR #646 were read as references for the data model (`UserComm`, `CommType`) and the display rules only.

### File structure

```
libs/postgres-prisma/prisma/schema/
└── user-communication.prisma                 # NEW: UserCommunication model

apps/postgres/prisma/migrations/
└── <timestamp>_add_user_communication/
    └── migration.sql                         # NEW: generated by yarn db:migrate:dev

libs/user-communication/                      # NEW lib @hmcts/user-communication (no config.ts: no pages, assets or routes)
├── package.json                              # exports "." only (precedent: libs/inactive-accounts)
├── tsconfig.json
└── src/
    ├── index.ts                              # business logic exports
    ├── communication-banner-middleware.ts    # sets res.locals.communicationMessages (ALL_USERS)
    ├── communication-banner-middleware.test.ts
    └── user-communication/
        ├── model.ts                          # COMMUNICATION_TYPES const + CommunicationType, message row type
        ├── queries.ts                        # Prisma reads, DB-side filtering
        ├── queries.test.ts
        ├── service.ts                        # localisation, Welsh fallback, error containment, all-users cache
        ├── service.test.ts
        ├── message-cache.ts                  # createTtlCache(): TTL + in-flight promise sharing
        └── message-cache.test.ts

libs/web-core/src/
├── views/components/communication-banner.njk          # NEW partial
├── views/components/communication-banner.njk.test.ts  # NEW template test
├── views/layouts/base-template.njk                    # override block main, include partial
├── views/layouts/base-template.njk.test.ts            # extend
└── locales/en.ts, cy.ts                                # communicationBanner.title

apps/web/
├── package.json                              # add "@hmcts/user-communication": "workspace:*"
└── src/
    ├── app.ts                                # register middleware (composition only)
    └── pages/
        ├── (verified)/account-home/index.ts          # append user-targeted messages
        ├── (admin)/admin-dashboard/index.ts          # append user-targeted messages
        ├── (system-admin)/system-admin-dashboard/index.ts
        └── (public)/summary-of-publications/index.ts # append location-targeted messages

libs/test-support/src/
├── routes/test-support/user-communications.ts  # NEW: POST (create), for E2E seeding
├── test-data-cleanup.ts                        # delete rows whose message starts with the prefix
└── routes/test-support/cleanup-stale.ts        # include user_communication in stale E2E_ cleanup

e2e-tests/
├── tests/summary-of-publications-communication-banner.spec.ts  # parallel-safe (test-owned courts)
├── tests/isolated/communication-banner.spec.ts                 # ALL_USERS + role/provenance (global effect)
├── utils/test-support-api.ts                                   # createTestUserCommunication()
├── playwright.config.ts                                        # isolated project (no dependencies, workers: 1)
├── run-with-credentials.js                                     # --sequential-projects=chromium,isolated
├── package.json                                                # test:e2e / test:e2e:all run chromium then isolated
└── tests/verified-user/account-home.spec.ts                    # scope "no banner" assertion to the verified banner

tsconfig.json                                 # paths: "@hmcts/user-communication": ["libs/user-communication/src"]
```

### Prisma schema

```prisma
// libs/postgres-prisma/prisma/schema/user-communication.prisma
model UserCommunication {
  id                 String   @id @default(uuid()) @db.Uuid
  communicationType  String   @map("communication_type") @db.VarChar(20)
  message            String   @db.Text
  welshMessage       String?  @map("welsh_message") @db.Text
  userRoles          String[] @default([]) @map("user_roles")
  userProvenances    String[] @default([]) @map("user_provenances")
  locationIds        Int[]    @default([]) @map("location_ids")
  subJurisdictionIds Int[]    @default([]) @map("sub_jurisdiction_ids")
  createdAt          DateTime @default(now()) @map("created_at")
  updatedAt          DateTime @updatedAt @map("updated_at")

  @@index([communicationType])
  @@map("user_communication")
}
```

Only the array that matches `communicationType` is read. For example, a `VENUE` row's `userRoles` is ignored because every query filters on type and column together.

Run `yarn db:migrate:dev --name add_user_communication`, then `yarn db:generate`. No change to `generate-seed-sql.ts` or `seed.ts` (see "How data gets into the table").

### `model.ts`

```ts
export const COMMUNICATION_TYPES = {
  ALL_USERS: "ALL_USERS",
  USER_ROLE: "USER_ROLE",
  USER_PROVENANCE: "USER_PROVENANCE",
  VENUE: "VENUE",
  JURISDICTION: "JURISDICTION"
} as const;

export type CommunicationType = (typeof COMMUNICATION_TYPES)[keyof typeof COMMUNICATION_TYPES];
export interface CommunicationMessage { message: string; welshMessage: string | null }
```

### `queries.ts` (all use `select: { message: true, welshMessage: true }`, `orderBy: { createdAt: "asc" }`)

```ts
export async function findAllUsersCommunications(): Promise<CommunicationMessage[]>
// where: { communicationType: ALL_USERS }

export async function findCommunicationsForUser(user: { role?: string; provenance?: string }): Promise<CommunicationMessage[]>
// OR branches built only for defined values; returns [] without querying when neither is set.
// Prisma treats `has: undefined` as "no filter", so an unguarded branch would match every USER_ROLE row.

export async function findCommunicationsForLocation(location: { locationId: number; subJurisdictions: number[] }): Promise<CommunicationMessage[]>
// VENUE branch: locationIds: { has: locationId }; JURISDICTION branch only when subJurisdictions.length > 0
```

### `service.ts`

```ts
export async function getAllUsersMessages(locale: string): Promise<string[]>       // cached
export async function getUserMessages(user: { role?: string; provenance?: string } | undefined, locale: string): Promise<string[]>
export async function getLocationMessages(location: { locationId: number; subJurisdictions: number[] }, locale: string): Promise<string[]>
```
- `localise(row, locale)`: if `cy` and `welshMessage` is non-blank, use it; otherwise use `message`. Trim the result and drop empty strings.
- Each function catches errors, logs `console.error("Failed to load communication banners", error.message)` (no user data), and returns `[]`. Callers never need a try/catch, and a page always renders.

### `message-cache.ts`

`createTtlCache<T>(load: () => Promise<T>, ttlMs: number, fallback: T)` returns `get(): Promise<T>`. It stores `{ expires, promise }` and reuses the promise until `expires`. A load that takes longer than 1 s is rejected. When a load rejects, the cache serves `fallback` (`[]`) for `min(ttlMs, 10 s)` before retrying, so a database outage does not make every request wait on a failing query (a TTL of `0` still disables caching). The TTL is read once from `USER_COMMUNICATION_CACHE_TTL_MS` and validated as a non-negative integer, falling back to the default, using the same pattern as `libs/inactive-accounts/src/inactive-accounts/settings.ts`. The service caches the raw rows, not localised strings, so one cache entry serves both locales.

### `communication-banner-middleware.ts`

```ts
export function communicationBannerMiddleware() {
  return async (_req: Request, res: Response, next: NextFunction) => {
    res.locals.communicationMessages = await getAllUsersMessages(res.locals.locale || "en");
    next();
  };
}
```
It runs on every request that reaches it. Static assets, health checks and the JSON/file-download API routers are mounted earlier, and the cache makes the call effectively free. It runs on POST requests too, but `base-template.njk` leaves the banner out when the page sets `errors`, `error` or `errorList`, so the GOV.UK error summary stays first in `<main>` on a form re-rendered with errors.

### Registration in `apps/web/src/app.ts`

Use a dynamic import after `authNavigationMiddleware()` and `sessionTimeoutMiddleware`, next to the `@hmcts/subscriptions` import. It must be dynamic for the same Key Vault/`DATABASE_URL` reason already commented there. It must come after `configureGovuk`, because `res.locals.locale` is set there, and before the page routers and `notFoundHandler`/`errorHandler`. It is registered after the location and public-pages API routers, which only return JSON or files.

### Controllers (thin)

```ts
// account-home, admin-dashboard, system-admin-dashboard
const communicationMessages = [...(res.locals.communicationMessages ?? []), ...(await getUserMessages(req.user, res.locals.locale || "en"))];
res.render("...", { ..., communicationMessages });

// summary-of-publications, after the existing getLocationById() and 400 guard
// getLocationMessages runs in parallel with getLocationMetadataByLocationId
const communicationMessages = [...(res.locals.communicationMessages ?? []), ...locationMessages];
```

### Partial `libs/web-core/src/views/components/communication-banner.njk`

```njk
{% from "govuk/components/notification-banner/macro.njk" import govukNotificationBanner %}
{% if communicationMessages and communicationMessages.length %}
  {% set communicationBannerHtml %}
    {% for communicationMessage in communicationMessages %}
      <p class="govuk-body">{{ communicationMessage }}</p>
    {% endfor %}
  {% endset %}
  {{ govukNotificationBanner({
    titleText: communicationBanner.title,
    titleId: "communication-banner-title",
    html: communicationBannerHtml
  }) }}
{% endif %}
```
`{{ communicationMessage }}` is autoescaped. Only the paragraph wrapper we build ourselves goes in as HTML.

### Locales

- `libs/web-core/src/locales/en.ts`: `communicationBanner: { title: "Important" }`
- `cy.ts`: `communicationBanner: { title: "Pwysig" }`

`translationMiddleware` merges both into `res.locals`, so every template gets them.

### API endpoints

None in the production apps (Decision 1). Test support only:
- `POST /test-support/user-communications` takes `{ communicationType, message, welshMessage?, userRoles?, userProvenances?, locationIds?, subJurisdictionIds? }`. It returns 400 unless `communicationType` is in `COMMUNICATION_TYPES` and `message` is a non-empty string. It returns 201 with `{ id }`. It is mounted only where test-support already is (`NODE_ENV !== "production"` or `ENABLE_TEST_SUPPORT=true`).
- There is no separate DELETE. Rows are removed by the existing `DELETE /test-support/cleanup` (`cleanupByPrefix`) and by stale cleanup, matched on `message startsWith prefix`.

### How data gets into the table (no admin UI yet)

- **E2E:** use the test-support POST above. Every message starts with the run's `E2E_<ts>_` prefix, so global teardown deletes the rows.
- **Local development:** use `yarn db:studio`, or run SQL with `prisma db execute`:
  ```sql
  INSERT INTO user_communication (id, communication_type, message, welsh_message, user_roles, updated_at)
  VALUES (gen_random_uuid(), 'USER_ROLE', 'Planned maintenance tonight', 'Gwaith cynnal a chadw heno', '{SYSTEM_ADMIN}', now());
  ```
- **Not via the deploy seed.** Communications are operational data, not reference data. Putting them in `generate-seed-sql.ts` would re-insert them on every postgres pod start and bring back banners an admin has deleted.
- STG before part 2 ships: Clarification 10.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| DB unavailable or query throws (middleware) | `getAllUsersMessages` logs and returns `[]`. The empty result is cached for up to 10 s, after which the next request retries. The page renders without a banner |
| DB throws in a dashboard or summary query | `getUserMessages`/`getLocationMessages` return `[]`. The controller still renders. The all-users messages already in `res.locals` are kept |
| Middleware never ran (error thrown earlier in the chain) | `communicationMessages` is undefined, the partial's `if` guard skips it, and the controllers use `?? []` |
| Unauthenticated, or `req.user.role`/`provenance` undefined | No OR branch is built for the missing value. If neither is set, return `[]` without a query (guards against the Prisma `has: undefined` match-all) |
| Location has no sub-jurisdictions | The JURISDICTION branch is omitted |
| Invalid or unknown `locationId` | The existing redirect to `/400` happens before any banner lookup. The 400 page still shows all-users banners |
| `welshMessage` null or blank while locale is `cy` | Fall back to the English `message` |
| Message blank after trimming | Dropped, so the banner never renders empty |
| Message contains HTML or script | Rendered as escaped text by autoescape. Template test asserts no `<script>` element is present |
| Role or provenance value not used by AI CaTH (e.g. OG's `INTERNAL_SUPER_ADMIN_CTSC`) | Never matches. Value validation belongs to the part-2 admin UI (Clarification 7) |
| Location deleted while its id is still in `location_ids` | Harmless, never matches |
| Many matching messages | All render in one banner, all-users first and then targeted, each by `createdAt` |
| Two banners on one page (account-home verified banner, admin-dashboard pending-applications banner) | Unique `titleId` prevents duplicate ids. Whether to merge them is Clarification 5 |
| Concurrent cache misses | Share one in-flight promise, so one query per pod per TTL |
| Cache staleness | A new or deleted all-users message takes up to one TTL per pod to appear or disappear |

## 4. Acceptance Criteria Mapping

| # | AC | How it is satisfied | Verified by |
|---|---|---|---|
| A1 | New table stores communication data | `UserCommunication` model → `user_communication` table plus migration | Migration applies in CI. `queries.test.ts` |
| A2 | Types: all users, roles, provenances, venues, sub-jurisdictions | `communication_type` with `COMMUNICATION_TYPES`, plus `user_roles`, `user_provenances`, `location_ids`, `sub_jurisdiction_ids` | `queries.test.ts` asserts the `where` clause per type. The test-support POST rejects unknown types |
| A3 | New endpoint gets all communication data | Lib read functions called in-process by the web app (Decision 1; no HTTP endpoint, resolved) | `queries.test.ts`, `service.test.ts` |
| B1/C1 | All-users banner on every page | Middleware sets `res.locals`, and base-template includes the partial inside `<main>` | Middleware test, base-template test, E2E isolated journey (several pages, including 404) |
| B2/C2 | Role-targeted banner on dashboard after sign-in only | `getUserMessages` in the three dashboard controllers, which are already behind `requireAuth`/`requireRole` | Controller tests (one per dashboard), E2E isolated journey (shown on account-home, absent on `/search`) |
| B3/C3 | Provenance-targeted banner on dashboard after sign-in only | Same function, provenance branch | Controller tests, `queries.test.ts`, E2E isolated journey (matching vs non-matching provenance user) |
| B4/C4 | Venue banner on that venue's summary-of-publications | `getLocationMessages`, VENUE branch | summary-of-publications controller test, E2E court journey (court A shows it, court B does not) |
| B5/C5 | Jurisdiction banner on summary pages for venues with a matching sub-jurisdiction | `getLocationMessages`, JURISDICTION branch (`hasSome`) | Controller test, `queries.test.ts`, E2E court journey (courts A and C share the test sub-jurisdiction, court B does not) |
| Welsh | Every page supports Welsh | `welsh_message` with English fallback. Banner title in web-core `en`/`cy` | `service.test.ts`, template test with `cy`, E2E `?lng=cy` checks |

## 5. Test Scenarios

Unit and template tests are co-located (`*.test.ts`, `*.njk.test.ts`, using `@hmcts/test-support` `createTestEnvironment`/`render`) and follow AAA. E2E tests cover one journey each. Every scenario maps to a task in `tasks.md` (task numbers in brackets).

**S1. A public visitor sees an all-users communication on every page, in English and Welsh (E2E, isolated project) [T19, T21].**
Seed an ALL_USERS communication with a Welsh message. Visit `/`, `/search`, a summary-of-publications page and a non-existent URL (404). On each, assert `getByRole("region", { name: "Important" })` contains the message. Switch to `?lng=cy` and assert "Pwysig" and the Welsh text. Run axe with WCAG 2.2 AA tags. Seed a second ALL_USERS row with no Welsh message and assert the English fallback is shown under `?lng=cy` after reload. The all-users cache TTL is `0` in the local/CI web server. Against a deployed environment, poll with `expect(...).toPass` for longer than the TTL.

**S2. A signed-in user sees role- and provenance-targeted communications on their dashboard only (E2E, isolated project) [T19, T21].**
Seed a USER_ROLE (`VERIFIED`) and a USER_PROVENANCE (`CRIME_IDAM`) communication. Log in a CRIME_IDAM verified test user with `createVerifiedTestUser` and `loginAsTestUser`. Account-home shows both messages in one banner. Check Welsh and axe. Navigate to `/search` and assert neither targeted message is shown. Log in a CFT_IDAM verified user: only the role message is shown. Log in a SYSTEM_ADMIN test user (seed a USER_ROLE `SYSTEM_ADMIN` row): `/system-admin-dashboard` shows it, and the verified/provenance messages are absent.

**S3. A public visitor sees venue- and jurisdiction-targeted communications on the matching courts' summary pages only (E2E, main parallel suite) [T20].**
Create a test-only sub-jurisdiction (high unique id, via the existing test-support POST) and three prefixed test courts: A (that sub-jurisdiction), B (none) and C (that sub-jurisdiction). Seed a VENUE communication for A and a JURISDICTION communication for the test sub-jurisdiction. On A's summary page, assert both messages. On C, assert only the jurisdiction message. On B, assert no communication banner. Check Welsh and axe on A. This is parallel-safe because only test-owned courts match.

**S4. Banner data cannot be loaded but every page still renders (unit) [T7, T8, T12, T14, T15].**
- The service returns `[]` and logs when the query rejects.
- The middleware sets `[]` and calls `next()`.
- The cache drops a rejected promise and retries on the next `get()`.
- Each dashboard and summary-of-publications controller renders with only the all-users messages when the targeted lookup returns `[]`.
- The partial renders nothing when `communicationMessages` is undefined or empty.

**S5. Message content is shown safely and in the right language (unit/template) [T7, T10, T11].**
- A message containing `<script>` or `<b>` renders as escaped text, and no `script` element exists.
- `cy` with a blank or null Welsh message falls back to English.
- Blank messages are dropped.
- Several messages render as several `<p>` in exactly one `.govuk-notification-banner`, in order.
- The title id is `communication-banner-title`.
- The banner sits inside `main#main-content` before page content, including on a child template that overrides `content`.
- The `en`/`cy` key parity test for the web-core locales still passes.

**S6. Queries match only the intended rows (unit, mocked Prisma) [T5].**
- The `where` clause is asserted for each type.
- `findCommunicationsForUser` makes no query when role and provenance are both undefined, and builds only the defined branch when one is set.
- `findCommunicationsForLocation` omits the JURISDICTION branch when the location has no sub-jurisdictions.
- `select` and `orderBy` are asserted.

**S7. All-users lookups are cached per pod (unit) [T6].**
- Within the TTL, the loader is called once.
- After expiry, it is called again.
- Concurrent `get()` calls share one promise.
- TTL `0` means every call loads.
- An invalid env value falls back to the default.

**S8. Test-support seeding rejects bad input and cleans up (unit) [T17, T18].**
- POST returns 400 for an unknown type or an empty message, and 201 otherwise.
- `cleanupByPrefix` deletes `user_communication` rows whose message starts with the prefix.

**S9. Existing verified-user journey is unaffected by live communications (E2E regression) [T22].**
`account-home.spec.ts` currently asserts `.govuk-notification-banner` has count 0 and uses `getByRole("region", { name: "Important" })`. Either would fail whenever an all-users or VERIFIED communication exists: in a parallel run, or on STG once a real banner is created. Scope those assertions to the verified banner's own text.

## 6. CLARIFICATIONS NEEDED

1. ~~**Endpoint vs in-process call (AC A3).**~~ **Resolved 2026-12-09:** no HTTP endpoint. The web app reads the table in-process through the lib read functions (Decision 1).
2. **Resolved 2026-12-09 (Welsh text):** `welsh_message` is optional, with English fallback.
3. **Resolved 2026-12-09 (formatting):** plain escaped text only.
4. **Resolved 2026-12-09 (expiry):** no date range for now. A banner shows until its row is deleted. Revisit in part 2.
5. **Resolved 2026-12-09 (title):** the visible title stays "Important"/"Pwysig". A visually hidden suffix ("service update") gives the banner a unique accessible name, because axe `landmark-unique` failed when it sat next to the existing "Important" banners. The existing banners stay separate. The Welsh suffix needs translation.
6. **Resolved 2026-12-09 (dashboards):** all three dashboards. SYSTEM_ADMIN role banners also showing on admin-dashboard is accepted.
7. **Role and provenance values.** AI CaTH has no `INTERNAL_SUPER_ADMIN_*` roles. Will OG communications be migrated, and if so, how are those roles mapped? Should targeting be restricted to `USER_ROLES` and `CFT_IDAM`/`CRIME_IDAM`/`PI_AAD`/`SSO`?
8. **Jurisdiction targeting granularity.** The ticket says "jurisdiction" but matches on sub-jurisdiction. Is targeting a parent jurisdiction (Civil, Family, Crime, Tribunal) needed? Is storing sub-jurisdiction ids rather than names (as the prototype did) acceptable?
9. **Cache staleness.** All-users banners can take up to 60 s per pod to appear or disappear. Is that acceptable for incident comms, or does part 2 need instant invalidation (for example via Redis)?
10. **Getting data in before part 2.** Without an admin UI, who inserts communications on STG for testing or demos, and how? The plan assumes ad-hoc SQL by the dev team.
11. **"Every page" scope.** Should all-users banners also appear on sign-in, admin, system-admin, list-type and error pages? The plan says yes: anything extending `base-template.njk`. Flat-file downloads are excluded, because they are not HTML.
12. **E2E isolation (resolved 2026-12-10).** ALL_USERS and role/provenance communications affect pages other specs assert on, so S1 and S2 run in a separate `isolated` Playwright project (`workers: 1`). It does not use `dependencies: ["chromium"]`, because Playwright ignores CLI filters for dependency projects, so `--grep-invert "@nightly"` made PR runs include the whole nightly suite. Instead `test:e2e` and `test:e2e:all` call `run-with-credentials.js --sequential-projects=chromium,isolated`, which runs `playwright test --project=chromium` and then `--project=isolated` as separate invocations with the same filters. Both always run, the exit code reflects either failure, and the isolated run writes `junit-results-isolated.xml`, `playwright-report/isolated/` and `test-results/isolated/` so it does not overwrite the chromium results. Each invocation runs its own global setup/teardown (and, for local or nightly runs, starts its own web server).
