# Dependency resolutions

`package.json` can't carry comments, so the reason for each `resolutions` pin is recorded here. Remove a pin, and its row, once the upstream fix it's waiting for has landed and the lockfile resolves a fixed version without it.

| Package | Pinned to | Why | Waiting for |
|---------|-----------|-----|-------------|
| `@opentelemetry/instrumentation-http` | `0.222.0` | [GHSA-3v2p-hm54-8qcq](https://github.com/advisories/GHSA-3v2p-hm54-8qcq) affects 0.204.0 up to 0.222.0. `@hmcts-cft/cloud-native-platform` 2.3.2 depends on `applicationinsights` 3.17.1, which brings `@azure/monitor-opentelemetry` 1.21.0, and that asks for `^0.221.0`, which can't resolve to 0.222.0. 0.222.0 brings its own `@opentelemetry/instrumentation` 0.222.0 and `@opentelemetry/core` 2.11.0; the rest of the tree stays on 0.221 / 2.10. | An `@azure/monitor-opentelemetry` release that depends on `@opentelemetry/instrumentation-http` 0.222.0 or later, then `applicationinsights` and `cloud-native-platform` releases that use it. |

The pins added before this file (`ajv`, `axios`, `body-parser`, `glob` and the rest) were not documented when they were added; add a row when you next touch one.
