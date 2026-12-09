## Implementation Tasks

### Templates
- [x] `apps/web/src/pages/(list-types)/civil-daily-cause-list/civil-daily-cause-list.njk`: replace the per-part `<p class="govuk-body">` blocks (lines 71-84) with the `addressParts` pattern. Render one `<p class="govuk-body">` with `{% if not loop.last %}<br>{% endif %}`, and only when there are parts. Keep the wrapper `div.govuk-!-margin-bottom-6` and the `h2`
- [x] `apps/web/src/pages/(list-types)/civil-and-family-daily-cause-list/civil-and-family-daily-cause-list.njk`: same change at lines 74-87
- [x] `libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk`: replace lines 39-46 with the `addressParts` pattern, and render `<div class="address">` only when there are parts. Keep `{{ part }}` autoescaped, with no `join | safe`

- [x] `libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk`: same change to the `<div class="address">` block at lines 37-44

### Civil web template tests (`civil-daily-cause-list.njk.test.ts`)
- [x] Add the `courtHouseBlock` and `courtHouseAddressParts` helpers, copied from the family test and using the `div.govuk-\\!-margin-bottom-6` selector
- [x] W1: full address gives 1 `p.govuk-body`, parts in order, and 4 `br`
- [x] W2: town and county only gives the address ending at county with 1 `br` and no trailing `<br>`. Update the "no county" test to assert 1 `p` and 2 `br`
- [x] W3: empty lines are skipped, giving `["Valid Line", "AB1 2CD"]` and 1 `br`
- [x] W4: when every part is empty, the heading renders and there is no `p.govuk-body` in the block
- [x] W5: an HTML-like line value is escaped, so there is no injected element and `.text()` contains the literal string
- [x] Check that the "missing address" and "one block per court house" tests still pass

### Civil and family web template tests (`civil-and-family-daily-cause-list.njk.test.ts`)
- [x] Add the same `courtHouseBlock` and `courtHouseAddressParts` helpers
- [x] W1: full address gives 1 `p.govuk-body`, parts in order, and 4 `br`
- [x] W2: no trailing `<br>` with town and county only. Update the "no county" test to assert 1 `p` and 2 `br`
- [x] W3: empty lines are skipped, with 1 `br`. This replaces the `not.toContain("")` assertion
- [x] W4: when every part is empty, the heading renders and there is no `p.govuk-body`
- [x] W5: an HTML-like line value is escaped
- [x] Check that the "missing address" test still passes

### Civil and family PDF template tests (`libs/list-types/civil-and-family-daily-cause-list/src/pdf/pdf-template.njk.test.ts`, existing file)
- [x] P1: extend the full-address test to assert 4 `br`
- [x] P2a: no postCode (lines + town + county) gives 2 `br` and no trailing `<br>`
- [x] P2b: no county or postCode (line + town) gives 1 `br` and no trailing `<br>`
- [x] P2c: lines only gives 1 `br` and no trailing `<br>`
- [x] P3: extend the empty-lines test to assert 1 `br`
- [x] P4: when every part is empty, the heading renders and there is no `.court-section .address`

### Civil PDF template tests (`libs/list-types/civil-daily-cause-list/src/pdf/pdf-template.njk.test.ts`, existing file)
- [x] P1: extend the full-address test to assert 4 `br`
- [x] P2a: no postCode (lines + town + county) gives 2 `br` and no trailing `<br>`
- [x] P2b: no county or postCode (line + town) gives 1 `br` and no trailing `<br>`
- [x] P2c: lines only gives 1 `br` and no trailing `<br>`
- [x] P3: extend the empty-lines test to assert 1 `br`
- [x] P4: when every part is empty, the heading renders and there is no `.court-section .address`

### Verification
- [x] `yarn test` passes from the repo root
- [x] `yarn lint:fix` is clean
- [x] Manual check: load a civil and a CAF daily cause list locally and confirm the court house address matches the header address block. Generate the CAF PDF with no postcode and confirm there is no trailing blank line
