# #2138: Publication API rejects x-language BI_LINGUAL, which old CaTH accepted

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** junaidiqbalmoj
**Labels:** bug
**Created:** 2026-12-17T09:17:52Z
**Updated:** 2026-12-17T09:29:23Z

## Description

## Problem
Publishers that send `x-language: BI_LINGUAL` to `POST /publication` get a 400 from CaTH. Old CaTH accepted that value, so publishers moving from old CaTH break.

- `parsePublicationHeaders` (`libs/api/src/blob-ingestion/publication-headers.ts:65`) checks `x-language` against the values of the `Language` enum, which are `ENGLISH | WELSH | BILINGUAL` (`libs/publication/src/language.ts:4`). `BI_LINGUAL` fails the check and the request is rejected with "Unable to parse x-language".
- Old CaTH accepted `BI_LINGUAL`. Its `Language` enum in `hmcts/pip-data-models` is `ENGLISH, WELSH, BI_LINGUAL`. `PublicationController` in `hmcts/pip-data-management` maps the header straight onto that enum with `@RequestHeader(LANGUAGE_HEADER) Language language`, which needs an exact match. The pip-data-management README tells publishers to send `x-language: {ENGLISH or WELSH or BI_LINGUAL}`.
  - Legacy's APIM swagger lists only `ENGLISH` and `WELSH`, but APIM did not enforce it. Its only policy check is `validate-jwt`, so `BI_LINGUAL` reached the backend and was accepted.
- No publisher could have been sending `BILINGUAL` to old CaTH, because Spring would have rejected it.
- CaTH's own response already reports bilingual as `BI_LINGUAL` (`toSpecLanguage`, `libs/api/src/blob-ingestion/artefact-response.ts:6`). That value cannot be sent back in.
- `e2e-tests/utils/publication-upload.ts:74` types `language` as `"ENGLISH" | "WELSH" | "BI_LINGUAL"`, so a test that passes `BI_LINGUAL` would get a 400.

## Approach
- In `parsePublicationHeaders`, accept `BI_LINGUAL` and store it as `Language.BILINGUAL`. Keep accepting `BILINGUAL` too, because it does no harm. There is no enum rename and no data migration.
- Update the `x-language` description and enum in `docs/api/openapi.yaml`, and in `infrastructure/resources/swagger/api-swagger.json`, so they list `BI_LINGUAL` as the inbound value.
- Leave the type in `e2e-tests/utils/publication-upload.ts` as it is, since it will then be correct.

## Acceptance criteria
- [ ] `x-language: BI_LINGUAL` is accepted and the artefact is stored with language `BILINGUAL`.
- [ ] `x-language: BILINGUAL` is still accepted.
- [ ] An unrecognised value such as `FRENCH` is still rejected with the existing error message.
- [ ] The `Artefact` response for a bilingual publication still reports `BI_LINGUAL`.
- [ ] The OpenAPI and APIM swagger list `BI_LINGUAL` as an accepted `x-language` value.
- [ ] Unit tests in `publication-headers.test.ts` cover `BI_LINGUAL` and `BILINGUAL`.


## Comments

No comments on this issue.
