# Plan: #1395 E2E: app, accessibility and environment issues behind skipped E2E tests

TEMPLATE SOURCE: n/a

Scope: all seven items in one PR, as the requester asked.

| Item | What it was | Outcome |
|---|---|---|
| 1 | Court list pages: accordion ARIA, unlabelled search, unfocusable scroll region | App fix in 14 templates |
| 2 | Filter tag colour contrast | Already fixed by #1621; test re-enabled |
| 3 | Manage third-party subscribers errors on preview | Tests already replaced and running (#1324); preview check on this PR |
| 4 | Crime IDAM not configured on preview or nightly | Config fixed by #1911 and #1987; test re-enabled, with a SIT account copied from legacy PIP |
| 5 | CFT IDAM drops the Welsh locale | Test bug: CaTH sends `ui_locales`; IDAM keeps it in a cookie |
| 6 | PDDA HTML S3 upload returns 500 on preview | App config bug: region and bucket never set; key layout aligned with legacy |
| 7 | Non-strategic Excel uploads | App race on the court field (server-side name fallback); test out of date; Interim Applications download tab renamed |

## 1. Technical Approach

### Item 1: accordion `aria-controls`

GOV.UK Frontend 6.2.0's accordion (`govuk-frontend/dist/govuk/components/accordion/accordion.mjs:117`)
sets each section button's `aria-controls` to:

```js
`${this.$root.id}-content-${index + 1}`
```

`index` runs across **every** `.govuk-accordion__section` in that accordion, not per inner
loop. The same value is the `sessionStorage` key for remembering expanded state
(`getIdentifier()` / `storeState()`).

Our list-type templates hand-write the accordion markup and break this in two ways:

- **No wrapper `id`**: `aria-controls="-content-1"`. Every list without an id also shares
  the same `sessionStorage` keys, so expanded state leaks between lists.
- **Wrapper `id` but no matching section-content `id`**: `aria-controls` points at nothing.

No template sets an `id` on `.govuk-accordion__section-content`. The same faulty pattern is
in 14 templates (the issue lists 6). All 14 are fixed here:

| Template (`apps/web/src/pages/(list-types)/…`) | Wrapper id today | Sections come from |
|---|---|---|
| `civil-and-family-daily-cause-list/civil-and-family-daily-cause-list.njk` | none | courtRoom × session (nested) |
| `cop-daily-cause-list/cop-daily-cause-list.njk` | none | courtRoom × session (nested) |
| `crown-advance-list/crown-advance-list.njk` | `accordion-advance-list` | group |
| `crown-daily-list/crown-daily-cause-list.njk` | `accordion-{{ loop.index }}` | courtRoom × session (nested) |
| `crown-firm-list/crown-firm-list.njk` | `accordion-day-{{ loop.index }}` | sitting |
| `daily-cause-list/civil-daily-cause-list.njk` | none | courtRoom × session (nested) |
| `et-daily-list/et-daily-list.njk` | none | courtRoom |
| `et-fortnightly-list/et-fortnightly-list.njk` | none | day |
| `family-daily-cause-list/family-daily-cause-list.njk` | none | courtRoom × session (nested) |
| `iac-daily-list/iac-daily-list.njk` | `accordion-{{ loop.index }}` | session |
| `magistrates-adult-court-list/magistrates-adult-court-list.njk` | none | session |
| `magistrates-public-adult-court-list/magistrates-public-adult-court-list.njk` | `accordion-default` | session |
| `magistrates-public-list/magistrates-public-list.njk` | none | courtRoom × session (nested) |
| `magistrates-standard-list/magistrates-standard-list.njk` | `accordion-{{ courtRoomCount }}` | sitting |

`sjp-public-list` already uses the `govukAccordion` macro and is unaffected.

**Strategy:** keep the hand-written markup. Switching to the `govukAccordion` macro would
change the custom section headings on 14 pages and widen the visual regression risk. In
each template:

1. Give the wrapper a unique id prefixed with the list type, for example
   `civil-and-family-accordion-{{ loop.index }}` where the accordion sits inside the
   `courtLists` loop. The prefix stops `sessionStorage` state being shared between list types.
   The suffix comes from the enclosing loop, so ids stay unique when a page renders several
   accordions.
2. Set `{% set accordionId = "…" %}` once and use it for both the wrapper and the section ids.
3. Give each `.govuk-accordion__section-content` `id="{{ accordionId }}-content-{{ sectionIndex }}"`:
   - single loop: `sectionIndex` is `loop.index`
   - nested loops (courtRoom × session): a running counter, reset before the outer loop and
     incremented per section. Nunjucks `set` inside a `for` resolves up to the outer frame
     (`magistrates-standard-list.njk:49-51` already relies on this for `courtRoomCount`).
     The template tests confirm it.

### Item 1: unlabelled search input

`<input id="case-search-input">` has no `<label>` in 10 templates. Each one shows an
`<h2>{{ t.searchCases }}</h2>` above the input:

`civil-and-family-daily-cause-list`, `cop-daily-cause-list`, `crown-advance-list`,
`crown-daily-list`, `crown-firm-list`, `daily-cause-list/civil-daily-cause-list`,
`family-daily-cause-list`, `magistrates-adult-court-list`, `magistrates-public-list`,
`magistrates-standard-list`.

**Strategy:** add a visually hidden label, as in `iac-daily-list.njk:47`:

```njk
<label class="govuk-label govuk-visually-hidden" for="case-search-input">{{ t.searchCases }}</label>
```

The label reuses the key each template already shows in its heading, so no new en/cy
content is needed. Where a template's search heading uses a different key, use that key.

### Item 1: scrollable region not focusable

In 8 templates an inline `<style>` sets `.govuk-accordion__section-content { overflow: auto hidden; }`,
so wide tables scroll horizontally but keyboard users can't reach the region:

`civil-and-family-daily-cause-list`, `cop-daily-cause-list`, `crown-advance-list`,
`crown-daily-list`, `crown-firm-list`, `daily-cause-list/civil-daily-cause-list`,
`family-daily-cause-list`, `iac-daily-list`.

**Strategy:** add `tabindex="0"` to `.govuk-accordion__section-content` in those 8 templates
only. Templates without the overflow rule don't scroll and don't get it.

### Item 2: filter tag colour contrast

The issue reports MOJ filter tags as `#0b0c0c` on `#1d70b8` (3.78:1). Since then #1621
restyled `.moj-filter__tag` to black text on white (`apps/web/src/assets/css/filter-overrides.scss:87-102`).
The skipped test has moved to `e2e-tests/tests/alphabetical-search.spec.ts:421` and is
`test.fixme`.

**Strategy:** re-enable the test and run it. Only if it still fails, fix the colour in
`filter-overrides.scss` (white text on blue, or the MOJ default, whichever the #1621 mock-up
agreed).

**Result:** the re-enabled test passes locally with no CSS change. #1621 fixed item 2.

### Item 3: Manage third-party subscribers on preview

#1324 replaced `third-party-user-management.spec.ts` (the three skipped tests) with one
journey test, `e2e-tests/tests/system-admin/third-party-subscriber.spec.ts:25`, which is not
skipped and passes in the nightly. The nightly runs against a local app, though, and PR CI
runs `test:e2e`, which leaves out `@nightly`, so CI never runs it against a preview, the only
place it failed.

**Strategy:** no code change. Run the spec against this PR's preview
(`CATH_SERVICE_WEB_URL=<preview>`), and check the web pod logs if it fails.

### Item 4: Crime IDAM

The symptom (staying on `/crime-login?lng=en`) is the 503 branch in
`apps/web/src/pages/(auth)/crime-login/index.ts:6-9`, taken when the client id or secret is
missing. #1911 fixed why they were missing (a `values.dev.yaml` secret that didn't exist made the
all-or-nothing Key Vault load fail), and the client secrets were created in `cath-aat` on
4 December. #1911 also deleted the "language parameter is preserved" test, because Crime IDAM
rejects `ui_locales`. #1987 made `CRIME_IDAM_BASE_URL` resolve per environment: SIT for local and
the nightly, PRP for aat and therefore for previews.

**Strategy:** re-enable `crime-idam.spec.ts:5` and accept either host
(`/login\.(sit|prp)\.cjscp\.org\.uk/`).

**What the local run found:** CaTH now reaches the SIT sign-in page, but SIT rejects the only
test account, `crime-valid-test-account` (`idamprptestuser@…`), because it's a PRP account.
Legacy pip-frontend ran this sign-in only in its nightly, against the deployed staging site,
which uses PRP. CaTH's nightly runs a local app against SIT. Pointing the local app at PRP fails
with `redirect_uri_mismatch`: PRP doesn't allow `https://localhost:8080/crime-login/return`.

**Agreed with the requester:** the test uses the account for the CJSCP environment it lands on:
`crime-valid-test-account-sit` for SIT, and the existing PRP account for PRP (aat and previews).
Legacy PIP already had a SIT account in `pip-bootstrap-stg-kv` under these names; the requester
copied it into `cath-bootstrap-aat`, and the sign-in passes locally against SIT with it. The nightly
loads the SIT secrets with an `export_optional_secret` and `run-with-credentials.js` loads them as
optional secrets, so if they're ever missing the test skips with a clear reason rather than failing.

### Item 5: CFT IDAM and the Welsh locale

CaTH sends `ui_locales=cy` correctly: `sign-in` redirects to `/cft-login?lng=cy`, and
`cft-login/index.ts` puts `ui_locales: locale` on the `/o/authorize` URL. CFT IDAM
(`idam-web-public`, `OIDCLocaleChangeInterceptor` and a `CookieLocaleResolver`) reads
`ui_locales` once and keeps the locale in its `idam_ui_locales` cookie, so the page it finally
lands on has no locale in the URL. The skipped test checked `page.url()` after the redirects.

**Strategy:** test-only. Assert `ui_locales=cy` on the authorize request CaTH sends
(`page.waitForRequest`), for both the sign-in journey and `/cft-login?lng=cy`. The nightly
timeouts are already fixed: #1455 moved the nightly to 07:30 UTC, out of the AAT shutdown.

### Item 6: PDDA HTML (LCSU) upload to Xhibit S3

`POST /publication` with `x-type: LCSU` calls `uploadHtmlToS3()`, which needs
`AWS_S3_XHIBIT_REGION` and `AWS_S3_XHIBIT_BUCKET_NAME` as well as the access keys. Only the keys
were deployed, so every LCSU upload outside local development threw, and the route returned a
generic 500. This is an app bug in every deployed environment, not only previews.

Legacy `pip-publication-services` is the reference:

- region `eu-west-1` (`application.yaml`)
- bucket `xhibit.justice.gov.uk` in prod and `staging.xhibit.justice.gov.uk` in every other
  environment (`sds-flux-config/apps/pip/publication-services/*.yaml`)
- each file goes to the bucket root under its original filename
  (`NotificationController.java:236`); CaTH used a `pdda-html/` prefix that ticket 334 left as
  "confirm this is acceptable"
- its CI functional test uploaded to the staging bucket and deleted the file afterwards

**Strategy (agreed with the requester):**

- `apps/api/helm/values.yaml`: `AWS_S3_XHIBIT_REGION: 'eu-west-1'`, and
  `AWS_S3_XHIBIT_BUCKET_NAME` as a `get (dict …) .Values.global.environment` lookup: prod →
  `xhibit.justice.gov.uk`, everything else → `staging.xhibit.justice.gov.uk`. Tested in
  `values.yaml.test.ts`, like the web chart's Crime IDAM URL.
- `libs/pdda-html-upload`: the key prefix defaults to empty (the bucket root), and an empty
  `AWS_S3_XHIBIT_PREFIX` is honoured (`??` instead of `||`). Configuration errors name the
  missing variables, never their values.
- CI: `job.e2e-test.yml` and `nightly.yml` export the Xhibit keys from `cath-bootstrap-aat`
  through the existing masked `export_secret`, plus the region and staging bucket.
  `run-with-credentials.js` maps the keys for local runs; `.env.example` documents the opt-in
  region and bucket.
- Public artifacts: the repo is public, and failed E2E runs upload their output as artifacts,
  where masking doesn't apply. AWS SDK errors can carry the access key ID, so
  `pdda-html-s3-upload.spec.ts` reports S3 failures by error name and HTTP status only.
- Re-enable the upload test.

### Item 7: Non-strategic Excel uploads

**The court error is a real race.** The court field is a text input named `locationId` that holds
the court's name. `search-autocomplete.ts` replaces it with a hidden numeric `locationId` only after
fetching every location from `/locations`. Until then, or without JavaScript, or if the fetch returns
nothing, the form posts the name as `locationId`, and `validateLocation` reports "Please enter and
select a valid court" even for a court preselected with `?locationId=`. A trace of the E2E run shows
each submit about 0.2 s after the `/locations` fetch starts, so the error appears only when the
machine is busy, as in a full nightly run.

**Fix (agreed with the requester): a server-side fallback.** `resolveLocationIdFromName` in
`libs/admin-pages/src/manual-upload/upload-form-helpers.ts` runs before validation on the manual and
non-strategic upload pages. When `locationId` isn't a number, it looks the court up by its exact name
(`getLocationByName` in `@hmcts/location`; court names are unique) and uses that id. A name that
matches no court still gets the existing error. The shared autocomplete script and the other six
pages that use it are unchanged.

The test also failed for three other reasons, all in the test:

1. #1835 made all 16 Business and Property section tabs mandatory, but the test workbook had 3.
2. Its assertion expected only the two tabs with hearings in the download.
3. Nine uploads with PDF and email polling exceed the default time limit.

Separately, the Interim Applications download named its tab `Sheet1` (set in #1133 with no
recorded reason), while the E2E test expects `Hearing List`.

**Strategy:** build the workbook with all 16 tabs and assert all 16 in the download; set a
300-second time limit; remove a stale "skipped describe" comment. Name the Interim
Applications download tab `Hearing List` in both languages (the requester's choice): a
meaningful name screen readers announce, as tickets 943 and 945 ask for, and the name the upload
template uses. It's set explicitly, because the hearings tab can be found by position under
another name.

## 2. Implementation Details

Files to change:

- **The 14 accordion templates above.** Wrapper id, section-content ids, plus the label (10
  templates) and `tabindex` (8 templates) where listed.
- **Each template's co-located `.njk.test.ts`.** Add tests to the existing files, following
  `.claude/rules/testing.md` (Cheerio structure assertions, layered builders):
  - every `.govuk-accordion__section-content` has an id equal to
    `${wrapper id}-content-${n}`, with `n` counting across all sections in that accordion;
    for nested templates, build at least 2 court rooms × 2 sessions
  - all ids on the page are unique when there are several court lists
  - `label[for="case-search-input"]` exists and is visually hidden (10 templates)
  - `tabindex="0"` is present on section content in the 8 scrolling templates and absent in
    the others
- **`libs/test-support/src/nunjucks-test-helper.ts`.** New shared assertion
  `assertAccordionSectionsLinked($)`, exported from `@hmcts/test-support`, so the 14 template
  tests share one implementation of the `aria-controls` rule. Covered by
  `nunjucks-test-helper.test.ts` with a new `fixtures/accordion.njk`.
- **`et-fortnightly-list/et-fortnightly-list.njk.test.ts`.** New file: this template had no
  template test, so it gets one with just the accessibility block.
- **Old ids in existing tests.** Four tests asserted the old wrapper ids (`accordion-1`,
  `accordion-advance-list`, `accordion-day-1`, `accordion-default`) and are updated.
- **`e2e-tests/tests/publication-authorisation.spec.ts`.** Remove `LIST_PAGE_KNOWN_A11Y_RULES`
  (line 11) and the three spreads at lines 212, 227 and 273, and the comment at line 10.
- **`e2e-tests/tests/alphabetical-search.spec.ts:421`.** Change `test.fixme` back to `test`
  and remove the skip comment and `annotation`.
- **`apps/web/src/assets/css/filter-overrides.scss`.** Not changed; the re-enabled test passes.
- **Item 4:**
  - `e2e-tests/tests/crime-idam/crime-idam.spec.ts`: re-enable, accept SIT or PRP, and choose the
    account per environment
  - `.github/workflows/nightly.yml` and `e2e-tests/run-with-credentials.js`: optional SIT secrets
- **Item 5:** `e2e-tests/tests/cft-idam/cft-idam.spec.ts`: re-enable, assert on the authorize request.
- **Item 6:**
  - `apps/api/helm/values.yaml` and `values.yaml.test.ts`
  - `libs/pdda-html-upload/src/s3/s3-client.ts`, `s3-upload-service.ts` and their tests
  - `.github/workflows/job.e2e-test.yml`, `.github/workflows/nightly.yml`
  - `e2e-tests/run-with-credentials.js`, `apps/web/.env.example`
  - `e2e-tests/tests/api/pdda-html-s3-upload.spec.ts`
- **Item 7:**
  - `libs/location/src/repository/queries.ts` (`getLocationByName`), its export and tests
  - `libs/admin-pages/src/manual-upload/upload-form-helpers.ts` (`resolveLocationIdFromName`) and a new test file
  - `apps/web/src/pages/(admin)/manual-upload/index.ts` and `non-strategic-upload/index.ts`, and their tests
  - `libs/list-types/interim-applications-daily-cause-list/src/excel/excel-reformatter.ts` and its test
  - `e2e-tests/tests/admin/non-strategic-upload.spec.ts`

No locale, schema or database changes.

## 3. Error Handling & Edge Cases

- **Empty lists:** an accordion with no sections renders no section ids; tests cover an empty
  court room list and assert no error and no stray ids.
- **Several accordions on one page:** wrapper ids take a suffix from the enclosing loop, so
  `aria-controls` targets stay unique across accordions.
- **Nested loops:** the counter must not reset per court room; the test with 2 × 2 sections
  asserts ids `-content-1` to `-content-4`.
- **Remembered expanded state:** the new ids change the `sessionStorage` keys, so a user's
  previously remembered open/closed sections reset once. This is acceptable.
- **No JavaScript:** ids and labels are server-rendered, so nothing depends on the script
  running. `tabindex="0"` is harmless without JS.

## 4. Acceptance Criteria Mapping

| Issue #1395 criterion | How it's met |
|---|---|
| Items 1–7 fixed (or configured) | Items 1, 5, 6 and 7 are changed here; 2, 3 and 4 were fixed by earlier PRs, which this PR confirms and re-enables |
| Every skip or disabled rule referencing #1395 removed | `grep -rn 1395 e2e-tests` returns nothing |
| Full suite passes against a preview | The re-enabled specs run locally like the nightly, and against this PR's preview |

Verification:

1. Unit tests and Biome for the changed packages
2. The changed and re-enabled specs locally, with nightly settings (`LOCAL_DEV=true`, `VAULT_URI_SUFFIX=aat`)
3. The `@nightly` specs against this PR's preview, including `third-party-subscriber.spec.ts` for item 3
4. The PR preview pipeline

## 5. CLARIFICATIONS NEEDED

None outstanding. Agreed with the requester:

- fix all 14 templates that share the accordion pattern, not only the 6 named in the issue
- deliver all seven items in one PR, with this plan in it
- Interim Applications download tab: `Hearing List`
- Xhibit S3: match legacy PIP (region, buckets, bucket-root keys), and give CI the keys with
  logging limited to error names and status codes

- Crime IDAM: a separate SIT test account, copied from legacy PIP's `pip-bootstrap-stg-kv`
- Court field: a server-side name fallback on the two upload pages, not a change to the shared
  autocomplete

Outside the repo:

- Done: the SIT account is in `cath-bootstrap-aat` as `crime-valid-test-account-sit` and
  `crime-valid-test-account-password-sit`, the same names and values as in `pip-bootstrap-stg-kv`.
  A password change there needs making in both vaults.
- Done: the prod bucket `xhibit.justice.gov.uk` is what legacy PIP's production uses today
  (`sds-flux-config/apps/pip/publication-services/prod.yaml`), which the requester accepted as
  confirmation. Still worth watching: the first LCSU uploads from aat, to confirm the keys can write
  to the staging bucket from AKS (the local and CI runs write from outside AKS)
