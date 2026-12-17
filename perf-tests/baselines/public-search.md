# Baseline: public search (`GET /search`, `GET /search?locationId=`, `POST /search`)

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
- web pod restarts during run: 0 / OOM kills: 0

| Request | Count | Failed % | p50 ms | p90 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|---:|
| GET /search |  |  |  |  |  |  |
| GET /search?locationId |  |  |  |  |  |  |
| POST /search |  |  |  |  |  |  |

## Runs

### 2026-12-17: first perftest baseline

- CaTH commit: `a7a835601` (reported by the perftest API release; web commit not checked)
- Web host: `https://cath.perftest.platform.hmcts.net`
- Profile: `profile=nightly`
- Seed: 50 locations, 2 subscribers per location, 2 empty locations
- web pod restarts during run: not recorded (kubectl login failed)
- All assertions passed

| Request | Count | Failed % | p50 ms | p90 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|---:|
| GET /search | 2700 | 0 | 109 | 280 | 398 | 667 |
| GET /search?locationId | 2700 | 0 | 57 | 117 | 151 | 261 |
| POST /search | 2700 | 0 | 31 | 64 | 97 | 180 |

### 2026-12-16: local smoke run (not a baseline)

Checks the simulation works end to end. CaTH and Gatling shared one laptop, so these numbers say nothing about capacity.

- CaTH commit: `a7a835601` (local `yarn dev`, `https://localhost:8080`)
- Profile: `users=1 rampSeconds=0 durationSeconds=30`
- Seed: 5 locations, 1 subscriber per location, 2 empty locations
- All assertions passed

| Request | Count | Failed | p90 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|
| GET /search | 30 | 0 | 43 | 43 | 51 |
| GET /search?locationId | 30 | 0 | 30 | 31 | 180 |
| POST /search | 30 | 0 | 7 | 8 | 8 |
