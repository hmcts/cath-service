# #1642: SJP press lists: validate `dateOfBirth` format at upload and show Welsh month names on Welsh lists

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** HarveyMoj
**Labels:** 
**Created:** 2026-11-23T16:00:17Z
**Updated:** 2026-12-14T10:51:09Z

## Description

## 1. Current State
In the SJP press list schemas (`SJP_PRESS_LIST`, `SJP_DELTA_PRESS_LIST`), `dateOfBirth` is a free-text string. The only pattern rejects HTML tags. The example in `libs/list-types/sjp-press-list/src/schemas/sjp-press-list.json`, `01-01-1901`, is copied from PIP's schema and doesn't match what the feed sends. So values like `31/02/1990`, `13/13/1990`, `01/02/90`, `1990-01-13T00:00:00Z`, `unknown` and `01-02-1990` all pass validation. Since #1366, such values are shown as sent instead of being lost or changed, but they still reach the press list.

Separately, the SJP press list web page formats a parsed date of birth with the `date` filter (`libs/web-core/src/middleware/govuk-frontend/configure-govuk.ts:63`). It always gives English month names (`1 January 1990`), even when the page is viewed in Welsh. PIP did the same. The PDF and Excel print the date of birth as sent (since #1366), so this only affects the web page. (Merged from #1643.)

## 2. Proposed Improvement
**I want to** reject an SJP press list at upload when an accused's `dateOfBirth` isn't in `dd/MM/yyyy` format
**So that** bad dates of birth are caught at the source instead of being published

**I also want to** show the date of birth with Welsh month names (e.g. `1 Ionawr 1990`) when the SJP press list is viewed in Welsh
**So that** the Welsh version of the page is fully in Welsh

## 3. Modification Details
* **Visual Changes:** On Welsh pages only, the month name in the date-of-birth row is in Welsh.
* **Functional Changes:**
  * Add `"pattern": "^\\d{2}/\\d{2}/\\d{4}$"` to `dateOfBirth` in both SJP press schemas, keeping the existing HTML-tag check.
  * Change the example to `01/01/1901`.
  * Decide whether `yyyy-MM-dd` should also be accepted. Our E2E fixtures use it, but PIP's fixtures never do.
  * Format the date of birth on the web page using the page locale. Check first whether a locale-aware date formatter already exists elsewhere in CaTH before adding one.

## 4. Acceptance Criteria
**Validation**
* [ ] A press list whose `dateOfBirth` is `dd/MM/yyyy` (e.g. `13/01/1990`) passes validation.
* [ ] A press list whose `dateOfBirth` is `unknown`, `01/02/90`, `01-02-1990` or a date-time is rejected with a validation error.
* [ ] A missing `dateOfBirth` is still accepted (the field is optional).
* [ ] The schema example is `01/01/1901`.
* [ ] `json-validator.test.ts` covers the valid and rejected cases.

**Welsh display**
* [ ] On an English page, a date of birth shows as `1 January 1990 (35)`, as now.
* [ ] On a Welsh page (`?lng=cy`), the same date of birth shows as `1 Ionawr 1990 (35)`.
* [ ] A date of birth that can't be parsed is still shown as sent on both languages.
* [ ] The template test covers the Welsh case.

## 5. Impact on Existing Users
**The validation part is blocked until the SJP feed owner confirms the feed always sends `dd/MM/yyyy`.** If it ever sends anything else, live uploads would start failing. A regex can't catch impossible dates like `31/02/1990`, so those stay covered by #1366's display fallback.

The Welsh display part isn't blocked. It's a display change on Welsh pages only.

## 6. Test Scenarios
* Upload a valid press list with `dd/MM/yyyy` dates of birth: accepted and rendered as before.
* Upload a press list with an unreadable date of birth: rejected with a clear validation error.
* View an SJP press list in English, then switch to Welsh: the month name changes and the rest of the row stays the same.

Split out of #1366. Merged with #1643.


## Comments

### Comment by HarveyMoj on 2026-11-26T10:27:34Z
Merged #1643 (Welsh month names for dates of birth on the web page) into this issue.

