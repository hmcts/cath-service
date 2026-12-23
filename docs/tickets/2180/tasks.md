# Tasks: #2180 SJP press list access follows sensitivity

Tasks marked [C1] implement the recommended default for system admin downloads (allow). Drop them if the service team says no.

## Implementation Tasks

### Production code
- [x] `apps/web/src/pages/(list-types)/sjp-download-shared.ts`: make `requireListDownloadAccess` a synchronous role gate. It allows `VERIFIED` (and `SYSTEM_ADMIN` [C1]). Otherwise it sets `returnTo` and redirects to `/sign-in`. Remove the press-list branch, `PRESS_LIST_TYPES`, `requirePressListProvenance`, the guard import, the stale comment, `requireVerifiedUser`, and the `prisma` import if unused.
- [x] `apps/web/src/pages/(list-types)/sjp-public-list/download.ts`: use `requireListDownloadAccess` instead of `requireVerifiedUser`.
- [x] `apps/web/src/pages/(list-types)/sjp-press-list/download.ts`: replace `requireVerifiedWithProvenance` with `requireListDownloadAccess`.
- [x] `apps/web/src/pages/(list-types)/sjp-press-list/index.ts`: remove the guard import and constant, and export `GET` and `POST` as plain handlers, as `sjp-public-list` does.
- [x] `apps/web/src/pages/(list-types)/sjp-press-list/index.ts`: return 400 when `artefactId` is missing or not a UUID, before calling `getArtefactById`.
- [x] [C1] `apps/web/src/pages/(list-types)/sjp-press-list/index.ts`: show the download button for `VERIFIED` or `SYSTEM_ADMIN`.
- [x] [C1] `apps/web/src/pages/(list-types)/sjp-public-list/index.ts`: apply the same download button condition.
- [x] Delete `apps/web/src/pages/(list-types)/sjp-press-list/require-verified-with-provenance.ts`. Confirm that a grep for `createRequireVerifiedWithProvenance|require-verified-with-provenance|requireVerifiedUser` finds nothing in `apps/` or `libs/` src.

### Unit tests
- [x] `sjp-press-list/index.test.ts`: delete the `requireVerifiedWithProvenance middleware` block and update the handler references for the new export shape. Remove the unused `@hmcts/postgres-prisma` mock.
- [x] `sjp-press-list/index.test.ts`: change `artefactId: "test-123"` fixtures to a valid UUID so they get past the new check.
- [x] `sjp-press-list/index.test.ts`: add a test that returns 400 for a non-UUID `artefactId` and asserts `getArtefactById` is not called.
- [x] `sjp-press-list/index.test.ts`: fix the `download a copy button` `beforeEach` to mock `getArtefactById`, not `prisma.artefact.findUnique`.
- [x] `sjp-press-list/index.test.ts`: add a test where an unauthenticated user renders the list with `downloadDisclaimerUrl: null`, and `canAccessPublicationData` is called with an `undefined` user.
- [x] `sjp-press-list/index.test.ts`: add a test where a CFT_IDAM verified user renders the list.
- [x] `sjp-press-list/index.test.ts`: add a POST test that redirects with no signed-in user.
- [x] [C1] `sjp-press-list/index.test.ts`: change the "not verified" button test to use no user, and add a system admin test that gets a `downloadDisclaimerUrl`.
- [x] `sjp-press-list/download.test.ts`: replace the provenance middleware block with role gate tests: unauthenticated redirects to `/sign-in` with `returnTo`, CFT_IDAM calls next, PI_AAD calls next, and [C1] system admin calls next. Remove the `prisma` mock.
- [x] `sjp-press-list/download.test.ts`: add a 404 test for when the artefact doesn't exist, asserting `downloadBlob` is not called.
- [x] `sjp-download-shared.test.ts`: rewrite the `requireListDownloadAccess` block. Cover PI_AAD through, CFT_IDAM through, unauthenticated redirect with `returnTo`, non-verified redirect, [C1] system admin through, and no DB query. Remove `givenList` and the unused prisma mocks.
- [x] [C1] `sjp-public-list/download.test.ts`: add a test where the system admin gate calls next.
- [x] [C1] `sjp-public-list/index.test.ts`: add a test where system admin sees the download button.
- [x] `list-download-disclaimer/index.test.ts` and `list-download-files/index.test.ts`: remove prisma mocks that only served the old press-list branch, and confirm the `GET[0]` gate tests still pass.
- [x] Confirm that `sjp-press-list-new-cases/index.test.ts` passes unchanged.

### E2E (`e2e-tests/tests/sjp-press-list.spec.ts`, `@nightly`)
- [x] Make `createSjpPressListPayload` and `uploadSjpPressListViaApi` take a sensitivity. Upload PUBLIC, PRIVATE and CLASSIFIED artefacts in `beforeAll`.
- [x] Point the existing PI_AAD tests at the CLASSIFIED artefact and fix the stale CFT comment.
- [x] Add the journey "unauthenticated user can view a public SJP press list but not restricted ones". Check that Public renders with no download button, run axe, check the Welsh H1, and check that Private and Classified show "Access Denied".
- [x] Add the journey "CFT verified user can view public and private SJP press lists but not classified ones". Check that Public and Private render, run axe, and check that Classified shows "Access Denied" and does not redirect to `/sign-in`.

### Verification
- [x] Run `yarn lint:fix`, the typecheck and `yarn test` from the root. (Biome clean, `tsc --noEmit` clean for apps/web. `yarn test --continue`: all changed suites pass. Remaining failures are environmental: `app.test.ts`/`server.test.ts` hit EADDRINUSE on 8080 from an already-running dev server, and timeouts under load in notifications/ui-baseline pass when re-run alone.)
- [~] Run `yarn test:e2e:all` for `sjp-press-list.spec.ts` and `verified-user/sjp-public-list.spec.ts`. The second checks that the shared download gate change causes no regression.
- [ ] Get the service team's answer on C1–C4 (see `plan.md`), and drop the [C1] tasks if they say no. (Note: the user accepted the recommended C1 (allow system admin download) and C2 (403 for signed-out users) defaults; C3/C4 follow the plan defaults. Still awaiting formal service team confirmation.)
