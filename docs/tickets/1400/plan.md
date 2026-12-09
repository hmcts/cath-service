# Technical Plan: #1400 Civil and Civil & Family Daily Cause List court house address has extra line breaks

## 1. Technical Approach

### Strategy
This is a template-only bug fix. Copy the `addressParts` pattern that #1190 (closed, merged in 331bdbab1) added to the Family Daily Cause List into the three templates named in the ticket, plus the Civil Daily Cause List PDF, which has the same trailing-`<br>` bug (brought into scope during planning):

1. Build a list of the non-empty court house address parts: every `line`, then `town`, `county`, `postCode`.
2. If the list has entries, print them inside one container, with `<br>` only between entries (`{% if not loop.last %}<br>{% endif %}`).

The reference implementation is:
- Web: `apps/web/src/pages/(list-types)/family-daily-cause-list/family-daily-cause-list.njk` lines 76-88
- PDF: `libs/list-types/family-daily-cause-list/src/pdf/pdf-template.njk` lines 37-48

```njk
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
```

On the PDF the container is `<div class="address">` instead of `<p class="govuk-body">`.

### Key considerations
- **Autoescaping is kept.** Each part is printed with `{{ part }}`. Do not use `join("<br>") | safe`, because that would stop court house names and addresses from being escaped.
- **The wrapper markup stays the same on the web pages.** Both civil templates wrap the court house in `<div class="govuk-!-margin-bottom-6">`, and the existing tests select on it. Family uses `div.site-header` and `govuk-!-margin-bottom-2` on the `<p>`. We do not copy those, because the AC asks for a plain `<p class="govuk-body">` and the outer spacing is already right. Only the address markup inside the wrapper changes.
- **The heading still renders.** `<h2>{{ courtHouseName }}</h2>` still renders whenever `courtHouseAddress` exists, as it does today. The address `<p>`/`<div>` is left out only when every part is empty. Today the PDF renders an empty `<div class="address">` in that case, and the web pages render no `<p>`. With this change, neither renders an empty container.
- **`line` is an array of strings in both schemas.** Both schemas `$ref` the shared `$defs/address` (`line: string[]`), so `(address.line or []).concat(...)` is safe.
- **The ticket's line numbers still hold**, checked against the current branch:
  - `civil-daily-cause-list.njk:71-84`: matches. The wrapper `<div>` is on line 69.
  - `civil-and-family-daily-cause-list.njk:74-87`: matches. The wrapper `<div>` is on line 72.
  - `civil-and-family-daily-cause-list/src/pdf/pdf-template.njk:41-45`: matches the `<br>`-bearing lines. The loop that holds them starts on line 40, and `<div class="address">` is on line 39. Replace lines 39-46.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

There are no API, controller, service, schema, locale or database changes. No migration is needed. There is no new page and no new content, so `en.ts` and `cy.ts` do not change.

### Files to change

| File | Change |
|---|---|
| `apps/web/src/pages/(list-types)/civil-daily-cause-list/civil-daily-cause-list.njk` | Replace the per-part `<p class="govuk-body">` blocks (lines 71-84) with the `addressParts` pattern and one `<p class="govuk-body">` |
| `apps/web/src/pages/(list-types)/civil-and-family-daily-cause-list/civil-and-family-daily-cause-list.njk` | Same change at lines 74-87 |
| `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk` | Replace the `<div class="address">` block (lines 39-46) with the `addressParts` pattern, and render the `<div class="address">` only when there are parts |
| `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk` | Same change to the `<div class="address">` block (lines 37-44). Added to scope during planning |
| `apps/web/src/pages/(list-types)/civil-daily-cause-list/civil-daily-cause-list.njk.test.ts` | Update the "Court house details" tests (lines 204-297) |
| `apps/web/src/pages/(list-types)/civil-and-family-daily-cause-list/civil-and-family-daily-cause-list.njk.test.ts` | Update the "Court house address variations" tests (lines 228-303) |
| `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk.test.ts` | **This test file already exists**, so extend it rather than create it. Add the trailing-`<br>` and `<br>`-count cases to "Court house address" (lines 96-127) |
| `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk.test.ts` | Existing file. Add the same cases to "Court house address" (lines 130-160); its `addressEntries` helper is already there |

### Existing tests that will break
The web tests currently read the address as a list of separate `p.govuk-body` elements, using `.find("p.govuk-body").map(text)`. After the change there is one `<p>`, so each of those assertions has to read the parts from the `<br>`-separated HTML. Copy the helper from `family-daily-cause-list.njk.test.ts` (lines 157-168), with the selector changed to the civil wrapper:

```ts
function courtHouseBlock($: CheerioAPI) {
  return $("#court-lists-container > div.govuk-\\!-margin-bottom-6");
}

function courtHouseAddressParts($: CheerioAPI) {
  return (courtHouseBlock($).find("p.govuk-body").html() ?? "")
    .split("<br>")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}
```

The CAF web test uses `#court-lists-container > div p.govuk-body`. Switch it to the same helper so the two files match. The PDF test files already have an `addressEntries($, selector)` helper, so reuse that.

Values are plain strings like `"1 Court Street"`, so `.html()` splitting is safe as long as the fixtures contain no `&`/`<` characters. The autoescape scenario below asserts on `.text()` for that reason.

## 3. Error Handling & Edge Cases

| Case | Expected rendering |
|---|---|
| All parts present | One container with 5 parts and 4 `<br>` |
| `postCode` missing | Ends at `county`, with no trailing `<br>` (this is the PDF bug) |
| `county` and `postCode` missing | Ends at `town`, with no trailing `<br>` |
| Only `line` entries | Ends at the last line, with no trailing `<br>` |
| `line` missing or `undefined` | `(address.line or [])` handles it, and `town`/`county`/`postCode` still render |
| Empty strings in `line` or other fields (`""`) | Skipped by `part | length`, with no empty entries and no doubled `<br>` |
| `null` field values | Nunjucks `length` returns 0 for `null`, so they are skipped |
| Every part empty | The heading renders, and no address `<p>`/`<div class="address">` renders |
| `courtHouseAddress` missing | The block is not rendered at all, as today |
| Whitespace-only strings (`"  "`) | `length` is non-zero, so the part is kept and renders as a visually blank line. This matches #1190 and the current behaviour. Confirmed: do not trim |
| HTML in values (`<script>`, `&`) | Escaped by autoescape, because parts are printed with `{{ part }}` and not `| safe` |

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | How it is verified |
|---|---|---|
| `civil-daily-cause-list.njk` shows the court house address as one `<p class="govuk-body">` separated by `<br>` | The `addressParts` pattern replaces the per-part `<p>` tags | Template test: `p.govuk-body` inside the court house block `toHaveLength(1)`, the parts are in the expected order, and the `br` count is parts - 1 |
| `civil-and-family-daily-cause-list.njk` shows it the same way | Same change | The same assertions in the CAF web test file |
| The CAF PDF has no trailing `<br>` when `postCode`, `county` or `town` is missing | `<br>` is emitted only `if not loop.last` over the filtered parts | PDF template tests for no postcode, lines only, and town only: `.html().trim().endsWith("<br>")` is `false`, and the `br` count is parts - 1 |
| (Added in planning) The civil PDF court house address has no trailing `<br>` | Same pattern applied to the civil PDF template | The P1-P4 scenarios repeated in the civil PDF test file |
| Template tests cover the one-block display on both web templates and the PDF, and check that `br` count = parts - 1 | Tests updated or added in all three `*.njk.test.ts` files | `yarn test` passes, and every address test asserts a `br` count |

## 5. Test Scenarios

All scenarios are Vitest template tests using `createTestEnvironment` and `render` from `@hmcts/test-support`, with Cheerio structural asserts, `toHaveLength`, and no AAA comments (per `.claude/rules/testing.md`). There is one scenario per behaviour group, and the same set applies to each of the two web templates.

**Web templates (civil and CAF), in "Court house details" / "Court house address variations":**
- W1. **Full address is one block.** All parts give one `p.govuk-body`, parts in order (lines, town, county, postCode), and 4 `br`. This replaces the existing "name, address lines, town and county" test.
- W2. **Missing later parts leave no trailing break.** With town and county only, the address ends at county, has 1 `br`, and the HTML does not end with `<br>`. This replaces the existing "town and county" test. Also update the existing "no county" test to assert 1 `p` and 2 `br`.
- W3. **Empty parts are skipped.** `line: ["", "Valid Line", ""]` with a postcode gives `["Valid Line", "AB1 2CD"]` and 1 `br`. This replaces the existing "skip empty address lines" test, which on CAF currently asserts `not.toContain("")`.
- W4. **All parts empty.** The heading renders and there is no `p.govuk-body` in the block. This is new.
- W5. **Values are autoescaped.** A line of `"<b>Court</b> & Co"` gives no `b` element inside the block, and `.text()` contains the literal string. This is new. Run it once per web template.
- Keep the existing tests for a missing address and (civil) one block per court house. Adjust the latter's selector only if needed.

**PDF templates (CAF and civil), in "Court house address" in each lib's `pdf-template.njk.test.ts` (both files exist). Run P1-P4 against each:**
- P1. **Full address.** Extend the existing test to assert 4 `br`.
- P2. **No trailing `<br>`.** This test covers all three of these cases:
  - no postCode (`line` + `town` + `county`)
  - no county or postCode (`line` + `town`)
  - lines only

  In each case assert that the `br` count is parts - 1 and that `.html().trim().endsWith("<br>")` is `false`. Write each case as its own short `it`, following the family PDF test (lines 209-223), because each one is a separately named bug in the ticket.
- P3. **Empty parts skipped.** Extend the existing test to assert 1 `br`.
- P4. **All parts empty.** The heading renders and `.court-section .address` has length 0. This is new.
- Keep the existing "no address" test.

**E2E: not needed.** The change is purely markup inside the template. Template tests assert exactly the DOM the AC describes (container count, `br` count, trailing `<br>`). The PDF HTML is checked at template level, before Puppeteer renders it, which is the only place a trailing `<br>` can be seen. Existing civil and CAF E2E journeys already cover the page rendering end to end, and asserting `br` counts in Playwright would repeat the unit coverage and go against the "minimise E2E test count" rule.

## CLARIFICATIONS NEEDED

All resolved on 2026-12-07:

1. **Civil Daily Cause List PDF**: same bug, fixed in this ticket. Added to the files, AC mapping, tests and tasks above.
2. **ET Daily List**: confirmed it has the same bug in both the PDF (`libs/list-types/et-daily-list/src/pdf/pdf-template.njk:41-48`, trailing `<br>`) and the web page (`apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk:49-63`, one `<p>` per part). Out of scope here; to be handled in a follow-up ticket.
3. **Whitespace-only parts**: leave as is (no trim), consistent with #1190.
4. **Address paragraph margin**: plain `<p class="govuk-body">` inside the existing civil wrapper is acceptable; do not copy Family's styling.
