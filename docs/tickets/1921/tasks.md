# #1921: Tasks

## Implementation Tasks

- [x] Update `ast-daily-hearing-list.njk` line 43: add `target="_blank" rel="noopener noreferrer"` and `{{ opensInNewTab }}` inside the anchor. Keep the prefix and the `.` directly after `</a>`.
- [x] Update `cic-weekly-hearing-list.njk` line 40 the same way.
- [x] Add `importantInformationLinkPrefix` to `libs/list-types/pht-weekly-hearing-list/src/locales/en.ts` ("For more information, please visit") and `cy.ts` ("Am fwy o wybodaeth, ewch i").
- [x] Update `pht-weekly-hearing-list.njk` lines 25-27 to match AST/CIC: prefix, one-line anchor with `target`/`rel` and `{{ opensInNewTab }}`, and `.` directly after `</a>`.
- [x] AST template test, English (scenario 1): pass `opensInNewTab` and assert target, rel, the trimmed link text `toBe` and the full stop placement through `parent().text()`.
- [x] AST template test, Welsh (scenario 2): render with `cy` and `opensInNewTab: "(yn agor mewn tab newydd)"`. Assert the same things.
- [x] CIC template test, English (scenario 3): same assertions as AST English.
- [x] CIC template test, Welsh (scenario 4): same assertions as AST Welsh.
- [x] Create `pht-weekly-hearing-list.njk.test.ts` using `createTestEnvironment` and fixture builders. Include baseline coverage:
  - locale parity
  - heading
  - FACT link
  - important-information text
  - table headers
  - rows, including the empty case
  - footer
- [x] PHT template test, English (scenario 5): assert the prefix, target, rel, the trimmed link text with "(opens in new tab)" and the full stop placement.
- [x] PHT template test, Welsh (scenario 6): assert the Welsh prefix, the Welsh link text with "(yn agor mewn tab newydd)", the full stop and the Welsh headings.
- [x] Confirm no E2E spec needs updating. None asserts on this link for AST, CIC or PHT.
- [x] Run `yarn test` for `apps/web` and `yarn lint:fix` from the root.
