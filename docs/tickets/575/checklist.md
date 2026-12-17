# Checklist: Issue #575 - Gatling performance tests for public journey pages

## Acceptance Criteria (verify each when complete)

- [x] AC1: `view-civil-and-family-daily-cause-list`, `public-search`, `alphabetical-search` and `summary-of-publications` simulations exist in `perf-tests/src/` as `*.gatling.ts`, using the Gatling JS SDK
- [x] AC2: Setup publishes `CIVIL_AND_FAMILY_DAILY_CAUSE_LIST` artefacts through `POST /v1/publication` with `x-*` headers and the publisher token, and records their artefact ids for the load phase
- [x] AC3: The view simulation GETs `/civil-and-family-daily-cause-list?artefactId=` and checks for HTTP 200 and the page heading
- [x] AC4: The search simulation covers `GET /search`, `GET /search?locationId=` and `POST /search` (302 to summary of publications, redirect not followed)
- [x] AC5: The alphabetical search simulation covers the unfiltered page and filtered requests (jurisdiction only; region plus sub-jurisdiction), using filter ids looked up at run time, not hardcoded
- [x] AC6: The summary of publications simulation covers a seeded court with publications and one without
- [x] AC7: Every simulation asserts p90 < 2000 ms and p95/p99 < 2500 ms, with thresholds and load profile configurable through Gatling parameters
- [x] AC8: Each simulation has its own yarn script in `perf-tests/package.json`
- [x] AC9: `perf-tests/README.md` is updated as `.claude/rules/perf-tests.md` requires, and baseline files are added
- [ ] AC10: Every simulation runs locally against `yarn dev` and against perftest, with one baseline recorded for each (local smoke runs done 2026-12-16 and recorded; perftest baselines still to be run, which needs the perftest credentials and the HMCTS network)
- [x] AC11: `cleanup` removes everything the runs seeded and published
- [x] AC12: Unit tests cover the logic that doesn't depend on Gatling
- [x] AC13: Setup publishes from a Node script with its own token fetch, writes the artefact, empty-location and alphabetical-filter feeders under `resources/generated/`, and leaves at least one seeded court without publications
- [x] AC14: Alphabetical search filters are chosen by name, resolved to ids at run time, and setup fails if the chosen filter pair matches no courts
- [x] AC15: `maxP90Ms`, `maxP95Ms` and `maxP99Ms` are Gatling parameters with unit-tested parsing

## Verification Steps

- [ ] Build passes: `yarn build`
- [ ] Lint passes: `yarn lint`
- [ ] Tests pass: `yarn test`
- [ ] perf-tests type-check passes: `yarn workspace perf-tests type-check`
- [ ] Gatling bundle builds: `yarn workspace perf-tests bundle`
- [ ] Coverage >80% on new non-Gatling modules

## Code Quality Checks

- [ ] Self-review: `git diff`
- [ ] All acceptance criteria verified
- [ ] No TODO comments left
- [ ] No console.log statements outside CLI scripts
- [ ] No secrets as literals (gitleaks)
