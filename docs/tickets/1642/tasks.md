## Implementation Tasks

### PR 1: Welsh month names on the SJP press page (not blocked)

- [x] In `apps/web/src/pages/(list-types)/sjp-press-list/index.ts`, import `formatDisplayDate` from `@hmcts/list-types-common`. After pagination, map the cases to add `formattedDateOfBirth`: `formatDisplayDate(c.dateOfBirth, locale)` when it parsed, otherwise `null`. Type `dateOfBirth` on the case interface.
- [x] Pass `locale` into `buildListMetadata` and add `contentDateText` and `publishedDateText`, both from `formatDisplayDate`. Keep `publishedAt` for `time12`.
- [x] In `sjp-press-list.njk`, line 36 uses `list.contentDateText` and line 37 uses `list.publishedDateText` (the time keeps `time12`). Line 198 uses `case.formattedDateOfBirth`, falling back to `case.rawDateOfBirth or ''`. Leave the age-joining logic unchanged.
- [x] In `sjp-press-list.njk.test.ts`, add `list.contentDateText` and `list.publishedDateText` to `baseData` for each locale. Add `formattedDateOfBirth: "15 March 1985"` to the `buildCase` defaults, and set it to `null` wherever `dateOfBirth: null` is used. Remove the `date` stub if nothing uses it any more.
- [x] Template test, English: the header line contains the English `contentDateText` and `publishedDateText` (Scenario 1).
- [x] Template test, Welsh: the header line contains the Welsh `contentDateText` and `publishedDateText`, e.g. `15 Ionawr 2026`. Extend the test at line 672 (Scenario 1).
- [x] Template test, Welsh: `formattedDateOfBirth: "1 Ionawr 1990"` with age `"35"` renders `1 Ionawr 1990 (35)` (Scenario 1).
- [x] Template test, Welsh: `formattedDateOfBirth: null` with `rawDateOfBirth: "unknown"` renders `unknown (35)` (Scenario 1).
- [x] Template test, Welsh: no date of birth with age `"40"` renders `(40)` (Scenario 1, empty date of birth).
- [x] In `index.test.ts`, check `formattedDateOfBirth` is `"1 January 1990"` for `en` and `"1 Ionawr 1990"` for `cy` when `dateOfBirth: new Date(1990, 0, 1)`, and `null` when `dateOfBirth` is `null` (Scenario 1).
- [x] In `index.test.ts`, check `list.contentDateText` and `list.publishedDateText` use English month names for `en` and Welsh ones for `cy` (Scenario 1).
- [x] In the `"should support Welsh language @nightly"` test in `e2e-tests/tests/sjp-press-list.spec.ts`, assert `22 Awst 1990 (34)` (Jane Doe) and `unknown (29)` (Alice Brown). Also assert that the "Rhestr ar gyfer" line contains today's date from `toLocaleDateString("cy-GB", { day: "numeric", month: "long", year: "numeric" })`. Keep the Axe check (Scenario 1).
- [x] Run `yarn test`, `yarn lint:fix` and the SJP press E2E spec locally.

### PR 2: `dd/MM/yyyy` schema validation (unblocked 2026-12-14: format taken as `dd/MM/yyyy` from PIP evidence and SJP tickets; OG data check still to run before prod)

- [x] ~~Get either the feed owner's confirmation or a clean pre-merge data check (Clarification 1).~~ Decided 2026-12-14 to proceed on PIP evidence; the data check moves to before prod (next task).
- [x] Before prod (not blocking this PR): validate OG SJP press payloads, and STG SJP press artefacts still displayed, against the new schema. Use the `validatePayload` path on `feat/1484-migration-publications`, or an equivalent read-only script that isn't committed. Record the counts in the PR, along with the deliberate divergence from OG's schema (Scenario 4). **Done 2026-12-14:** read-only check of OG staging (173 publications, 10 SJP press lists): all 1,508 `dateOfBirth` values are `dd/MM/yyyy`, 26 accused have none, 0 fail the new pattern. One list (`ef2f8009…`) fails the existing no-markup rule on `/document/version`, unrelated to this change. OG prod data is still unchecked.
- [x] In `libs/list-types/sjp-press-list/src/schemas/sjp-press-list.json`, replace the `dateOfBirth` `pattern` with an `allOf` that keeps the no-markup pattern and adds `^(\\d{2}/\\d{2}/\\d{4})?$`. Change `examples` to `["01/01/1901"]`.
- [x] In `json-validator.test.ts`, add valid cases for `13/01/1990`, `""`, a missing `dateOfBirth`, and `31/02/1990`. Clone with `JSON.parse(JSON.stringify(VALID_DATA))` (Scenario 2).
- [x] In `json-validator.test.ts`, add one rejected-case `it` each for `unknown`, `01/02/90`, `01-02-1990`, `1990-01-13T00:00:00Z`, `1990-01-13`, `" "` and `<b>01/01/1990</b>` (Scenario 3).
- [x] Check that `libs/list-types/common/src/validation/list-type-validator.test.ts` still routes `SJP_DELTA_PRESS_LIST` to `@hmcts/sjp-press-list` (Scenario 3).
- [x] Update the E2E fixture in `e2e-tests/tests/sjp-press-list.spec.ts`: change `1985-05-15` → `15/05/1985`, `1982-03-10` → `10/03/1982` and `unknown` → `31/02/1990`. Update the comment at line 20 and change the English and Welsh assertions to `31/02/1990 (29)` (Scenario 2).
- [x] If the pre-merge check finds non-conforming OG payloads, raise a follow-up for a migration transform or exclusion (the #1807 pattern). Don't do it in this PR (Scenario 4). Not needed: no non-conforming payloads found.
- [x] Run `yarn test`, `yarn lint:fix` and the SJP press E2E spec locally.
