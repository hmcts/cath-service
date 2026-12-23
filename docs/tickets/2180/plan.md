# Plan: #2180 SJP press list ignores sensitivity and only allows PI_AAD users

TEMPLATE SOURCE: n/a (access-control bug fix on existing SJP press list pages; no new rendered page)

## 1. Technical Approach

The SJP press list routes run `createRequireVerifiedWithProvenance` before the handler. It redirects anyone who is not a `VERIFIED` user with a provenance in the list type's `allowedProvenance` (`["PI_AAD"]` for `SJP_PRESS_LIST` and `SJP_DELTA_PRESS_LIST` in `libs/list-types/common/src/list-type-data.ts`) to `/sign-in`, whatever the artefact's sensitivity.

The sensitivity rules already exist in `canAccessPublicationData` (`libs/publication/src/authorisation/service.ts`). They match OG CaTH `SensitivityService.checkAuthorisation`:

| User | PUBLIC | PRIVATE | CLASSIFIED |
|---|---|---|---|
| `SYSTEM_ADMIN` | allow | allow | allow |
| Not signed in | allow | deny | deny |
| `VERIFIED`, any provenance | allow | allow | allow only if `user.provenance` is in `listType.provenance` (PI_AAD for SJP press) |
| `INTERNAL_ADMIN_CTSC` / `INTERNAL_ADMIN_LOCAL` | allow | deny (metadata-only roles) | deny |

A missing `sensitivity` is treated as `CLASSIFIED`. This is safe by default.

The fix removes the provenance guard and relies on the sensitivity check that every route already runs:

- **Page GET** (`sjp-press-list/index.ts`). This already calls `getArtefactById` and returns 404 if nothing is found, then calls `canAccessPublicationData` and `renderAccessDenied` (403). Removing the guard is enough.
- **Page POST**. This only builds a filter query string and redirects back to the GET, so it discloses no list data. The GET enforces access on the redirect, so the POST needs no access check of its own.
- **Blob download** (`sjp-press-list/download.ts`). This calls `handleBlobDownload`, which already runs `checkArtefactDataAccess` and returns a 403 or 404 JSON response. Swap the guard for the same verified-user gate that `sjp-public-list/download.ts` uses.
- **Shared download pages** (`/list-download-disclaimer`, `/list-download-files`). Both run `requireListDownloadAccess`, which sends press lists to the provenance guard and every other list to `requireVerifiedUser`. Both handlers already run `checkArtefactDataAccess`. Collapse `requireListDownloadAccess` into a single role gate with no list-type lookup.

The denial behaviour follows the existing convention for list types. `sjp-public-list/index.ts`, `list-type-handler.ts`, the download pages and `requirePublicationDataAccess` in `@hmcts/publication` all render `errors/403` through `renderAccessDenied` (or return a 403 JSON for blob streams). None of them redirect to `/sign-in`. After the fix, a signed-out user who opens a Private or Classified SJP press list sees the 403 page instead of being redirected to sign in. See clarification C2.

Downloads stay restricted to signed-in users. The "Download a copy" button only shows for `VERIFIED` users (`index.ts` line 56). `sjp-public-list/download.ts` and the shared pages need a verified user today, and OG gates downloads to media users. Sensitivity is then applied on top. Unauthenticated users can view a Public list but not download it. See C3.

System admin downloads: `canAccessPublicationData` already returns `true` for `SYSTEM_ADMIN` (verified), but the role gate (`requireVerifiedUser`) and the button condition both block system admin. Recommended default: match OG and allow it. The role gate becomes "VERIFIED or SYSTEM_ADMIN" and the button condition is widened to match. The gate is shared by every SJP download route, so this also lets system admin download SJP public lists. That is consistent with OG, where system admin is always authorised. These tasks are kept separate so they can be dropped if the service team says no (C1).

No database, schema, migration or seed changes are needed. `allowedProvenance` stays `["PI_AAD"]`. It is still used, correctly, by `canAccessPublicationData` for Classified lists.

## 2. Implementation Details

All paths are relative to `/workspaces/cath-service/`.

### `apps/web/src/pages/(list-types)/sjp-press-list/index.ts`
- Remove the `createRequireVerifiedWithProvenance` import and the `requireVerifiedWithProvenance` constant (line 217).
- Export the handlers directly, the same way `sjp-public-list/index.ts` does: `export const GET = getHandler;` and `export const POST = postHandler;`. You can also keep single-element `RequestHandler[]` arrays. Either way `sjp-press-list-new-cases/index.ts` re-exports them unchanged. Prefer plain functions for consistency with `sjp-public-list`.
- Add a UUID check to the existing missing-id 400 branch, using the same `UUID_REGEX` as `sjp-download-shared.ts`. Today the guard rejects non-UUID ids before the handler runs. Without that guard, `getArtefactById` would hit Postgres with an invalid value for the `@db.Uuid` `artefact_id` column, throw, and return a 500.
- Keep the GET order: 400 if `artefactId` is missing or invalid, then 404 if `getArtefactById` returns null (this covers hidden list types), then 403 if `canAccessPublicationData` is false, then 404 if there is no JSON, then 400 on a schema failure, then 404 if the list is not a press list. This is the existing "list not found" behaviour.
- For C1 (default: allow), change the download button condition from `req.user?.role === "VERIFIED"` to a check that also accepts `SYSTEM_ADMIN`. Rename the variable to something like `canDownload`.

### `apps/web/src/pages/(list-types)/sjp-press-list/download.ts`
- Replace `requireVerifiedWithProvenance` with the shared role gate from `../sjp-download-shared.js`: `export const GET: RequestHandler[] = [requireListDownloadAccess, getHandler];`. Sensitivity is enforced inside `handleBlobDownload`.

### `apps/web/src/pages/(list-types)/sjp-download-shared.ts`
- Remove the `createRequireVerifiedWithProvenance` import, `requirePressListProvenance`, `PRESS_LIST_TYPES`, the press-list comment and the `prisma` artefact lookup in `requireListDownloadAccess`. Remove the `prisma` import if nothing else uses it.
- Make `requireListDownloadAccess` a synchronous role gate. It calls `next()` for `VERIFIED` users, plus `SYSTEM_ADMIN` (C1 default). Otherwise it sets `req.session.returnTo = req.originalUrl` and redirects to `/sign-in`.
- Delete `requireVerifiedUser`, because it would duplicate `requireListDownloadAccess`. Point its only other user, `sjp-public-list/download.ts`, at `requireListDownloadAccess`. If C1 is rejected, `requireListDownloadAccess` becomes exactly the old `requireVerifiedUser`.

### `apps/web/src/pages/(list-types)/sjp-public-list/download.ts`
- Import and use `requireListDownloadAccess` instead of `requireVerifiedUser`.

### `apps/web/src/pages/(list-types)/sjp-public-list/index.ts`
- For C1 only: widen the download button condition in the same way as the press list, so system admin sees the button on public lists too. Keep the two pages consistent.

### `apps/web/src/pages/(list-types)/sjp-press-list/require-verified-with-provenance.ts`
- **Delete it.** After the changes above it has no importers. A grep for `createRequireVerifiedWithProvenance` / `require-verified-with-provenance` across `apps/` and `libs/` only finds `index.ts`, `download.ts` and `sjp-download-shared.ts`. There is no dedicated `require-verified-with-provenance.test.ts`. Its tests live in `index.test.ts` and `download.test.ts` (see below).

### No changes
- `list-download-disclaimer/index.ts` and `list-download-files/index.ts`: they import `requireListDownloadAccess` by name, which still exists, and already run `checkArtefactDataAccess`.
- `sjp-press-list-new-cases/index.ts` and `download.ts`: these re-exports pick up the changes automatically.
- `libs/publication/src/authorisation/service.ts`: the rules are already correct.
- Prisma schema, migrations, `list-type-data.ts`: none.

## 3. Error Handling & Edge Cases

| Case | Page GET | Page POST | Blob download (`/sjp-press-list/download`) | Disclaimer / files pages |
|---|---|---|---|---|
| Not signed in, PUBLIC | 200, list rendered, no download button | 302 back to GET with filters | 302 `/sign-in` (role gate) | 302 `/sign-in` (role gate) |
| Not signed in, PRIVATE / CLASSIFIED | 403 `errors/403` (was 302 `/sign-in`) | 302 to GET, which returns 403 | 302 `/sign-in` | 302 `/sign-in` |
| CFT_IDAM verified, PUBLIC / PRIVATE | 200 (the bug fix) | 302 to GET | allowed, file streamed | allowed |
| CFT_IDAM verified, CLASSIFIED | 403 `errors/403` (was 302 `/sign-in`) | 302 to GET, which returns 403 | 403 JSON `Access denied` | 403 `errors/403` |
| PI_AAD verified, any sensitivity | 200 | 302 to GET | allowed | allowed |
| SYSTEM_ADMIN, any sensitivity | 200 (unchanged) | 302 to GET | C1 default: allowed (was 302 `/sign-in`) | C1 default: allowed (was 302 `/sign-in`) |
| CTSC / Local admin, PRIVATE / CLASSIFIED | 403 | 302 to GET, which returns 403 | 302 `/sign-in` | 302 `/sign-in` |
| `artefactId` missing | 400 | 302 to `?artefactId=`, which returns 400 | 400 JSON | 400 |
| `artefactId` not a UUID | 400 (new UUID check; without it `getArtefactById` throws on the `@db.Uuid` column, giving a 500) | 302, then 400 | 400 JSON | 400 |
| Artefact not found / list type hidden | 404 (was 302 `/sign-in` for non-PI_AAD users) | 302, then 404 | 404 JSON `File not found` | 404 |
| Outside display window | Unchanged: see note | Unchanged | Unchanged | Unchanged |

Notes:
- **Outside display window.** None of these routes checks `displayFrom`/`displayTo` today. `getArtefactById` filters only on `listType.isHidden`, and the window is only applied by the summary-of-publications query. Other list-type pages behave the same way. The ticket says to keep this behaviour, so nothing changes. An expired list stays out of the summary, but it can still be opened by direct URL, subject to sensitivity. This is flagged as C4 because the ticket's wording implies there is a display-window check on these routes, and there isn't one.
- **"List not found" improves for non-PI_AAD users.** Previously the guard sent them to `/sign-in` for a missing artefact. Now they get the 404 that PI_AAD users already got.
- **POST injection.** `postHandler` puts `req.body.artefactId` into `URLSearchParams` and redirects to `req.path`, which is server-controlled, so this is not an open redirect. The GET validates the id.
- **Null sensitivity** is treated as CLASSIFIED by `canAccessPublicationData`, so it fails closed.

## 4. Acceptance Criteria Mapping

| Expected (ticket) | How it is satisfied | Verified by |
|---|---|---|
| A Public SJP press list can be viewed by anyone | Guard removed. `canAccessPublicationData` returns true for PUBLIC regardless of user | `index.test.ts`: GET with no user and with a CFT_IDAM user renders the list (real handler, with `canAccessPublicationData` behaviour asserted through the call arguments). E2E: anonymous journey and CFT journey open the Public list |
| A Private one can be viewed by any verified user | PRIVATE returns `isVerifiedUser(user)` | E2E: CFT journey opens the Private list. E2E: anonymous journey gets 403 on Private |
| A Classified one can only be viewed by PI_AAD verified users, plus system admin | CLASSIFIED checks `listType.provenance.includes(user.provenance)`. SYSTEM_ADMIN short-circuits to true | `index.test.ts`: 403 when `canAccessPublicationData` is false. E2E: CFT journey gets 403 on Classified, and the existing PI_AAD tests view Classified. System admin is covered by the existing `service.test.ts` |
| Downloads follow sensitivity | Role gate plus `checkArtefactDataAccess` in `handleBlobDownload`, the disclaimer page and the files page | `download.test.ts` (403 when denied, file when allowed, the role gate lets CFT_IDAM through). `sjp-download-shared.test.ts` (role gate) |
| Remove the guard from GET/POST, download and shared download routes | Guard file deleted, imports removed | Typecheck and lint pass. The grep returns no matches |
| Keep "list not found / outside display window" behaviour | GET order unchanged. No display-window logic added or removed | Existing 404 tests in `index.test.ts` still pass |
| Update guard and route unit tests and the E2E spec | See section 5 | `yarn test`, `yarn test:e2e:all` |
| System admin download (check with the service team) | C1. Default: allow | `sjp-download-shared.test.ts` system admin case, `index.test.ts` button case |

## 5. Test Scenarios

All unit tests follow Arrange-Act-Assert.

### `apps/web/src/pages/(list-types)/sjp-press-list/index.test.ts`
- Delete the `describe("requireVerifiedWithProvenance middleware")` block (lines 533 onwards, 9 tests).
- Update the handler references (`GET[1]` and `POST[1]`) to match the new export shape.
- Remove the `@hmcts/postgres-prisma` mock if nothing uses it any more.
- Fix the `"download a copy button"` block's `beforeEach`. It mocks `prisma.artefact.findUnique`, which the handler no longer reads. Mock `getArtefactById` instead, so the tests don't depend on state left over from earlier tests.
- Add: "should render the list for an unauthenticated user when the publication is accessible". No `req.user`, `canAccessPublicationData` returns true. Assert that `render("sjp-press-list", …)` is called with `downloadDisclaimerUrl: null`, and that `canAccessPublicationData` was called with `undefined` as the user.
- Add: "should render the list for a CFT_IDAM verified user when the publication is accessible". Assert render, and that `canAccessPublicationData` received the CFT user.
- Add: "should render 400 when artefactId is not a valid UUID". Assert that `getArtefactById` is not called.
- Keep: 403 when `canAccessPublicationData` is false, 404 when not found or hidden, and 400 when the id is missing.
- C1: change "should pass null downloadDisclaimerUrl … when the user is not verified" from `SYSTEM_ADMIN` to an unauthenticated user. Add "should pass downloadDisclaimerUrl when the user is a system admin and a blob exists".
- POST: the existing redirect tests stay as they are. Add "should redirect without a user signed in" to prove there is no gate.

### `apps/web/src/pages/(list-types)/sjp-press-list/download.test.ts`
- Rename `describe("Download requireVerifiedWithProvenance middleware")` to cover the role gate. Remove the provenance, artefact-lookup and UUID redirect cases, and the `prisma` mock.
- Add or keep:
  - The gate redirects an unauthenticated user to `/sign-in` and sets `returnTo`.
  - The gate calls `next` for a CFT_IDAM verified user.
  - The gate calls `next` for a PI_AAD verified user.
  - C1: the gate calls `next` for system admin.
- Keep the handler tests: 400 for a missing or invalid id or type, 403 when `canAccessPublicationData` is false, the file and headers when allowed, 404 when there is no blob. Add a 404 test for when the artefact doesn't exist (as in `sjp-public-list/download.test.ts`).

### `apps/web/src/pages/(list-types)/sjp-download-shared.test.ts`
- Replace the `requireListDownloadAccess` block. The gate no longer depends on list type, so remove `givenList` and the prisma mocks for artefact and list type.
  - It lets a PI_AAD verified user through.
  - It lets a CFT_IDAM verified user through. This was previously a redirect for press lists.
  - It sends an unauthenticated user to `/sign-in` and sets `returnTo`.
  - It sends a `BASIC` / non-verified user to `/sign-in`.
  - C1: it lets system admin through.
  - It does not query the database (`prisma.artefact.findUnique` is not called).

### `apps/web/src/pages/(list-types)/sjp-public-list/download.test.ts`
- The `GET[0]` gate tests stay valid. Add the C1 system admin case.

### `apps/web/src/pages/(list-types)/sjp-public-list/index.test.ts`
- C1 only: add a system admin download button case, if that page's button condition changes.

### `list-download-disclaimer/index.test.ts` and `list-download-files/index.test.ts`
- The middleware tests (`GET[0]`) stay valid. Remove any `prisma` mocks that only existed for the old press-list branch. Their existing `checkArtefactDataAccess` 403 and 404 tests cover sensitivity.

### `apps/web/src/pages/(list-types)/sjp-press-list-new-cases/index.test.ts`
- No change. It asserts that the re-exported identities match, so it must still pass after the export shape changes.

### E2E: `e2e-tests/tests/sjp-press-list.spec.ts` (all `@nightly`, one test per user type)
- Make `createSjpPressListPayload(locationId, sensitivity)` and `uploadSjpPressListViaApi` take a sensitivity. In `beforeAll`, upload PUBLIC, PRIVATE and CLASSIFIED artefacts.
- Keep the existing PI_AAD tests on the CLASSIFIED artefact, and update the stale comment ("a CFT_IDAM user would be redirected to sign-in").
- New journey **"unauthenticated user can view a public SJP press list but not restricted ones @nightly"** (no login):
  - The Public list shows the H1 and no "Download a copy" button. Run an axe check.
  - Switch to `?lng=cy` and check the Welsh H1.
  - The Private list shows the "Access Denied" heading (403).
  - The Classified list shows "Access Denied".
- New journey **"CFT verified user can view public and private SJP press lists but not classified ones @nightly"** (`createVerifiedTestUser({ provenance: "CFT_IDAM" })`):
  - The Public list renders (the ticket's repro steps).
  - The Private list renders. Run an axe check.
  - The Classified list shows "Access Denied" and the URL is not `/sign-in`.
- The PI_AAD journey (existing tests) keeps its Classified list coverage. Leave system admin to unit tests, because `service.test.ts` already covers the SYSTEM_ADMIN short-circuit.

## 6. Open Questions

### CLARIFICATIONS NEEDED

- **C1: System admin downloads.** OG allows system admin to download. CaTH currently blocks it in two places: the role gate (`requireVerifiedUser` and the provenance guard on `/sjp-press-list/download`) and the button condition (`role === "VERIFIED"`). `canAccessPublicationData` already allows SYSTEM_ADMIN. **Recommended default: allow (match OG).** The role gate is shared, so this applies to SJP public list downloads too. If the team says no, drop tasks marked [C1] and `requireListDownloadAccess` becomes VERIFIED-only.
- **C2: Signed-out user on a Private or Classified list.** The old guard redirected to `/sign-in` with `returnTo`. The plan follows the list-type convention and renders 403 instead. Should signed-out users be sent to sign in rather than shown 403? Recommended: 403, for consistency with every other list type. A sign-in redirect would be a cross-cutting change outside this ticket.
- **C3: Downloads for signed-out users on a Public list.** The plan keeps downloads behind sign-in, as today for SJP public lists and as in OG's media-only download. Confirm that "downloads follow sensitivity" means sensitivity on top of the sign-in requirement, not anonymous downloads of Public lists.
- **C4: "Outside display window" behaviour.** None of the SJP press list routes checks the display window. Only the summary-of-publications query filters by it, so an expired list is still reachable by direct URL. The plan keeps this as the ticket asks. Confirm that's intended, or raise a separate ticket to enforce it on all list-type pages.
