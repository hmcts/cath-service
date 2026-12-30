# Plan: #2138 Publication API rejects x-language BI_LINGUAL, which old CaTH accepted

## 1. Technical Approach

Normalise the inbound `x-language` header at the single point where it is parsed, `parsePublicationHeaders`. A small alias map turns `BI_LINGUAL` into `Language.BILINGUAL` before the existing enum check runs. Everything after the parser already gets `Language.BILINGUAL`, so nothing downstream changes.

Verified against the code:

- `libs/api/src/blob-ingestion/publication-headers.ts:41` reads the header. Lines 65-67 check it with `isEnumValue(Language, language)`, which is `Object.values(...).includes(...)` at lines 140-142: an exact, case-sensitive match. Line 98 passes the raw string through as `metadata.language`.
- `libs/publication/src/language.ts:1-5` is `ENGLISH | WELSH | BILINGUAL`, so `BI_LINGUAL` fails today with "Unable to parse x-language..." (`unparseable`, lines 127-129). The ticket's claim is correct.
- `libs/api/src/blob-ingestion/artefact-response.ts:5-11` (`toSpecLanguage`) already maps `BILINGUAL` to `BI_LINGUAL` on the response, at lines 22 and 58. No change is needed there.
- `e2e-tests/utils/publication-upload.ts:74` types `language` as `"ENGLISH" | "WELSH" | "BI_LINGUAL"`. That type becomes correct once the fix lands, so it is left alone, as the ticket says.
- `libs/legacy-third-party-fulfilment/src/push/headers.ts:9,24` already sends `BI_LINGUAL` outbound to legacy third parties. This supports the ticket's point that legacy's wire value is `BI_LINGUAL`.

Key decisions:

- **Normalise, do not store the alias.** `createArtefact` (`libs/publication/src/repository/queries.ts:40-49`) supersedes when court, list type, content date, language and provenance all match. If `BI_LINGUAL` were stored as sent, a `BI_LINGUAL` upload would not supersede an existing `BILINGUAL` artefact, and vice versa. It would also break `LANGUAGE_LABELS` (`libs/admin-pages/src/manual-upload/model.ts:33-37`) and anything else keyed on `Language`. Normalising in the parser means only `BILINGUAL` ever reaches the database.
- **No enum rename and no data migration**, as the ticket says.
- **Keep the change inside the parser.** The parser's header comment (lines 19-21) says it "is the only module that knows the wire header names". A wire alias belongs there.

Other inbound paths checked and ruled out:

| Path | Why it is not affected |
|---|---|
| `apps/api/src/routes/publication.ts` (root `POST /publication`) | Re-exports `./v1/publication.js`. Both routes call `parsePublicationHeaders` (`apps/api/src/routes/v1/publication.ts:41`), which is the only caller. One fix covers both. |
| LCSU / PDDA HTML (`x-type: LCSU`) | Goes through the same `parsePublicationHeaders` call. Covered. |
| `libs/api/src/blob-ingestion/validation.ts` | Database checks only (list type and location). The comment at line 15 confirms header enums are checked in the parser. |
| Manual upload / non-strategic upload (`libs/admin-pages/src/manual-upload/validation.ts:111`, `apps/web/src/pages/(admin)/non-strategic-upload/index.ts:52`) | These are web form `<select>` values built from `LANGUAGE_LABELS` (`Language` keys), not `x-language`. Only presence is checked. Not affected. |
| `libs/test-support/src/routes/test-support/mock-courtel.ts:12` | Outbound mock that only checks the header is present. Not inbound parsing. |
| `apps/ui-baseline/cath/seed.ts:220`, `apps/ui-baseline/pip/seed.ts:73` | Clients that send to CaTH and legacy PIP. Their fixtures use `ENGLISH` (`apps/ui-baseline/cath/records.ts:123`). Not affected. |

**E2E test: not warranted.** The fix is a pure header-to-metadata mapping with no UI and no new journey. The real parser is already exercised end to end by the route unit test: `apps/api/src/routes/v1/publication.test.ts:6-16` mocks `@hmcts/blob-ingestion` with `importActual`, so `parsePublicationHeaders` there is the real function. The existing E2E API journeys (`e2e-tests/tests/api/blob-ingestion.spec.ts:202`, `flat-file-ingestion.spec.ts:176`) already cover rejection of an invalid `x-language`. CLAUDE.md says to keep the E2E test count to a minimum. Adding a run against Postgres, blob storage and Azure AD just to prove a one-entry map would cost far more than it adds. Unit tests in the parser, plus one route-level test, are enough.

## 2. Implementation Details

TEMPLATE SOURCE: n/a

No API endpoint changes: same routes, headers and status codes, and the error message is unchanged. The set of accepted header values gets wider, which is a documentation change only. No DB schema change and no migration: stored values stay `ENGLISH | WELSH | BILINGUAL`.

### `libs/api/src/blob-ingestion/publication-headers.ts`

Add a module-level constant after `HEADER` (lines 5-17). Use a `Map`, not an object literal, so that values like `toString` or `__proto__` cannot match through the prototype chain:

```typescript
// Old CaTH's Language enum spells bilingual BI_LINGUAL, so legacy publishers send that.
const LANGUAGE_ALIASES = new Map<string, Language>([["BI_LINGUAL", Language.BILINGUAL]]);
```

Normalise straight after reading the header (line 41). Then let the existing presence check, enum check and metadata use the normalised value:

```typescript
const rawLanguage = readHeader(headers, HEADER.language);
const language = rawLanguage ? (LANGUAGE_ALIASES.get(rawLanguage) ?? rawLanguage) : undefined;
```

- `requirePresent(errors, HEADER.language, language)` at line 51 behaves the same, because normalisation never turns a present value into `undefined`.
- `isEnumValue(Language, language)` at line 65 is unchanged. `BILINGUAL` passes as before, `BI_LINGUAL` now passes as `BILINGUAL`, and anything else fails with the same message.
- `language: language as string` at line 98 now carries `BILINGUAL` for both spellings.

Leave `PublicationMetadata.language` as `string` (line 157). Narrowing it to `Language` would spread type changes into `service.ts` and its tests, which this ticket does not need.

### `docs/api/openapi.yaml` (lines 671-681, `PublicationLanguage` parameter)

- `enum: [ENGLISH, WELSH, BI_LINGUAL, BILINGUAL]` (decided: list both).
- Rewrite the description, which currently presents `BILINGUAL` as the inbound value and describes an "asymmetry". It should say that `BI_LINGUAL` is the value to send, that it matches old CaTH and the `Artefact` response, and that `BILINGUAL` is also accepted. Do not mark `BILINGUAL` as deprecated; it is supported indefinitely.
- Response schema at lines 1006-1010: remove the "an inbound `x-language` of `BILINGUAL` is reported here as `BI_LINGUAL`" note, or reword it so it no longer says `BILINGUAL` is the inbound value. The enum `[ENGLISH, WELSH, BI_LINGUAL]` stays as it is.

### `infrastructure/resources/swagger/api-swagger.json` (lines 271-285 and 624-631)

Do not edit this file by hand. It is generated from the YAML (`package.json:52`, `scripts/openapi-to-json.mjs`), and CI checks it for drift (`.github/workflows/stage.infrastructure.yml:25-50`, `openapi-publisher-check`). Regenerate it with:

```bash
yarn openapi:json infrastructure/resources/swagger/api-swagger.json
```

APIM imports this file (`infrastructure/apim.tf:17`).

### Not changed

- `libs/publication/src/language.ts` and `language.test.ts`: enum unchanged.
- `libs/api/src/blob-ingestion/artefact-response.ts`: already emits `BI_LINGUAL`.
- `e2e-tests/utils/publication-upload.ts`: type becomes correct.

## 3. Error Handling & Edge Cases

| Input | Result |
|---|---|
| `BI_LINGUAL` | Accepted. `metadata.language === "BILINGUAL"`. Response reports `BI_LINGUAL`. |
| `BILINGUAL` | Accepted, as today. |
| `ENGLISH` / `WELSH` | Unchanged. |
| `" BI_LINGUAL "` | Accepted. `readHeader` trims first (line 117). |
| `bi_lingual`, `Bi_Lingual`, `bilingual` | Rejected with the existing message. Case-sensitive, matching current behaviour and Spring's exact enum binding in old CaTH. |
| `BI-LINGUAL`, `FRENCH`, `toString`, `__proto__` | Rejected with the existing `Unable to parse x-language...` message. The `Map` lookup cannot hit prototype keys. |
| Missing or empty / whitespace-only | `x-language is mandatory however an empty value is provided`, unchanged. |
| Multiple values (array) | First value used (line 116), then normalised as above. Unchanged behaviour. |

Supersede: a `BI_LINGUAL` upload and a `BILINGUAL` upload with the same court, date, list type and provenance supersede each other, because both are stored as `BILINGUAL`.

Locale: `service.ts:172` maps only `WELSH` to `cy`, so bilingual stays `en` for both spellings. Unchanged.

## 4. Acceptance Criteria Mapping

| AC | How it is satisfied | Verified by |
|---|---|---|
| `x-language: BI_LINGUAL` is accepted and stored as `BILINGUAL` | Alias map in the parser. `buildArtefactParams` (`service.ts:147`) persists `metadata.language`. | Parser unit test (`metadata.language === "BILINGUAL"`). Route test asserts `processBlobIngestion` gets `language: "BILINGUAL"` and returns 201. |
| `x-language: BILINGUAL` is still accepted | Enum check unchanged. | Existing test at `publication-headers.test.ts:270-277`, kept. |
| `FRENCH` is still rejected with the existing message | Normalised value still goes through `isEnumValue`. | Existing test at `publication-headers.test.ts:256-268`, kept. Plus new lowercase/prototype-key rejection test. |
| Response for bilingual reports `BI_LINGUAL` | `toSpecLanguage` unchanged. | Existing `artefact-response.test.ts:23-26,87-93` and `service.test.ts:378-384`. The route test only proves `BI_LINGUAL` reaches ingestion as `BILINGUAL`; ingestion is mocked there. |
| OpenAPI and APIM swagger list `BI_LINGUAL` | YAML edited, JSON regenerated. | `openapi-publisher-check` CI job and a manual diff review. |
| Unit tests in `publication-headers.test.ts` cover `BI_LINGUAL` and `BILINGUAL` | New `BI_LINGUAL` test next to the existing `BILINGUAL` one. | `yarn test` |

## 5. Test Scenarios

1. **Parser: bilingual spellings accepted and normalised** (`libs/api/src/blob-ingestion/publication-headers.test.ts`). Use `it.each` over `BI_LINGUAL`, `BILINGUAL` and `" BI_LINGUAL "`. For each: `errors` is `[]` and `metadata.language` is `"BILINGUAL"`. Fold in or replace the existing `BILINGUAL` test at lines 270-277 so it is not duplicated.
2. **Parser: near-miss values rejected with the existing message.** Use `it.each` over `bi_lingual`, `BI-LINGUAL` and `toString`. Each gives exactly one `x-language` error with the verbatim `Unable to parse x-language...` message. The existing `FRENCH` test at lines 256-268 stays.
3. **Route: legacy publisher journey** (`apps/api/src/routes/v1/publication.test.ts`). A JSON request with `x-language: BI_LINGUAL` returns 201, and `processBlobIngestion` is called with `expect.objectContaining({ language: "BILINGUAL" })`. This proves the real parser is wired into the route. The existing route test for a missing `x-language` (line 249) already covers the rejection path at this level.
4. **Docs drift.** After regenerating, `yarn openapi:json /tmp/openapi.json` followed by `diff` against the committed JSON shows no difference. This is the same check CI runs.

## DECISIONS (resolved clarifications)

1. **Swagger enum contents.** List both: `x-language` enum is `[ENGLISH, WELSH, BI_LINGUAL, BILINGUAL]`, with the description naming `BI_LINGUAL` as the preferred value.
2. **`BILINGUAL` lifetime.** Supported indefinitely. Not marked deprecated.
3. **Legacy APIM claim.** Background only; it does not affect the fix. No action.
4. **Changed 2026-12-29: `BILINGUAL` is no longer accepted inbound.** This supersedes decisions 1 and 2. `x-language` accepts only `ENGLISH`, `WELSH` and `BI_LINGUAL`, matching old CaTH's `Language` enum. `BILINGUAL` is rejected with the existing "Unable to parse x-language" message. The parser maps `BI_LINGUAL` to the stored `Language.BILINGUAL`, so the database, the `Artefact` response and supersession are unchanged. The swagger enum is `[ENGLISH, WELSH, BI_LINGUAL]`.
