# perf-tests

Gatling performance tests for CaTH, written with the Gatling JS SDK in TypeScript (`@gatling.io/*` 3.16).

| Simulation | Target | Equivalent in `hmcts/pip-performance` |
|---|---|---|
| `publication-ingestion` | `POST /v1/publication` | `CreatePublication*` |
| `view-civil-and-family-daily-cause-list` | `GET /civil-and-family-daily-cause-list?artefactId=` | `ViewStyleGuideSimulation` |
| `public-search` | `GET /search`, `GET /search?locationId=`, `POST /search` | `AlphabeticalSearchSimulation` (search half) |
| `alphabetical-search` | `GET /alphabetical-search`, unfiltered and filtered | `AlphabeticalSearchSimulation` |
| `summary-of-publications` | `GET /summary-of-publications?locationId=`, with and without publications | none |

The four page simulations send their load to the web app, not the API. See "Public page simulations".

Planning and decisions: [CaTH AI Performance Test Suite Plan](https://hmcts.atlassian.net/wiki/spaces/CATHAI/pages/393413603/CaTH+AI+Performance+Test+Suite+Plan), #1599, #1809.

## Prerequisites

- Node from the repo's `.nvmrc`, and `yarn install` at the repo root
- Java 11 or later on the `PATH`. The first `gatling run` downloads Gatling's JVM bundle (about 400 MB) into `~/.gatling`
- The publisher API client credentials, as environment variables. Never commit them:

  ```bash
  export AZURE_TENANT_ID=$(az keyvault secret show --vault-name cath-bootstrap-aat --name app-tenant --query value -o tsv)
  export CATH_SERVICE_API_CLIENT_ID=$(az keyvault secret show --vault-name cath-bootstrap-aat --name cath-service-api-client-id --query value -o tsv)
  export CATH_SERVICE_API_CLIENT_SECRET=$(az keyvault secret show --vault-name cath-bootstrap-aat --name cath-service-api-client-secret --query value -o tsv)
  ```

  These are the same secrets `e2e-tests/run-with-credentials.js` loads. The client must hold the `api.publisher.user` app role.
  For perftest runs, read the same three secrets from Key Vault `cath-perftest` instead (see "Perftest quick start").

## A run, step by step

Every run follows the same three steps. Seed a fresh set of courts for each run. The simulation gives every request its
own (court, content date) pair, so a new seed guarantees every request creates an artefact instead of superseding one
left by an earlier run.

```bash
# 1. Generate payloads and seed courts and subscribers for this run
yarn workspace perf-tests prepare-run

# 2. Run the simulation
yarn workspace perf-tests perf users=2 rampSeconds=60 durationSeconds=600

# 3. Remove what the run seeded
yarn workspace perf-tests cleanup
```

### Locally, against `yarn dev`

Start CaTH with `yarn dev` (the API listens on `http://localhost:3001`, the default for every step), then run the three
steps above with a small load, for example `users=1 rampSeconds=0 durationSeconds=30`. Locally the API needs the same
`CATH_SERVICE_API_*` variables to verify the token.

#### Local quick start

Use two terminals, both at the repo root on the `.nvmrc` Node version. Exports last only for the terminal they are run
in, so both terminals need them, and terminal 1 needs them before `yarn dev` starts. Run `az login` first if `az` errors.

Terminal 1, the API:

```bash
export AZURE_TENANT_ID=$(az keyvault secret show --vault-name cath-bootstrap-aat --name app-tenant --query value -o tsv)  # lets the API verify the token
export CATH_SERVICE_API_CLIENT_ID=$(az keyvault secret show --vault-name cath-bootstrap-aat --name cath-service-api-client-id --query value -o tsv)
export CATH_SERVICE_API_CLIENT_SECRET=$(az keyvault secret show --vault-name cath-bootstrap-aat --name cath-service-api-client-secret --query value -o tsv)
export GOVUK_NOTIFY_API_KEY=<Notify test key>  # optional: without it, the .env key is used and its emails are sent
yarn dev                                       # starts CaTH, API on http://localhost:3001. Leave it running
```

Terminal 2, the test:

```bash
# the same three az exports as terminal 1, so Gatling can fetch a token
curl localhost:3001/health                                                        # the API is up when this returns "UP"
yarn workspace perf-tests prepare-run --locations 5 --subscribers-per-location 1  # generates payloads, seeds a small set of courts and subscribers
yarn workspace perf-tests perf users=1 rampSeconds=0 durationSeconds=30           # 1 publication per second for 30 seconds
open perf-tests/target/gatling/<run folder>/index.html                            # the HTML report; the run prints its path at the end
yarn workspace perf-tests cleanup                                                 # removes everything the run seeded and published
```

For the public page simulations, use a fresh `prepare-run` and publish the pages' fixtures before running them. The web
app runs on `https://localhost:8080` with a self-signed certificate, which Gatling accepts:

```bash
yarn workspace perf-tests prepare-run --locations 5 --subscribers-per-location 1                     # seeds courts attached to the alphabetical-search filters
yarn workspace perf-tests prepare-public                                                             # publishes a civil and family list to all but the last 2 courts; needs the az exports
yarn workspace perf-tests perf:view-civil-and-family-daily-cause-list users=1 rampSeconds=0 durationSeconds=30  # views the published lists
yarn workspace perf-tests perf:public-search users=1 rampSeconds=0 durationSeconds=30                # search page, preselected court, search POST
yarn workspace perf-tests perf:alphabetical-search users=1 rampSeconds=0 durationSeconds=30          # unfiltered, jurisdiction, region plus sub-jurisdictions
yarn workspace perf-tests perf:summary-of-publications users=1 rampSeconds=0 durationSeconds=30      # a court with publications and one without
yarn workspace perf-tests cleanup                                                                    # removes the courts and the published lists
```

For another run, repeat `prepare-run`, `perf` and `cleanup`. Stop CaTH with Ctrl+C in terminal 1. Local numbers only
show that the setup works: CaTH and Gatling share one machine, so they say nothing about real capacity.

The `PDF generation failed: Could not find Chrome` log line is a local Puppeteer gap, not a test failure. PDF generation
runs in the background, after the 201 has been returned.

### Against perftest

perftest runs two API releases on the same database:

| Release | Host | Use it for |
|---|---|---|
| Flux `cath-api` | `https://cath-api.perftest.platform.hmcts.net` | **The load.** It runs with the production HPA (3 to 6 pods) |
| Pipeline `cath-service-perftest` | `https://cath-cath-service-perftest-api.perftest.platform.hmcts.net` | **Seeding and cleanup only.** It is pinned to one pod, so it is not representative under load. Both releases have `/test-support` on; seeding here keeps setup traffic off the pods being measured |

perftest hosts resolve only on the HMCTS network (VPN, or a runner in the `azure-nonprod` group).

#### Perftest quick start

Run from a local terminal at the repo root, on the `.nvmrc` Node version. `yarn dev` is not needed. You need read access
to Key Vault `cath-perftest`, and `kubectl` access to the perftest cluster for the optional pod checks.

```bash
# 1. Publisher credentials from the perftest vault, so Gatling can fetch a token
export AZURE_TENANT_ID=$(az keyvault secret show --vault-name cath-perftest --name app-tenant --query value -o tsv)
export CATH_SERVICE_API_CLIENT_ID=$(az keyvault secret show --vault-name cath-perftest --name cath-service-api-client-id --query value -o tsv)
export CATH_SERVICE_API_CLIENT_SECRET=$(az keyvault secret show --vault-name cath-perftest --name cath-service-api-client-secret --query value -o tsv)
echo ${#AZURE_TENANT_ID} ${#CATH_SERVICE_API_CLIENT_ID} ${#CATH_SERVICE_API_CLIENT_SECRET}   # expect 36 36 40

# 2. Seeding and cleanup go to the single-pod release
export TEST_SUPPORT_API_URL=https://cath-cath-service-perftest-api.perftest.platform.hmcts.net

# 3. Both APIs are up when each returns "UP"
curl https://cath-api.perftest.platform.hmcts.net/health
curl $TEST_SUPPORT_API_URL/health

# 4. No legacy third-party users: expect []. Their subscriptions are by list type, not location,
#    so any subscriber would receive real pushes from the perf courts (see "Courtel stub")
curl -s $TEST_SUPPORT_API_URL/test-support/legacy-third-party-users

# 5. Optional: api pod restart counts before the run (see "Checking the api pod")
kubectl -n cath get pods | grep cath-api

# 6. Seed fresh courts and subscribers: a small set for a smoke run, or no options (50 x 2) for the baseline
yarn workspace perf-tests prepare-run --locations 5 --subscribers-per-location 1

# 7. Send the load to the measured pods: a smoke run, or profile=nightly for the baseline
yarn workspace perf-tests perf baseUrl=https://cath-api.perftest.platform.hmcts.net users=1 rampSeconds=0 durationSeconds=30

# 8. Optional: the HTML report (the run prints its path) and the pod restart counts after the run
open perf-tests/target/gatling/<run folder>/index.html
kubectl -n cath get pods | grep cath-api

# 9. Always: remove everything the run seeded and published
yarn workspace perf-tests cleanup
```

For the baseline, steps 6 and 7 become:

```bash
yarn workspace perf-tests prepare-run
yarn workspace perf-tests perf baseUrl=https://cath-api.perftest.platform.hmcts.net profile=nightly
```

#### Public page simulations on perftest

The page load goes to the web app. Use `https://cath.perftest.platform.hmcts.net` (it answers `/search` with 200);
confirm it is the Flux `cath-web` release, not the pipeline release, before recording a baseline. Steps 1 to 4 and 9 are
as above, and `prepare-public` publishes through `TEST_SUPPORT_API_URL`, so setup stays off the measured pods:

```bash
yarn workspace perf-tests prepare-run --locations 5 --subscribers-per-location 1   # or no options for the baseline
yarn workspace perf-tests prepare-public
export WEB=https://cath.perftest.platform.hmcts.net
yarn workspace perf-tests perf:view-civil-and-family-daily-cause-list webBaseUrl=$WEB users=1 rampSeconds=0 durationSeconds=30
yarn workspace perf-tests perf:public-search webBaseUrl=$WEB users=1 rampSeconds=0 durationSeconds=30
yarn workspace perf-tests perf:alphabetical-search webBaseUrl=$WEB users=1 rampSeconds=0 durationSeconds=30
yarn workspace perf-tests perf:summary-of-publications webBaseUrl=$WEB users=1 rampSeconds=0 durationSeconds=30
yarn workspace perf-tests cleanup
```

For the baseline, replace `users=1 rampSeconds=0 durationSeconds=30` with `profile=nightly`.

In a new terminal, repeat steps 1 and 2. For another run in the same terminal, repeat steps 4 to 9. Set
`TEST_SUPPORT_API_URL` only in the perftest terminal: wherever it is set, `prepare-run` and `cleanup` go to perftest.
Finish one cycle before starting another, local or perftest, because they share `resources/generated/run.json` and the
page feeders next to it. Run `publication-ingestion` and the page simulations on separate `prepare-run`s: ingestion
publishes to the same courts and content date as the page fixtures, so it would supersede them.

The simulation calls `cath-api` directly, not through APIM, so the results measure CaTH and not the gateway. `baseUrl`
accepts the APIM host (`https://cft-api-mgmt.perftest.platform.hmcts.net/cath`) if gateway numbers are ever needed.

## Parameters

Pass simulation parameters as `key=value` after `perf` (or `perf:<simulation>`).

| Parameter | Default | Meaning |
|---|---|---|
| `baseUrl` | `http://localhost:3001` | API the load is sent to |
| `profile` | `custom` | `custom` uses the three values below. `nightly` is a fixed profile (ramp to 2/s over 5 min, hold for 20 min) so nightly runs stay comparable |
| `users` | `1` | Peak arrival rate: new publications per second. Open model, so each virtual user sends one publication |
| `rampSeconds` | `10` | Ramp from 0 to `users` per second over this long. `0` starts at full rate |
| `durationSeconds` | `30` | How long to hold the peak rate |
| `shapes` | all | Comma-separated payload shapes to send, for example `shapes=civil-and-family-10mb,civil-and-family-50mb`. Their weights are rescaled to 100% |
| `maxP99Ms` | `60000` | Assertion: p99 response time per request, in ms. Tighten after the baseline |
| `maxFailedPercent` | `1` | Assertion: failed requests as a percentage of all requests |

The page simulations take `profile`, `users`, `rampSeconds`, `durationSeconds` and `maxFailedPercent` as above (`users`
is new page journeys per second), plus:

| Parameter | Default | Meaning |
|---|---|---|
| `webBaseUrl` | `https://localhost:8080` | Web app the page load is sent to |
| `maxP90Ms` | `2000` | Assertion: p90 response time per request, in ms |
| `maxP95Ms` | `2500` | Assertion: p95 response time per request, in ms |
| `maxP99Ms` | `2500` | Assertion: p99 response time per request, in ms (the pages' default; ingestion's is `60000`) |

These are pip-performance's frontEnd thresholds. Confirm them after the first baseline.

`prepare-run` options:

| Option | Default | Meaning |
|---|---|---|
| `--locations` | `50` | Courts to seed for the run |
| `--subscribers-per-location` | `2` | Subscribers per court |
| `--jurisdiction` | `Civil` | Jurisdiction for the alphabetical-search jurisdiction filter |
| `--region` | `North West` | Region the run's courts are attached to, and the region filter |
| `--sub-jurisdiction` | `Civil Court,Family Court` | Comma-separated sub-jurisdictions the run's courts are attached to, and the sub-jurisdiction filter |

`prepare-public` options: `--empty-locations` (default 2), the number of the run's courts left without a publication.

`prepare-run` resolves the three filter names on the environment for every run, including ingestion-only runs, so it
stops with the list of known names if one of them does not exist there.

### Payload shapes

Shapes are defined in `src/payload-shapes.ts`. Payloads are generated into `resources/generated/` (git-ignored), and the
unit tests check each generated payload against its list type's real JSON schema.

| Shape | List type | Provenance | Weight |
|---|---|---|---|
| `civil-and-family-2-cases` | `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` | SNL | 20% |
| `civil-and-family-50-cases` | `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` | SNL | 20% |
| `civil-and-family-100-cases` | `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` | SNL | 15% |
| `civil-and-family-200-cases` | `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` | SNL | 10% |
| `civil-and-family-10mb` | `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` | SNL | 4% |
| `civil-and-family-50mb` | `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` | SNL | 1% |
| `flat-file-pdf` (2 MB, multipart) | `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` | SNL | 10% |
| `crown-firm-pdda` (50 cases) | `CROWN_FIRM_PDDA_LIST` | PDDA | 10% |
| `magistrates-public` (50 cases) | `MAGISTRATES_PUBLIC_LIST` | COMMON_PLATFORM | 10% |

The old suite's largest payloads were 1 to 4 MB. The 10 MB and 50 MB shapes test the current 100 MB body limit,
which multer and `express.json` hold in memory.

## How it works

- **Token**: one virtual user fetches the Entra client-credentials token and stores it in Gatling's `GlobalStore`. It
  refreshes the token 5 minutes before it expires. Publication users read it from there, so one token serves the whole
  run. The report shows its request as `Entra token`.
- **Headers** follow `docs/api/openapi.yaml`: `x-provenance`, `x-court-id`, `x-list-type`, `x-type: LIST`,
  `x-language`, `x-sensitivity`, `x-content-date`, `x-display-from`, `x-display-to`, `x-source-artefact-id`.
- **Courts** are seeded per run through `/test-support` (`PERF_<timestamp>_Court n`), with a location reference for each
  provenance. They are never hardcoded IDs. `x-court-id` therefore resolves, and PDF generation and notifications run as
  they would for a real court.
- **Dates** in the simulation are formatted without `Date#toISOString`. Under Gatling's GraalJS, `Date` formatting
  called from concurrent virtual users returned corrupted values, and CaTH rejected them with 400s.

## Public page simulations

- **Fixtures**: `prepare-public` fetches its own token (`scripts/publisher-token.ts`; `src/token.ts` only runs inside
  Gatling) and publishes one `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` (the `civil-and-family-2-cases` payload, `PUBLIC`) to each
  of the run's courts except the last `--empty-locations`. It writes `generated/public-artefacts.json` (artefact id and
  court) and `generated/empty-locations.json`. Publications are displayed until the end of the run's first content date
  (UTC), so run the page simulations on the same day as `prepare-public`.
- **Side effects**: each fixture generates a PDF and emails the court's subscribers, as any publication does. Use a Notify
  test key (see "GOV.UK Notify") and a low `--subscribers-per-location`.
- **Alphabetical search filters** are chosen by name and resolved to ids on the environment by `prepare-run`, because ids
  differ between environments. An unknown name stops the run. The run's courts are attached to the chosen region and
  sub-jurisdictions, so the filtered pages always list at least the run's courts. No environment seeds locations, so
  locally they are the only courts listed; on perftest the OG courts in the same filters add to them. The resolved ids are
  written to `generated/alphabetical-filters.json`.
- **Checks**: every request expects its status, and the page-specific checks are the list heading on the view page, the
  preselected court on `/search?locationId=`, the `302` to `/summary-of-publications?locationId=` (not followed, so the
  POST is measured alone), a publication link or the empty-state message on summary of publications.

## Courtel stub

The third-party push to Courtel must not reach Courtel during a run. `courtel-stub/server.ts` drains the body, waits
`STUB_DELAY_MS` (default 100 ms, close to Courtel's response time), and returns 200.

```bash
PORT=8090 STUB_DELAY_MS=100 yarn workspace perf-tests courtel-stub
```

To use it on perftest:

1. Run the stub somewhere the perftest `api` pods can reach, for example a pod in the perftest namespace.
2. Set the Key Vault secret `auto-pip-perftest-courtel-api` to the stub's URL. This secret is what `COURTEL_API_URL`
   reads (see `apps/api/helm/values.yaml`). Restart the `api` pods so they read the new value.
3. Restore the real value after the run.

Pushes only happen for list types that have a legacy third-party subscription. Without one, CaTH logs
`Third-party push skipped: no subscribers` and the stub receives nothing. `COURTEL_CERTIFICATE` must still be set,
or the push is skipped before it is sent.

## GOV.UK Notify

Use a Notify **test** key (`GOVUK_NOTIFY_API_KEY`, from the secret `govuk-notify-api-key` in Key Vault `cath-perftest`).
Notify accepts test-key requests without sending them, so no email reaches anyone. A team key is not suitable: it rejects
any recipient outside the team's list, which would make the run measure failures. Check the key type in the Notify admin
console before a run.

On perftest the API pods read the key from the vault themselves, so a run needs no Notify variable in your terminal. To
check the vault still holds your test key without printing either, compare hashes (paste the test key at the prompt):

```bash
az keyvault secret show --vault-name cath-perftest --name govuk-notify-api-key --query value -o tsv | tr -d '\n' | shasum
read -rs KEY && printf '%s' "$KEY" | shasum; unset KEY
```

Locally, the API uses `GOVUK_NOTIFY_API_KEY` from your terminal if exported, otherwise from `.env`.

Each publication emails every subscriber of its court. CaTH rate-limits each address to 200 subscription emails per
30 minutes, so each address receives roughly `users × 1800 / locations` emails per 30 minutes. Keep that under 200, or the
rate limiter skips sends and the run looks faster than it is. At the nightly 2/s, that means at least 18 locations. The
default of 50 leaves headroom. Each seeded subscriber has its own `PERF_..@example.com` address.

## Reading the results

Gatling writes an HTML report to `target/gatling/<simulation>-<timestamp>/index.html` and prints its path at the end.

- **Statistics table**: one row per request name (for ingestion, one per payload shape: `POST /v1/publication <shape>`),
  with count, failures and the p50, p90, p95 and p99 response times (set in `resources/gatling.conf`).
- **Errors**: any failed checks. Every request expects its status (`201` for ingestion), so an unexpected status shows up
  here.
- **Assertions** print at the end of the console output. The command exits non-zero if any fails.

### Checking the api pod

Gatling cannot see pod health. Before and after a run:

```bash
# RESTARTS column; run before and after
kubectl -n cath get pods | grep cath-api
# Why the last restart happened (look for OOMKilled)
kubectl -n cath get pods -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.status.containerStatuses[0].restartCount}{" "}{.status.containerStatuses[0].lastState.terminated.reason}{"\n"}{end}' | grep cath-api
```

A rising restart count, or `OOMKilled`, during the run is a failure even if every assertion passes.

## Baseline

Record the first perftest run of each simulation in its baseline file, then set its thresholds a margin above it:

- `baselines/publication-ingestion.md`
- `baselines/view-civil-and-family-daily-cause-list.md`
- `baselines/public-search.md`
- `baselines/alphabetical-search.md`
- `baselines/summary-of-publications.md`

## Development

```bash
yarn workspace perf-tests test      # unit tests: payloads against real schemas, slots and headers, load profile, stub
yarn workspace perf-tests type-check  # tsc type check, which CI runs (turbo type-check in job.lint.yml)
yarn workspace perf-tests bundle    # gatling build: bundles the simulation; downloads the JVM bundle on first use
yarn workspace perf-tests lint
```

Simulation code (`src/`) runs in GraalJS inside the JVM, not in Node, so it cannot import Node modules. The parts with
logic (`payload-shapes.ts`, `publication-request.ts`, `load-profile.ts`, `entra-token.ts`) have no Gatling imports and are unit tested, as
are the setup scripts' modules in `scripts/`. `src/page-simulation.ts` holds what the four page simulations share.
