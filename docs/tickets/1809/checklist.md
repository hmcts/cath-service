# Checklist: Issue #1809 - Performance tests: perf-tests suite (Gatling TypeScript) and first simulation, POST /v1/publication

## Acceptance Criteria (verify each when complete)

- [x] AC1: `perf-tests/` is a root workspace that builds (`tsc --noEmit`, run by a new step in `job.lint.yml`) and lints (Biome, through `turbo lint`) in CI
- [x] AC2: The ingestion simulation targets perftest (or any env) with users, ramp and duration from parameters, plus a fixed nightly profile
- [x] AC3: The simulation covers JSON at 2/50/100/200 cases, large JSON (>4 MB), flat-file multipart, and Crown Firm PDDA + magistrates public list, and produces a Gatling report
- [ ] AC4: A baseline is recorded. Template + procedure are in `perf-tests/baselines/publication-ingestion.md`; the numbers need a perftest run (developer, on the HMCTS network)
- [x] AC5: The Courtel stub (≈100 ms 200 response) and Notify test-key approach are implemented/documented and usable
- [x] AC6: README explains how to run locally and against perftest, the parameters, and how to read results

## Verification Steps

- [ ] Build passes: `yarn build`
- [ ] Lint passes: `yarn lint`
- [ ] Tests pass: `yarn test`
- [x] Simulation runs locally against the API (all 9 shapes, 0% KO at 3/s)

## Code Quality Checks

- [ ] Self-review: `git diff`
- [ ] All acceptance criteria verified
- [ ] No TODO comments left
- [ ] No secrets committed
