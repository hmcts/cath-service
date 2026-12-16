# Codebase Findings: Issue #575

## Similar patterns

### Publication ingestion simulation
**Location:** `perf-tests/src/publication-ingestion.gatling.ts`
**What it does:** reads parameters with `getParameter`, resolves the load profile and thresholds, feeds `generated/run.json`, injects an open model, asserts failed % and p99.
**Relevant to AC:** AC1, AC7
**How to apply:** same shape for each page simulation; factor the shared protocol, injection and assertions into one module so four simulations don't repeat it.

### Load profile and thresholds
**Location:** `perf-tests/src/load-profile.ts`
**What it does:** `resolveLoadProfile` (custom/nightly) and `resolveThresholds` (`maxP99Ms`, `maxFailedPercent`), with `nonNegativeNumber` validation; no Gatling imports, unit tested.
**Relevant to AC:** AC7, AC12, AC15
**How to apply:** add p90/p95 parsing here, unit tested, without changing what the ingestion simulation asserts.

### Publication headers and slots
**Location:** `perf-tests/src/publication-request.ts`
**What it does:** `publicationHeaders`, `publicationSlot` (display window = run start → content date + 1 day), GraalJS-safe `toIsoString`.
**Relevant to AC:** AC2, AC13
**How to apply:** the Node setup script reuses both to publish fixtures.

### Seeding and cleanup
**Location:** `perf-tests/scripts/prepare.ts`, `seed.ts`, `cleanup.ts`, `test-support-client.ts`, `run-config.ts`
**What it does:** seeds `PERF_<ms>_Court N` locations (+ subscribers) through `/test-support`, writes `resources/generated/run.json`; cleanup is `DELETE /test-support/cleanup {prefix}`, which also deletes artefacts at the prefixed locations (`libs/test-data-cleanup/src/matching/where-builders.ts:20-31`).
**Relevant to AC:** AC11, AC13, AC14
**How to apply:** `test-support-client.ts` only does POST/DELETE today; add GET. Cleanup needs no change for artefacts.

### Plain-Node client_credentials token
**Location:** `e2e-tests/utils/api-auth-helpers.ts:20` (`getApiAuthToken`), `apps/ui-baseline/cath/seed.ts:143`
**What it does:** fetches an Entra client_credentials token with `fetch`.
**Relevant to AC:** AC13
**How to apply:** copy the pattern into perf-tests (not exported from a lib). `src/token.ts` uses Gatling `GlobalStore` and cannot run in Node.

### Script tests
**Location:** `perf-tests/scripts/seed.test.ts`
**What it does:** `fakeClient()` `vi.fn` routed by endpoint, AAA.
**How to apply:** same for the new setup script logic.

## Gatling JS SDK reference (3.16.102)

- `@gatling.io/core`: `css(selector[, attr])`, `regex`, `substring`, `bodyString`; validators `.is/.exists/.notExists/.count()/.saveAs`; `jsonFile(path)` / `csv` with `.circular()/.random()/.queue()/.shuffle()`; `getParameter`.
- `@gatling.io/http`: `status()`, `header("Location")`; `.formParam(k, v)`; `.disableFollowRedirect()` per request (`request/index.d.ts:542`) or on the protocol (`protocol.d.ts:474`).
- Assertions: `forAll().responseTime().percentile(90|95|99).lt(ms)`; `resources/gatling.conf` already reports p50/90/95/99.
- Feeder paths are relative to `resources/` (e.g. `generated/run.json`).

## Page markup for checks

| Page | Check |
|---|---|
| `GET /search?locationId=` | `css("#location", "data-location-id").is("#{locationId}")` (`search/index.njk:41-44`) |
| `POST /search` | form field `locationId`; 302 with `Location: /summary-of-publications?locationId=<id>`; no CSRF token; invalid id → 200 with error |
| `/summary-of-publications` with publications | `a[href^="/civil-and-family-daily-cause-list?artefactId="]` (`index.njk:40`) |
| `/summary-of-publications` empty | text "There are no lists available for this court or tribunal today." (`en.ts:4`); bad id → redirect `/400` |
| `/civil-and-family-daily-cause-list?artefactId=` | heading is `h2.govuk-heading-l` "Civil and Family Daily Cause List for …" (not an h1); needs the artefact row and its blob, else 404 |
| `/alphabetical-search` | `h1` "Find a court or tribunal"; params `jurisdiction`, `region`, `subJurisdiction` |

## test-support endpoints

- `GET /test-support/jurisdictions` (`?id=`, `?first=true`), `GET /test-support/regions`, `GET /test-support/sub-jurisdictions` (`?first=true`): raw rows with `name` and the id; no `?name=` filter, so match names client-side.
- `GET /test-support/locations?includeRelationships=true`: all locations with `locationRegions` / `locationSubJurisdictions`.
- `POST /test-support/locations` accepts `regionIds` and `subJurisdictionIds`; when omitted it defaults to `[4]` and `[1]` (`libs/test-support/src/routes/test-support/locations.ts:123-126`).
- No auth on test-support routes.

## Data and seeding constraints

- Regions, jurisdictions and sub-jurisdictions are seeded everywhere (`libs/location/src/location-data.ts`); **locations are not**. Locally, the only courts are those tests create, so a filtered alphabetical search only has courts if the run attaches its PERF courts to the chosen filters.
- Publication of `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` needs a matching provenance location reference (already seeded); no sub-jurisdiction requirement. There is no header to skip PDF/notifications; matched publications generate a PDF and notify the location's subscribers.
- Local web is `https://localhost:8080` with a self-signed certificate (`apps/web/src/server.ts:13`), not `http://localhost:3000` as the ticket says.

## Risks / open questions

- View heading is an h2, so the check targets `h2.govuk-heading-l`.
- Fixtures fall out of display after the content date's UTC day ends.
- Attaching PERF courts to the chosen region/sub-jurisdiction adds ~50 courts to that filter's result on perftest; acceptable (they are cleaned up) and needed locally.
