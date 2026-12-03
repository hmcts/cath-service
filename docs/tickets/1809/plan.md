# Implementation Plan: Issue #1809

## Overview

Add a `perf-tests/` workspace using Gatling JS (`@gatling.io/cli|core|http` 3.16.102, TypeScript SDK) with one
simulation, `publication-ingestion.gatling.ts`, driving `POST /v1/publication` directly against `cath-api`
(release-scoped hostname, not APIM, so we measure CaTH and not the gateway). A Node prepare step (tsx) generates
schema-valid payloads and seeds perf-owned locations and subscribers through `/test-support`; a cleanup step removes them.

Gatling 3.16 checked: TypeScript SDK, `getParameter`/`getEnvironmentVariable`, `GlobalStore` (shared JVM map, used for
the shared bearer token), `RawFileBody`, `RawFileBodyPart` (multipart), assertions with percentiles. Needs Java 11+.

## Layout

```
perf-tests/
├── package.json            # name "perf-tests", private, scripts: build, lint, lint:fix, format, prepare:run, perf, cleanup
├── tsconfig.json           # noEmit typecheck
├── .gitignore              # target/, resources/generated/
├── README.md
├── src/
│   ├── publication-ingestion.gatling.ts   # the simulation
│   ├── config.ts            # env + load profile from parameters (users, rampSeconds, durationSeconds, profile=nightly|custom)
│   ├── token.ts             # token scenario + "wait for token" chain (GlobalStore)
│   ├── publication-request.ts  # header builder per openapi + request naming "POST /v1/publication <shape>"
│   └── payload-shapes.ts    # shape catalogue: file, content type, list type, weight
├── scripts/
│   ├── prepare.ts           # generate payloads + seed locations/subscribers, writes resources/generated/locations.csv
│   ├── generate-payloads.ts # civil & family N cases, large (10 MB, 50 MB), crown firm PDDA, magistrates public, flat-file PDF/CSV
│   ├── seed.ts              # /test-support locations (SNL refs), users + subscriptions with distinct addresses
│   ├── cleanup.ts           # removes everything tagged with the run prefix
│   └── *.test.ts            # vitest for generator (validates with real schemas) and seed helpers
├── courtel-stub/
│   ├── server.ts            # node:http, waits ~100 ms (STUB_DELAY_MS), returns 200 JSON
│   └── server.test.ts
└── baselines/
    └── publication-ingestion.md  # baseline template: date, commit, profile, p90/p95/p99 per shape, error rate, pod restarts
```

## Acceptance Criteria Coverage

### AC1: builds and lints in CI
- Add `"perf-tests"` to root `workspaces`.
- `build`: `tsc --noEmit && gatling build` (bundles simulations with esbuild, no JVM needed). `lint`: `biome check .`.
- CI already runs `turbo lint`/`turbo build` on changed packages, so no workflow change is needed. Will verify the build job runs turbo build.
- Add `perf-tests/target`, `perf-tests/resources/generated` to biome ignores/.gitignore.

### AC2: configurable load profile against perftest
- `config.ts`: `baseUrl` from `-DbaseUrl` / `CATH_API_URL` (default `http://localhost:3001`); parameters
  `users` (arrival rate per second at peak), `rampSeconds`, `durationSeconds`; `profile=nightly` selects a fixed
  profile (e.g. ramp 0→5 users/s over 5 min, hold 20 min). Open injection model (`rampUsersPerSec`, `constantUsersPerSec`)
  since publishers are independent arrivals.
- Secrets only from env vars (`AZURE_TENANT_ID`, `CATH_SERVICE_API_CLIENT_ID`, `CATH_SERVICE_API_CLIENT_SECRET`), the
  same names `e2e-tests/run-with-credentials.js` loads from Key Vault. README shows loading them from `pip-bootstrap-*-kv`.

### AC3: payload shapes + Gatling report
- **Token**: a `token` scenario with one user fetches the Entra client-credentials token (same request as
  `e2e-tests/utils/api-auth-helpers.ts`), stores it plus its expiry in `GlobalStore`, sleeps until 5 min before expiry,
  refreshes, and runs for the test duration. Publication users first wait until the token exists, then read it from `GlobalStore` on each request.
  Result: one fetch per hour, not per user.
- **Headers** (openapi): `x-provenance: SNL`, `x-court-id` (from location feeder, SNL provenance id), `x-list-type`,
  `x-type: LIST`, `x-language: ENGLISH`, `x-sensitivity: PUBLIC`, `x-content-date` (unique per request, so each
  request creates rather than supersedes, configurable), `x-display-from/to`, `x-source-artefact-id: perf-<run>-<n>`.
- **Shapes** (each its own named request so the report breaks down by shape):
  1. CIVIL_AND_FAMILY_DAILY_CAUSE_LIST JSON with 2, 50, 100, 200 cases (generated from the e2e fixture, validated against the schema)
  2. Large CIVIL_AND_FAMILY JSON: ~10 MB and ~50 MB (well past old 1–4 MB; under the 100 MB limit). Low weight.
  3. Flat-file multipart (`file` part, PDF) for CIVIL_AND_FAMILY_DAILY_CAUSE_LIST
  4. CROWN_FIRM_PDDA_LIST and MAGISTRATES_PUBLIC_LIST JSON
  Mix by weighted `randomSwitch`. Payloads served with `RawFileBody`, so Gatling does not template a 50 MB body.
- **Checks/assertions** (initial, tuned after baseline): status 201; `global().failedRequests().percent().lt(1)`;
  per-shape p90/p95/p99 under generous initial ceilings set via parameters. No-5xx is covered by the <1% failure rate
  plus the status check. Pod restarts/OOM are checked outside Gatling: README gives the `kubectl` commands for before and after the run.
- Report: standard Gatling HTML in `perf-tests/target/gatling/`.

### AC4: baseline recorded
- `baselines/publication-ingestion.md` template + procedure. The actual numbers need a perftest run that I cannot do
  from here, so this AC is **completed by the developer** after the first run.

### AC5: Courtel stub + Notify test key
- `courtel-stub/server.ts`: minimal `node:http` server, `STUB_DELAY_MS` (default 100), returns 200 JSON, logs a count.
  Runnable with `yarn workspace perf-tests courtel-stub`.
- Deployment to perftest is ops work, documented in the README rather than automated: run the stub where the perftest `api` pod can reach it,
  and set Key Vault secret `auto-pip-perftest-courtel-api` to its URL (this is what `COURTEL_API_URL` reads).
  Courtel pushes only fire for list types with third-party subscribers, so the README says so.
- Notify: README documents that perftest's `govuk-notify-api-key` must be a **test** key (Notify does not deliver with a test key)
  and how to check it. Seeding gives each location `SUBSCRIBERS_PER_LOCATION` subscribers with distinct
  `perf+<run>-<i>@example.com`-style addresses so the per-recipient rate limiter is not the bottleneck.

### AC6: README
- Prereqs (Node from .nvmrc, Java 11+), local run against `yarn dev` (smoke profile), perftest run, parameters table,
  reading the report, recording the baseline, cleanup, stub/Notify notes.

## Seeding (no hardcoded IDs)
- `prepare.ts` creates `PERF_<run>_n` locations via `POST /test-support/locations` with an SNL `locationReferences`
  entry (so `x-court-id` resolves and PDF + notifications run), subscribers via `/test-support/users` +
  `/test-support/subscriptions`, and writes `resources/generated/locations.csv` (feeder, `circular`).
- `cleanup.ts` removes them (and artefacts at those locations) via existing test-support cleanup routes.

## Testing
- Vitest for generator (real schema validation via `@hmcts/list-types-common`, size targets), header builder,
  config parsing and the stub (delay + 200). The simulation is checked by `gatling build` plus a local smoke run.

## Out of scope
- Nightly pipeline, other simulations, automated stub deployment (needs infra/Flux).

## Deviations found during implementation

- The compile check is a `type-check` script (`tsc --noEmit`) run by a new `turbo type-check` step in `job.lint.yml`
  (changed packages on PRs), using the task already defined in `turbo.json`. No CI job runs `turbo build`, and
  `gatling build` downloads a ~400 MB JVM bundle every time, so it is the local-only `bundle` script.
- Load goes to Flux's `cath-api` (3 to 6 pods, HPA); seeding goes to the pipeline release `cath-service-perftest`, which is
  pinned to one pod, so setup traffic stays off the pods being measured. Both have `/test-support` on (checked 2026-12-03)
  and share the perftest database. The seeding URL is `TEST_SUPPORT_API_URL`.
- Dates in the simulation are formatted with integer arithmetic: GraalJS `Date#toISOString` from concurrent users
  returned corrupted strings, and CaTH answered 400.
- Every run seeds fresh courts. The slot sequence restarts at 0 per run, so reusing a seed would supersede.
- Courtel pushes need a legacy third-party subscription; none is seeded (no test-support route), so this is documented.
