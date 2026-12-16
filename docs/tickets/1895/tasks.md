## Implementation Tasks

- [ ] Confirm nightly status before starting. #1455 is closed but the scheduled nightly failed on 2026-12-16. Agree whether to proceed.
- [x] Record the full `--list` count (no grep) for each of the six spec files in `e2e-tests/tests/system-admin/`
- [x] `delete-court.spec.ts`: append ` @nightly` to the titles at lines 57 and 148
- [x] `third-party-subscriber.spec.ts`: append ` @nightly` to the title at line 25
- [x] `audit-log-viewer.spec.ts`: append ` @nightly` to the title at line 12
- [x] `reference-data-upload.spec.ts`: append ` @nightly` to the titles at lines 137, 219, 381, 402 (Add Jurisdiction)
- [x] `reference-data-upload.spec.ts`: append ` @nightly` to the titles at lines 478, 574, 787, 808 (Add Sub Jurisdiction)
- [x] `reference-data-upload.spec.ts`: append ` @nightly` to the titles at lines 902, 984, 1177, 1198 (Add Region)
- [x] `reference-data-upload.spec.ts`: append ` @nightly` to the titles at lines 1346, 1500 (Reference Data Upload)
- [x] Verify with grep that no `test("` title in the six files lacks `@nightly`
- [x] Run `yarn workspace e2e-tests playwright test --grep-invert "@nightly" --list tests/system-admin/<file>` for all six files. Each must show 0 tests.
- [x] Re-run the full `--list` (no grep) for each file and confirm the counts match the baseline (no dropped tests, no title collisions)
- [x] Run `yarn lint:fix` and check that `git diff e2e-tests/` shows title-only changes
- [ ] Open the PR, add the `run-nightly` label, and confirm the 18 moved tests pass under `test:e2e:all`
- [ ] Confirm the PR's standard E2E job is green and no longer runs these tests
