# Baseline: alphabetical search (`GET /alphabetical-search`, unfiltered and filtered)

Record each baseline run here, newest first. The first perftest run is the baseline. After it, set the assertion
thresholds (`maxP90Ms`, `maxP95Ms`, `maxP99Ms`; defaults 2000 / 2500 / 2500 ms) a margin above these numbers.

## How to record a run

1. Note the CaTH commit deployed to perftest: `curl -s https://cath-cath-service-perftest-api.perftest.platform.hmcts.net/ | jq -r .gitCommit`
2. Note the `web` pod restart counts before the run (`kubectl -n cath get pods | grep cath-web`).
3. Run `prepare-run`, `prepare-public` and the simulation (see the README, "Public page simulations on perftest") and open `target/gatling/<run>/index.html`.
4. Copy the per-request numbers from the report's statistics table into a new section below.
5. Note the `web` pod restart counts after the run, then run `cleanup`.

## Template

### YYYY-MM-DD: first baseline

- CaTH commit:
- Web host:
- Profile: (for example `profile=nightly`, or `users=2 rampSeconds=300 durationSeconds=1200`)
- Seed: locations, subscribers per location, empty locations
- Filters: jurisdiction Civil, region North West, sub-jurisdictions Civil Court and Family Court
- web pod restarts during run: 0 / OOM kills: 0

| Request | Count | Failed % | p50 ms | p90 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|---:|
| GET /alphabetical-search |  |  |  |  |  |  |
| GET /alphabetical-search?jurisdiction |  |  |  |  |  |  |
| GET /alphabetical-search?region&subJurisdiction |  |  |  |  |  |  |

## Runs

### 2026-12-17: first perftest baseline

- CaTH commit: `a7a835601` (reported by the perftest API release; web commit not checked)
- Web host: `https://cath.perftest.platform.hmcts.net`
- Profile: `profile=nightly`
- Seed: 50 locations, 2 subscribers per location, 2 empty locations
- Filters: jurisdiction Civil, region North West, sub-jurisdictions Civil Court and Family Court
- web pod restarts during run: not recorded (kubectl login failed)
- All assertions passed

| Request | Count | Failed % | p50 ms | p90 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|---:|
| GET /alphabetical-search | 2700 | 0 | 271 | 442 | 527 | 865 |
| GET /alphabetical-search?jurisdiction | 2700 | 0 | 204 | 298 | 358 | 433 |
| GET /alphabetical-search?region&subJurisdiction | 2700 | 0 | 187 | 278 | 339 | 428 |

### 2026-12-16: local smoke run (not a baseline)

Checks the simulation works end to end. CaTH and Gatling shared one laptop, so these numbers say nothing about capacity.

- CaTH commit: `a7a835601` (local `yarn dev`, `https://localhost:8080`)
- Profile: `users=1 rampSeconds=0 durationSeconds=30`
- Seed: 5 locations, 1 subscriber per location, 2 empty locations
- Filters: jurisdiction Civil, region North West, sub-jurisdictions Civil Court and Family Court
- All assertions passed

| Request | Count | Failed | p90 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|
| GET /alphabetical-search | 30 | 0 | 93 | 94 | 94 |
| GET /alphabetical-search?jurisdiction | 30 | 0 | 64 | 64 | 70 |
| GET /alphabetical-search?region&subJurisdiction | 30 | 0 | 61 | 62 | 77 |
