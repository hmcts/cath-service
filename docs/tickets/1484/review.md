# Code Review: Issue #1484

System Admin: Migration > Publications. The scope is the working tree against HEAD (`feat/1484-migration-publications`, based on `feat/1483-migration-users`). That covers 22 modified files and 70 untracked files. #1483 code is only reviewed where #1484 uses it.

## Summary

The implementation is well built. The pipeline is pure where it can be (selection, mapping, tally). The order per artefact is correct: map, check the manifest, check CRC-32 and size, validate the schema, upload, read back the MD5, and only then write the DB in one transaction. A dry run never gets past the upload step. The global `active_lock`, heartbeat and stale-run recovery from #1483 are reused unchanged, so concurrency across autoscaled pods is safe. Every handler is wrapped in `requireRole([SYSTEM_ADMIN])`. Logs carry only hosts, statuses and error names, and the CSV uses `escapeFormulae`. Unit coverage is high in every changed workspace, and lint and typecheck are clean.

The base-branch constraint is respected in the app code. The `run/*` files only gain one map entry (`run-audit.ts:6`), the Users pages, libs and tests are untouched, and the other edits to existing files are additive. The one exception is `e2e-tests/playwright.config.ts` (see H8). It changes how `migration-users.spec.ts` runs. It does not change Users app behaviour.

The migration SQL (`apps/postgres/prisma/migrations/20261201105539_add_publication_migration/migration.sql`) matches the schema changes exactly: a nullable `source_summary JSONB` on `migration_run`, and `artefact(location_id, list_type_id, content_date)`. That is consistent with `migration.prisma:20-21` and `base.prisma:31-32`, so the hand-edited checksum hides no drift.

The main gaps:
- No accessibility or E2E check has ever run.
- Some ticket features are reduced by the PIP contract (Welsh additional PDF, file counts and sizes before a run).
- The update path can leave a blob out of step with its DB row.
- The OG "Publication files" figure can come from a filtered run.
- Interactive pages make unpaged OG calls, and nothing caps the size of what is downloaded.

None of this is a blocking security defect, but two acceptance criteria are only partly met.

## 🚨 CRITICAL Issues

None. No acceptance criterion is unmet (`[ ]`), and no changed workspace is below 80% coverage.

## ⚠️ HIGH PRIORITY Issues

1. **H1. Accessibility (AC7) not verified: axe and E2E have never run.** `e2e-tests/tests/system-admin/migration-publications.spec.ts:66,72,113,145,203,208,306-312`
   - **Impact:** The WCAG 2.2 AA claim rests only on template tests. Both journeys are tagged `@nightly`, so `yarn test:e2e` on PR CI (`job.e2e-test.yml:126`) never runs them. Locally, SSO fails with AADSTS50011. Nothing yet proves there are no axe violations, that focus is correct, or that the flow works end to end, including the background run polling.
   - **Recommendation:** Run the spec on the preview environment (or the nightly pipeline) before merging, and attach the result. Consider dropping `@nightly` from journey A so it gates the PR.

2. **H2. File migration partly done (AC4): the additional Welsh PDF is not migrated, and the size check can be skipped.**
   - `artefact-processing.ts:68` skips `ADDITIONAL_PDF` (`_cy.pdf`) with `ADDITIONAL_PDF_NOT_SUPPORTED`. Bilingual publications therefore lose their Welsh PDF in AI CaTH, against the ticket's "artefact and publication files".
   - `file-verification.ts:30` skips the check against the original when the manifest `size` is null. That file is then checked only by its zip CRC-32, not against the source.
   - The integrity check overall is size plus CRC-32. There is no source hash, because the contract has none (plan clarification 4).
   - **Recommendation:** Get the ticket owner or SDS to decide on `_cy.pdf` (clarification 6). Until then, record the decision in the ticket. Treat a null manifest size as `FILE_ERROR` rather than skipping the check, or document why it's acceptable.

3. **H3. On an update, AI CaTH's blob can drift from its DB row when a later step fails.** `libs/migration/src/publications/artefact-processing.ts:92,96-117,108`
   - **Problem:**
     - For `isUpdate`, the payload `artefact/<id>` is overwritten in place before `writeMigratedArtefact`.
     - If the read-back or the DB write then fails, `failArtefact` deliberately keeps the blobs. The row still has the old `sensitivity`, display dates and `listTypeId`, but the blob holds OG's newer content.
     - Line 108 also deletes AI CaTH's previously valid PDF or Excel when the new copy fails read-back, before the row is updated.
   - **Impact:** If OG tightened sensitivity (for example PUBLIC to PRIVATE) or changed the content, AI CaTH can serve the new payload under the old metadata until a later run succeeds. That is a data protection risk on a public service. Even when everything succeeds, there is a short window between the upload and the commit.
   - **Solution:** For updates, either:
     - upload to a staging blob name and swap it in after the commit, or
     - download the old blob first and restore it on failure, or
     - when sensitivity becomes more restrictive, write the DB row first.

     Don't delete a working generated file when its replacement fails. Keep the old file and record the failure.

4. **H4. The OG "Publication files" count can come from a filtered run.** `libs/migration/src/publications/summary.ts:19,23,37-38`, `run-summary-queries.ts:14`
   - **Problem:** `findLatestRunSourceSummary(area, { scope: "ALL" })` matches any run with `options.scope == "ALL"`, including runs filtered by source system and runs that excluded expired publications. For those runs, `summary.files` and `bytes` cover only the selection (`publication-migration.ts:100`).
   - **Impact:** After the E2E's "All publications + Manual upload" run, the summary would show the files of 3 artefacts as "OG CaTH publication files", which is misleading next to the unfiltered artefact count.
   - **Solution:** Only use a run with no `sourceSystems` and `includeExpired: true` (filter on the JSON path for both). Otherwise, label the figure as "files in the last full run's selection".

5. **H5. Ticket features cut back to fit the PIP contract need explicit owner sign-off.** These are not ACs, but the ticket describes them:
   - **Confirm page:** it shows artefacts and payload size only, not "the number of artefacts and files, and their total size" (`migration-publications-confirm/index.ts:47-53`).
   - **Individual preview:** it lists only the payload file, not the PDF and Excel (`confirm/index.ts:109-115`).
   - **Summary:** the AI CaTH "Publication files" cell is "Not tracked" (`migration-publications/index.ts:180`).
   - **Check for new data:** it counts artefacts, not files, and compares against AI CaTH rather than "since the last run" (`preview.ts:41-70`).
   - **Recommendation:** Record each reduction, and the PIP ticket that would remove it (manifest-only endpoint, `artefactId` filter), in `ticket.md` or as an issue comment. That way the tester does not log them as defects.

6. **H6. Interactive pages download the whole unpaged OG catalogue inside a web request.** `libs/pip-api-client/src/data-management.ts:15,152`, `libs/migration/src/publications/preview.ts:13-14,41-43`
   - **Problem:** Each of these does a full `GET /migration-support/publication` (every artefact with `searchData`), JSON-parsed in memory, with a 20 s timeout:
     - the confirm GET,
     - every reload of the confirm page (including the Welsh toggle),
     - every Check for new data.
   - **Impact:** With PROD volumes, this is likely to hit the timeout, which shows "could not be reached", or to cause large heap spikes on a pod that also serves public traffic. The plan lists this as a risk, but nothing limits it.
   - **Recommendation:**
     - Measure in AAT before PROD.
     - Meanwhile, cache the result of one fetch (per session or for a short TTL) so the confirm page and the Welsh toggle don't fetch again.
     - Ask PIP for count and `artefactId` filters (clarification 3).

7. **H7. Nothing caps the size of the downloaded zip or its entries, and the pod's temp storage is unverified.** `data-management.ts:168-192`, `zip-file-bundle.ts:63-77`
   - **Problem:**
     - A day's zip streams to `os.tmpdir()` with no byte cap.
     - Each entry is buffered whole (`Buffer.concat`), and `validateEntrySizes` only stops headers lying about the size, not entries that really are huge.
     - The handling assumes `ENOSPC`, but a Kubernetes pod over its `ephemeral-storage` limit is evicted rather than getting `ENOSPC`. That kills public requests on that pod.
     - Tasks Phase 5 ("Check web pod temp storage", clarification 12) is still open.
   - **Recommendation:**
     - Add a configurable maximum download size (abort and fail the day with `FILE_ERROR`) and a maximum entry size checked against `entry.uncompressedSize` before reading.
     - Confirm the pod's `ephemeral-storage` limit or add an `emptyDir` with a `sizeLimit` before AAT.

8. **H8. The Playwright config change is not purely additive (base-branch constraint).** `e2e-tests/playwright.config.ts:7,34-45`
   - **Assessment:**
     - `migration-users.spec.ts` moves from the `chromium` project (fully parallel) to a new `migration` project with `fullyParallel: false` and `workers: 1`.
     - The `chromium` project now has its own `testIgnore`. It correctly restates `smoke/**`, because a project-level `testIgnore` overrides the top-level one.
     - The Users spec file and the app behaviour are unchanged. `workers` per project is supported in the installed Playwright 1.62.1. No CI workflow pins `--project=chromium`.
     - Effects: the Users tests now run in order in one worker, their report names gain a `migration ›` prefix, and `--project=chromium` no longer runs them.
   - **Verdict:** This is technically sound and the lowest-risk way to serialise two specs that share the global lock. It still changes how the existing Users spec runs, so the ticket owner should sign it off explicitly. If not, the alternative is a `test.describe.configure({ mode: "serial" })` group shared through a single file, which would edit the Users spec instead.

9. **H9. The PIP contract has not been checked on SDS staging. Day grouping and the units are assumptions.** `selection.ts:33-41`, `http-source.ts:26`, `confirm/index.ts:20-21`
   - **Problem:**
     - Artefacts are grouped by **UTC** day, and the files endpoint is called with `lastReceivedDateFrom = lastReceivedDateTo = day`.
     - If PIP reads those as London-local dates, or treats `To` as midnight (exclusive), late-evening or BST artefacts will be missing from their day's manifest. Every one of them then fails `FILE_MISSING` ("not in the manifest").
     - `payloadSize` is assumed to be in KB.
     - Tasks Phase 0 and Phase 6 are all open.
   - **Recommendation:** Before merging, confirm with SDS how the date filter treats boundaries and timezones and what unit `payloadSize` uses. Then add a unit test for an artefact received at 23:30 UTC in BST. Consider fetching `day-1 .. day+1` and filtering by ID, so a timezone mismatch doesn't fail silently.

## 💡 SUGGESTIONS

1. **Expected mapping failures count towards the failure threshold.** `publication-migration.ts:169`. Real OG data with `INTERNAL` sensitivity, `NoMatch` locations or unknown list types can easily be more than 10% after 100 artefacts, which stops a real all-publications migration with `THRESHOLD_EXCEEDED`. Consider counting only file and write failures towards the threshold, or making it configurable. Prove it with a dry run in AAT.
2. **Validate that `artefactId` is a UUID in `mapPublication`.** `mapping.ts:73`, `pip-api-client/data-management.ts:194-201`. A non-UUID ID reaches `findExistingArtefacts` (`target-queries.ts:7`) against a `@db.Uuid` column. Prisma throws, so the whole run fails with `UNEXPECTED_ERROR` and Check for new data returns a 500. Fail just that record instead.
3. **Two new OG artefacts with the same supersede key in one chunk both migrate.** `artefact-processing.ts:46-49`. The key holders are looked up before the chunk, so neither is seen. This is unlikely, because OG supersedes in place, but tracking keys within the chunk is cheap.
4. **SIGTERM does not abort a download in progress.** `publication-migration.ts:150`, `data-management.ts:120`. `stopActiveMigrationRuns` waits 25 s, but a zip download can run for up to 30 minutes. Pass an `AbortSignal` tied to `handle.isStopRequested` so the run can finish cleanly instead of waiting for stale-run recovery.
5. **Harden the base URL.** `data-management.ts:84-93` accepts `http:` and any host, and sends the bearer token. Require `https:` outside local development, and check the host with the existing `isAllowedPipHost`. The same gap is in #1483's `account-management.ts`, so a shared fix could follow.
6. **DRY:**
   - `errorName` is defined three times (`publication-migration.ts:249`, `artefact-processing.ts:150`, `blob-copy.ts:47`).
   - The UUID regex is defined twice (`options-validation.ts:9`, `run-report.ts:12`).
   - `getLocale` is defined twice (`migration-publications/index.ts:159`, `migration-publications-confirm/index.ts:84`).
7. **Type assertions:**
   - `req.user!` (`migration-publications/index.ts:97`, `confirm/index.ts:68`). Use a guard, even though `requireRole` makes it safe.
   - `result.errors as SchemaError[]` (`file-verification.ts:49`). Narrow it with a type guard.
8. **Error summary details:**
   - The confirm page's unreachable error links to `#main-content` (`confirm/index.ts:41`). A non-field error should have no `href`, or link to the Back or Retry action.
   - Consider adding "Error: " to the start of the `<title>` when `errors` is set (the GOV.UK validation pattern).
9. **Source system and expired checkboxes are shown and posted for "Individual publication"** (`migration-publications/index.njk:142-157`). The hints say they are ignored, but it's clearer to put them in the conditional reveals for All and Dates, or to repeat them in both.
10. **"New data available" can overstate what will migrate.** It counts publications that map but have not yet been checked for payload or file errors (`preview.ts:62-66`). The E2E shows 9 new, but the dry run migrates 5. Make the label say so ("9 not yet in AI CaTH, before files are checked").
11. **Welsh content:** there are 60 placeholders in `migration-publications/cy.ts`, 32 in `locales/publications/cy.ts`, and more on the confirm and run pages. That is acceptable under CLAUDE.md, but they need translating before release.
12. **The index is created without `CONCURRENTLY`** (`migration.sql:5`). That's fine at today's `artefact` size. Note it for PROD volumes.
13. **E2E coverage gaps:** date-range migration (as opposed to its validation) is only unit tested. Both journeys are `@nightly`. See H1.
14. **The CSV loads every failure into memory** (`run-report.ts:55` via `findAllFailures`). Stream or batch it for large runs. #1483 has the same pattern.
15. **Byte counting in `writeBody`** (`data-management.ts:175`). A `'data'` listener on the same stream works, but a `Transform` (or `stat` of the file after `pipeline`) is clearer and leaves backpressure entirely to `pipeline`.

## ✅ Positive Feedback

- **No orphan records by design.** `artefact-processing.ts:22-129` checks every file before it uploads anything, reads the MD5 back, writes the DB in one transaction, and cleans up the blobs of new artefacts on failure. The tests cover each failure point (`artefact-processing.test.ts:242-304`).
- **The dry run is genuinely read-only** for publication data. Uploads and writes are only reachable through `migrate()`, and the test checks this (`publication-migration.test.ts:135`).
- **The zip is handled safely.** Nothing is extracted to the filesystem, so there's no path traversal. Entries are read by manifest path only, and the manifest is read first through the central directory. The CRC-32 is computed (yauzl doesn't check it), the temp file is removed in `finally` and on every error path, and the temp name is sanitised (`http-source.ts:25`).
- **List types are looked up by name** (`reference-data.ts:8-13`, `mapping.ts:48-50`). There is no numeric ID anywhere.
- **No personal data leaks.** Case names go only to `artefact_search`. Failure details name paths and rules, never values, and the E2E checks the CSV has no case names (`spec:107,131`). Logs carry only error names (`publication-migration.ts:248-251`).
- **Clean use of the #1483 framework**, kept by area. The Users page already handles an active `PUBLICATIONS` run without a broken link (`migration-users/index.ts:103`).
- **Accessibility details:**
  - Dry run is the first button, so Enter is the safe action.
  - There's no meta refresh, just a Refresh link (WCAG 2.2.1).
  - Status tags have text.
  - Tables have captions and `scope`.
  - Error summary `href`s match the GOV.UK component IDs (`#scope`, `#dateFrom-day`, `#artefactId`).
  - Each CSV link carries visually hidden context for screen readers.
- **Validation is thorough** and server-side: partial dates, real dates, From after To, UUID format, and an allow-list of source systems that ignores and logs unknown values.

## Test Coverage Assessment

- **Unit tests:** Strong. In `libs/migration` there are 40 files and 525 tests, and every module in `publications/` has a co-located test. The tests are table-driven for mapping, selection and validation, and they follow AAA. Real zips are built with `yazl` for the corruption and CRC cases. Controllers and `.njk` templates have tests, including en/cy key parity.
- **E2E tests:** Two journey tests are written: (A) dry run, source system, all, re-run with no duplicates, CSV and audit; (B) individual publication and the role check. They are well designed, but they have **never been executed** (H1). Date-range migration is not exercised end to end.
- **Accessibility tests:** Axe checks are inline on the main page, the run page and the confirm page (en and cy). They are **not yet run**.

Statement coverage per changed workspace, measured with `vitest run --coverage` in each workspace:

| Workspace | Statements | Note |
|---|---|---|
| `libs/migration` | 99.12% (1366/1378) | |
| `libs/pip-api-client` | 96.73% (296/306) | |
| `libs/azure-blob` | 100% (64/64) | |
| `libs/test-support` | 97.65% (833/853) | |
| `libs/system-admin-pages` | 94.24% (1360/1443) | enum entries only |
| `apps/web` | 95.57% (5725/5990) | 409 files and 4372 tests all passed, including `app.test.ts`. The new publications controllers are at 100% statements |
| `libs/postgres-prisma` | n/a | schema only |
| `e2e-tests` | n/a | not run (H1) |

No workspace is below 80%.

## Acceptance Criteria Verification

- [x] **Only System Admins can see and use the Migration > Publications tile.** The tile is on the System-Admin-only hub (`apps/web/src/pages/(system-admin)/migration/en.ts:15-19`, `migration/index.ts:20`). Every handler is `[requireRole([SYSTEM_ADMIN]), handler]`: `migration-publications/index.ts:111-112`, `migration-publications-confirm/index.ts:81-82`, `migration-publications-run/[runId]/index.ts:62`, `failures.ts:26`. The E2E check that an internal admin is redirected is at `migration-publications.spec.ts:218-230` (not run).
- [x] **A dry run validates the selected records and reports what would be migrated or would fail, without writing any data.** It maps, checks the manifest, CRC and size, and validates the schema, then stops before upload or DB write (`artefact-processing.ts:54-64,75-84`; `publication-migration.ts:91`). Only run, tally, skip and failure rows are written (`publication-migration.ts:212-215`). Tested at `publication-migration.test.ts:135` and `artefact-processing.test.ts:122`.
- [x] **Migrating all, by date range, by source system, by date range and source system together, and an individual publication all work.** Selection is in `selection.ts:7-19,64-79`, validation in `options-validation.ts:14-46`, and there is one runner (`publication-migration.ts:86-110`). The scopes are tested at `selection.test.ts:39,51,57,88,101`. End-to-end, the date-range path is unit tested only.
- [~] **Database records and blob files, including flat files, are migrated together, and every file is checked against the original.**
  - Done: JSON payloads, flat files, PDF and Excel are verified (size against the manifest, zip CRC-32, MD5 read-back) before a single-transaction DB write. See `artefact-processing.ts:51-117`, `file-verification.ts:12-34`, `blob-copy.ts:25-36`, `zip-file-bundle.ts:63-77`.
  - Missing: the `ADDITIONAL_PDF` (`_cy.pdf`) is skipped, not migrated (`artefact-processing.ts:68`). The check against the original is skipped when the manifest size is null (`file-verification.ts:30`). There's no source hash (H2).
- [x] **Running the same migration again creates no duplicates.** OG `artefactId`s are kept, existing artefacts are skipped unless OG is newer, and the supersede-key skip applies (`artefact-processing.ts:42-49`, `mapping.ts:73,93-95`, upsert at `target-queries.ts:28`). Tested at `publication-migration.test.ts:248,266`. The E2E re-run check is at `spec:163-170`.
- [x] **Run history and failures are shown, and the audit log is updated.**
  - History table with tags: `migration-publications/index.njk:172-214`.
  - Run page with tallies, skip reasons and failures accordion: `migration-publications-run/[runId]/index.njk:47-165`.
  - CSV: `failures.ts:8-24`, `run-report.ts:53-67`.
  - Audit at start: `migration-publications/index.ts:86-93,103-107` and `confirm/index.ts:73-77`.
  - Audit at finish: `run-audit.ts:6` via `publication-migration.ts:226`.
- [~] **The page meets the WCAG 2.2 AA accessibility standard, and validation errors use the GOV.UK error summary.**
  - Done: the GOV.UK error summary with linked `href`s (`migration-publications/index.njk:48-53`; `options-validation.ts:19,24-25,36,42`), GOV.UK macros, fieldsets and legends, and template tests.
  - Missing: axe checks (`migration-publications.spec.ts:306-312`) have never been executed, so WCAG 2.2 AA compliance is unverified (H1).

**Tally: 5 met, 2 partial, 0 not met.**

## Next Steps

- [ ] Run `migration-publications.spec.ts` (and `migration-users.spec.ts` in the new project) on the preview environment, with axe passing, and attach the evidence (H1, AC7)
- [ ] Get the ticket owner or SDS to decide on `ADDITIONAL_PDF`, and handle a null manifest size (H2, AC4)
- [ ] Make the update path safe when it fails part way (H3)
- [ ] Take the OG file totals only from unfiltered all-publications runs, including expired publications (H4)
- [ ] Record the contract-driven reductions with owner sign-off (H5), and sign-off for the Playwright project change (H8)
- [ ] Cache or limit the unpaged metadata fetch in requests, and add download and entry size caps plus a temp storage limit (H6, H7)
- [ ] Confirm the PIP date filter semantics and the `payloadSize` unit with SDS, and add a test at a BST day boundary (H9)
- [ ] Re-run `yarn lint`, `yarn test` and coverage, then request re-review

## Overall Assessment

**NEEDS CHANGES**

The code is high quality and the base-branch constraint holds for application code. It cannot be approved yet:
- two acceptance criteria are only partly met: WCAG not yet verified, and the Welsh additional PDF and the unchecked null-size case for file migration;
- the update path has a data-integrity gap (H3);
- production-scale risks need addressing or measuring before the feature is enabled outside preview: unpaged interactive fetches, uncapped temp disk, and unverified contract semantics.

## Fixes applied

Applied on 2026-12-01. Every change is in #1484 code. The base-branch (#1483) Users code, the shared `libs/migration/src/run/*` files and their tests are unchanged. The clarifications referred to below are new items 15 to 31 in `plan.md` section 7, under "Added after code review".

### HIGH

- **H1 (accessibility and E2E): mitigated.** `migration-users.spec.ts` is tagged `@nightly`, so the publications spec keeps the same tag (spec header comment, lines 20-23). Axe checks stay inline. The spec's skip-reason label was updated to match the new text (`migration-publications.spec.ts:93`). The suite still needs a nightly or preview run, because local SSO fails (clarification 30).
- **H2 (file migration): mitigated, and deferred for the owner.**
  - **Welsh PDF:** not migrated, because storing it would orphan `<id>_cy.pdf` on delete or supersede in publication core. It is now an explicit, labelled file skip: `ADDITIONAL_PDF_NOT_SUPPORTED`, "Welsh PDF (_cy.pdf) not migrated: …", in `locales/publications/en.ts` and `cy.ts`. The confirm page states it too.
  - **Files with no size:** these are copied, flagged as `isSizeChecked: false` (`file-verification.ts:30-35`), counted in `checksumOnlyFiles` (`artefact-processing.ts` `toCopiedOutcome`, `publication-tally.ts`, `run-summary-queries.ts`), and shown on the run page as "Files checked by CRC-32 only, as OG CaTH gave no size for them" (`migration-publications-run/[runId]/index.ts:53`).
  - Clarifications 17 and 18.
- **H3 (update path): fixed.**
  - **New flow:** `artefact-processing.ts:119` `migrateUpdate`. It stages the files under `migration-staging/<runId>/` and verifies them, then snapshots the row and the live files. Next it commits the row with the more restrictive sensitivity and the old `last_received_date`, then replaces the live blobs. Finally it writes the final fields and deletes the staged copies.
  - **On failure:** only the staged copies are deleted. If the payload cannot be replaced, the previous blob and row are restored (`restoreBlob`, `restoreArtefactSnapshot`).
  - **Generated files:** a failed new PDF or Excel file never removes AI CaTH's working copy. Only types OG no longer lists are deleted (`deleteUnlistedGeneratedFiles`, line 194).
  - **New artefacts:** these keep the earlier flow (`migrateNew`, line 80).
  - **Support code:** `target-queries.ts` (held-back fields, `finaliseMigratedArtefact`, `findArtefactSnapshot`, `restoreArtefactSnapshot`) and `blob-copy.ts` (`stagingBlobFor`, `readBackup`, `restoreBlob`).
  - **Tests:** `artefact-processing.test.ts` "an update of an artefact already in AI CaTH" has one test per step: a staged payload or PDF that fails verification, a snapshot or backup that fails to read, a row that has gone, a failed interim write, a failed payload replacement (restore succeeds, and restore fails), a failed PDF replacement, a failed finalise, an unavailable PDF that is kept, a sensitivity that is tightened, loosened or unknown, and a dry run. New query and helper tests are in `target-queries.test.ts` and `blob-copy.test.ts`.
  - Clarification 26.
- **H4 (OG files from a filtered run): fixed.**
  - `findLatestRunSourceSummary(area, { isFullRun: true })` filters on `scope = ALL`, `includeExpired = true` and `sourceSystems = []`, both in the database query and again in code (`run-summary-queries.ts:6,57`). It is used by `summary.ts`.
  - The summary hint now names those filters (`migration-publications/en.ts` `ogAsAt`).
  - Tests: `run-summary-queries.test.ts` (source-system, expired-excluded and date-range runs are rejected) and `summary.test.ts`.
- **H5 (reduced features): mitigated, sign-off needed.** What is and isn't counted is now stated:
  - on the confirm page (`generatedFilesHint`, and a payload-size label that says it is OG's recorded size, plus a "Counted in OG CaTH at" row);
  - in the individual preview (`filesHint`);
  - on the summary (`aiFilesHint`);
  - for Check for new data ("before their files are checked", plus `summary.newDataHint`).

  Template tests cover the new hints. Clarifications 20-24.
- **H6 (unpaged fetch in requests): fixed.**
  - OG is counted once, in the Start migration POST (`migration-publications/index.ts:56`), and the result is stored in `session.migrationPublications.pendingConfirmation` (`session.ts`).
  - The confirm GET only reads the session. It never calls PIP, including on reloads and the Welsh toggle (`migration-publications-confirm/index.ts:25`).
  - The individual not-found error is shown directly on the form, and the `lookupError` round trip has been removed.
  - Timeouts are now told apart from other failures: `PublicationSourceUnavailableError("timeout")` leads to `unavailable.reason = "timeout"`, which shows `sourceTimedOut` "OG CaTH took too long to answer…".
  - Tests in both page `index.test.ts` files check that there is no fetch on GET or reload, and cover the timeout and unreachable messages.
  - Clarification 19.
- **H7 (unbounded downloads): fixed. Helm is documented, not changed.**
  - `download-limits.ts` holds env caps with defaults.
  - **Download:** `data-management.ts` aborts on a `Content-Length` over the cap, or once the streamed bytes pass it (a counting `Transform`, line 209), removes the partial file and returns `too-large`.
  - **Free space:** `http-source.ts:42` `downloadCap` checks free space with `statfs` before each download. Too little space gives `TEMP_STORAGE_LOW`, which is fatal. Over the zip cap gives `FILE_LIMIT_EXCEEDED` for the day.
  - **Zip contents:** `zip-file-bundle.ts:18,69` checks the entry count, the size of each entry and the total uncompressed size before any entry is read.
  - New failure reasons are in en and cy. Tests are in `data-management.test.ts`, `http-source.test.ts`, `zip-file-bundle.test.ts`, `download-limits.test.ts` and `publication-migration.test.ts`.
  - Caps are documented in `apps/web/.env.example`. The `nodejs` 3.2.0 chart cannot render `emptyDir` or ephemeral-storage, so helm is unchanged (clarifications 27 and 28).
- **H8 (Playwright config): fixed.** The `chromium` project is as on base, plus a `testIgnore` for the publications spec (which restates `smoke/**`). There is a new `migration-publications` project with `dependencies: ["chromium"]`, `workers: 1` and `fullyParallel: false` (`e2e-tests/playwright.config.ts:7-8,33-46`). `npx playwright test --list` gives the same 287 tests as the base config, with both Users tests under `[chromium]`. The dependency-skip caveat is clarification 29.
- **H9 (day grouping and units): mitigated.**
  - An artefact that maps but is missing from its UTC day's manifest is retried with one download of `day-1 .. day+1`. If it still isn't found, it fails as "not in the manifest for D-1 to D+1" (`publication-migration.ts:164` `migrateDay`, `:199` `migrateRange`, and `selection.ts:48` `neighbouringDays`). Unmappable artefacts never trigger the wider download.
  - The size unit is one constant, `OG_PAYLOAD_SIZE_UNIT_BYTES`, with `payloadSizeToBytes` (`selection.ts:6,68`), used by the confirm page.
  - Tests cover a 23:30 UTC artefact on a BST evening, an artefact missing from both downloads, a failed wider download, no wider fetch for unmappable artefacts, and one download per day when every artefact is found.
  - Clarifications 15 and 16.

### SUGGESTIONS

- **S1: fixed.** OG data failures (`DATA_FAILURE_REASONS`, `mapping.ts:36`) no longer count towards the threshold. `PublicationResult.thresholdFailures` is used at `publication-migration.ts:236`. Tests cover a threshold stop on systemic failures, and no stop for 500 unmappable artefacts. Clarification 25.
- **S2: fixed.** `mapPublication` fails a non-UUID ID with `INVALID_ARTEFACT_ID` before any lookup (`mapping.ts`). Labelled in en and cy, and tested.
- **S3: fixed.** A chunk tracks the supersede keys it migrates (`publication-migration.ts:273`). Tested.
- **S4: fixed.** A stop request (SIGTERM, or a lost lock) is polled every second and aborts the metadata fetch and any download through an `AbortSignal` (`publication-migration.ts:49,81`, and `data-management.ts:144`). The run ends `INTERRUPTED`. Tested.
- **S5: fixed for publications.** `PIP_DATA_MANAGEMENT_URL` must be HTTPS to `pip-data-management[.<env>].platform.hmcts.net`, with plain HTTP allowed only to loopback (`data-management.ts:20,109`). `isAllowedPipHost` was not used because it rejects the env-less PROD host. #1483's `account-management.ts` has the same gap and is untouched (base constraint).
- **S6: partly fixed.** `errorName` now lives in one place (`publications/error-name.ts`), and the UUID regex is exported once (`UUID_PATTERN` in `options-validation.ts`). `getLocale` is left per page, because each page selects its own `t`.
- **S7: fixed.** There is a `req.user` guard in both POST handlers (tested), and an `isSchemaError` type guard in `file-verification.ts` (tested).
- **S8: fixed.** Non-field errors have no `href`. The publications page `<title>` is prefixed with "Error:" / "Gwall:" when there are errors (`index.njk` `pageTitle` block, tested). The confirm page no longer has an error state.
- **S9: deferred.** Moving the checkboxes into the reveals changes the form structure that the E2E and template tests rely on. The hints already say they are ignored.
- **S10: fixed.** "…before their files are checked" plus the hint (see H5).
- **S11: deferred.** The Welsh placeholders need a translator. New strings use the same placeholder format.
- **S12: deferred.** Noted as clarification 31.
- **S13: deferred.** The date-range migration end to end is still covered by unit tests only.
- **S14: deferred.** This is the same pattern as #1483, and changing it would mean changing `run-queries.ts`.
- **S15: fixed.** Bytes are counted by a `Transform` in the `pipeline` (see H7).
