# Tasks: #1916 ET Daily List court house address has extra line breaks

## Implementation Tasks

### Setup
- [x] Add `"@hmcts/test-support": "workspace:*"` to `devDependencies` in `libs/list-types/et-daily-list/package.json` and run `yarn install` from the root

### Web template
- [x] In `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk`, replace the per-part `<p class="govuk-body govuk-!-margin-bottom-2">` block (lines 49-64) with the `addressParts` pattern and a single `<p class="govuk-body">`, keeping the wrapper `<div>` and `<h2>` unchanged

### PDF template
- [x] In `libs/list-types/et-daily-list/src/pdf/pdf-template.njk`, replace the `<div class="address">` block (lines 40-49) with the `addressParts` pattern, rendering `<div class="address">` only when there are parts and `<br>` only between parts

### Web template tests: create `apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk.test.ts`
- [x] Set up `createTestEnvironment([__dirname, webCoreViews])`, `baseData(locale)`, `renderList`, layered builders (`buildCase` → `buildSitting` → `buildCourtRoom` → `buildCourtHouse`), and the `courtHouseBlock` / `courtHouseAddressParts` helpers copied from the civil test in #1915
- [x] W0: en/cy locale key parity
- [x] W1: full address is one `p.govuk-body`, parts in order, heading has `en.venue` and the name, 4 `br`
- [x] W2: town and county only ends at county, 1 `br`, no trailing `<br>`; lines + town + postCode gives 1 `p`, 2 `br`
- [x] W3: empty parts skipped (`["Valid Line", "AB1 2CD"]`, 1 `br`)
- [x] W4: all parts empty renders the heading and no `p.govuk-body`
- [x] W5: missing `courtHouseAddress` renders the heading and no `p.govuk-body`
- [x] W6: `"<b>Court</b> & Co"` is escaped (no `b` element; text contains the literal)
- [x] W7: Welsh render shows `cy.venue` and one address `<p>` with the expected `br` count
- [x] W8: two court lists render two blocks, each with one address `<p>`

### PDF template tests: create `libs/list-types/et-daily-list/src/pdf/pdf-template.njk.test.ts`
- [x] Set up `createTestEnvironment([__dirname])`, `baseData(locale)` matching `pdf-generator.ts` keys (`header`, `openJustice`, `dataSource`, `t`, `pdfStyles: ""`), `renderPdf`, `buildCourtHouse`, and the `addressEntries` helper copied from the civil PDF test in #1915
- [x] P1: full address in order, 4 `br`
- [x] P2: no postcode ends at county, 2 `br`, no trailing `<br>`
- [x] P3: no county or postcode ends at town, 1 `br`, no trailing `<br>`
- [x] P4: lines only ends at the last line, 1 `br`, no trailing `<br>`
- [x] P5: empty parts skipped, 1 `br`
- [x] P6: all parts empty renders the `h2` and no `.court-section .address`
- [x] P7: missing `courtHouseAddress` renders no `.court-section .address`
- [x] P8: HTML and `&` in an address value are escaped
- [x] P9: Welsh render shows `cy.venue` and the address with the expected `br` count

### Verify
- [x] Run `yarn test` from the root (the et-daily-list lib and apps/web pass, including the existing `index.test.ts`, `pdf-generator.test.ts` and `renderer.test.ts`) (all pass except pre-existing `apps/web/src/server.test.ts` graceful-shutdown failure, which also fails without this change)
- [x] Run `yarn lint:fix` and fix any Biome warnings
- [x] Manually check `/et-daily-list?artefactId=...` in English and `?lng=cy`: the address shows as one block with no gaps between lines (checked via curl on the running dev server, artefact f2c20e78-..., en and cy: one `<p class="govuk-body">` with `<br>` between parts)
