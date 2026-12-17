# Implementation Plan: Issue #575

## Overview

Add four Gatling JS simulations for the public pages to `perf-tests/`, a Node setup script that publishes the fixtures
they read, p90/p95 thresholds, and README/baseline docs. All load goes to the web app (`webBaseUrl`); setup goes to the
API through `TEST_SUPPORT_API_URL`, as today. No app code changes.

## Run order

```bash
yarn workspace perf-tests prepare-run            # seeds PERF courts, now attached to the chosen region + sub-jurisdiction
yarn workspace perf-tests prepare-public         # new: publishes fixtures, writes the page feeders
yarn workspace perf-tests perf:public-search webBaseUrl=...   # and the other three
yarn workspace perf-tests cleanup                # unchanged; also removes the artefacts
```

Setup and load must run on the same UTC day (publications are displayed until content date + 1 day).

## Design decisions

1. **Alphabetical filters are attached at seed time.** Locations are not seeded on any environment, so locally the only
   courts are the run's own. `prepare-run` resolves a jurisdiction, region and sub-jurisdiction **by name** through
   `GET /test-support/{jurisdictions,regions,sub-jurisdictions}`, seeds the PERF courts with those `regionIds` /
   `subJurisdictionIds` (today they silently get the hardcoded defaults `[4]`/`[1]`), and writes
   `generated/alphabetical-filters.json`. An unknown name fails the run. Because the run's courts are attached to the pair,
   the filtered result is never empty; on perftest the OG courts in the same filters add realistic volume.
   Defaults: jurisdiction `Civil`, region `North West`, sub-jurisdictions `Civil Court` and `Family Court` (CaTH has no
   single "civil and family" sub-jurisdiction; the page accepts several `subJurisdiction` params). Options:
   `--jurisdiction`, `--region`, `--sub-jurisdiction` (comma-separated). The PERF courts are attached to the region and
   every chosen sub-jurisdiction. The load requests are `?jurisdiction=<Civil>` and
   `?region=<North West>&subJurisdiction=<Civil Court>&subJurisdiction=<Family Court>`.
2. **Publishing is a separate Node script**, `scripts/prepare-public.ts` (`prepare-public`), so `prepare-run` stays usable
   for the ingestion simulation without Entra credentials. It reads `run.json`, fetches its own client_credentials token
   (new `scripts/publisher-token.ts`, pattern from `e2e-tests/utils/api-auth-helpers.ts`), publishes one
   civil-and-family (2-case shape) artefact to every court except the last `--empty-locations` (default 2) with
   `publicationHeaders` + `publicationSlot`, and writes:
   - `generated/public-artefacts.json`: `[{ artefactId, locationId }]`
   - `generated/empty-locations.json`: `[{ locationId }]`
   It fails if `--empty-locations` would leave no court to publish to.
3. **Shared page-simulation module**, `src/page-simulation.ts` (Gatling): reads `webBaseUrl` (default
   `https://localhost:8080`), load profile and thresholds, builds the HTTP protocol (`text/html`, perf user agent), the
   open-model injection and the assertions, so each simulation file only defines its scenario. The injection builder
   moves out of `publication-ingestion.gatling.ts` into this shared code so both use it.
4. **Thresholds**: new `resolvePageThresholds` in `load-profile.ts` returns `maxP90Ms`, `maxP95Ms`, `maxP99Ms`,
   `maxFailedPercent` (defaults 2000/2500/2500/1). `resolveThresholds` and the ingestion simulation stay as they are.
5. **View heading check** targets `h2.govuk-heading-l` containing "Civil and Family Daily Cause List" (the page has no
   such h1, unlike the ticket's wording).

## Acceptance Criteria Coverage

| AC | Approach | Files |
|---|---|---|
| AC1 | Four `*.gatling.ts` files, each `simulation(...)` using `page-simulation.ts` | `src/view-civil-and-family-daily-cause-list.gatling.ts`, `src/public-search.gatling.ts`, `src/alphabetical-search.gatling.ts`, `src/summary-of-publications.gatling.ts` |
| AC2, AC13 | `prepare-public` publishes through `POST /v1/publication` with `x-*` headers and its own token; feeders under `resources/generated/` | `scripts/prepare-public.ts`, `scripts/publish-fixtures.ts` (testable logic), `scripts/publisher-token.ts`, `scripts/run-config.ts` |
| AC3 | Feed `public-artefacts.json` circular; GET view page; `status 200` + `css("h2.govuk-heading-l")` contains title | view simulation |
| AC4 | Feed `public-artefacts.json` (locationId); GET `/search`; GET `/search?locationId=` with `css("#location","data-location-id").is(id)`; POST `/search` `formParam("locationId")`, `disableFollowRedirect()`, `status 302`, `header("Location").is(...)` | search simulation |
| AC5, AC14 | Feed `alphabetical-filters.json`; three GETs (none / `jurisdiction=` / `region=&subJurisdiction=`), each `status 200` + h1. Names resolved at seed time, unknown names fail | alphabetical simulation, `scripts/seed.ts`, `scripts/reference-filters.ts`, `scripts/prepare.ts` |
| AC6 | Two requests: court from `public-artefacts.json` (≥1 publication link) and court from `empty-locations.json` (empty-state text) | summary simulation |
| AC7, AC15 | `resolvePageThresholds`; assertions `forAll().responseTime().percentile(90/95/99).lt(...)` + failed % | `src/load-profile.ts`, `src/page-simulation.ts` |
| AC8 | Scripts `prepare-public`, `perf:view-civil-and-family-daily-cause-list`, `perf:public-search`, `perf:alphabetical-search`, `perf:summary-of-publications` | `package.json` |
| AC9 | Simulation table rows, local + perftest commands, run order, new parameters/options, baseline links | `README.md`, `baselines/<simulation>.md` × 4 |
| AC10 | Run each simulation locally against `yarn dev` with a small load and record a local smoke entry. **perftest baselines need the perftest credentials and network, so they are recorded by you** (template left ready) | baselines |
| AC11 | Fixtures live at PERF locations, so existing prefix cleanup removes them; verify locally after the run | none (comment fix in `scripts/cleanup.ts`) |
| AC12 | Vitest for `resolvePageThresholds`, filter resolution, fixture publishing / feeder building (fake client + fake fetch), token fetch, the `GET` client method | `*.test.ts` next to each |

## Testing

- Unit tests (AAA, co-located): `load-profile.test.ts` (new cases), `reference-filters.test.ts`, `publish-fixtures.test.ts`,
  `publisher-token.test.ts`, `seed.test.ts` (region/sub-jurisdiction ids passed), `test-support-client.test.ts` (GET).
- `yarn workspace perf-tests type-check`, `bundle`, `test`, `lint`.
- Local run of all four simulations (`users=1 rampSeconds=0 durationSeconds=30`) against `yarn dev`, then `cleanup`.

## Notes

- Gatling trusts the local self-signed certificate by default, so `https://localhost:8080` works.
- Fixture publications trigger PDF generation and subscriber notifications (no header skips them); the README tells users to
  use a Notify test key, as for ingestion.
- No secrets in code; credentials only from env vars.
