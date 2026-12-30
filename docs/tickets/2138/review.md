# Code Review: Issue #2138

## Summary

The change makes `POST /publication` accept `x-language: BI_LINGUAL`, the value old CaTH accepted. It normalises it to `Language.BILINGUAL` at the single parse point, `parsePublicationHeaders`. `BILINGUAL` is still accepted, and all other values are rejected with the existing message. The OpenAPI source and the generated APIM publisher document both list `BI_LINGUAL`.

Files changed:
- `libs/api/src/blob-ingestion/publication-headers.ts` (+5/-1)
- `libs/api/src/blob-ingestion/publication-headers.test.ts`
- `apps/api/src/routes/v1/publication.test.ts`
- `docs/api/openapi.yaml`
- `infrastructure/resources/swagger/api-swagger.json`

Checks run during the review:
- `yarn workspace @hmcts/blob-ingestion vitest run --coverage`: 11 files and 204 tests passed.
- `apps/api` `vitest run --coverage`: 7 files and 96 tests passed.
- `biome check` on the changed TS files: clean.
- `tsc --noEmit -p libs/api`: clean.
- I regenerated the publisher document with `buildPublisherDocument(readPublisherInputs(REPO_ROOT))` into `/tmp`. It is byte-identical to the committed `infrastructure/resources/swagger/api-swagger.json`, so the `openapi-publisher-check` CI job (`committed-publisher-document.test.ts`) will pass.

I also checked the other inbound paths. `parsePublicationHeaders` has one caller, `apps/api/src/routes/v1/publication.ts:41`. It runs before the JSON, flat-file and LCSU/PDDA branches, and the root `routes/publication.ts` re-exports v1. No other code checks `x-language` against `Language`. `validation.ts` only does database checks. The manual and non-strategic upload pages use form `<select>` values, not the header. No inbound path was missed.

All tasks in `tasks.md` are ticked, and the code matches them. The plan's DECISIONS are followed: the enum lists both spellings, `BI_LINGUAL` is the preferred value, and `BILINGUAL` is not marked deprecated.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **The route test does not prove the response round trip, although the plan says it does.** `apps/api/src/routes/v1/publication.test.ts:155-165`
   - The plan's AC table (section 4) says "Route test covers the round trip". But `processBlobIngestion` is mocked (`publication.test.ts:11`), so the test only proves the parser maps `BI_LINGUAL` to `BILINGUAL` on its way into the service. The `BI_LINGUAL` in the response is proven separately, by `artefact-response.test.ts:87-93` and `service.test.ts:378-384`. Together these cover AC 4, so no code change is needed.
   - Optional: to show the full round trip in one place, have the mock return `{ ..., language: "BI_LINGUAL" }` and assert on the `jsonMock` body. Otherwise, correct the plan's wording.

2. **The supersede prose in the OpenAPI document does not say the two spellings match.** `docs/api/openapi.yaml:216-217`
   - It says a publication supersedes when "`x-language` ... all match". A publisher could read that as meaning `BI_LINGUAL` and `BILINGUAL` uploads do not supersede each other. They do, because both are stored as `BILINGUAL`, as the plan intends.
   - Consider adding "(`BI_LINGUAL` and `BILINGUAL` count as the same language)". Then regenerate with `yarn openapi:publisher`.

3. **"Old CaTH" in the public description.** `docs/api/openapi.yaml:676-678`
   - This text is published to APIM for external publishers. "It matches the value old CaTH accepted" uses internal shorthand. New publishers need no history, and migrating publishers would know it as PIP / pip-data-management.
   - Consider: "Send `BI_LINGUAL` for a bilingual publication. This is the value reported on the `Artefact` body. `BILINGUAL` is also accepted and treated the same way."

4. **Inconsistent quoting in the `it.each` titles.** `libs/api/src/blob-ingestion/publication-headers.test.ts:270` and `:279`
   - The accept test quotes the value (`'%s'`), which is useful because one case has spaces around it. The reject test does not (`%s`). Use `'%s'` in both so the test names read the same way.

## ✅ Positive Feedback

- The fix sits at the one module that knows the wire header names, so the JSON, flat-file and LCSU paths all get it from one change. Nothing downstream changed.
- `BI_LINGUAL` is normalised before storage rather than stored as sent. This keeps supersede matching (`createArtefact`), `LANGUAGE_LABELS` and the `WELSH`-to-`cy` locale mapping working, and needs no data migration.
- A `Map` is used instead of an object literal, so `toString` and `__proto__` cannot match through the prototype chain. There is a test for `toString` (`publication-headers.test.ts:279`).
- Normalising happens after `readHeader` trims the value, so `" BI_LINGUAL "` is handled. Case-sensitive matching is kept, as old CaTH's Spring enum binding did, and `bi_lingual` and `BI-LINGUAL` are tested as rejected.
- The comment at `publication-headers.ts:19` explains why the alias exists rather than what it does, as CLAUDE.md asks. The constant sits at module top level, after `HEADER`, as the module-ordering rule requires.
- The swagger JSON was regenerated, not edited by hand, and it has no drift. The task note correctly says `openapi:publisher` is the right script and `openapi:json` is not.
- The old `BILINGUAL` test was folded into the `it.each`, so there is no duplicate.

## Test Coverage Assessment

- **Unit tests:** Good.
  - The parser accepts and normalises `BI_LINGUAL`, `BILINGUAL` and `" BI_LINGUAL "` (`publication-headers.test.ts:270-277`).
  - It rejects near-miss values with the exact existing message (`:279-292`). The `FRENCH` rejection test is kept (`:256-268`).
  - A route-level test proves the real parser is wired in and the request returns 201 (`apps/api/src/routes/v1/publication.test.ts:155-165`).
  - The tests follow AAA. The parser tests have no Arrange step because the input is inline, which matches the existing tests in the file.
- **E2E tests:** None added. This is justified: the change is a one-entry header mapping with no UI, the existing API journeys already cover rejection of an invalid `x-language` (`blob-ingestion.spec.ts:202`, `flat-file-ingestion.spec.ts:176`), and CLAUDE.md asks for the minimum number of E2E tests. `e2e-tests/utils/publication-upload.ts:74` already types `BI_LINGUAL`, and that type is now correct.
- **Accessibility tests:** N/A. This is an API-only change with no pages or templates.
- **Statement coverage per changed workspace:**
  - `@hmcts/blob-ingestion` (`libs/api`): **99.41%** (341/343). Above 80%.
  - `apps/api`: **97.05%**. Above 80%. `routes/v1/publication.ts` is 98.03%. Its one uncovered line, 83, is the multer non-`MulterError` path and is not part of this change.

## Acceptance Criteria Verification

- [x] `x-language: BI_LINGUAL` is accepted and the artefact is stored with language `BILINGUAL`.
  - The code is `libs/api/src/blob-ingestion/publication-headers.ts:20,45`. Line 102 passes the normalised value to `metadata.language`, which `repository/service.ts:148` persists.
  - Tests: `publication-headers.test.ts:270-277` and `apps/api/src/routes/v1/publication.test.ts:155-165`.
- [x] `x-language: BILINGUAL` is still accepted. Tested at `publication-headers.test.ts:270` (the `BILINGUAL` case).
- [x] An unrecognised value such as `FRENCH` is still rejected with the existing error message. The check is `publication-headers.ts:69-71`, and it is tested at `publication-headers.test.ts:256-268` and `:279-292`.
- [x] The `Artefact` response for a bilingual publication still reports `BI_LINGUAL`. The code is unchanged in `libs/api/src/blob-ingestion/artefact-response.ts:6`, and it is tested at `artefact-response.test.ts:87-93` and `repository/service.test.ts:378-384`.
- [x] The OpenAPI and APIM swagger list `BI_LINGUAL` as an accepted `x-language` value. See `docs/api/openapi.yaml:681` and `infrastructure/resources/swagger/api-swagger.json:281`. The JSON is byte-identical to the generator output.
- [x] Unit tests in `publication-headers.test.ts` cover `BI_LINGUAL` and `BILINGUAL`. See `libs/api/src/blob-ingestion/publication-headers.test.ts:270`.

Tally: 6 met, 0 partial, 0 unmet.

## Next Steps

- [ ] Optional: tighten the route test or the plan wording on the response round trip (Suggestion 1).
- [ ] Optional: add the supersede note and drop "old CaTH" from the published description, then run `yarn openapi:publisher` (Suggestions 2 and 3).
- [ ] Optional: make the `it.each` title quoting consistent (Suggestion 4).
- [ ] Commit, and open the PR against `master`.

## Overall Assessment

**APPROVED**
