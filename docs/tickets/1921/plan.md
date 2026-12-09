# #1921: Add "(opens in new tab)" to observe-hearing link on AST, CIC and PHT lists — Technical Plan

## 1. Technical Approach

This is a template-only change. In each of the three templates, add `target="_blank" rel="noopener noreferrer"` to the observe-hearing anchor and put `{{ opensInNewTab }}` inside the anchor text. This is the pattern 17 other list templates already use, for example `grc-weekly-hearing-list.njk:30-34` and `senior-courts-costs-office-daily-cause-list.njk:23`.

`opensInNewTab` reaches the template at runtime without any controller change:
- It is defined in `libs/web-core/src/locales/en.ts:5` as "(opens in new tab)" and in `cy.ts:5` as "(yn agor mewn tab newydd)".
- `configure-govuk.ts` loads those locales and registers `translationMiddleware`, which runs `Object.assign(res.locals, currentTranslations)`.
- `renderInterceptorMiddleware` then merges `res.locals` into every `res.render` call.

So the three controllers (`ast-daily-hearing-list/index.ts`, `cic-weekly-hearing-list/index.ts`, `pht-weekly-hearing-list/index.ts`) already get the right value for en and cy through `createSimpleListTypeHandler`. They need no change.

`createTestEnvironment` does not register `opensInNewTab` as a global. Template tests must pass it in the render data, as `senior-courts-costs-office-daily-cause-list.njk.test.ts:174,188` does.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No API changes, no database or Prisma changes and no controller changes. The only locale change is adding the existing prefix key to PHT; its Welsh text is reused from AST/CIC.

Files to change:

| File | Change |
|---|---|
| `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk` (line 43) | Add `target`/`rel` and `{{ opensInNewTab }}`. Keep the prefix and the full stop straight after `</a>`. |
| `apps/web/src/pages/(list-types)/cic-weekly-hearing-list/cic-weekly-hearing-list.njk` (line 40) | Same as AST. |
| `apps/web/src/pages/(list-types)/pht-weekly-hearing-list/pht-weekly-hearing-list.njk` (lines 25-27) | Use the same markup as AST and CIC: prefix, one-line anchor with `target`/`rel` and `{{ opensInNewTab }}`, and a full stop straight after `</a>`. |
| `libs/list-types/pht-weekly-hearing-list/src/locales/en.ts` | Add `importantInformationLinkPrefix: "For more information, please visit"` (same as AST/CIC). |
| `libs/list-types/pht-weekly-hearing-list/src/locales/cy.ts` | Add `importantInformationLinkPrefix: "Am fwy o wybodaeth, ewch i"`. This is the existing AST/CIC Welsh string, so no new translation is needed. |
| `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk.test.ts` | Extend the guidance-link test and add a Welsh test. |
| `apps/web/src/pages/(list-types)/cic-weekly-hearing-list/cic-weekly-hearing-list.njk.test.ts` | Same as AST. |
| `apps/web/src/pages/(list-types)/pht-weekly-hearing-list/pht-weekly-hearing-list.njk.test.ts` | **New file.** PHT has no template test today. |

Target markup for AST, CIC and PHT. Keep the anchor on one line so no whitespace appears before the full stop:

```njk
{{ t.importantInformationLinkPrefix }}
<a href="{{ t.importantInformationLinkUrl }}" class="govuk-link" target="_blank" rel="noopener noreferrer">{{ t.importantInformationLinkText }} {{ opensInNewTab }}</a>.
```

## 3. Error Handling & Edge Cases

- **Trailing full stop (AST, CIC and PHT):** the `.` must stay outside the anchor and directly after `</a>`, so the page reads "...hearing (opens in new tab)." with no space before the full stop. Assert this with `link.parent().text()` containing `"... (opens in new tab)."`, as the SCCO test does.
- **Whitespace inside the anchor:** PHT's anchor is currently multi-line; collapsing it to one line avoids stray whitespace. Still use `link.text().trim()` with `toBe` in assertions.
- **`opensInNewTab` undefined in the test env:** Nunjucks renders an undefined variable as an empty string. A test that forgets to pass `opensInNewTab` would still pass a `toContain(linkText)` check while missing the regression. The new tests must pass `opensInNewTab` explicitly and assert the full trimmed text with `toBe`.
- **Existing assertions:** the AST and CIC tests use `toContain(en.importantInformationLinkText)`, so they keep passing after the change. No existing test breaks.

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | How it is verified |
|---|---|---|
| The link opens in a new tab on AST, CIC and PHT (`target="_blank" rel="noopener noreferrer"`) | Template attribute changes in all three `.njk` files | Template tests assert `attr("target") === "_blank"` and `attr("rel") === "noopener noreferrer"` |
| The link reads "... (opens in new tab)" in English and "... (yn agor mewn tab newydd)" in Welsh | `{{ opensInNewTab }}` inside the anchor. Runtime values come from the web-core locales via `translationMiddleware`. | Template tests in en and cy assert the trimmed anchor text `toBe` `${linkText} ${opensInNewTab}` |
| The `.njk.test.ts` files for all three templates assert target/rel and the new-tab text in both locales | Extend the AST and CIC tests. Create the PHT test. | `yarn test` passes in `apps/web` |

## 5. Test Scenarios

Journey: a public user views an AST, CIC or PHT list and opens the observe-hearing guidance.

Template tests use `createTestEnvironment([__dirname, webCoreViews])` and Cheerio structural assertions, following `.claude/rules/testing.md`.

1. **AST, English:** render with `opensInNewTab: "(opens in new tab)"`. The anchor `a[href=importantInformationLinkUrl]` inside `details.govuk-details` has `target="_blank"` and `rel="noopener noreferrer"`. Its trimmed text is `toBe` `"Observe a court or tribunal hearing (opens in new tab)"`. The parent text contains the prefix and `"... (opens in new tab)."`.
2. **AST, Welsh:** render with the `cy` locale and `opensInNewTab: "(yn agor mewn tab newydd)"`. Assert the Welsh text, the full stop placement and target/rel.
3. **CIC, English:** same assertions as scenario 1.
4. **CIC, Welsh:** same assertions as scenario 2.
5. **PHT, English (new test file):** the link has target/rel, its trimmed text is `toBe` `${en.importantInformationLinkText} (opens in new tab)`, and the parent text contains the prefix and `"... (opens in new tab)."`. The new file also gives PHT baseline coverage:
   - locale-key parity
   - h1 list title
   - FACT link
   - important-information text
   - table headers in order
   - one row per hearing, with no rows when there are no hearings
   - data source and back-to-top link
6. **PHT, Welsh:** render with `cy` and `opensInNewTab: "(yn agor mewn tab newydd)"`. Assert the Welsh prefix, the Welsh link text, the full stop and the Welsh headings.

**E2E impact: none.** No spec in `e2e-tests/` asserts on the observe-hearing link text or on AST, CIC or PHT rendered pages. `non-strategic-upload.spec.ts` only references `CIC_WEEKLY_HEARING_LIST` for upload. No E2E test is needed for a change this small, and the template tests cover the AC.

## Resolved decisions

1. **PHT prefix and full stop:** PHT gains the "For more information, please visit" prefix and the trailing full stop, matching AST and CIC (confirmed by the ticket owner). The Welsh prefix is reused from AST/CIC.
2. **Test pattern:** the other list tests check `target`/`rel` (GRC, SSCS, WPAFCC, UTIAC, FTT and others), but only the Senior Courts Costs Office test also passes `opensInNewTab` and checks the exact link text in both locales. The new tests follow the SCCO pattern. Tightening the other list tests is out of scope for this ticket.

## CLARIFICATIONS NEEDED

None.
