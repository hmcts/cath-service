# Code Review: #2180 SJP press list access follows sensitivity (re-review 3)

## Summary

This round's change is small. The POST handlers in `sjp-press-list/index.ts:87-93` and `sjp-public-list/index.ts:114-120` now read only string form values:

- `artefactId` becomes `""` unless it is a string (`:89` / `:116`).
- `postcode` and `prosecutor` go through `appendArrayToParams`. That function now calls `parseQueryAsStringArray` first (`sjp-press-list/index.ts:192-199`, `sjp-public-list/index.ts:20-27`), which drops anything that is not a string.
- Each file has a new unit test, "should ignore form values that are not strings" (`sjp-press-list/index.test.ts:560`, `sjp-public-list/index.test.ts:748`).

The rest of the change is the same as last round. The `createRequireVerifiedWithProvenance` guard is deleted (an unstaged deletion in `git diff HEAD`). Artefact sensitivity now decides access to the page and to every download, through `canAccessPublicationData` / `checkArtefactDataAccess`. `requireListDownloadAccess` (`sjp-download-shared.ts:10-14`) is a synchronous VERIFIED-or-SYSTEM_ADMIN sign-in gate that makes no DB call.

### Checking the new change

- **`artefactId`**. The old `artefactId[toString]=x` case caused a 500 ("Cannot convert object to primitive value"). It now becomes `""` before `URLSearchParams` sees it. An array (`a&b`) also becomes `""`, where before it was coerced to `"a,b"`. Either way the GET then returns 400 through `isValidArtefactId`, so the user sees the same result.
- **`postcode` / `prosecutor`**. `parseQueryAsStringArray` handles `undefined`, a string, an object (dropped) and a mixed array (only the strings kept). `item.trim()` therefore only ever runs on strings, which removes the `postcode[a]=x` TypeError. With `qs` extended parsing, `postcode[0]=x` gives `["x"]` and is kept. Indices above `arrayLimit` (for example `postcode[25]=x`) give an object, which is dropped. Both are safe.
- **Missing body**. `req.body ?? {}` still applies (`index.test.ts:577`).
- **Tests**. The new tests use the object-prototype-style key (`{ toString: "x" }`), a nested object and a mixed array. They assert the exact redirect, `?artefactId=&prosecutor=CPS`, which proves all three paths. Before this fix they would have thrown.
- **Types**. The parameter type of `appendArrayToParams` is now `string | ParsedQs | (string | ParsedQs)[] | undefined`, which matches `parseQueryAsStringArray`. It no longer claims `string[]` for an untyped body. `tsc` is clean.

### Routes that used to run the guard

| Route | Role gate | Sensitivity check | Input validation |
|---|---|---|---|
| `GET /sjp-press-list` (and `-new-cases`) | none. This is intentional (Public is open to everyone) | `sjp-press-list/index.ts:29`, then 403 | `:19` `isValidArtefactId` returns 400 before any DB call |
| `POST /sjp-press-list` | none | serves no data. It redirects to GET (`:92`) | strings only (`:88-91`). `req.path` comes from the server and the values are encoded by `URLSearchParams`, so there is no open redirect |
| `GET /sjp-press-list/download` | `requireListDownloadAccess` (`download.ts:8`) | `sjp-download-shared.ts:32-37` | `:28`: UUID check plus `Object.hasOwn` type allow-list |
| `GET /sjp-public-list/download` | `requireListDownloadAccess` (`sjp-public-list/download.ts:8`) | same as above | same as above |
| `GET/POST /list-download-disclaimer` | `list-download-disclaimer/index.ts:66-67` | `:15-20`, `:43-48` | `:11`, `:39` |
| `GET /list-download-files` | `list-download-files/index.ts:7` | `sjp-download-shared.ts:109-114` or `handleBlobDownload` | `:105`, `:28` |

No data path lost a sensitivity check. A missing sensitivity falls back to CLASSIFIED (`libs/publication/src/authorisation/service.ts:24`, `:41`). The user's decisions are applied consistently:

- **C1** (system admin may download): `canDownloadLists` (`sjp-download-shared.ts:16-18`) is used by the gate (`:11`) and by both button conditions (`sjp-press-list/index.ts:55`, `sjp-public-list/index.ts:84`).
- **C2** (signed-out users get 403 on Private/Classified): the GET has no redirect, and `renderAccessDenied` is used.
- **C3 / C4**: follow the plan defaults.

### Automated checks I ran

- `vitest run` on the changed suites (sjp-press-list, sjp-public-list, list-download-*, sjp-download-shared, sjp-press-list-new-cases): 13 files, 271 tests, all pass.
- `tsc --noEmit -p apps/web`: clean.
- `biome check 'apps/web/src/pages/(list-types)' e2e-tests/tests/sjp-press-list.spec.ts`: clean (146 files).
- A grep for `createRequireVerifiedWithProvenance|require-verified-with-provenance|requireVerifiedUser|requirePressListProvenance` across `apps`, `libs` and `e2e-tests` `.ts` source (excluding `dist`) finds nothing.
- E2E: I did not run it myself. The main session reported:
  - `sjp-press-list.spec.ts`: 5/5 pass on this branch.
  - `verified-user/sjp-public-list.spec.ts`: 2/2 fail with "Expected generated .pdf … in Blob Storage", and fails the same way on master with the changes stashed.
  - The root cause is that `findChromiumExecutable` (`libs/pdf-generation/src/generator.ts`) resolves a macOS Chrome path that doesn't exist in this Linux container.

### Is the download E2E gap still HIGH?

**No. I've moved it to a suggestion.** The previous HIGH was "no passing E2E evidence for the download chain". The new evidence changes that assessment:

1. The failure happens during fixture setup, while waiting for a PDF that the API never generates. That is before any request reaches the disclaimer, files or download routes, so none of the changed code runs.
2. The spec fails identically on master, so it is a pre-existing local-environment fault (no Chromium on Linux), not a regression caused by this change.
3. The only wiring risk was the middleware chain, and unit tests pin it down. Each exported array has the gate first (`GET[0]` tests in `sjp-download-shared.test.ts`, `sjp-press-list/download.test.ts`, `sjp-public-list/download.test.ts`, `list-download-*/index.test.ts`). The gate itself is now a 3-line synchronous function with no I/O.
4. `sjp-press-list.spec.ts` passes 5/5 and covers the main behaviour change, across anonymous, CFT and PI_AAD users and all three sensitivities.

The download journey should still be confirmed in the nightly CI run, where Chromium resolves. That is a pre-merge check, not a code defect (Suggestion 1).

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None. Last round's HIGH 2 (non-string form values) is fixed. HIGH 1 (download E2E) is downgraded to a suggestion, for the reasons above.

## 💡 SUGGESTIONS

1. **Confirm the download journey in nightly CI** (was HIGH 1)
   - Run `e2e-tests/tests/verified-user/sjp-public-list.spec.ts` where `findChromiumExecutable` works, and tick the `[~]` E2E task in `tasks.md`.
   - Separately, the macOS-only Chromium lookup in `libs/pdf-generation/src/generator.ts` is worth a ticket of its own. Out of scope here.

2. **`parseQueryAsStringArray` and `appendArrayToParams` are now byte-identical in two files**
   - The copies are at `sjp-press-list/index.ts:117-121,192-199` and `sjp-public-list/index.ts:11-27`.
   - This round's fix had to be written twice, which is what CLAUDE.md's DRY rule is meant to prevent.
   - Move both next to `isValidArtefactId` in `sjp-download-shared.ts` (or a specific `form-params.ts`), and drop the "what" JSDoc on them in `sjp-public-list/index.ts:8-10,17-19`.

3. **The "no DB query" assertion can never fail** (`sjp-download-shared.test.ts:12-19,120`)
   - `sjp-download-shared.ts` no longer imports `@hmcts/postgres-prisma`, so `expect(prisma.artefact.findUnique).not.toHaveBeenCalled()` passes whatever the gate does.
   - Drop the mock, the import and the assertion.

4. **The `as string` casts before `isValidArtefactId` are misleading** (`sjp-press-list/index.ts:15`, `list-download-disclaimer/index.ts:9`, `sjp-download-shared.ts:25,103`)
   - The guard accepts `unknown`, so pass `req.query.artefactId` straight in.
   - Add one GET test with an array query value that asserts a 400. No current test covers the `typeof` branch for query input.

5. **The "access by sensitivity" describe name is misleading** (`sjp-press-list/index.test.ts:170`)
   - `canAccessPublicationData` is mocked, so these tests prove the handler wiring, not the sensitivity rules. Rename the describe to "publication access check".

6. **No axe scan on the 403 page** (`e2e-tests/tests/sjp-press-list.spec.ts:160-195`)
   - Signed-out users now see `errors/403` here where they used to be redirected. Add one `AxeBuilder` scan after the first Access Denied assertion.

7. **The three PI_AAD E2E tests could be one journey** (`sjp-press-list.spec.ts:202,225,257`)
   - This predates the ticket. Merging them would follow the CLAUDE.md "one test per journey" rule.

8. **Leftover aliases in the test file** (`sjp-press-list/index.test.ts:49-50`)
   - `const getHandler = GET; const postHandler = POST;` were only needed when the exports were arrays.
   - Also, there is no blank line between the new `it` blocks at `:576` and `:587` (cosmetic; Biome does not flag it).

9. **Stale build artefact**
   - `apps/web/dist/pages/(list-types)/sjp-press-list/require-verified-with-provenance.{js,d.ts}` still exists locally. It is gitignored and harmless, but a clean build would remove it.

10. **Public SJP press lists expose press-view data to anonymous users** (information, not a defect)
    - This matches OG behaviour.
    - The safeguard is the upload default `defaultSensitivity: "Classified"` (`libs/list-types/common/src/list-type-data.ts:303`). The service team should know that choosing Public on manual upload makes defendant details fully public.

## ✅ Positive Feedback

- The string-only fix is minimal and correct. It reuses the existing `parseQueryAsStringArray` and doesn't add a new validator.
- The new tests use realistic `qs`-style hostile input, and each one asserts the exact redirect.
- Sensitivity is the single authority on every data path. The role gate only decides whether sign-in is needed before a download.
- `isValidArtefactId` is the only UUID check under `(list-types)`, and it rejects array query values (400, not 500).
- `canDownloadLists` keeps C1 consistent between the gate and both download buttons.
- The E2E spec uses one artefact per sensitivity, each at its own court. Its anonymous and CFT journeys include axe and a Welsh check.
- Tests follow AAA. Biome and tsc are clean.

## Test Coverage Assessment

**Unit tests**: Strong. Every changed route has tests for:

- the gate, both allowed and denied
- 400: missing id, non-UUID id, missing body, and non-string body values (new)
- 403 and 404
- success
- C1 button behaviour for system admin

The remaining small gap is a GET with a non-string query id (Suggestion 4).

**E2E tests**: These results are from the main session's runs, not mine. `sjp-press-list.spec.ts` passes 5/5. It covers:

- `:160`: anonymous user. Public is viewable with no download button and the Welsh check passes. Private and Classified give 403.
- `:180`: CFT user. Public and Private are viewable. Classified gives 403 with no `/sign-in` redirect.
- `:202-270`: PI_AAD user.

`verified-user/sjp-public-list.spec.ts` fails in fixture setup on this branch and on master, for the environmental reason described above. The download journey still needs confirming in CI (Suggestion 1).

**Accessibility**: Axe runs on:

- the Public list (anonymous)
- the Private list (CFT)
- the PI_AAD pages, in English and Welsh

The 403 page isn't scanned (Suggestion 6). No template markup changed.

**Statement coverage**: I ran `npx vitest run --coverage --coverage.reportOnFailure` in `apps/web`, the only vitest workspace that changed.

| Workspace | Statements |
|---|---|
| @hmcts/web (`apps/web`) | **96.6%** (5968/6178) |

Changed files:

| File | Statements |
|---|---|
| `sjp-download-shared.ts` | 95.45% |
| `list-download-disclaimer/index.ts` | 93.1% |
| `sjp-press-list/` (folder) | 89.13% |
| `sjp-public-list/index.ts` | 100% |

All are above 80%. There was 1 failure out of 4852 tests, `src/server.test.ts > should register graceful shutdown`. This is the known local failure, caused by `apps/web/certs/` existing. The file is unchanged and unrelated.

## Acceptance Criteria Verification

From the ticket's **Expected** section:

- [x] **"Access to SJP press list pages and downloads follows the publication's sensitivity, the same as OG CaTH and the other list types."**
  - Page: `sjp-press-list/index.ts:29`
  - Downloads: `sjp-download-shared.ts:32-37`, `:109-114`, `list-download-disclaimer/index.ts:15-20,43-48`
  - Rules: `libs/publication/src/authorisation/service.ts:23-50`
- [x] **"A Public SJP press list can be viewed by anyone."**
  - There is no guard on GET (`sjp-press-list/index.ts:12`), and `service.ts:27` returns true for Public.
  - E2E: `sjp-press-list.spec.ts:160-165` (anonymous) and the CFT journey at `:180`.
- [x] **"A Private one can be viewed by any verified user."**
  - `service.ts:29`.
  - E2E: the CFT journey at `sjp-press-list.spec.ts:180-189`. The anonymous 403 is in the `:160` journey.
- [x] **"A Classified one can only be viewed by `PI_AAD` verified users, plus system admin."**
  - Rules: `service.ts:26` (system admin) and `:31-34` (provenance), with `provenance: ["PI_AAD"]` at `list-type-data.ts:300`.
  - E2E: the CFT 403 is in the `:180` journey. PI_AAD viewing is at `:202-270`.

From the ticket's **Suggested fix** section:

- [x] **"Remove the `createRequireVerifiedWithProvenance` guard from the SJP press list GET/POST, download and shared download routes. Rely on `canAccessPublicationData` (already in the GET handler) and add the same check where it's missing."**
  - The guard file is deleted. `sjp-press-list/index.ts:12,87`, `sjp-press-list/download.ts:8` and `sjp-download-shared.ts:10-14` no longer reference it, and the grep is clean.
  - Every data path runs a sensitivity check (see the routes table).
- [x] **"Keep the 'list not found / outside display window' behaviour as it is."**
  - The 404 paths are unchanged (`sjp-press-list/index.ts:24-27,35,46`).
  - No display-window logic was added (C4).
- [x] **"Update the unit tests for the guard and routes, and `e2e-tests/tests/sjp-press-list.spec.ts`."**
  - All route test files are updated, and the guard tests are removed.
  - The E2E spec is updated at `sjp-press-list.spec.ts:137-270` and passes 5/5 (main session's run).
- [x] **"Check with the service team whether system admin should also be allowed to download, as OG allows it."**
  - The user decided C1 = allow. It is implemented at `sjp-download-shared.ts:16-18` and used at `:11`, `sjp-press-list/index.ts:55` and `sjp-public-list/index.ts:84`, with tests for each.
  - Formal service team sign-off is still listed as open in `tasks.md`. That is a process item, not a code gap.

**Tally: 7 met, 0 partial, 0 unmet (of 7).**

## Status of previous review items

| Previous item | Status |
|---|---|
| HIGH 1: no E2E evidence for the download chain | **Downgraded to Suggestion 1.** The spec failure is pre-existing and environmental, identical on master, and happens before any changed code runs. `sjp-press-list.spec.ts` passes 5/5 |
| HIGH 2: POST handlers return 500 on non-string form values | **Resolved.** `sjp-press-list/index.ts:88-91,192-199`, `sjp-public-list/index.ts:20-27,115-118`, with tests at `index.test.ts:560` (both files) |
| S1: prisma assertion can never fail | Open (Suggestion 3) |
| S2: "access by sensitivity" describe misnamed | Open (Suggestion 5) |
| S3: `as string` casts / no non-string query test | Open (Suggestion 4) |
| S4: no axe on the 403 page | Open (Suggestion 6) |
| S5: collapse the PI_AAD E2E tests | Open (Suggestion 7) |
| S6: leftover handler aliases | Open (Suggestion 8) |
| S7: duplicated param helpers | Open, and more pressing now that the fix is duplicated (Suggestion 2) |
| S8: stale `dist` artefact | Open (Suggestion 9) |
| S9: Public lists expose press data | Information (Suggestion 10) |

## Next Steps

- [ ] Before merging, confirm `verified-user/sjp-public-list.spec.ts` passes in nightly CI (Suggestion 1).
- [ ] Optional: move the duplicated param helpers into one place (Suggestion 2) and remove the meaningless prisma assertion (Suggestion 3).
- [ ] Record the service team's confirmation of C1–C4 on the ticket.

## Overall Assessment

**APPROVED**

- **Change**: The access-control change is correct, minimal and consistent with the user's C1–C4 decisions.
- **Previous round**: Last round's input-validation HIGH is fixed correctly, and its test covers it.
- **Criteria and coverage**: All 7 acceptance criteria are met, `apps/web` statement coverage is 96.6%, and lint and typecheck are clean.
- **Remaining E2E gap**: The download spec fails here only because of the pre-existing Chromium-path problem in this container. It needs confirming in CI, but that is not a reason to block the code.
- **Open items**: Everything left is a suggestion.
