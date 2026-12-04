# Code Review: Issue #1273

CaTH Cron Trigger - Manage Artefacts and Refresh Views

## Summary

Scope reviewed: the staged, uncommitted working-tree changes on `feature/1273-manage-artefacts-and-refresh-views` (27 files, +1099/-34). #1182's committed code was only reviewed where this change touches it (`libs/notification/src/media-application-report-email.ts` and its test).

What the change adds:
- Two thin cron scripts, selected by `SCRIPT_NAME`: `apps/crons/src/no-match-artefacts.ts` and `apps/crons/src/refresh-views.ts`.
- Business logic in `@hmcts/publication`:
  - `no-match-reporting/` (query and report service)
  - `sdp-views/` (refresh of the four SDP materialised views)
- An unidentified-blob Notify sender in `@hmcts/notification`.
- The PI-team recipient, env-name and required-env helpers moved out of #1182's media report email into a shared `report-email-config.ts`.

Verification run for this review:
- `biome check` on all changed paths: clean (49 files, no fixes).
- `tsc --noEmit` for `apps/crons`, `libs/publication` and `libs/notification`: clean.
- Unit tests:
  - `@hmcts/crons`: 13 files, 58 tests pass. This includes `apps/crons/helm/values.yaml.test.ts`.
  - `@hmcts/publication`: 29 files, 794 tests pass.
  - `@hmcts/notification`: 3 files, 32 tests pass.
  - `@hmcts/govuk-notify`: 2 files, 33 tests pass.
- `git diff origin/master -- apps/crons/src/close-connections.ts apps/crons/src/close-connections.test.ts` is empty, so those files match `master` exactly.

**Branch state correction.** The brief says the branch is 48 commits behind `master`. It is not:
- `git rev-list --left-right --count origin/master...HEAD` gives `0 31`, and `origin/master` is an ancestor of `HEAD` (merge commit `458f42fd`).
- `apps/crons/helm/values.yaml.test.ts` and the `managed-redis-url` → `REDIS_URL` mount are both present, and the helm test passes.
- So the T20 note in `tasks.md` ("Not possible on this branch") is out of date. T20 can be ticked.

No pages, templates, locale files or client-side assets were changed. Accessibility, GOV.UK Design System, Welsh and progressive-enhancement review do not apply. The only output that users see is an internal email that uses an existing legacy Notify template.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **A rate-limit failure logs a partly masked PI team address**
   - **Where:**
     - `libs/publication/src/no-match-reporting/service.ts:17`
     - `libs/notification/src/unidentified-blob-email.ts:20-22`
     - `libs/email-rate-limit/src/email-rate-limit.ts:23`
   - **What happens:** when the Redis token bucket is empty, `validateEmailRateLimit` throws `Rate limit has been exceeded. Email failed to be sent to p********@<domain>`. `maskEmail` keeps the first character and the whole domain. `extractNotifyError` passes that message through. The sender wraps it as `GOV.UK Notify error: ...`, and `reportNoMatchArtefacts` writes it to `console.error`. The raw address is never logged, and this masking is the standard across the project, so the risk is low. But it does not strictly meet "the PI team address must never be logged".
   - **Test gap:** the test at `libs/notification/src/unidentified-blob-email.test.ts:113` mocks the rate-limit error as `"Rate limit has been exceeded."` without the masked-address suffix. So the tests do not show what the real log line looks like.
   - **Approach, if strict non-disclosure is wanted:** in `unidentified-blob-email.ts`, check `error.code === EMAIL_RATE_LIMITED` (exported from `@hmcts/email-rate-limit`) and throw a fixed message such as `GOV.UK Notify error: rate limit exceeded for PI team address`. Use the real message format in the test, and assert that the logged string does not contain the recipient's domain.

2. **Avoid `$executeRawUnsafe` entirely** (`libs/publication/src/sdp-views/queries.ts:5-7`)
   - **Current safety:** the code is safe today. `view` is typed as the `SdpView` union. `refreshSdpView` is not re-exported from `index.ts`. Its only caller iterates over the `SDP_VIEWS` constant (`sdp-views/service.ts:7-9`). The comment explains why the identifier is interpolated.
   - **Weakness:** this safety is a compile-time property only. A future caller with an `as SdpView` cast, or a call from untyped JS, would reach an unsafe interpolation.
   - **Approach:** make the safety structural instead, e.g. ``const REFRESH: Record<SdpView, () => Promise<number>> = { sdp_mat_view_artefact: () => prisma.$executeRaw`REFRESH MATERIALIZED VIEW sdp_mat_view_artefact`, ... }``. The plan already names this as the fallback if a reviewer objects. Optional.

3. **Add a lock timeout to the non-concurrent refresh** (`libs/publication/src/sdp-views/queries.ts:7`)
   - **Risk:** a plain `REFRESH MATERIALIZED VIEW` needs an `ACCESS EXCLUSIVE` lock on the view. If an SDP read is still running, the refresh waits with no limit. While it waits, every new SDP read queues behind it. The only bound is the Job's `activeDeadlineSeconds: 3600` (`apps/crons/helm/values.yaml:50`).
   - **Approach:** this matches legacy behaviour and does not block the change. If wanted, run `SET LOCAL lock_timeout = '30s'` and the `REFRESH` in one `$transaction([...])` per view. That stays one view per transaction, so the per-view isolation the plan relies on is kept.

4. **Correct the plan's index claim** (`docs/tickets/1273/plan.md`, section 1, Key considerations)
   - **Claim:** the plan says `startsWith` "can use a B-tree prefix scan".
   - **Reality:**
     - `artefact.location_id` has no index; `base.prisma` only has `@@index([type])`.
     - Even with an index, Postgres only uses a B-tree for `LIKE 'NoMatch%'` under the `C` collation or with `text_pattern_ops`.
   - **Impact:** the query (`libs/publication/src/no-match-reporting/queries.ts:5-9`) is a sequential scan of `artefact` once a day, with a three-column select. The expired-artefacts cron keeps the table small, so this is fine. No index is needed (YAGNI). Only the statement in the plan is wrong.

5. **`UnidentifiedBlobEmailSender` is exported but nothing outside the lib uses it** (`libs/notification/src/index.ts:8`, `libs/notification/src/unidentified-blob-email.ts:27`)
   - **Usage:** the only consumer, `reportNoMatchArtefacts`, infers the type.
   - **Approach:** drop the type from the package export; keep it module-local. The same applies, more weakly, to `type ViewRefreshResult` and `type NoMatchReport` in `libs/publication/src/index.ts:36` and `:65`. The crons scripts do not import them by name.

6. **Small test-assertion improvements**
   - `libs/publication/src/sdp-views/service.test.ts:45`: `expect(result.slice(1).every(...)).toBe(true)` fails with an unhelpful "expected false to be true". Prefer `expect(result.slice(1)).toEqual([{ view: "sdp_mat_view_location" }, { view: "sdp_mat_view_pi_user" }, { view: "sdp_mat_view_subscription" }])`.
   - `apps/crons/src/no-match-artefacts.test.ts:71-78`: the non-Error rejection test does not assert that `closeConnections` was still called. The test above it does, so this is minor.
   - `apps/crons/src/refresh-views.test.ts:176-183`: consider asserting that `consoleInfoSpy` was not called when `refreshSdpViews` rejects.

7. **Naming debt in the env alias** (`libs/notification/src/report-email-config.ts:1`)
   - **Issue:** `MEDIA_APPLICATION_REPORT_RECIPIENT_EMAIL` now carries the PI team address for two unrelated reports. Reusing the alias was agreed, and the comment at lines 18-19 explains why.
   - **Approach:** once #1182 merges, consider renaming the alias to something like `PI_TEAM_EMAIL` in one place (the helm mount plus this constant), so the next reader does not assume it is media-specific.

8. **The `close-connections.ts` log prefix is misleading for these scripts** (`apps/crons/src/close-connections.ts:12`, unchanged from `master`)
   - **Issue:** a close failure is logged as `[SubscriptionSchedule] Failed to close connection`, including from `no-match-artefacts` and `refresh-views`.
   - **Approach:** this is not this change's defect. A follow-up could drop the prefix or take it as a parameter.

9. **Older NoMatch rows from before the `no_match` column was dropped** (informational)
   - **Issue:** `20260819000000_remove_no_match_column` dropped `artefact.no_match` without backfilling a `NoMatch` prefix. Any row ingested while the boolean column was the marker would not be reported.
   - **Impact:** there is no production deployment, and expiry removes old rows, so this is very likely moot. It is noted only because AC1 says "all artefacts".

10. **Remaining manual checks**
    - The local `no-match-artefacts` run was skipped because the local `.env` has a live-looking Notify key. That is the right call.
    - To still exercise the full path, run it with a Notify **test**-type API key, or with `GOVUK_NOTIFY_API_KEY` pointing at a team key and the recipient set to a team-list address.

## ✅ Positive Feedback

**Legacy parity**
- The query is `startsWith` on the single-source `NO_MATCH_PREFIX`. Only `buildNoMatchLocationId` ever writes that marker (`libs/api/src/blob-ingestion/validation.ts:74`), and MANUAL_UPLOAD is never prefixed (`:80`). So `startsWith` is equivalent to legacy's `LIKE '%NoMatch%'`.
- Each email entry is built as `"<id without prefix> - <provenance> (<artefactId>)"`, using the existing `getLocationIdForNoMatch` helper.
- No email is sent when nothing is found.

**Error handling**
- The email config is validated before the database query (`no-match-reporting/service.ts:6-7`, `unidentified-blob-email.ts:4-7`), so a misconfigured release fails on its first run.
- A Notify failure is logged and swallowed, as decided (`service.ts:13-19`), while DB and config errors still propagate.
- The cron script logs only the error message, rethrows, and closes connections in `finally` (`no-match-artefacts.ts:17-22`).
- Each view refresh is isolated (`sdp-views/service.ts:14-21`). Every outcome is logged and the script then throws a summary error (`refresh-views.ts:10-21`), so the Job fails and App Insights records it. This mirrors `expired-artefacts.ts`.

**Refactor of #1182 kept behaviour identical**
- `getRequiredEnv`, `getPiTeamRecipient` and `getEnvDisplayName` produce the same error strings and the same env map as before, and are called in the same order.
- `media-application-report-email.ts` still validates the API key and recipient before the size check.
- The existing media-report tests pass unchanged. The only test edit adds a missing `@hmcts/email-rate-limit` mock (`media-application-report-email.test.ts:5,16-18`). Without it, `sendNotifyEmail` called the real `validateEmailRateLimit` → `tryConsumeToken` → a live Redis connection. That was a latent flaw in #1182's test, so fixing it is justified. Consider pushing the same fix to #1182.

**Dependencies**
- The `yarn.lock` change is one line: the `@hmcts/notification: workspace:*` dependency added to `@hmcts/publication`.
- There is no cycle. `notification` depends only on `govuk-notify`, which depends on `email-rate-limit` and then `redis`. None of them depend on `publication`.
- No new external packages are added.

**Conventions**
- Module ordering is followed: constants first, exported functions, then helpers, with interfaces and types at the bottom.
- All relative imports use `.js`.
- No `any`, `@ts-ignore` or `types.ts` files.
- Every comment explains why, not what.
- `NO_MATCH_PREFIX` is exported for a real consumer (`no-match-reporting/queries.ts:2,6`), not only for tests.

**Tests**
- Tests are consistently AAA, with exact assertions on log strings, the Prisma call shape, the SQL text, view order, the Notify payload and failure paths, including non-Error rejections.

**Logging**
- Logs contain only counts, view names and error messages. Neither the PI address nor the personalisation payload is logged, apart from the masked rate-limit case in suggestion 1.

**Helm**
- The helm chart is untouched: `SCRIPT_NAME: 'example'` stays as it is, and the existing `pip-team-email` mount and `ENV_NAME` are reused.

## Test Coverage Assessment

**Unit tests:** good.
- Every plan scenario that can be automated (T1-T19) is implemented, plus extra non-Error and propagation cases.
- T20 (helm values test) now passes on this branch, contrary to the note in `tasks.md`.
- The new files do not appear in the v8 text report, which hides fully covered files, so they are at 100%.

**E2E tests:** not needed. There is no user-facing page, and Playwright cannot drive a Kubernetes CronJob. This is consistent with the other crons scripts.

**Accessibility tests:** not applicable (no UI).

**Manual checks:**
- T21 (refresh against #630's views) is blocked on #630. As a sanity check, the author confirmed a clean failure and exit 1 against a DB without the views.
- The NoMatch local run was skipped deliberately (see suggestion 10).

**Statement coverage per changed workspace** (from `yarn workspace <name> test --coverage`, Coverage summary):

| Workspace | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| `@hmcts/crons` | 95.69% (89/93) | 88.88% | 94.73% | 95.55% |
| `@hmcts/publication` | 97.82% (676/691) | 89.11% | 94% | 97.86% |
| `@hmcts/notification` | 98.03% (50/51) | 95% | 100% | 98.03% |
| `@hmcts/govuk-notify` | 100% (34/34) | 96.42% | 100% | 100% |

All four workspaces are above 80%.

## Acceptance Criteria Verification

- [x] **AC1:** "The system should retrieve all artefacts where the location_id contains the string "NoMatch"."
  - `libs/publication/src/no-match-reporting/queries.ts:4-9` runs `findMany` with `locationId: { startsWith: NO_MATCH_PREFIX }`.
  - `startsWith` is equivalent to "contains" because the marker is only ever written as a prefix (`libs/api/src/blob-ingestion/validation.ts:74`). Caveat: suggestion 9.
  - Tested in `no-match-reporting/queries.test.ts`.
- [x] **AC1:** "This query should be executed using a scheduled trigger."
  - `apps/crons/src/no-match-artefacts.ts:6-8` runs through the crons entrypoint's `SCRIPT_NAME` dispatch (`apps/crons/src/index.ts:28-31`).
  - The ticket's technical notes place the CronJob schedule in cnp-flux-config. That is the agreed separate PR, so nothing more is expected in this repo.
- [x] **AC2:** "The system should refresh the sdp_mat_view_artefact materialized view to ensure artefact data is up-to-date."
  - `libs/publication/src/sdp-views/queries.ts:3,6-7` and `sdp-views/service.ts:4-11`, called by `apps/crons/src/refresh-views.ts:8`.
  - The view itself comes from #630, as agreed.
- [x] **AC2:** "The system should refresh the sdp_mat_view_location materialized view to ensure location data is up-to-date."
  - The same code paths as above. `SDP_VIEWS` order is asserted in `sdp-views/queries.test.ts`.
  - The `pi_user` and `subscription` views are also refreshed, as agreed.
- [x] **AC2:** "Both refresh operations should be executed in a transactional and modifying context."
  - `sdp-views/queries.ts:7`: each `REFRESH MATERIALIZED VIEW` runs as a single autocommit write statement through `$executeRaw*`, so Postgres applies it atomically in its own implicit transaction.
  - Separate transactions per view are deliberate (`sdp-views/service.ts:3`), so one failure does not roll back another view's refresh.
- [x] **AC3:** "The system should log and handle any errors encountered during the execution of these queries or refresh operations."
  - `apps/crons/src/no-match-artefacts.ts:17-22`: log, rethrow, close connections.
  - `libs/publication/src/no-match-reporting/service.ts:14-19`: Notify failure logged and swallowed.
  - `libs/publication/src/sdp-views/service.ts:14-21`: per-view capture.
  - `apps/crons/src/refresh-views.ts:10-21`: per-view logs, then a summary throw.
  - `apps/crons/src/index.ts`: a non-zero exit gives a failed Job.

## Next Steps

- [ ] Tick T20 in `tasks.md`: `apps/crons/helm/values.yaml.test.ts` exists on this branch and passes.
- [ ] Decide on suggestion 1 (masked address in the rate-limit error log). If strict non-disclosure is required, replace the message and fix the test fixture.
- [ ] Optionally apply suggestions 2-3 (structural SQL safety, lock timeout) and 5-6 (exports, assertions).
- [ ] Correct the B-tree prefix-scan statement in `plan.md` (suggestion 4).
- [ ] Push the `@hmcts/email-rate-limit` test mock fix to #1182.
- [ ] Before the cnp-flux-config PR:
  - confirm #630 is deployed in each target environment
  - check template `0fbd150f-ff5b-49f0-aa34-6a6273901ceb` in the Notify dashboard
  - run T21
- [ ] Owner actions still open from `tasks.md`: amend AC2 on #1273 to list all four views, and comment on #630 about the view-definition differences.

## Overall Assessment

**APPROVED**

The change is small and well-structured, matches the agreed plan and legacy behaviour, and has strong tests. There are no critical or high-priority findings, all six acceptance criteria are met within this repo's scope, and every changed workspace is above 95% statement coverage. The suggestions are optional hardening and tidying. The one worth an explicit decision is suggestion 1: a masked PI-team address can reach the error log when the rate limit is hit.
