# #1916: Bug: ET Daily List court house address has extra line breaks

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** HarveyMoj
**Labels:** 
**Created:** 2026-12-07T17:52:14Z
**Updated:** 2026-12-09T12:57:01Z

## Description

## Problem

Found while planning #1400. #1190 fixed the court house address on the Family Daily Cause List, and #1400 (PR #1915) fixes the Civil and Civil & Family Daily Cause Lists. The ET Daily List web page has the same visible problem. Its PDF has the same trailing `<br>` in the markup, but that is not visible (see below).

### 1. Web page: gap between each address line

`apps/web/src/pages/(list-types)/et-daily-list/et-daily-list.njk:49-63` wraps every court house address part (each `line`, then `town`, `county`, `postCode`) in its own `<p class="govuk-body govuk-!-margin-bottom-2">`. Each paragraph has a bottom margin, so a gap shows between every line. The gap is smaller than on the civil pages, but the address still doesn't read as one block.

### 2. PDF: trailing `<br>` in the markup (optional clean-up, not visible)

`libs/list-types/et-daily-list/src/pdf/pdf-template.njk:41-48` puts `<br>` after every address part except `postCode`. So when `postCode` is missing, the markup ends with a `<br>`. This also happens after `town` when `county` and `postCode` are missing, and after the last `line` when only lines are present.

This does not show as a blank line. Chromium doesn't draw a line for a `<br>` at the end of a block, and while working on #1400 the civil PDFs rendered pixel-identical before and after the same change. Fixing it here is optional; it only keeps the markup consistent with the other list types.

## Expected behaviour

- On the web page, the court house address shows as one block with each line directly under the one before.
- (Optional) The PDF court house address markup never ends with a `<br>`, whichever parts are missing.
- Empty address parts are still skipped.

## Acceptance criteria

- [ ] `et-daily-list.njk` shows the court house address as a single `<p class="govuk-body">` with the parts separated by `<br>`.
- [ ] (Optional) The ET Daily List PDF court house address markup has no trailing `<br>` when `postCode`, `county` or `town` is missing.
- [ ] Template tests cover the address showing as one block, on the web template (and the PDF if it is changed), and check that the `<br>` count equals the number of parts minus one.

## Implementation notes

- Use the same `addressParts` pattern as #1190 and #1400: build a list of the non-empty parts, then print it with `{% if not loop.last %}<br>{% endif %}`. Keep values autoescaped, so do not use `join("<br>") | safe`.
- Neither template has a template test yet (no `*.njk.test.ts` beside either one), so both test files need creating. Follow `.claude/rules/testing.md` and copy the address tests from the civil templates in #1400.
- Consider moving this markup into a shared macro. After this ticket the same address block will exist in eight templates (family, civil, civil & family and ET, web and PDF each). The PDF templates would need their template loader to find a shared views folder, so it may be better as a separate ticket.



## Comments

No comments on this issue.
