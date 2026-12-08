---
paths: [perf-tests/**]
---

# Performance Tests

When adding or changing a Gatling simulation in `perf-tests/`, update `perf-tests/README.md` in the same change, so every
simulation can be run from the README alone:

- **Local quick start**: add the simulation's `perf` command, and any `prepare-run` seeding it needs, to the terminal 2
  block, each with a one-line comment
- **Against perftest**: add its perftest commands
- **Simulation table** at the top: add a row for it
- **Parameters**: document any new simulation parameters or seed options
- **`package.json`**: `perf` runs only `publication-ingestion` (`--simulation publication-ingestion`), so a new simulation
  needs its own script, and the README commands must use it
- **Baselines**: add `perf-tests/baselines/<simulation>.md` and reference it from the README's "Baseline" section
