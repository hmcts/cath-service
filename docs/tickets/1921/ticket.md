# #1921: Add "(opens in new tab)" to observe-hearing link on AST, CIC and PHT lists

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** alao-daniel
**Labels:** 
**Created:** 2026-12-08T10:39:13Z
**Updated:** 2026-12-08T10:45:23Z

## Description

## Problem

Three non-strategic list pages render the "Observe a court or tribunal hearing" link (https://www.gov.uk/guidance/observe-a-court-or-tribunal-hearing) without "(opens in new tab)", and the link opens in the same tab (no `target="_blank"`).

| List type | Template |
|---|---|
| `AST_DAILY_HEARING_LIST` | `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk:43` |
| `CIC_WEEKLY_HEARING_LIST` | `apps/web/src/pages/(list-types)/cic-weekly-hearing-list/cic-weekly-hearing-list.njk:40` |
| `PHT_WEEKLY_HEARING_LIST` | `apps/web/src/pages/(list-types)/pht-weekly-hearing-list/pht-weekly-hearing-list.njk:25-27` |

Current markup (AST / CIC):

```njk
<a href="{{ t.importantInformationLinkUrl }}" class="govuk-link">{{ t.importantInformationLinkText }}</a>.
```

The other 17 list templates that render this link already open it in a new tab and include the text, for example GRC, WPAFCC, the FTT lists, UTIAC, SSCS and Senior Courts Costs Office.

These three were missed by the accessibility fixes in #1621. AST and CIC were added in #772 and have not been updated since.

## Proposed change

Match the existing pattern, for example `grc-weekly-hearing-list.njk:30-34`:

```njk
<a href="{{ t.importantInformationLinkUrl }}" class="govuk-link" target="_blank" rel="noopener noreferrer">
  {{ t.importantInformationLinkText }} {{ opensInNewTab }}
</a>
```

`opensInNewTab` is already available in English ("(opens in new tab)") and Welsh ("(yn agor mewn tab newydd)") from `libs/web-core/src/locales/`. No new translations are needed.

AST and CIC currently show the link with a "For more information, please visit" prefix and a full stop after it. Keep that wording.

## Acceptance criteria

- [ ] The observe-hearing link on the AST, CIC and PHT list pages opens in a new tab (`target="_blank" rel="noopener noreferrer"`)
- [ ] The link reads "... (opens in new tab)" in English and "... (yn agor mewn tab newydd)" in Welsh
- [ ] The `.njk.test.ts` files for all three templates assert the `target`/`rel` attributes and the new-tab text in both locales


## Comments

No comments on this issue.
