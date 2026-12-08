# Baseline: publication ingestion (`POST /v1/publication`)

Record each baseline run here, newest first. The first perftest run is the baseline. After it, set the
assertion thresholds (`maxP99Ms`, and per-shape limits if needed) a margin above these numbers.

## How to record a run

1. Note the CaTH commit deployed to perftest: `curl -s https://cath-cath-service-perftest-api.perftest.platform.hmcts.net/ | jq -r .gitCommit`
2. Note the `api` pod restart counts before the run (see the README, "Checking the api pod").
3. Run the simulation (see the README) and open `target/gatling/<run>/index.html`.
4. Copy the per-request numbers from the report's statistics table into a new section below.
5. Note the `api` pod restart counts and any `OOMKilled` after the run.

## Template

### YYYY-MM-DD: first baseline

- CaTH commit:
- Profile: (for example `profile=nightly`, or `users=2 rampSeconds=300 durationSeconds=1200`)
- Seed: locations, subscribers per location
- Courtel: stub at (URL), or not wired
- Notify key: test key confirmed (yes/no)
- api pod restarts during run: 0 / OOM kills: 0

| Request (shape)        | Count | Failed % | p50 ms | p90 ms | p95 ms | p99 ms |
|------------------------|------:|---------:|-------:|-------:|-------:|-------:|
| civil-and-family-2-cases   |  |  |  |  |  |  |
| civil-and-family-50-cases  |  |  |  |  |  |  |
| civil-and-family-100-cases |  |  |  |  |  |  |
| civil-and-family-200-cases |  |  |  |  |  |  |
| civil-and-family-10mb      |  |  |  |  |  |  |
| civil-and-family-50mb      |  |  |  |  |  |  |
| flat-file-pdf              |  |  |  |  |  |  |
| crown-firm-pdda            |  |  |  |  |  |  |
| magistrates-public         |  |  |  |  |  |  |
| Global                     |  |  |  |  |  |  |

Notes: (anything unusual, such as errors in the api logs or slow background processing)
