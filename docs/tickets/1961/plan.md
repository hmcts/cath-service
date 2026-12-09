# Plan: #1961 Search page "There are no matching results" guidance

## 1. Technical Approach

Small, self-contained change to the existing public page at `apps/web/src/pages/(public)/search/`. No new lib, route, schema or dependency.

- The `POST` handler already has a single failure branch covering an empty `locationId`, a non-numeric value and an ID that `getLocationById` does not find. Add `noResultsError: true` to the render context in that branch only. `GET` and the successful redirect stay as they are.
- The template renders a no-results block after the A-Z link paragraph when `noResultsError` is truthy.
- Four new strings go into the co-located `en.ts` and `cy.ts`, taken word for word from the pip-frontend `search` locale (`error` object). The template already reads locale keys as top-level variables (`{{ title }}`, `{{ azListLink }}`), so the new keys work the same way.

**Template source decision:** migrate from pip-frontend src/main/views/search.njk

The pip-frontend markup is changed in two ways, as the ticket asks:
- The link goes to `/courts-tribunals-list`, not `/alphabetical-search`.
- It uses GOV.UK classes (`govuk-list govuk-list--bullet`, `govuk-link`, `govuk-heading-s`, `govuk-body`) instead of `no_padding` and a bare `<ul>` / `<li class="govuk-body">`.

## 2. Implementation Details

### Files changed

| File | Change |
|---|---|
| `apps/web/src/pages/(public)/search/index.ts` | Add `noResultsError: true` to the failure-branch `res.render("search/index", …)` call |
| `apps/web/src/pages/(public)/search/index.njk` | Add the `{% if noResultsError %}` block straight after the `<p>` that holds the A-Z link, inside the existing `govuk-grid-column-two-thirds` |
| `apps/web/src/pages/(public)/search/en.ts` | Add 4 keys |
| `apps/web/src/pages/(public)/search/cy.ts` | Add the same 4 keys |
| `apps/web/src/pages/(public)/search/index.test.ts` | Assert `noResultsError` on the failure branch, and assert it is missing on GET and on a valid POST |
| `apps/web/src/pages/(public)/search/index.njk.test.ts` | Tests for rendering the block when the flag is set and leaving it out otherwise, Welsh, the link href, and the required-keys list |
| `e2e-tests/tests/search.spec.ts` | Extend the existing validation and Welsh journeys. No new `test()` |

### Content

| Key | en | cy |
|---|---|---|
| `noResultsHeader` | There are no matching results. | Nid oes unrhyw ganlyniadau cyfatebol. |
| `noResultsText` | You can: | Gallwch: |
| `noResultsSpellingText` | Double check your spelling | Wirio eich sillafu |
| `noResultsAzLinkText` | Find a court or tribunal using A to Z | Dod o hyd i lys neu dribiwnlys gan ddefnyddio A - Y |

Keep the existing `noResultsFound` key. It feeds the autocomplete's `data-no-results-message` and is a separate message.

### Template block

```njk
{% if noResultsError %}
  <div class="govuk-!-margin-top-6" id="no-results">
    <h2 class="govuk-heading-s">{{ noResultsHeader }}</h2>
    <p class="govuk-body">{{ noResultsText }}</p>
    <ul class="govuk-list govuk-list--bullet">
      <li>{{ noResultsSpellingText }}</li>
      <li><a href="/courts-tribunals-list" class="govuk-link">{{ noResultsAzLinkText }}</a></li>
    </ul>
  </div>
{% endif %}
```

The ticket's snippet wraps the block in its own `govuk-grid-row` / `govuk-grid-column-full`. Because the block already sits inside the page's `two-thirds` column, that would nest a grid row inside a column for no layout gain. The plan drops the wrapper (see Clarifications). The `id="no-results"` gives tests a stable structural selector. The spacing utility class is optional.

### Controller change (failure branch only)

```ts
return res.render("search/index", {
  en,
  cy,
  errors: [{ text: t.errorMessage, href: "#location" }],
  noResultsError: true,
  locale
});
```

## 3. Error Handling & Edge Cases

- **Empty submission** (`locationId` missing or `""`): failure branch, block shown.
- **Free text that does not match a court**: without JS, the raw text is posted as `locationId`. `parseInt` gives `NaN`, so the failure branch runs and the block is shown. With JS, the autocomplete either posts nothing or posts text that is not an ID, so the result is the same.
- **Numeric ID that does not exist** (for example `999`): `getLocationById` returns null, so the failure branch runs and the block is shown.
- **Numeric-prefixed text** (for example `"1abc"`): `parseInt` gives `1`. If location 1 exists, this redirects. This is existing behaviour and out of scope, but it is worth knowing (see Clarifications).
- **`GET /search` and `GET /search?locationId=…`**: `noResultsError` is never passed, so no block.
- **Valid selection**: redirects to `/summary-of-publications?locationId=…`, so no block. Pressing Back after recovering must not show the block. This already works because of `NO_STORE_CACHE_CONTROL` and the existing back-button-history behaviour, and the existing E2E step covers it.
- **Welsh**: locale comes from `res.locals.locale`. The template reads top-level locale keys, so `?lng=cy` renders the Welsh block. `lng=cy` survives the POST because the form posts back to the same URL, as the existing Welsh E2E already shows.
- **Accessibility**: the block uses an `h2` under the page `h1`, so the heading order is correct. The link text makes sense on its own. The two A-Z links point to the same URL with different text, which is acceptable under WCAG 2.4.4 because each makes sense in context.

## 4. Acceptance Criteria Mapping

| AC | How it is met | Verified by |
|---|---|---|
| Empty Continue shows the error summary, inline error and the no-results block below the A-Z link | `noResultsError: true` in the failure branch, block placed after the A-Z `<p>` | Unit test, template test (order), E2E |
| Same for unmatched text | Same failure branch (NaN or unknown ID) | Unit test `it.each` (unknown and non-numeric) |
| Not shown on first load or after a successful selection | Flag only set in the failure branch | Unit tests (GET, valid POST), template test (absent), E2E (after Back) |
| Link goes to `/courts-tribunals-list` | Hard-coded href in the block | Template test, E2E |
| Welsh with `?lng=cy` | cy.ts strings | Template test (cy), E2E Welsh journey |
| en/cy keys match | Both files get the same 4 keys | Existing parity test, plus the required-keys list extended |
| Unit test | `index.test.ts` changes | — |
| Template test | `index.njk.test.ts` changes | — |
| E2E extended | `search.spec.ts` changes, no new test | — |

## 5. Test Scenarios

### Unit: `index.test.ts` (AAA)
- **U1**: POST failure (`{}`, `{ locationId: "999" }`, `{ locationId: "invalid" }`): render called with `noResultsError: true` alongside `errors`. Extend the existing `it.each` `objectContaining`.
- **U2**: POST failure with the `cy` locale: render includes `noResultsError: true` and the Welsh error.
- **U3**: GET without and with `locationId`: render context has no `noResultsError`. Use `expect(res.render.mock.calls[0][1]).not.toHaveProperty("noResultsError")`.
- **U4**: POST with a valid `locationId`: redirects and render is not called. This is already covered, so just confirm `render` was not called.

### Template: `index.njk.test.ts` (Cheerio, no AAA comments)
- **T1**: `noResultsError: true` with `en`: `#no-results` exists, `h2` text is `en.noResultsHeader`, the `p` is `en.noResultsText`, there are 2 `li`, the first is `en.noResultsSpellingText`, and the second contains a link with text `en.noResultsAzLinkText` and `href="/courts-tribunals-list"`.
- **T2**: Without `noResultsError`, including when `errors` is present without the flag: `#no-results` has length 0.
- **T3**: `noResultsError: true` with `cy`: Welsh header, text, spelling and link text are rendered.
- **T4**: Order: the block comes after the A-Z link paragraph. Assert that `$("#no-results").prevAll("p").find('a[href="/courts-tribunals-list"]')` has length 1, or compare indices among the column's children.
- **T5**: Locale keys: the parity test already exists. Add the 4 keys to the `requiredKeys` list.

### E2E: `e2e-tests/tests/search.spec.ts` (extend, do not add)
- **E1**: In the existing test "user sees validation error when submitting without selecting a location", after the error summary assertions:
  - Assert `getByRole("heading", { level: 2, name: "There are no matching results." })` is visible.
  - Assert `getByText("Double check your spelling")` is visible.
  - Assert `getByRole("link", { name: "Find a court or tribunal using A to Z" })` has `href="/courts-tribunals-list"`.
  - The existing axe check then covers the block, as long as it runs after the block assertions.
  - After the existing recover-and-Back step, assert the no-results heading is hidden.
- **E2**: In the existing "@nightly" Welsh test, after the Welsh error summary assertions, assert the Welsh heading "Nid oes unrhyw ganlyniadau cyfatebol." and the link "Dod o hyd i lys neu dribiwnlys gan ddefnyddio A - Y" with `href="/courts-tribunals-list"`. The existing Welsh axe check covers it.
- **E3** (unmatched text, error path the AC names): to keep the test count low, add a short step to E1 before the recovery: type `zzzzzzzzzzz` without selecting an option, press Continue, and assert the no-results block is visible. If the autocomplete makes that unreliable, rely on unit test U1 instead (see Clarifications).

## CLARIFICATIONS NEEDED

1. **Nested grid wrapper**: the ticket's snippet adds a `govuk-grid-row` / `govuk-grid-column-full` inside the existing `two-thirds` column. The plan drops it as redundant nesting. Confirm, or say if the block is meant to sit outside the two-thirds column at full width. If so, it moves after the closing `</div>` of the column.
2. **Showing the block for an empty submission**: GOV.UK validation guidance would normally show only the error for an empty field. "There are no matching results" with "Double check your spelling" reads oddly when nothing was typed. The ticket explicitly asks for parity with OG CaTH, so the plan follows it, but product should confirm this is intended.
3. **Welsh E2E coverage**: the existing Welsh journey is tagged `@nightly`, so the Welsh no-results check will only run nightly. Is that acceptable, or should a short `?lng=cy` check go into the non-nightly validation test?
4. **Unmatched-text E2E step (E3)**: with JS on, the autocomplete controls what is posted for free text. Confirm whether the E2E should cover typed-but-unmatched text, or whether unit coverage (U1) is enough.
5. **Existing `parseInt` leniency** (out of scope): `"1abc"` parses to `1` and can redirect to a real court. Should this be tracked as a separate issue?
