# Technical Plan: #1916 ET Daily List court house address has extra line breaks

## 1. Technical Approach

### Strategy
This is a template-only bug fix, the same as #1190 (family, on master) and #1400 (civil and civil & family, PR #1915, still open). Apply the `addressParts` pattern to both ET Daily List templates:

1. Build a list of the non-empty court house address parts: every `line`, then `town`, `county`, `postCode`.
2. If the list has entries, print them in one container with `<br>` only between entries (`{% if not loop.last %}<br>{% endif %}`).

Reference implementations:
- Web: `apps/web/src/pages/(list-types)/family-daily-cause-list/family-daily-cause-list.njk` lines 77-90 (master), and `civil-daily-cause-list.njk` in PR #1915.
- PDF: `libs/list-types/family-daily-cause-list/src/pdf/pdf-template.njk` (master), and `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk` in PR #1915.

### Decision: do the optional PDF change
Recommended: yes. Reasons:
- The change is about 15 lines in one template, and the test file has to be created anyway to cover the web AC pattern. The PDF test is a near copy of the civil PDF test in #1915.
- After #1915 merges, ET would be the only daily-list PDF still emitting a trailing `<br>`. Keeping all eight address blocks identical makes the later shared-macro ticket a mechanical swap with no behaviour change.
- It also stops the PDF rendering an empty `<div class="address">` when every part is empty, matching the civil and family PDFs.
- Risk is low. #1400 showed the civil PDFs render pixel-identical before and after the same change, because Chromium does not draw a trailing `<br>`.

### Key considerations
- **Autoescaping is kept.** Each part is printed with `{{ part }}`. Do not use `join("<br>") | safe`. Both the web env and the PDF env (`configureNunjucks` in `libs/list-types/common/src/pdf/pdf-utilities.ts`) use `autoescape: true`, and so does `createTestEnvironment`.
- **Wrapper markup stays the same.** On the web page each court list is wrapped in `<div class="govuk-!-margin-bottom-6">` with `<h2 class="govuk-heading-l">{{ t.venue }} {{ courtHouseName }}</h2>`. Unlike civil, the wrapper and heading render whether or not `courtHouseAddress` exists. Only the markup inside `{% if courtHouse.courtHouseAddress %}` changes.
- **Paragraph spacing.** The old per-part paragraphs used `govuk-!-margin-bottom-2`. The AC asks for a plain `<p class="govuk-body">`, so the address gets the standard `govuk-body` bottom margin before the wrapper's `margin-bottom-6`. This matches the civil pages in #1915 (family keeps `govuk-!-margin-bottom-2` because of its `site-header` styling). See Clarification 3.
- **Data shape.** `courtHouseAddress` uses the schema's `$defs/address`: `line: string[]`, `town`, `county`, `postCode` as strings, none required. `courtHouse` requires only `courtHouseName` and `courtRoom`, so `courtHouseAddress` may be absent. The renderer (`libs/list-types/et-daily-list/src/rendering/renderer.ts`) passes `courtLists` through unchanged, so the template sees the raw address. `(address.line or [])` covers a missing `line`.
- **Table search JS is not affected.** `apps/web/src/assets/js/table-search.ts` filters `tbody tr` and highlights text nodes under `#court-lists-container`. Text nodes split by `<br>` still highlight as before.
- **Line numbers checked against the current branch.** Web `et-daily-list.njk:49-64` (the `{% if %}` block; wrapper `<div>` on line 47, heading on line 48). PDF `pdf-template.njk:40-49` (the `{% if %}` and `<div class="address">` block).

## 2. Implementation Details

TEMPLATE SOURCE: n/a

There are no API, controller, renderer, schema, locale or database changes, and no migration. No new page or content, so `libs/list-types/et-daily-list/src/locales/en.ts` and `cy.ts` do not change.

### Files to change

| File | Change |
|---|---|
| `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk` | Replace lines 49-64 (per-part `<p class="govuk-body govuk-!-margin-bottom-2">`) with the `addressParts` block below |
| `libs/list-types/et-daily-list/src/pdf/pdf-template.njk` | Replace lines 40-49 (`<div class="address">` with a `<br>` after each part) with the `addressParts` block below |
| `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk.test.ts` | **New.** Web template tests |
| `libs/list-types/et-daily-list/src/pdf/pdf-template.njk.test.ts` | **New.** PDF template tests |
| `libs/list-types/et-daily-list/package.json` | Add `"@hmcts/test-support": "workspace:*"` to `devDependencies` (civil has it; ET does not), then run `yarn install` |

`apps/web` already depends on `@hmcts/test-support`.

### Web markup (`et-daily-list.njk`)

```njk
      <div class="govuk-!-margin-bottom-6">
        <h2 class="govuk-heading-l">{{ t.venue }} {{ courtHouse.courtHouseName }}</h2>
        {% if courtHouse.courtHouseAddress %}
          {% set address = courtHouse.courtHouseAddress %}
          {% set addressParts = [] %}
          {% for part in (address.line or []).concat([address.town, address.county, address.postCode]) %}
            {% if part | length %}
              {% set addressParts = (addressParts.push(part), addressParts) %}
            {% endif %}
          {% endfor %}
          {% if addressParts | length %}
            <p class="govuk-body">
              {% for part in addressParts %}
                {{ part }}{% if not loop.last %}<br>{% endif %}
              {% endfor %}
            </p>
          {% endif %}
        {% endif %}
      </div>
```

### PDF markup (`pdf-template.njk`)

```njk
    <div class="court-section">
      <h2>{{ t.venue }} {{ courtHouse.courtHouseName }}</h2>
      {% if courtHouse.courtHouseAddress %}
        {% set address = courtHouse.courtHouseAddress %}
        {% set addressParts = [] %}
        {% for part in (address.line or []).concat([address.town, address.county, address.postCode]) %}
          {% if part | length %}
            {% set addressParts = (addressParts.push(part), addressParts) %}
          {% endif %}
        {% endfor %}
        {% if addressParts | length %}
          <div class="address">
            {% for part in addressParts %}
              {{ part }}{% if not loop.last %}<br>{% endif %}
            {% endfor %}
          </div>
        {% endif %}
      {% endif %}
```

### Test environment setup
- **Web test:** `createTestEnvironment([__dirname, webCoreViews])`, with `webCoreViews = path.resolve(__dirname, "../../../../../../libs/web-core/src/views")`, because the template extends `layouts/base-template.njk`. Import locales as `etDailyListEn as en, etDailyListCy as cy` from `@hmcts/et-daily-list`. Copy from `civil-daily-cause-list.njk.test.ts`.
- **PDF test:** `pdf-generator.ts` uses `configureNunjucks(__dirname)`, a `FileSystemLoader` on `src/pdf` only, and renders `pdf-template.njk` with `header`, `openJustice`, `listData`, `dataSource`, `t` and `pdfStyles`. The test mirrors that with `createTestEnvironment([__dirname])` and the same data keys (`pdfStyles: ""`). Import locales from `../locales/en.js` and `../locales/cy.js`. Copy from the civil PDF test in #1915.
- **Helpers to copy:** `courtHouseBlock($)` (`$("#court-lists-container > div.govuk-\\!-margin-bottom-6")`) and `courtHouseAddressParts($)`, which splits the `<p>` HTML on `<br>`, for the web test. `addressEntries($, selector)` for the PDF test.
- **Fixture builders**, using the template's actual fields: `buildCase({ caseNumber, applicant, respondent, caseSequenceIndicator })` → `buildSitting({ time, durationAsHours, durationAsMinutes, caseHearingChannel, hearing })` → `buildCourtRoom({ courtRoomName, session })` → `buildCourtHouse({ courtHouseName, courtHouseAddress, courtRoom })`. `applicant`, `respondent`, `time`, `duration*` and `caseHearingChannel` are the fields the renderer adds. `baseData(locale)` holds `t`, `en`, `cy`, `header` (`regionName`, `addressLines`, `contentDate`, `lastUpdated`), `openJustice` and `dataSource`. Address tests pass `courtRoom: []`.

## 3. Error Handling & Edge Cases

| Case | Expected rendering (web and PDF) |
|---|---|
| All parts present | One container, 5 parts, 4 `<br>` |
| `postCode` missing | Ends at `county`, no trailing `<br>` (the PDF bug) |
| `county` and `postCode` missing | Ends at `town`, no trailing `<br>` |
| Only `line` entries | Ends at the last line, no trailing `<br>` |
| `line` missing | `(address.line or [])`; `town`/`county`/`postCode` still render |
| `line: []` (schema default) | Same as missing `line` |
| Empty strings (`""`) in `line` or other fields | Skipped by `part | length`. No empty entries, no doubled `<br>` |
| `null`/`undefined` fields | `length` is 0, so skipped |
| Every part empty | Heading renders. No `<p>` (web) or `<div class="address">` (PDF). Today the PDF renders an empty `<div class="address">` |
| `courtHouseAddress` missing | Heading still renders (as today). No address container |
| Whitespace-only strings (`"  "`) | Kept, because `length` is non-zero. Renders as a blank-looking line. This matches #1190 and #1400 (decided in #1400: do not trim) |
| HTML or `&` in values | Escaped by autoescape. The schema `pattern` already rejects `<tag>` values on upload, but `&` passes, and the template must not rely on upstream validation |

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | How it is verified |
|---|---|---|
| `et-daily-list.njk` shows the court house address as one `<p class="govuk-body">` with parts separated by `<br>` | `addressParts` block replaces the per-part `<p>` tags | Web template test: one `p.govuk-body` in the court house block, parts in order, `br` count = parts − 1 |
| (Optional) The PDF address has no trailing `<br>` when `postCode`, `county` or `town` is missing | `<br>` is emitted only `if not loop.last` over the filtered parts | PDF tests for no postcode, no county/postcode, and lines only: `br` count = parts − 1 and `.html().trim().endsWith("<br>")` is `false` |
| Template tests cover the one-block display on the web template (and the PDF), and check `br` = parts − 1 | Two new `*.njk.test.ts` files | `yarn test` passes; every address test asserts a `br` count |
| Expected behaviour: empty parts are still skipped | `part | length` filter | W3 / P5 |

## 5. Test Scenarios

All scenarios are Vitest template tests using `createTestEnvironment` and `render` from `@hmcts/test-support`. They use Cheerio structural assertions and `toHaveLength`, with no AAA comments (per `.claude/rules/testing.md`).

**Web: `et-daily-list.njk.test.ts`**
- W0. **Locale parity.** `Object.keys(en).sort()` equals `Object.keys(cy).sort()` (currently passes). Include it because this is the first template test for ET and the rules ask for it.
- W1. **Full address is one block.** All parts give one `p.govuk-body` in the block, parts in order (`line[]`, town, county, postCode), heading contains `en.venue` and the court house name, 4 `br`.
- W2. **No trailing break.** Town and county only, so the address ends at county with 1 `br`, and the `<p>` HTML does not end with `<br>`. Also lines + town + postCode (no county): 1 `p`, 2 `br`.
- W3. **Empty parts skipped.** `line: ["", "Valid Line", ""]` with a postcode gives `["Valid Line", "AB1 2CD"]` and 1 `br`.
- W4. **All parts empty.** Heading renders, no `p.govuk-body` in the block.
- W5. **No address.** `courtHouseAddress` undefined: heading renders, no `p.govuk-body` in the block.
- W6. **Autoescaped.** Line `"<b>Court</b> & Co"` gives no `b` element in the block, and `.text()` contains the literal string.
- W7. **Welsh.** Render with `cy`: heading contains `cy.venue` ("Lleoliad:"), and the address is still one `p.govuk-body` with the expected `br` count.
- W8. **One block per court house.** Two court lists give two blocks, each with one address `<p>`.

**PDF: `pdf-template.njk.test.ts`**
- No locale parity test here: W0 already checks the same locale files.
- P1. **Full address.** `.court-section .address` entries in order, 4 `br`.
- P2. **No postcode.** Ends at county, 2 `br`, no trailing `<br>`.
- P3. **No county or postcode.** Ends at town, 1 `br`, no trailing `<br>`.
- P4. **Lines only.** Ends at the last line, 1 `br`, no trailing `<br>`.
- P5. **Empty parts skipped.** `["Valid Line", "AB1 2CD"]`, 1 `br`.
- P6. **All parts empty.** `h2` renders, `.court-section .address` has length 0.
- P7. **No address.** `.court-section .address` has length 0.
- P8. **Autoescaped**, as in W6, against `.court-section .address`.
- P9. **Welsh.** Render with `cy`: `.court-section h2` contains `cy.venue`, and the address renders with the expected `br` count.

Use `.header-section .address` versus `.court-section .address` selectors, because the PDF header also has a `<div class="address">`.

**E2E: not needed.** The change is markup only. Template tests assert exactly the DOM the AC describes (container count, `br` count, no trailing `<br>`). The PDF HTML is only inspectable at template level, before Puppeteer runs. CLAUDE.md says to keep E2E tests to a minimum, and asserting `br` counts in Playwright would only repeat the template tests.

## CLARIFICATIONS RESOLVED (2026-12-09)

1. **Shared macro:** out of scope. The other lists were checked by rendering on 2026-12-09:
   - The Crown, Magistrates Public and Magistrates Adult Court PDFs already show the address as one block: the shared PDF styles set `.address p` margins to 0 (Magistrates sets 2px).
   - The Crown web page has 5px gaps between lines, but this is copied from pip-frontend `crown-daily-pdda-list.njk`, so it is the intended design, not this bug.
   - No follow-up bug ticket is needed. A shared address macro is optional tech debt only.
2. **Order with PR #1915:** no hard dependency. Raise this PR after #1915.
3. **Address paragraph margin:** plain `<p class="govuk-body">` confirmed.

Before/after screenshots of the web page bug were taken by rendering the real template with GOV.UK Frontend CSS. The current template shows 5 `<p>` with gaps; the fix shows 1 `<p>` with 4 `<br>`.
