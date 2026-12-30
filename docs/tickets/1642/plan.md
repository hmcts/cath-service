# Technical Plan: #1642 SJP press lists: validate `dateOfBirth` at upload and show Welsh month names

## 1. Technical Approach

The ticket has two parts that ship separately:

| Part | Status | Ships as |
|---|---|---|
| A. Welsh month names on the web page: the date-of-birth row, the "List for" date and the "Published" date | Not blocked | PR 1 |
| B. `dd/MM/yyyy` (or empty) pattern on `dateOfBirth` in the schema | **Blocked** until the feed format is confirmed (Clarification 1) | PR 2, raised only after confirmation |

PR 1 doesn't depend on PR 2, so it can merge first. PR 2 is written against master after PR 1.

### Findings from the code

- **There is only one SJP press schema.** `SJP_DELTA_PRESS_LIST` has no schema of its own. `resolveListTypePackageName` maps `sjp-delta-press-list` to `sjp-press-list` (`libs/list-types/common/src/validation/list-type-package.ts`), so both list types are validated by `validateSjpPressList` against `libs/list-types/sjp-press-list/src/schemas/sjp-press-list.json`. `list-type-validator.test.ts` (around line 302) already covers this mapping. The `sjp-delta-press-list` page re-exports the `sjp-press-list` controller, so one controller and one template cover both pages.
- **A locale-aware formatter already exists.** `formatDisplayDate(date, locale)` in `libs/list-types/common/src/rendering/date-formatting.ts` returns `toLocaleDateString("cy-GB" | "en-GB", { day: "numeric", month: "long", year: "numeric" })`. It is exported from `@hmcts/list-types-common`, which the SJP press controller already imports. The IAC, UTIAC JR, RCJ, SIAC, B&PD and magistrates renderers already use it to format `contentDate`, and `date-formatting.test.ts` already checks `"15 Ionawr 2026"` for `cy`. **No new formatter is needed.**
- **Node's Intl gives correct Welsh month names.** On Node v24.22.3 (ICU 79.1, the `.nvmrc` version), `toLocaleDateString("cy-GB", …)` gives Ionawr, Chwefror, Mawrth, Ebrill, Mai, Mehefin, Gorffennaf, Awst, Medi, Hydref, Tachwedd and Rhagfyr. Luxon `setLocale("cy")` gives the same result. Other list types already use `cy-GB` in deployed environments.
- **How the dates are rendered now.**
  - Date of birth: `extractPressCases` (`libs/list-types/common/src/sjp/json-parser.ts`) returns `dateOfBirth: Date | null` (local midnight, from `parseDateOfBirth`) and `rawDateOfBirth: string | null` (trimmed; blank counts as missing). The template (`sjp-press-list.njk:198`) does `(case.dateOfBirth | date) if case.dateOfBirth else (case.rawDateOfBirth or '')`. The #1366 fallback is the `rawDateOfBirth` branch.
  - Header dates: lines 36-37 render `list.contentDate | date` and `list.publishedAt | date`.
  - The global `date` filter (`libs/web-core/src/middleware/govuk-frontend/filters/date.ts`) is English only (`en-GB`).
  - Age: the feed sends `age`; it is never calculated from the date of birth.

### Is the feed's `dateOfBirth` format already established anywhere? (Clarification 1)

Nothing **enforces** it, and nothing in this repo **documents** it. I checked:

| Where | What it says |
|---|---|
| Our schema (`sjp-press-list.json:207`) | Free text with the no-markup pattern only. Example `01-01-1901`. |
| OG CaTH schema (`hmcts/pip-data-management` `src/main/resources/schemas/single_justice_procedure_press.json:234`, fetched today) | The same: free text, no-markup pattern, `01-01-1901` example. OG never checked the format either. |
| OG CaTH web (`hmcts/pip-frontend` `SjpPressListService.ts:139-141`) | `DateTime.fromISO(dob.split('/').reverse().join('-'))`. This **assumes** `dd/MM/yyyy`; anything else shows "Invalid DateTime". |
| OG CaTH PDF and Excel (`SjpPressListFileConverter`, `sjpPressList.html`) | Print the value as sent, so they assume nothing. |
| OG CaTH fixtures (`pip-data-management` integration `sjpPressList.json`, `sjpPressListWithNewLines.json`; `pip-frontend` mocks) | All `dd/MM/yyyy` (`01/01/1800`, `01/01/1801`, `01/01/1980`). One is `"01/01/\r\n1800"`, a newline-handling test. |
| Our parser (`parseDateOfBirth`, #1366) | Accepts `d/M/yyyy`, `yyyy-MM-dd` and `d-M-yyyy` defensively, so it doesn't assume one format. |
| Our fixtures | `apps/ui-baseline/fixtures/payloads/sjp-press-list.json` and `sjp-delta-press-list.json` use `dd/MM/yyyy`. `e2e-tests/tests/sjp-press-list.spec.ts` mixes `yyyy-MM-dd`, `dd/MM/yyyy` and `unknown`. |
| API docs (`docs/api/openapi.yaml`, generated publisher document) | Nothing on `dateOfBirth`. |
| #1366 plan, open question 1 | Reached the same conclusion: "almost certainly `dd/MM/yyyy`", but only a real payload or the feed owner can confirm it. |

**Conclusion:** the evidence is circumstantial. OG's web page would have shown "Invalid DateTime" on every press list if the feed sent anything else. That is strong evidence, but it isn't a check, so Clarification 1 stays open.

There is one concrete check we can run with existing tooling. The OG publication migration (`origin/feat/1484-migration-publications`, `libs/migration/src/publications/file-verification.ts` `validatePayload`) validates every OG payload against our schemas through `validateListTypeJson`, and #1807 already ran that analysis over OG staging data. Running it, or an equivalent read-only validation, over OG SJP press payloads with the PR 2 schema would show whether any real payload breaks the new pattern. That is evidence from real feed data, not fixtures.

Related point: #1807 aligned AI CaTH's schemas with OG's on the principle that "source systems publish to AI CaTH exactly as they publish to OG CaTH". PR 2 deliberately makes AI CaTH stricter than OG for this one field, like the no-markup rules #1807 kept. Record that in the PR description.

### How stored lists are handled in other contexts (former Clarification 3, now decided)

What happens to already-stored data, path by path:

| Path | Re-validates stored JSON? | Effect of tightening the schema |
|---|---|---|
| Web pages, all list types | **Yes.** Every JSON list type controller validates on view. `createListTypeHandler` / `createSimpleListTypeHandler` in `apps/web/src/pages/(list-types)/list-type-handler.ts` call `validate(jsonData)` and return 400 on failure. SJP press does the same in `isValidPressList`. | A stored list that breaks the new rule gives a 400 page until it expires or is superseded. |
| PDF and Excel | No. They are generated once at upload (`libs/publication/src/processing/service.ts`, `SJP_PRESS_LIST` / `SJP_DELTA_PRESS_LIST` entries) and served as stored files. | None. |
| Subscription emails | No schema validation. `notification-service.ts` only checks the event shape. | None. |
| Re-upload or supersede | A new upload for the same court, date and list type replaces the old artefact (`libs/publication/src/repository/queries.ts`). | If a new upload is rejected, the previous list stays live. |
| Expiry | The `expired-artefacts` cron (`apps/crons/src/expired-artefacts.ts` → `archiveExpiredArtefacts`) archives and deletes artefacts once `displayTo` has passed. | This limits how long an old non-conforming list can exist. |
| Reprocessing or backfill | None. Nothing re-validates or regenerates stored artefacts. | None. |

Precedents:
- **#1807** tightened 31 schemas (fields made required again, the SJP party rule restored). It shipped with no reprocessing of stored artefacts. It handled non-conforming OG data only on the migration path (transforms, then re-validate), and kept new uploads strictly validated.
- **#1184** changed generated output and stated "Existing artefacts keep their old Excel until they are republished. There is no backfill."
- **#1394** loosened a schema regex because live uploads got 400s. That is the risk Clarification 1 guards against.

**Decision for PR 2, following the existing pattern:**
1. Keep view-time validation as it is. Every list type does this, and changing it for SJP alone would be inconsistent and out of scope.
2. No data migration or backfill of stored artefacts, matching #1807 and #1184.
3. The risk window is small. There is no production deployment (CLAUDE.md), so only local and STG can hold old lists. Each one disappears when it is superseded by the next feed upload or archived after `displayTo`.
4. Before merging, run the read-only check from Clarification 1 against OG SJP press payloads, and against STG SJP press artefacts that are still displayed. Record the result in the PR. This checks the feed format and the stored-list risk in one step.
5. If `feat/1484-migration-publications` merges first, any OG SJP payload that breaks the new pattern will fail migration validation. If the check finds such payloads, add a transform to `payload-transforms.ts` (or exclude them) as #1807 did. That is a migration-path change, not part of this ticket.

### Design decision for PR 1: format in the controller, not the global `date` filter

The controller formats the three dates with `formatDisplayDate(..., locale)`:
- `cases[].formattedDateOfBirth`: `string | null`, `null` when `dateOfBirth` didn't parse.
- `list.contentDateText` and `list.publishedDateText`.

The template uses these instead of `| date`. The time after "at" keeps the `time12` filter (`9am`), which is unchanged and outside this ticket.

Rejected alternative: add a `locale` argument to the global `date` filter. It is used in 25 templates, and the template test replaces it with an English-only stub, so that test couldn't prove the Welsh output. Formatting in the controller matches how the other list types format `contentDate`.

### Design for PR 2: schema pattern

JSON Schema allows one `pattern` per subschema, so use `allOf` to keep the no-markup check alongside the new pattern. The pattern also accepts an empty string, because the schema default is `""` and the parser treats a blank date of birth as missing:

```json
"dateOfBirth": {
  "description": "Date of birth of the individual",
  "title": "Date Of Birth",
  "type": "string",
  "examples": ["01/01/1901"],
  "default": "",
  "allOf": [
    { "pattern": "^(?!(.|\\r|\\n)*<[^>]+>)(.|\\r|\\n)*$" },
    { "pattern": "^(\\d{2}/\\d{2}/\\d{4})?$" }
  ]
}
```

`yyyy-MM-dd` is **not** accepted. `dateOfBirth` stays optional. The parser (`parseDateOfBirth`) is **not** changed: it must still read stored lists until they expire.

## 2. Implementation Details

TEMPLATE SOURCE: n/a — this changes an existing page (SJP press list) and its schemas; no new template is migrated or written.

No API, database, migration or seed changes. No new packages. No new locale keys. The age suffix stays `(35)` in both languages.

### PR 1: Welsh display (not blocked)

| File | Change |
|---|---|
| `apps/web/src/pages/(list-types)/sjp-press-list/index.ts` | Import `formatDisplayDate` from `@hmcts/list-types-common`. After `paginateCases`, map each case to `{ ...c, formattedDateOfBirth: c.dateOfBirth ? formatDisplayDate(c.dateOfBirth, locale) : null }`. In `buildListMetadata`, which now takes `locale`, add `contentDateText: formatDisplayDate(artefact.contentDate, locale)` and `publishedDateText: formatDisplayDate(publishedAt, locale)`. Keep `publishedAt` for `time12`. Type `dateOfBirth` on the local `PressCase` interface (or use `SjpCasePress`). |
| `apps/web/src/pages/(list-types)/sjp-press-list/sjp-press-list.njk` | Line 36: `{{ list.contentDateText }}`. Line 37: `{{ list.publishedDateText }} {{ at }} {{ list.publishedAt \| time12 }}`. Line 198: `{% set dobText = case.formattedDateOfBirth if case.formattedDateOfBirth else (case.rawDateOfBirth or '') %}`. The age-joining logic is unchanged. |
| `apps/web/src/pages/(list-types)/sjp-press-list/sjp-press-list.njk.test.ts` | `baseData` gains `list.contentDateText` and `list.publishedDateText` (English values by default, Welsh when the `cy` locale is passed). `buildCase` gains `formattedDateOfBirth: "15 March 1985"`. Cases with `dateOfBirth: null` also set `formattedDateOfBirth: null`. Add header-date assertions to `"should render the content date and published date line"` and the Welsh test at line 672, plus Welsh date-of-birth tests. Keep the `time12` stub. The `date` stub can go once nothing in this template uses `date`. |
| `apps/web/src/pages/(list-types)/sjp-press-list/index.test.ts` | Using the real `formatDisplayDate`, assert what `res.render` receives: `formattedDateOfBirth` (en `1 January 1990`, cy `1 Ionawr 1990`, `null` when unparsed), and `list.contentDateText` / `list.publishedDateText` in both languages. |
| `e2e-tests/tests/sjp-press-list.spec.ts` | In `"should support Welsh language @nightly"` (line 208), assert `22 Awst 1990 (34)` (Jane Doe), `unknown (29)` (Alice Brown), and that the "Rhestr ar gyfer" / "Cyhoeddwyd" line contains today's date with its Welsh month name. Build the expected string with `toLocaleDateString("cy-GB", …)` because the content date is dynamic. |

### PR 2: Schema validation (blocked on Clarification 1)

| File | Change |
|---|---|
| `libs/list-types/sjp-press-list/src/schemas/sjp-press-list.json` (line 207) | The `allOf` above, with `examples` set to `["01/01/1901"]`. |
| `libs/list-types/sjp-press-list/src/validation/json-validator.test.ts` | Valid: `13/01/1990`, `""`, missing, `31/02/1990` (matches the pattern; the #1366 display fallback handles it). Rejected, one `it` each: `unknown`, `01/02/90`, `01-02-1990`, `1990-01-13T00:00:00Z`, `1990-01-13`, `" "` (whitespace only), `<b>01/01/1990</b>`. Optional: a test that the schema example is `01/01/1901`. |
| `e2e-tests/tests/sjp-press-list.spec.ts` (lines 19-23, 166-170 and the Welsh test) | John `1985-05-15` → `15/05/1985`. Bob `1982-03-10` → `10/03/1982`. Alice `unknown` → `31/02/1990`, which still checks "shown as sent". Update the comment at line 20 and the en and cy assertions to `31/02/1990 (29)`. |
| Pre-merge check (no code) | Validate OG SJP press payloads, and STG SJP press artefacts still displayed, against the new schema. Record the counts in the PR. |
| `apps/ui-baseline/fixtures/payloads/sjp-*press-list.json` | No change. Already `dd/MM/yyyy`. |
| Parser, PDF, Excel, notification tests | No change. They don't run the schema, or they mock `validateSjpPressList`. |

## 3. Error Handling & Edge Cases

**PR 1**
- **Unparseable date of birth** (`unknown`, `31/02/1990`): `formattedDateOfBirth` is `null`, so the value is shown as sent in both languages and still escaped (existing `<b>x</b>` test).
- **Empty or missing date of birth**: `normaliseRawDateOfBirth` turns `""` or whitespace into `null`, so `dateOfBirth` and `rawDateOfBirth` are both `null` and `dobText` is `''`. The row shows `(age)` when there is an age and is empty otherwise. `age` comes from the feed as an integer and is only shown when truthy, so `(NaN)` can't appear. Existing tests "render an empty date of birth…" and "render the age alone…" cover this. Add a Welsh variant of the age-only case.
- **Pre-existing behaviour, not changed:** `determineListType` looks at the first hearing's accused. If that accused has no date of birth (including `""`), the list counts as "public" and the press page returns 404. This is noted only; it is outside this ticket.
- **Timezone**: `parseDateOfBirth` builds a local-midnight Date. `formatDisplayDate`, `time12` and the current `date` filter all format in the process timezone, so dates are formatted exactly as they are today. Don't add `timeZone: "UTC"`.
- **Locale other than `en`/`cy`**: `formatDisplayDate` falls back to `en-GB`.
- **Filtering and pagination**: format after `paginateCases`, at most 1000 cases.

**PR 2**
- **Stored lists**: handled by the decision in section 1. View-time 400s are possible only on local or STG until the list is superseded or expires. The pre-merge check counts them.
- **Empty string** passes. **Whitespace only** (`" "`) and padded values (`" 13/01/1990"`) are rejected by the anchored pattern, although the parser would trim them. That's acceptable unless the pre-merge check finds them in real data.
- **Impossible dates** (`31/02/1990`) pass the pattern, as the ticket accepts. They are shown as sent.
- **OG newline fixture** `"01/01/\r\n1800"` would be rejected. It is a PIP test of newline handling, not feed data. Watch for it in the pre-merge check.
- **Error message**: blob ingestion names the field (`/courtLists/0/.../dateOfBirth: must match pattern …`). Manual upload doesn't, which is accepted.
- **`allOf` errors**: with `allErrors: true`, one value can give two pattern errors. Tests assert `errors.length > 0`, not an exact count.

## 4. Acceptance Criteria Mapping

| AC | How it's met | Verified by |
|---|---|---|
| `dd/MM/yyyy` (`13/01/1990`) passes | `allOf` pattern | `json-validator.test.ts` (PR 2) |
| `unknown`, `01/02/90`, `01-02-1990`, date-time rejected | Anchored `^(\d{2}/\d{2}/\d{4})?$`; `yyyy-MM-dd` also rejected | One `it` per value (PR 2) |
| Missing `dateOfBirth` still accepted (also `""`, as agreed) | Not in any `required` array; the pattern allows empty | `json-validator.test.ts` missing and `""` cases (PR 2) |
| Schema example is `01/01/1901` | `examples` edited | Schema diff, optional test (PR 2) |
| `json-validator.test.ts` covers valid and rejected | As above | `yarn test` (PR 2) |
| English date of birth `1 January 1990 (35)` | `formatDisplayDate(…, "en")` | `index.test.ts`; existing template test `15 March 1985 (39)`; E2E English assertions |
| Welsh date of birth `1 Ionawr 1990 (35)` | `formatDisplayDate(…, "cy")` | `index.test.ts`; new Welsh template test; E2E `22 Awst 1990 (34)` |
| Unparseable date of birth shown as sent in both languages | `formattedDateOfBirth: null` → `rawDateOfBirth` | Template tests (en existing, cy new); E2E `unknown (29)` en and cy |
| Template test covers the Welsh case | New tests under `Welsh rendering` | `sjp-press-list.njk.test.ts` |
| *(added scope)* "List for" and "Published" dates use Welsh month names on `?lng=cy` and are unchanged in English | `list.contentDateText` / `list.publishedDateText` via `formatDisplayDate` | `index.test.ts` en and cy; template header tests en and cy; E2E Welsh header assertion |

## 5. Test Scenarios

One scenario per journey. Validation, Welsh and accessibility checks go inside each journey.

1. **Press user views a press list in English, then Welsh (PR 1; E2E and unit).** In English, the header shows "List for <d Month yyyy>" and "Published <d Month yyyy> at <time>", and the date-of-birth rows show `15 May 1985 (40)`, `22 August 1990 (34)` and `unknown (29)`. With `?lng=cy`, the header shows "Rhestr ar gyfer" and "Cyhoeddwyd" with Welsh month names, and the rows show `15 Mai 1985 (40)`, `22 Awst 1990 (34)` and `unknown (29)`. Name, reference, address and prosecutor are unchanged. Axe passes on both. Unit: the controller output in en and cy; the template renders Welsh dates of birth, the Welsh fallback, Welsh age-only, and Welsh header dates.
2. **Publisher uploads a valid press list (PR 2; E2E via the existing `beforeAll` upload, plus unit).** `dd/MM/yyyy`, `""`, missing and `31/02/1990` dates of birth are all accepted and render as in scenario 1.
3. **Publisher uploads a press list with an unreadable date of birth (PR 2; unit; error path).** `unknown`, `01/02/90`, `01-02-1990`, `1990-01-13T00:00:00Z`, `1990-01-13`, whitespace-only and a value with markup are each rejected. `SJP_DELTA_PRESS_LIST` goes through the same validator (existing `list-type-validator.test.ts` mapping test still passes).
4. **Stored and real data against the tightened schema (PR 2; pre-merge check; error path not in the ACs).** Validate OG SJP press payloads and STG SJP press artefacts that are still displayed against the new schema. Expected: no failures. Any failure is either listed with an expiry date (STG) or handled on the migration path (OG).

## 6. CLARIFICATIONS NEEDED

1. **Feed format confirmation (blocks PR 2).** Nothing in this repo or in OG CaTH enforces or documents the format of the SJP feed's `dateOfBirth`. OG's schema is free text, and only OG's web page assumes `dd/MM/yyyy` (see section 1). Before PR 2 merges, we need either the SJP feed owner's confirmation or a clean run of the pre-merge check over real OG SJP press payloads. Which one should we rely on, and who owns running the OG data check?
