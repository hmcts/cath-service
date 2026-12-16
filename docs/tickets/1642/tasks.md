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

### PR 2: `dd/MM/yyyy` schema validation (dropped 2026-12-16)

- [x] Dropped after review on #2074: the SJP press schema must match OG CaTH's `single_justice_procedure_press.json`, which has no `dateOfBirth` format check (example `01-01-1901`). The schema, validator and validator tests are back to master. E2E fixtures use `dd/MM/yyyy` and keep `unknown` for the display fallback.
- [ ] Follow-up, if wanted: agree a `dateOfBirth` format with the SJP feed owner and change OG and AI CaTH schemas together. OG staging data (2026-12-14): all 1,508 values were `dd/MM/yyyy`. OG prod is unchecked.
