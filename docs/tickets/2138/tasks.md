## Implementation Tasks

- [x] Add a `LANGUAGE_ALIASES` `Map` (`BI_LINGUAL` → `Language.BILINGUAL`) to `libs/api/src/blob-ingestion/publication-headers.ts`, and normalise the `x-language` value right after `readHeader` (line 41) so the presence check, enum check and `metadata.language` all use the normalised value
- [x] In `libs/api/src/blob-ingestion/publication-headers.test.ts`, add an `it.each` showing that `BI_LINGUAL`, `BILINGUAL` and `" BI_LINGUAL "` are accepted with `metadata.language === "BILINGUAL"`, and fold in the existing `BILINGUAL` test (lines 270-277)
- [x] In `libs/api/src/blob-ingestion/publication-headers.test.ts`, add an `it.each` showing that `bi_lingual`, `BI-LINGUAL` and `toString` are rejected with the existing `Unable to parse x-language...` message (keep the `FRENCH` test)
- [x] In `apps/api/src/routes/v1/publication.test.ts`, add a test showing that a request with `x-language: BI_LINGUAL` returns 201 and calls `processBlobIngestion` with `language: "BILINGUAL"`
- [x] Update the `PublicationLanguage` parameter in `docs/api/openapi.yaml` (lines 671-681): set the enum to `[ENGLISH, WELSH, BI_LINGUAL, BILINGUAL]`, and rewrite the description so `BI_LINGUAL` is the preferred value to send, matching old CaTH and the response, and `BILINGUAL` is also accepted (not deprecated)
- [x] Reword the `Artefact.language` description in `docs/api/openapi.yaml` (lines 1008-1010) so it no longer describes `BILINGUAL` as the inbound value
- [x] Regenerate `infrastructure/resources/swagger/api-swagger.json` with `yarn openapi:publisher` (the plan named `yarn openapi:json`, which writes the full API document, not the publisher one) (do not edit it by hand), then confirm no drift against a fresh `/tmp/openapi.json`
- [x] Run `yarn lint:fix` and `yarn test` from the repo root
- [x] Decision 4 (2026-12-29): replace `LANGUAGE_ALIASES` with an `INBOUND_LANGUAGE` map of the only accepted wire values (`ENGLISH`, `WELSH`, `BI_LINGUAL`), move `BILINGUAL` into the rejection tests, drop `BILINGUAL` from the `x-language` enum and descriptions in `docs/api/openapi.yaml`, and regenerate `api-swagger.json`
