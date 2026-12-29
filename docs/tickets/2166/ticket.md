# #2166: Align accessibility statement with pip-frontend: fix empty h1, remove resolved page-titles issue, update review date

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** status:new, type:story
**Created:** 2026-12-22T10:48:35Z
**Updated:** 2026-12-23T10:01:08Z

## Description

## Summary

Bring the CaTH accessibility statement (`/accessibility-statement`) in line with the current pip-frontend version, and fix the empty page heading.

Compared (English and `?lng=cy`):
- CaTH AAT: https://cath.aat.platform.hmcts.net/accessibility-statement
- pip-frontend staging: https://pip-frontend.staging.platform.hmcts.net/accessibility-statement

Also compared at source level, string by string, ignoring curly vs straight apostrophes:
- CaTH OG: [`pip-frontend/src/main/resources/locales/{en,cy}/accessibility-statement.json`](https://github.com/hmcts/pip-frontend/tree/master/src/main/resources/locales). The last change was PUB-3172 "Update accessibility statement" (hmcts/pip-frontend#1640, 11 Mar 2026).
- CaTH AI: `libs/web-core/src/locales/accessibility-statement/{en,cy}.ts`

The locale files confirm the live comparison. Apart from the items below, all content strings match in both languages. The only other differences are structural: CaTH splits strings differently (`abilityNetPrefix`, `contentSuffix`, `backToTop`), and pip has `backButton`, while CaTH renders its back link from the layout.

## Differences to fix

### 1. Page `<h1>` is empty (bug, English and Welsh)

CaTH renders `<h1 class="govuk-heading-l"></h1>`. pip renders "Accessibility statement" / "Datganiad hygyrchedd".

**Cause:** `apps/web/src/pages/(core)/accessibility-statement/index.njk` line 5 uses `{{ cy.title if locale == "cy" else en.title }}`. The locale middleware (`libs/web-core/src/middleware/i18n/locale-middleware.ts`) removes `en`/`cy` from the render context and spreads the selected locale's keys to the top level, so `en.title` is undefined at runtime. `index.njk.test.ts` passes `en` directly, so the test passes even though the heading is broken.

**Fix:** use `{{ title }}`, as `cookie-policy` and `cookie-preferences` do. Update the template test so it renders the way the middleware does (top-level locale keys, no `en`/`cy` objects), so it would have caught this bug.

### 2. Remove the resolved "page titles" non-compliance item

pip removed this item: `section8.text` now has only the 1.3.1 flat-file item. CaTH still has it at `sections.nonAccessible.nonCompliance.issues[1]` in both `en.ts` and `cy.ts`. CaTH page titles are now specific (e.g. "Accessibility statement - Court and tribunal hearings - GOV.UK"), so remove it.

- EN: "Page titles are not specific to the content on the screen and do not have enough information. This could be confusing for screen reader users as they wouldn't be aware of what page they are on when they land on it. This fails WCAG 2.2 success criterion 2.4.2 (page titled). We plan to resolve this issue by the end of April 2025."
- CY: "Nid yw teitlau tudalennau yn benodol i'r cynnwys ar y sgrin ac nid oes ganddynt ddigon o wybodaeth. Gallai hyn fod yn ddryslyd i ddefnyddwyr darllenydd sgrin gan na fyddent yn ymwybodol o ba dudalen y maent arni pan fyddant yn glanio arni. Nid yw hyn yn bodloni WCAG 2.2 maen prawf llwyddiant 2.4.2 (tudalen gyda theitl): Rydym yn bwriadu datrys y mater hwn erbyn diwedd mis Ebrill 2025."

### 3. Update the "last reviewed" date

- EN: "It was last reviewed on 6 March 2025." changes to "It was last reviewed on **26 February 2026**."
- CY: "Fe'i hadolygwyd ddiwethaf ar 6 Mawrth 2025." changes to "Fe'i hadolygwyd ddiwethaf ar **26 Chwefror 2026**."

This matches pip's `section10.text[0]` in `en` and `cy` exactly. It also matches the "8 September 2023" format already in the sentence.

## Differences deliberately NOT copied from pip

- **WCAG link:** pip's "version 2.2" link points to `https://www.w3.org/TR/WCAG21/`. That is a pip bug. Keep CaTH's `WCAG22` URL.
- **Welsh wording:** pip has "â Canllawiau" and puts "Mae gan" inside the AbilityNet link. CaTH's "â Chanllawiau" (correct mutation after "â") and link placement are better, so keep them.
- **Apostrophes:** pip uses curly apostrophes (’) in places, inconsistently. CaTH uses straight ones throughout. Cosmetic only, no change.
- **Back to top link:** both pages have one. No change.
- **Service name in the browser `<title>`:** pip uses "Court and Tribunal Hearings" / "Gwrandawiadau Llysoedd a Thribiwnlysoedd". CaTH uses "Court and tribunal hearings" / "Gwrandawiadau llys a thribiwnlys". This comes from the shared service name used on every page, not from this page, so it is out of scope here. Raise it separately if the Welsh service name should match OG.

## Files to change

- `apps/web/src/pages/(core)/accessibility-statement/index.njk`: h1
- `apps/web/src/pages/(core)/accessibility-statement/index.njk.test.ts`: render like the middleware does; assert the h1 is not empty; assert the removed item is gone
- `libs/web-core/src/locales/accessibility-statement/en.ts`: remove the page-titles item; update the date
- `libs/web-core/src/locales/accessibility-statement/cy.ts`: remove the page-titles item; update the date
- If the template iterates the non-compliance list, check that nothing breaks when only one item is left

## Acceptance criteria

- [ ] `/accessibility-statement` shows an h1 "Accessibility statement"
- [ ] `/accessibility-statement?lng=cy` shows an h1 "Datganiad hygyrchedd"
- [ ] The WCAG 2.4.2 page-titles item is gone in both languages
- [ ] English shows "It was last reviewed on 26 February 2026."
- [ ] Welsh shows "Fe'i hadolygwyd ddiwethaf ar 26 Chwefror 2026."
- [ ] The WCAG link still points to `https://www.w3.org/TR/WCAG22/`
- [ ] en/cy key parity is kept; unit, template and E2E tests pass
- [ ] Axe check on the page passes (an empty h1 fails "empty heading" checks)

🤖 Generated with [Claude Code](https://claude.com/claude-code)


## Comments

No comments on this issue.
