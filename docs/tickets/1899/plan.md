# Technical Plan: #1899 Reduce SonarCloud maintainability issues on master

## 1. Technical Approach

### Current state (public SonarCloud API, 2026-12-30)
The numbers have moved since the ticket was written on 2026-12-07:

| | Ticket (12-07) | Now (12-30) |
|---|---|---|
| Open maintainability issues | 961 | **796** (73 high, 456 medium, 267 low) |
| In `apps/ui-baseline` | 356 | **195** |
| `typescript:S9382` (sequential awaits) | 220 | **0**. All 255 were closed as `FIXED / REMOVED` on 2026-12-14. The team did not remove the rule, so SonarCloud retired or changed it on its side. Step 6 of the suggested order has nothing left to do, but it gets checked again at close-out in case the issues reopen. |
| `typescript:S7503` (async without await) | 193 | **229** (214 outside ui-baseline) |
| Maintainability rating | | **A** (`sqale_rating` 1.0, debt ratio 0.2%) |

Outside `apps/ui-baseline` there are **55 high severity issues**: 41 `S3776`, 7 `S7761`, 3 `S7768`, 2 `S4123`, 1 `S2004` and 1 `shell:S131`. The other 18 high issues (17 `S3776`, 1 `S1994`) are all in `apps/ui-baseline`.

### Strategy
- **One PR per rule, or per package for the large rules.** Every PR is behaviour-preserving, and its description lists the Sonar issue keys it closes. Each PR has to pass `yarn test`, `yarn lint` and the E2E suite.
- **Characterisation tests come before any `S3776` refactor.** Every `S3776` target except one already has a co-located test file. The exception is `libs/public-pages/src/validation.ts` (`validateForm`), which has 0% coverage because the controller test mocks it. Branch coverage on the others ranges from 50% to 100% (see 2.2). Where it is below about 90%, the refactor PR first adds tests that pin the current outputs, including the uncovered branches. Those tests go in as a separate commit, so a reviewer can see them pass against the unchanged code.
- **Test through the public API.** Helpers extracted during a refactor stay module-private (CLAUDE.md pitfall 13). Tests reach them through the exported function.
- **Extract within the file.** Complex controllers in `apps/web/src/pages` are split into private functions in the same file. Moving logic into libs would be a separate architectural change and is out of scope.
- **Accepted, not forced.** Where a fix would change behaviour or make the code worse, the issue is marked Accepted in SonarCloud with a one-line reason. Examples: top-level await in the browser bundle, side-effect imports, intentionally sequential writes. Each PR records its accepted issues in its description.

### Coordination with #1898 (reliability)
Several rules carry both a reliability and a maintainability impact, so the same issue shows up in both tickets. **#1898 owns them, and this ticket only checks that they are closed:**
- `S7503` (229) and `S7781` (30) are named as overlaps in both tickets.
- `S9072` (`select_all.test.ts:374`), `S7758` and `S7773` (`crown-utilities.ts:82-83`) are also in #1898's table.

There is no `docs/tickets/1898/` and no #1898 branch or PR yet, so nothing has been decided for either ticket. The `apps/ui-baseline` decision below has to be made once and applied once.

### `apps/ui-baseline` decision
**Recommendation: exclude it from analysis.** Add `apps/ui-baseline/**` to both `sonar.exclusions` and `sonar.test.exclusions`. Without the test exclusion, its `*.test.ts` files would still be analysed under `sonar.tests=apps,libs`.

Reasons:
- It is a prototype parity-checking tool (`apps/ui-baseline/README.md`). It is not part of the CaTH service. It already has its own Biome lint and Vitest suite.
- 195 of the 796 issues (25%) are there, plus 71 reliability issues. Most of them are `S3358`, `S4624`, `S6594` and `S7781` in CLI and report code.

Trade-off to flag: ui-baseline **is deployed**, as the hosted check in AAT (`apps/ui-baseline/helm`, health-checked in `job.smoke-test.yml`). Excluding it also drops its security hotspots and reliability analysis, not just maintainability. A narrower option is `sonar.issue.ignore.multicriteria` for maintainability rules only. That is more config to keep up and still hides reliability issues, so it is not recommended unless the team wants hotspots kept. **Decided: exclude it entirely** (see Decisions).

### Shared helper for `summary-builder.ts`: realistic, but only for some of the files
I checked all 38 `*summary-builder.ts` files:
- **8 walk the same hierarchy:** `courtLists → courtHouse.courtRoom → session → sittings → hearing → case/application`. They are `civil-daily-cause-list`, `family-daily-cause-list`, `civil-and-family-daily-cause-list`, `cop-daily-cause-list`, `iac-daily-list`, `et-list-common/et-summary-builder.ts`, `magistrates-public-list` and `magistrates-standard-list`. Their complexity comes almost entirely from six nested `for` loops. The per-case field mapping is simple in all of them except magistrates-standard.
- **`civil`, `family` and `civil-and-family` are byte-identical** (`diff` prints nothing). All three use `CauseListData` from `@hmcts/daily-cause-list-common`.
- `crown-advanced-pdda-list` has a different PDDA shape (`WarnedList.CourtLists → WithFixedDate/WithoutFixedDate → Fixture → Cases`). It does not fit the helper.
- The other ~27 builders are 1-28 lines and are not flagged.

**Decision:**
- Add one small generic walker to `@hmcts/list-types-common`, for example `flatMapHearings(courtLists, (hearing) => CaseSummary[])`. It should tolerate optional arrays (`?? []`), because the IAC and magistrates types have them, and use structural typing so each list type keeps its own model. The 8 builders then become a flat map over hearings, which takes each one well under 15.
- Move the identical civil/family/civil-and-family `extractCaseSummary` into `@hmcts/daily-cause-list-common`, and have the three packages re-export it with `export { ... } from`, which also fixes `S7763`.

This is a real deduplication, not speculative abstraction. **Do not** push the renderers, Excel generators or PDDA through this helper. They need context from every level (court room name, judiciary, session channel) and build nested view models, and a generic visitor with level callbacks would be harder to read than the loops it replaces. Refactor those locally, by extracting per-level mapping functions.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No API, database, Prisma schema, migration, template or locale changes are expected. The only config change is in `sonar-project.properties`, as part of the ui-baseline decision. No new libs are needed, and the one new shared helper goes into the existing `libs/list-types/common`.

### 2.1 Verified high-severity findings

| Issue | Finding | Fix |
|---|---|---|
| `S4123` `jurisdiction-management/service.ts:48, 64` | `validateJurisdictionFields` (line 150) is **synchronous and correctly typed** (`: ValidationError[]`). It is module-private, and its only callers are these two lines. The `await` is stray. | Remove the two `await`s. No signature change. `checkUniqueness` stays async. |
| `shell:S131` `apps/postgres/start.sh:13` | `case "$name" in ..*) continue ;; esac` skips the k8s `..data` symlink entries. It has no default branch. | Add `*) ;;` as an explicit no-op default. Also fix `shell:S1066` on line 17 by merging the nested `if`s into one condition: `{ [ -f ] \|\| [ -L ]; } && [ ! -d ]`. The script is `#!/bin/sh` (POSIX), so no `[[`. |
| `S2004` `crown-daily-list/src/excel/excel-generator.ts:54` | Six nested `flatMap` arrow functions build the rows. | Extract a module-private `buildCaseRow(courtHouse, courtRoomLabel, sitting, hearing, caseItem)` and a `buildSessionRows`. Keep the column order exactly as it is. Note that `hearingTime` is filled from `caseItem.timeMarkingNote` and `sittingAt` from `sitting.time`. That looks odd but is current behaviour and is kept as it is (decided). `excel-generator.test.ts` exists. |
| `S7761` (7) `filter-panel.ts:50-51`, `list-type-sensitivity.ts:7`, `search-autocomplete.ts:43, 51, 53, 54` | All of them read `data-*` attributes from `HTMLElement` (`target` is cast to `HTMLElement`, `locationInput` is `HTMLInputElement`). Each read uses either `\|\| default` or a falsy check. | Replace with `dataset.expandedIcon`, `dataset.collapsedIcon`, `dataset.listTypeSensitivity`, `dataset.locale`, `dataset.locationId`, `dataset.searchLabel` and `dataset.noResultsMessage`. `getAttribute` returns `null` and `dataset` returns `undefined`, so check that no caller compares against `null` (`preselectedLocationId`). |
| `S7768` (3) `filter-toggle.ts:94`, `search-autocomplete.ts:75, 78` | `insertAdjacentElement("afterend")` and `container.insertBefore(x, locationInput)`, where `container === locationInput.parentElement`. | Replace with `applyButton.after(container)` and `locationInput.before(label)` / `locationInput.before(wrapper)`. They are equivalent because the parent is the reference node's own parent. The tests in `search-autocomplete.test.ts` and `filter-toggle.test.ts` assert on the resulting DOM, not on spies. |

### 2.2 `S3776` targets (41 outside ui-baseline), with current Sonar coverage

Branch coverage below 90% means characterisation tests are needed first.

| PR | File:line (complexity) | Branch cov. |
|---|---|---|
| **A** list-types summary builders | `magistrates-standard-list/.../summary-builder.ts:30` (115) | 86.1% |
| | `magistrates-public-list/.../summary-builder.ts:14` (27) | 85.7% |
| | `civil-daily`, `family-daily`, `civil-and-family-daily` `summary-builder.ts:7` (28 each) | 100% |
| | `cop-daily-cause-list/.../summary-builder.ts:11` (21) | 87.5% |
| | `iac-daily-list/.../summary-builder.ts:9` (21) | **50%** |
| | `et-list-common/.../et-summary-builder.ts:6` (21) | 100% |
| | `crown-advanced-pdda-list/.../summary-builder.ts:23` (19). Local refactor: one `collectFixtureCases` used for both `WithFixedDate` and `WithoutFixedDate` | 85.7% |
| **B1** daily-cause-list renderers/excel | `daily-cause-list-common/src/rendering/renderer.ts:116` (17), `:158` (23) | 87.8% |
| | `daily-cause-list-common/src/excel/excel-generator.ts:134` (24) | 86.5% |
| | `cop-daily-cause-list/src/rendering/renderer.ts:15` (29) | 100% |
| | `et-daily-list/src/rendering/renderer.ts:13` (26) | **50%** |
| | `et-fortnightly-list/src/rendering/renderer.ts:48` (33) | **61.1%** |
| **B2** crown/magistrates renderers/excel | `crown-advanced-pdda-list/src/rendering/renderer.ts:10` (60) | 77.8% |
| | `crown-firm-list/src/rendering/renderer.ts:101` (16) | 82.2% |
| | `magistrates-public-list/src/excel/excel-generator.ts:23` (43) | 91.7% |
| | `magistrates-public-list/src/rendering/renderer.ts:98` (27) | 76.6% |
| | `magistrates-standard-list/src/excel/excel-generator.ts:22` (30) | 90.0% |
| | `magistrates-standard-list/src/rendering/renderer.ts:54` (19), `:89` (19) | 85.5% |
| **C** system-admin-pages | `reference-data-upload/validation/validation.ts:7` (81) | 95.7% |
| | `reference-data-upload/parsers/csv-parser.ts:23` (21) | 73.0% |
| | `audit-log/middleware.ts:239` `extractEntityInfo` (68), `:184` (17) | 85.9% |
| **D** apps/web verified pages | `subscription-confirmation-preview/index.ts:101` `postHandler` (69) | 73.4% |
| | `pending-subscriptions/index.ts:87` (56) | 83.7% |
| | `location-name-search/index.ts:18` (20) | 78.2% |
| **E** apps/web admin pages | `non-strategic-upload/index.ts:130` (25) | 88.9% |
| | `non-strategic-upload-summary/index.ts:70` (22) | 71.7% |
| | `audit-log-viewer/index.ts:13` (22) | 100% |
| **F** public-pages | `libs/public-pages/src/validation.ts:40` `validateForm` (22), plus `S1871` duplicate branch at :72 | **0%, no test file** |
| **G** backend libs | `libs/publication/src/processing/service.ts:630` (20), `:807` (24) | 84.0% |
| | `libs/notifications/src/notification/notification-service.ts:783` (30) | 80.4% |
| | `libs/api/src/blob-ingestion/validation.ts:19` (17) | 94.9% |
| | `libs/migration/src/reverse-users/planning.ts:29` (19), `writer.ts:31` (16) | 98.6% / 100% |
| | `libs/pdda-html-upload/src/s3/s3-upload-service.ts:5` (19) | **70.0%** |
| | `libs/test-support/src/routes/test-support/list-types.ts:36` (27) | 90.4% |

Refactor shapes:
- **Controllers (D, E):** dispatch on `action` to one private handler per action (`remove-location`, `remove-list-type`, `remove-case-subscription`, `change-version`, `confirm`). Split `confirm` further into `confirmCaseOnlySubscriptions`, `renderNoDataError` and so on.
- **Validators (C, F):** one function per field that returns that field's errors, concatenated in the original order.
- **`extractEntityInfo`:** one function per layer (explicit metadata, body name fields, id fields, ...). Each writes into the same `Map` in the original order.

### 2.3 PR sequence

| PR | Scope | Issues |
|---|---|---|
| 0 | `sonar-project.properties`: `apps/ui-baseline/**` added to `sonar.exclusions` and `sonar.test.exclusions`, (decided: exclude) | -195 |
| 1 | High, small: `S4123`, `shell:S131` + `shell:S1066`, `S2004` | 5 |
| 2 | High, `apps/web/src/assets/js`: `S7761`, `S7768`, plus `S4144` (`search-autocomplete.ts:198` duplicate function) and `S7785` `web.ts:32` (Accept, see 3) | 12 |
| 3-9 | `S3776` A, B1, B2, C, D, E, F, G (see 2.2) | 41 |
| 10 | "Can hide bugs": `S2486` (12), `S6551` (8, values stringified as `[object Object]`), `S5869` (2, duplicate characters in a regex character class) | 22 |
| 11 | `S7763` re-exports (65, nearly all `export { formatCaseSummaryForEmail, SPECIAL_CATEGORY_DATA_WARNING }` in list-types summary builders) | 65 |
| 12 | Mechanical: `S6594` (1), `S3863` (2), `S6582` (9), `S6606` (5) | 17 |
| 13 | Remaining small rules: `S7778` (17), `S7776` (15), `S7780` (5), `S4165` (7), `S6564` (5), `S6644` (3), `S7755` (2), `S7770` (2), `S4138`, `S4323`, `S6353`, `S6660`, `S7744`, `S7754`, `S7786`, `S7747`, `css:S1874`. Accept: `S7787` side-effect imports (5), `S6571` where `unknown` is deliberate. Fix `S107`: `startPublicationProcessing` (8 params) takes a single options object (decided) | ~75 |
| 14 | `S3358` nested ternaries, `apps/web` (17) | 17 |
| 15 | `S3358` libs (10: migration, magistrates-adult-court-list, web-core, test-support, publication, excel-generation, admin-pages) and `S4624` nested templates (9) | 19 |
| 16 | `S5976` `it.each` (51), split by package if the diff gets large (`apps/web` 12, `publication` 10, `web-core` 7, others) | 51 |
| 17 | `S5906` specific assertions (39: `apps/web` 19, `location` 16, others 4), `S1607` (1), `S8782` (1) | 41 |
| - | `S7503`, `S7781`, `S9072`, `S7758`, `S7773`: owned by #1898 and not picked up here, even if #1898 is still open when this ticket finishes | ~265 |
| - | `S9382`: nothing left to do (all REMOVED 2026-12-14, not by the team). Re-check at close-out | 0 |

## 3. Error Handling & Edge Cases

- **`S3776` refactors must keep output order.**
  - The reference-data validator builds errors row by row: row N's name, Welsh name, email and so on, then row N+1. Per-field helpers must still be called per row, not field by field across all rows.
  - In `extractEntityInfo`, the `Map` insertion order decides the order of the audit `details` string, and later layers deliberately overwrite earlier keys (`entityMap.set("name", ...)`). Keep both.
- **Ordered writes stay sequential.** `subscription-confirmation-preview` creates case subscriptions one at a time and treats `P2002` as already subscribed. That must not become `Promise.all`: the first non-`P2002` error has to stop the loop, as it does now, and parallel inserts would change which error surfaces. The same applies to `libs/migration/reverse-users/writer.ts`. Although `S9382` is gone, do not parallelise anything as a side effect of these refactors.
- **Session mutation and early returns.** The verified-page handlers create `req.session.emailSubscriptions` lazily and `delete` keys conditionally. Extracted handlers must keep the same mutations and the same redirect/render target for each action, including the `!req.user?.id → /sign-in` guard that runs first.
- **`S2486` (all 12 are `catch (_error)` with a fallback response, not empty blocks).** The fallback is intentional, but the error is lost. The fix is to log it, without sensitive data:
  - In `oauth-middleware.ts:50`, log the error name/code only, never the token or claims.
  - In the media-account pages, do not log applicant names or emails.
  - In `files/[filename].ts`, do not log the raw filename (it is user-supplied). Log only the error message.
  - In `blob-ingestion/validation.ts:122`, schema-compiler errors are worth logging.

  Where logging adds nothing, rename to `catch {` (optional catch binding) and mark Accepted. HTTP status codes and rendered fallbacks must not change.
- **`S4123`:** dropping `await` on a sync value does not change behaviour. `validateJurisdictionFields` is private and not mocked anywhere.
- **`S7761` `dataset` semantics.**
  - `dataset` only exists on `HTMLElement`, not on `Element` or `SVGElement`, so keep the existing casts.
  - A missing key gives `undefined`, not `null`. A key present with an empty value gives `""`, same as `getAttribute`. `\|\| default` behaves the same either way, but `=== null` checks would not.
  - The camelCase mapping matters: `data-no-results-message` becomes `dataset.noResultsMessage`.
- **`S7768`:** `before`/`after` need `ChildNode` support. That is fine for the browsers GOV.UK Frontend v5 runs JS in. Without JS, nothing changes.
- **`S7785` (top-level await) in `apps/web/src/assets/js/web.ts`:** turning a promise chain into top-level await in the browser bundle would block module evaluation and depends on the Vite build target. Accept it, with that reason. The Node scripts (`apps/crons/src/index.ts`, `seed.ts`, `seed-data.ts`, `migrate-subscriptions.ts`) can be converted if they are ESM entry points. Otherwise Accept them too.
- **`S7776` (`Set` over array):** only convert where the array is used solely for membership. `STEP_ORDER`-style arrays that are also iterated in order or indexed stay arrays. In `journey.ts:109`, convert the local `steps` to a `Set` and leave `STEP_ORDER` alone. Exported constants keep their type, or their consumers get checked.
- **`S6606` (`??=`):** all 5 are `if (!x) x = ...` on object or promise singletons (LaunchDarkly client, credentials, session namespaces). For these, `!x` and `x == null` are equivalent. Confirm each value can never be a falsy non-null value.
- **`S7786` (`Error` → `TypeError`):** `TypeError` is a subclass, so `toThrow(Error)` and `instanceof Error` still hold. Check any `error.name === "Error"` comparison.
- **`S7763` (`export ... from`):** if the file also uses the symbol locally, keep the `import` as well. Type-only symbols need `export type { X } from`.
- **For #1898 coordination (do not fix here):**
  - Removing `async` (`S7503`) changes the return type from `Promise<T>` to `T`. That breaks callers that chain `.then`/`.catch`, typed mocks using `mockResolvedValue`, and tests that `await` the result (which would then raise `S4123` in the test files).
  - Express 5 handles sync throws and rejected promises the same way, but check that simple-router does not assume a Promise.
  - `replaceAll` (`S7781`) throws a `TypeError` for a regex without the `g` flag. `replace(string)` replaces only the first match while `replaceAll(string)` replaces every one, so only convert global regexes.
  - `S6594`: `String.match` with a `g` flag returns all matches, while `exec` returns the first. Only convert non-global regexes.
- **`S5976` / `S5906` (test files):** keep the test count and test names meaningful. `it.each` needs a `%s`/`$name` title so failures still say which case failed. Keep AAA. Each PR states the test count before and after.

## 4. Acceptance Criteria Mapping

| Acceptance criterion | How it is met |
|---|---|
| No high severity maintainability issues remain in application code on `master` | PRs 1-9 close all 55 high issues outside ui-baseline. The 18 in ui-baseline are removed by PR 0 (excluded). Verify with the Sonar issues query filtered to `impactSeverities=HIGH`. |
| Each remaining medium or low issue is fixed or marked Accepted with a reason | PRs 10-17 fix or Accept by rule. The #1898-owned rules are closed by #1898. `S9382` is already closed. A final sweep lists any rule with remaining open issues and either fixes or Accepts each one. |
| The `apps/ui-baseline` decision is made and applied | Decision recorded on #1898 and #1899, and applied in PR 0 (exclude). |
| Refactors keep behaviour unchanged, `yarn test`, `yarn lint` and E2E pass, and complex functions have unit coverage before refactor | A characterisation-test commit comes before each `S3776` refactor. PR F creates `validation.test.ts` from scratch. CI is green on every PR. |
| Maintainability rating stays at A | It is A now (1.0). Check the rating after each merge. Removing debt cannot lower it. |

## 5. Test Scenarios

1. **Jurisdiction service:** the existing `service.test.ts` passes unchanged after the `await`s are removed. Validation errors are still returned before the uniqueness check.
2. **`start.sh`:** `sh -n apps/postgres/start.sh` and `shellcheck -s sh` pass. In a temp directory with a regular file, a symlink, a sub-directory and a `..data` entry, the loop exports the regular file and the symlink and skips the other two, both before and after the change.
3. **Crown daily Excel:** `excel-generator.test.ts` passes. Add an assertion on the full row array, including column order, for a fixture with two rooms, two sessions and two cases, if one is not already there.
4. **JS assets (S7761/S7768):** the existing tests for filter-panel, filter-toggle, list-type-sensitivity and search-autocomplete pass. Add tests for the custom `data-expanded-icon`/`data-collapsed-icon` glyphs, the default glyphs, and the `data-no-results-message`/`data-search-label` defaults, where these are not covered.
5. **Summary builders (PR A):** characterisation tests for the IAC (50%), COP and magistrates-public/standard uncovered branches go in first: missing optional arrays, a missing defendant or prosecutor, an empty hearing type, and applications. Unit tests for `flatMapHearings`: nested arrays, optional/undefined arrays, empty input. All 8 builders' existing tests pass unchanged.
6. **Renderers and Excel (PRs B1, B2):** characterisation tests go in first for `et-daily-list` (50%), `et-fortnightly-list` (61%), `crown-advanced-pdda-list` (78%), `magistrates-public-list` renderer (77%) and `crown-firm-list` (82%). Each pins the full rendered view model for a fixture that exercises the uncovered branches. Existing `*.njk.test.ts` template tests pass.
7. **System admin (PR C):** first add tests for `csv-parser` (73%: quoted fields, blank lines, BOM, header mismatch, whatever is uncovered) and for the uncovered `extractEntityInfo` branches. These must assert the exact `details` string and its order. Add a reference-data validation test that checks error order across a multi-row, multi-error file.
8. **Verified subscription pages (PR D):** characterisation tests for each POST `action` on `subscription-confirmation-preview` (73%). That covers session state after the action, the redirect target, the `confirm` paths (case-only, no data, no resolvable locations, success), and a `P2002` during case subscription followed by a non-P2002 error. Add equivalent tests for `pending-subscriptions` and `location-name-search`. The E2E subscription journeys pass.
9. **Admin upload pages (PR E):** characterisation tests for the uncovered `non-strategic-upload-summary` (72%) and `non-strategic-upload` branches. English only, no Welsh cases. The E2E non-strategic upload journey passes.
10. **Media account validation (PR F):** a new `libs/public-pages/src/validation.test.ts`. It needs one test per error branch of `validateForm`, for full name, email, employer, terms and file, in the order they are checked. It also needs a test that multiple fields produce errors in field order and a test that valid input gives no errors. Add it before the refactor and the `S1871` merge.
11. **Backend libs (PR G):** first add tests for `s3-upload-service` (70%), `notification-service.ts:783` (80%) and the uncovered branches of the `publication/processing/service.ts` functions. The existing suites pass.
12. **Swallowed exceptions (PR 10):** for each changed catch, a test asserts the same status and response as before and that the error is logged without sensitive fields (for example, the oauth log does not contain the token). Add `S6551` tests that show the value is now formatted (for example, the `locationReferenceId` in `provenance-handlers.ts:209`).
13. **Mechanical, small-rule and readability PRs (11-15):** existing tests and `yarn lint` pass. Add a unit test wherever a rule change touches a branch (`S7776`, `S6606`, `S5869` regex inputs, `S3358` ternary branches) that is not covered yet.
14. **Test-file PRs (16, 17):** the test count before and after is recorded in the PR, and coverage does not drop.
15. **Sonar verification:** after each merge, re-run the public issues query for that rule and confirm the targeted keys are closed or Accepted.

## Decisions (resolved 2026-12-30)

The open questions from planning have been answered:

1. **ui-baseline:** exclude it entirely. Add `apps/ui-baseline/**` to `sonar.exclusions` and `sonar.test.exclusions` in PR 0. This also drops its hotspot and reliability analysis, which is accepted. Apply the same decision on #1898.
2. **#1898 overlap:** #1898 owns `S7503`, `S7781`, `S9072`, `S7758` and `S7773`. This ticket does not pick them up, even if it finishes first.
3. **`S9382`:** the team did not remove the rule. The issues were closed as REMOVED on SonarCloud's side. Nothing to fix now, but re-check at close-out in case they reopen.
4. **Accepted issues:** record them only in the Sonar comment and the PR description. No extra register.
5. **Crown daily Excel columns:** keep the current mapping ("Sitting at" from `sitting.time`, "Hearing time" from `caseItem.timeMarkingNote`). The `S2004` refactor must not change it.
6. **`S107` `startPublicationProcessing`:** refactor to a single options object. It is module-private in `libs/api/src/blob-ingestion/repository/service.ts` with two callers in the same file (lines 53 and 90), so the change stays inside that file and its `service.test.ts`.
7. **Summary-builder consolidation:** approved. Add `flatMapHearings` to `@hmcts/list-types-common` and move the identical civil/family/civil-and-family `extractCaseSummary` into `@hmcts/daily-cause-list-common`.

## CLARIFICATIONS NEEDED

None outstanding.
