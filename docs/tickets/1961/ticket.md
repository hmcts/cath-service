# #1961: Search page: show 'There are no matching results' guidance when Continue is pressed with no court entered

**State:** OPEN
**Assignees:** 
**Author:** junaidiqbalmoj
**Labels:** status:new, type:story
**Created:** 2026-12-09T14:02:06Z
**Updated:** 2026-12-09T14:02:37Z

## Description

## Summary

On `/search` ("What court or tribunal are you interested in?"), when a user presses **Continue** without entering anything, the page shows the error summary and the inline error message. It does **not** show the "no matching results" guidance that OG CaTH shows.

That guidance should appear **below** the "Select from an A-Z list of courts and tribunals" link:

> **There are no matching results.**
> You can:
> - Double check your spelling
> - [Find a court or tribunal using A to Z](/courts-tribunals-list)

## Current behaviour
- `POST /search` with an empty (or unrecognised) `locationId` re-renders `search/index` with `errors` only.
- `apps/web/src/pages/(public)/search/index.njk` has no no-results block.

## Expected behaviour
- On validation failure, the page shows the error summary, the inline error **and** the no-results block below the A-Z link.
- The block does not appear on the first `GET /search` or when a valid court is selected.

## Suggested implementation

**Controller:** `apps/web/src/pages/(public)/search/index.ts`. In the `POST` failure branch, pass `noResultsError: true` alongside `errors`.

**Template:** `apps/web/src/pages/(public)/search/index.njk`. Add this after the A-Z link paragraph:

```njk
{% if noResultsError %}
  <div class="govuk-grid-row">
    <div class="govuk-grid-column-full">
      <h2 class="govuk-heading-s">{{ noResultsHeader }}</h2>
      <p class="govuk-body">{{ noResultsText }}</p>
      <ul class="govuk-list govuk-list--bullet">
        <li>{{ noResultsSpellingText }}</li>
        <li><a href="/courts-tribunals-list" class="govuk-link">{{ noResultsAzLinkText }}</a></li>
      </ul>
    </div>
  </div>
{% endif %}
```

Notes on the pip-frontend snippet this is based on:
- pip-frontend links to `/alphabetical-search`. In this service the A-Z page is **`/courts-tribunals-list`**, so use that.
- Use GOV.UK classes (`govuk-list govuk-list--bullet`, `govuk-link`) instead of `no_padding` and bare `<ul>` / `<li class="govuk-body">`.

**Content:** add the strings to `en.ts` and `cy.ts` in the same folder:

| Key | English |
|---|---|
| `noResultsHeader` | There are no matching results. |
| `noResultsText` | You can: |
| `noResultsSpellingText` | Double check your spelling |
| `noResultsAzLinkText` | Find a court or tribunal using A to Z |

This is a public page, so Welsh is **required**. Take the Welsh text from the pip-frontend `search` locale (`cy`). Do not invent translations.

## Acceptance criteria
- [ ] Pressing Continue with an empty search box shows the error summary, the inline error and the no-results block below the A-Z link
- [ ] The same applies when the entered text does not match a court (same failure branch)
- [ ] The block is not shown on the first page load or after a successful selection
- [ ] The "Find a court or tribunal using A to Z" link goes to `/courts-tribunals-list`
- [ ] Welsh content is shown with `?lng=cy`
- [ ] en/cy locale keys match
- [ ] Unit test (`index.test.ts`): the POST failure renders with `noResultsError: true`. GET and a successful POST do not
- [ ] Template test (`index.njk.test.ts`): the block renders when `noResultsError` is true and is absent otherwise. It renders Welsh with the `cy` locale. The link href is `/courts-tribunals-list`
- [ ] Extend the existing search E2E journey: press Continue with an empty box, check the no-results block is visible, check it in Welsh, and run an axe check


## Comments

No comments on this issue.
