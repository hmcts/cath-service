# Tasks: #1273 CaTH Cron Trigger - Manage Artefacts and Refresh Views

## Implementation Tasks

### 0. Setup
- [x] Branch off `feature/353-media-reporting-cron` (PR #1182)
- [ ] Amend AC2 on #1273 to list all four SDP views

### 1. NoMatch reporting (lib)
- [x] Export `NO_MATCH_PREFIX` from `libs/publication/src/no-match-location.ts`, and add test T1 to `no-match-location.test.ts`
- [x] Add `GOVUK_NOTIFY_TEMPLATE_ID_UNIDENTIFIED_BLOB` to `libs/govuk-notify/src/template-ids.ts`
- [x] Add `"@hmcts/govuk-notify": "workspace:*"` to `libs/publication/package.json`, then run `yarn install`
  - Deviation: added `@hmcts/notification` instead, following #1182 (domain lib -> `@hmcts/notification` sender -> `@hmcts/govuk-notify`). The sender is `createUnidentifiedBlobEmailSender()` in `libs/notification/src/unidentified-blob-email.ts`; the env display map now lives in `libs/notification/src/report-email-config.ts`, shared with #1182's media report email.
- [x] Create `libs/publication/src/no-match-reporting/queries.ts` with `findNoMatchArtefacts()` (`startsWith` filter, minimal select, ordered by `lastReceivedDate`)
- [x] Create `libs/publication/src/no-match-reporting/queries.test.ts` with tests T2-T3
- [x] Create `libs/publication/src/no-match-reporting/service.ts` with `reportNoMatchArtefacts()`:
  - [x] validate env up front
  - [x] return early when there are no rows
  - [x] send one Notify email with `array_of_ids` (prefix stripped via `getLocationIdForNoMatch`) and `env_name` (reuse #1182's env display map)
  - [x] catch and log a Notify failure without throwing (legacy parity)
- [x] Create `libs/publication/src/no-match-reporting/service.test.ts` with tests T4-T9
- [x] Export `reportNoMatchArtefacts` from `libs/publication/src/index.ts`

### 2. NoMatch cron script
- [x] Create `apps/crons/src/no-match-artefacts.ts`:
  - [x] default export that calls `reportNoMatchArtefacts()`
  - [x] `[NoMatchArtefacts]` logs, never logging the email address or personalisation
  - [x] log the error message and rethrow
  - [x] `closeConnections()` in `finally`
- [x] Create `apps/crons/src/no-match-artefacts.test.ts` with tests T10-T12

### 3. SDP view refresh (needs #630's migration; views are not created here)
- [x] Create `libs/publication/src/sdp-views/queries.ts` with `SDP_VIEWS` (artefact, location, pi_user, subscription) and `refreshSdpView(view)`
- [x] Create `libs/publication/src/sdp-views/queries.test.ts` with tests T13-T14
- [x] Create `libs/publication/src/sdp-views/service.ts` with `refreshSdpViews()`: refresh each view in order, each isolated, returning per-view results
- [x] Create `libs/publication/src/sdp-views/service.test.ts` with tests T15-T17
- [x] Export `refreshSdpViews` from `libs/publication/src/index.ts`
- [x] Create `apps/crons/src/refresh-views.ts`: `[RefreshViews]` logs, throw if any view failed, `closeConnections()` in `finally`
- [x] Create `apps/crons/src/refresh-views.test.ts` with tests T18-T19
- [ ] T21 manual check with #630's migration applied locally: `SCRIPT_NAME=refresh-views yarn workspace @hmcts/crons dev` succeeds and a new artefact appears in `sdp_mat_view_artefact`
  - Not done: #630's views do not exist yet and are not created here. Sanity check only: against the local DB without the views, the script logged a `relation ... does not exist` failure for each of the four views, threw `4 view(s) failed to refresh`, and exited 1 cleanly.
- [ ] Comment on #630 (left for the user; GitHub issues not edited here): its artefact view omits the `artefact_archive` union / `is_archived` that legacy V1.19 has, and its location view columns differ from legacy V1.7

### 4. Helm / config
- [x] Keep `SCRIPT_NAME: 'example'` and the placeholder schedule in `apps/crons/helm/values.yaml`
- [x] Reuse #1182's `pip-team-email` mount and `ENV_NAME`; add no new Key Vault secret
- [x] Confirm the existing `values.yaml.test.ts` assertions still pass (T20)
  - Not possible on this branch: `apps/crons/helm/values.yaml.test.ts` exists on `master` but not on `feature/353-media-reporting-cron`. `values.yaml` is unchanged by this ticket. Re-check after the branch is synced with `master`.

### 5. Quality gates
- [x] `yarn lint:fix`
- [x] `yarn test` from the repo root, then `yarn workspace @hmcts/crons build` and `yarn workspace @hmcts/publication build`
- [ ] Run `SCRIPT_NAME=no-match-artefacts yarn workspace @hmcts/crons dev` locally against seeded data that includes a `NoMatch` artefact
  - Skipped: the local `.env` has a real-looking `GOVUK_NOTIFY_API_KEY`, so the run could send a real email.

### 6. Deployment (later, separate cnp-flux-config PR — not part of this PR)
- [ ] Check template `1b69b2a0-33e0-4cce-9e9e-1f612b1ddd35` in the Notify dashboard
- [ ] Add `cath-crons-no-match-artefacts` (layout as `cath-clear-audit-cron`): `SCRIPT_NAME=no-match-artefacts`, schedule `0 1 1-31/2 * *` (00) / `0 1 2-30/2 * *` (01)
- [ ] Add `cath-crons-refresh-views`: `SCRIPT_NAME=refresh-views`, schedule `0 2 1-31/2 * *` (00) / `0 2 2-30/2 * *` (01), only once #630 is deployed in that environment
