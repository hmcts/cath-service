# #1809: Performance tests: create perf-tests suite (Gatling TypeScript) and first simulation, POST /v1/publication

## Summary
Create the performance test suite for the rebuilt CaTH and its first simulation: publication ingestion, `POST /v1/publication`.

The suite is a `perf-tests/` workspace next to `e2e-tests` in the `cath-service` monorepo, using Gatling with TypeScript. The first simulation is the highest-priority area in the plan and the equivalent of the old `CreatePublication*` simulations in `hmcts/pip-performance`.

- Plan and recorded decisions: https://hmcts.atlassian.net/wiki/spaces/CATHAI/pages/393413603/CaTH+AI+Performance+Test+Suite+Plan
- Planning ticket: #1599

## Part 1: perf-tests workspace
- New `perf-tests/` workspace added to the root `package.json` `workspaces`
- Gatling TypeScript set up (confirm the Gatling version supports the TypeScript SDK and the features we need)
- Load profile from parameters (users, ramp, duration) for manual runs, plus a fixed profile for the nightly run
- Per-environment config (target: perftest); secrets from environment variables or Key Vault, never committed
- Shared helpers: bearer-token fetch and reuse for `POST /v1/publication` (refreshed before expiry), payload loader, request naming
- Stubs: Courtel stub server (returns 200 after about 100ms, with `COURTEL_API_URL` pointed at it) and a Notify test key (`GOVUK_NOTIFY_API_KEY`)
- README: how to run locally and against perftest, the parameters, how to read results
- Biome lint and format, and a CI compile check, matching the rest of the monorepo

## Part 2: first simulation, POST /v1/publication
- Bearer token fetched once and reused
- Request headers per `docs/api/openapi.yaml`: `x-provenance`, `x-court-id`, `x-list-type`, `x-type`, `x-language`, `x-sensitivity`, and the content and display date headers
- Payload shapes:
  1. JSON hearing lists at 2, 50, 100 and 200 cases (civil and family daily cause list to start)
  2. Payloads larger than the old 1 to 4 MB, because the body limit is 100 MB with in-memory multer storage
  3. Flat-file multipart upload
  4. A small set of other list types (for example Crown Firm PDDA and magistrates public list), not all of the ~43
- Seeded perftest locations rather than hardcoded IDs
- Courtel pushes go to the stub; Notify uses the test key; use many distinct recipient addresses so the email rate limiter does not distort results

### Initial assertions (tune after a baseline run)
- Response-time percentiles (p90, p95, p99) per payload size
- Error rate under 1%, with no 5xx
- No pod restarts or OOM kills on the `api` pod during the run
- Record the first run as the baseline, then set thresholds a margin above it

## Out of scope
- Other simulations (PDF generation, public pages, subscriptions, notification fan-out) and the nightly pipeline: separate tickets once this runs

## Acceptance criteria
- `perf-tests/` builds and lints in CI
- The ingestion simulation runs against perftest with configurable users, ramp and duration
- It covers the payload shapes above and produces a Gatling report
- A baseline is recorded
- Courtel stub and Notify test key approach documented and usable
- README explains how to run it

