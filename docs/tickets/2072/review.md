# Code Review: Issue #2072

## Summary

The change covers 25 files: 23 GitHub Actions workflows, `e2e-tests/run-with-credentials.js` and a rationale comment in the `Dockerfile`. No `libs/` or `apps/` workspace changed, and there are no pages, templates, locales, Prisma schema or app runtime code. Accessibility, GOV.UK Design System, Welsh, progressive enhancement and DB-performance criteria are **N/A** for this change.

I checked every changed `run:` block against master. I found no behavioural regressions:

- **Expression scan.** A throwaway YAML-aware scanner (`/tmp/rv2072-scan/scan.cjs`, not in the repo) walks every `run:` string in `.github/workflows/*.yml` and `.github/actions/**`. It counts **127** `${{` occurrences inside `run:` scripts on master and **0** on this branch.
- **actionlint + shellcheck** (`/opt/homebrew/bin/actionlint`, shellcheck installed), compared with master with positions stripped:
  - The branch has 53 findings and master has 54. None of them are new.
  - The 12 "new" SC2086 lines are the existing unquoted `>> $GITHUB_OUTPUT` / `>> $GITHUB_STEP_SUMMARY` redirects, shifted to a new column. Each one pairs with a "removed" entry at the old column.
  - One finding is genuinely gone: claude.yml SC2016, the `"'${{ … }}'"` splice in the GraphQL query.
- Every substituted env var holds the same value as the expression it replaced, and is in scope where it's used. Details per file are below.

The only open acceptance work is outside the code: the FoD Risk Accepted audit and the post-merge re-scan. Under the review rules that makes the verdict NEEDS CHANGES, even though no code change is required.

### Per-file conversion check (verified)

| File | Verified |
|---|---|
| `claude.yml:300-325` | `$repo: String!` declared and bound with `-f repo="$REPO_NAME"`. `$org`/`$repo`/`$number` stay literal inside the single-quoted query, as GraphQL needs. `-F number="$ISSUE_NUMBER"` keeps gh's typed-int handling. The job-level env (`PROJECT_ID`, `STATUS_FIELD_ID`, `REFINED_TICKETS_OPTION_ID`, line 224) doesn't collide. |
| `claude.yml:478-489`, `617-631` | `ISSUE_NUMBER`, `ANALYSIS_OUTCOME` (`steps.claude-analysis`, the same job, line 532) and `RUN_URL` hold the same values. The `printf` args stay quoted. The trigger is `issue_comment`, so `issue.number` is always set. |
| `job.detect-changes.yml:72-116` | Three new step env vars, no collision with `PATTERN`/`CACHE_KEY`/`CACHE_HIT`. All 10 expansion sites were converted, and the branch logic is unchanged. Under `workflow_call` the event is the caller's, so the values are identical. |
| `job.lint.yml`, `job.test.yml` | `$GITHUB_EVENT_NAME`/`$GITHUB_BASE_REF` equal `github.event_name`/`github.base_ref`. `GITHUB_BASE_REF` is set only on `pull_request*`, which is the only branch that uses it. |
| `job.build-and-publish-images.yml` | `$GITHUB_SHA` equals `github.sha` (on PRs both are the merge SHA). `$CHANGE_ID`/`$REGISTRY_NAME` are workflow-level env (lines 30-32). `generate-build-metadata.sh` reads only positional args, so step `APP` can't shadow anything. `SHORT_SHA` equals `steps.metadata.outputs.short-sha`. |
| `job.helm-deploy.yml` | The `INPUT_*` names avoid collision with `TIMESTAMP`/`SHORT_SHA`/`ENVIRONMENT`, which the step itself writes to `$GITHUB_ENV`. The old `'…'` single-quoted args are now `"${…}"`: still one argument each, and with no re-expansion. `set-image-variables.sh` reads only positional args, and its lowercase `local image_tag` doesn't clash with step `IMAGE_TAG`. `TEAM_NAME`/`RELEASE_NAME` come from `$GITHUB_ENV` set by earlier steps. `-n "${TEAM_NAME}"` is now quoted, which is harmless because it's a single token. The Go template `'{{.Manifest.Digest}}'` (line 252) isn't an Actions expression and is correctly left alone. |
| `job.promote-images.yml`, `job.helm-publish.yml`, `job.helm-cleanup.yml`, `job.resolve-promoted-images.yml` | Inputs, matrix and step outputs moved to step env. `REGISTRY` is workflow-level. No collisions. |
| `job.smoke-test.yml`, `job.e2e-test.yml` | The single-quoted `'${{ steps.urls.outputs.urls }}'` became `"${DEPLOYMENT_URLS_JSON}"`. That's the same string, and a JSON value containing `'` no longer breaks it. `run-publication-smoke` is boolean, so it renders `"true"`/`"false"` in env as before. |
| `job.save-successful-sha.yml`, `stage.promote-images.yml`, `watchdog.yml` | Built-in `GITHUB_SHA`/`GITHUB_RUN_ID`/`GITHUB_SERVER_URL` replace the identical context values. |
| `one-shot.*.yml` (9 files) | `printf '%s' "$AZURE_CREDENTIALS"` is equivalent to the old `echo '…'`: it only drops the trailing newline, which `json.load` ignores. It's also safer, because a `'` in the JSON can no longer end the quoted string. The secret is scoped to the login step only, and the old pattern echoed it as well (masked in both). |

## 🚨 CRITICAL Issues

1. **AC "Next Fortify scan shows these findings as Fixed or audited" is not met yet (post-merge action).**
   - **Where:** FoD release 208563. There's no file reference, because the evidence can only exist after merge.
   - **Problem:** The 10 fixed findings (46920754, 46920859 and the 8 Privacy Violation IDs) can't show as Fixed until the nightly FoD scan (#2068) runs on master after merge.
   - **Impact:** The issue can't be closed against its AC until then. This isn't a defect in the implementation.
   - **Fix:** After merge, check the next nightly scan. Confirm the 10 IDs show Fixed/Removed and the 4 Dockerfile IDs show Risk Accepted. Audit any new `envVarName` finding at `e2e-tests/run-with-credentials.js:66`/`:78` as "Not an Issue" (they're identifiers, not values). Comment the scan ID on #2072 (tasks.md, scenario 8).

## ⚠️ HIGH PRIORITY Issues

1. **AC "Dockerfile pinned, or findings marked Risk Accepted in FoD with justification" is only partly met.**
   - **Done:** Option A rationale comment at `Dockerfile:9-11`. It's accurate: it matches the Renovate regex manager at `.github/renovate.json:24-28`, and the `(?:\s|$)` anchor on line 12 still matches, so Renovate tracking is unaffected.
   - **Missing:** The FoD audit itself. 46920786, 46920748, 46920785 and 46920749 are not yet marked Risk Accepted.
   - **Impact:** The 4 High findings stay open in FoD.
   - **Fix:** Someone with FoD audit rights sets Risk Accepted with the justification text in plan.md section 4.
   - **Note:** The comment moved the flagged lines down by 3 (`FROM` 13→16, 26→29; `apk add` 21→24, 138→141). FoD normally matches issues by instance ID rather than line number. Still, confirm in the re-scan that the audit carried over and that no "new" duplicates appeared.

No implementation-level HIGH issues found.

## 💡 SUGGESTIONS

1. **Derive the loaded count from the mapping, not the secret-bearing object.** At `e2e-tests/run-with-credentials.js:82`, `Object.keys(credentials).length` reads from the object that holds secret values. A taint-tracking SAST like Fortify can follow that flow into `console.log` and re-raise a Privacy Violation on the very next scan.
   - The value is guaranteed identical to `Object.keys(SECRET_MAPPINGS).length`, because the `missingCreds` check on lines 72-80 throws unless every mapping loaded.
   - **Fix:** `console.log(\`✅ Loaded ${Object.keys(SECRET_MAPPINGS).length} credentials from Key Vault\`);`
2. **Local auth failures now carry less detail.** At `e2e-tests/run-with-credentials.js:66` and `:127`, `error.code ?? error.name` reduces a `DefaultAzureCredential` failure to `CredentialUnavailableError`/`AggregateAuthenticationError`. The SDK message used to say which credential sources were tried.
   - The troubleshooting hints (lines 90-99) cover the common case, so this is acceptable.
   - If developers miss the detail, add `error.statusCode` (for example 403 vs 404) rather than restoring `error.message`. The message can contain the vault URL and secret name.
3. **The Biome task tick is inaccurate.** tasks.md says "Run Biome on the file (`yarn lint:fix`)". But `biome.json:12` excludes `**/*.js`, and `npx biome check e2e-tests/run-with-credentials.js` reports "These paths were provided but ignored". The file isn't linted.
   - `node --check` passes, so nothing is broken.
   - **Fix:** Correct the task note so nobody relies on Biome having checked this file.
4. **Optional regression guard.** Nothing in CI stops a new `${{ }}` landing in a `run:` block; only the nightly Fortify scan would catch it. If the team wants it enforced, add a lint step to `job.lint.yml`, for example zizmor's `template-injection` audit. If that's more than the team wants, skip it (YAGNI).

Pre-existing and out of scope: the one-shot login steps pass `clientSecret` to `az login` on the command line (for example `one-shot.break-state-locks.yml:19-23`). That's unchanged by this PR and not part of this ticket.

## ✅ Positive Feedback

- The GraphQL query now uses a declared `$repo: String!` variable instead of splicing text into it (`claude.yml:306-325`). That fixes the shell-injection pattern and the query-building pattern together.
- Values that were embedded in single quotes (`'${{ inputs.affected-apps }}'`, `'${{ steps.urls.outputs.urls }}'`, `echo '${{ secrets.* }}'`) would have broken on a literal `'`. They're now robust.
- Env var naming is careful. `INPUT_TIMESTAMP`/`INPUT_SHORT_SHA`/`INPUT_ENVIRONMENT` deliberately avoid shadowing `TIMESTAMP`/`SHORT_SHA`/`ENVIRONMENT`, which the same steps write to `$GITHUB_ENV`.
- Built-in runner variables are used where they're exactly equivalent, which keeps the `env:` blocks small.
- The credential helper keeps the diagnostics people need:
  - the vault name
  - env var names on failure, which map one-to-one to the secret through `SECRET_MAPPINGS`
  - the missing-credential list, now also printed before the throw (line 78), so it still reaches the console after the outer handler stopped printing `error.message`
  - the troubleshooting hints
- The helper's behaviour is unchanged: exit code 1 on load failure (line 128), the Playwright spawn and exit-code passthrough (lines 136-149), and the env-present skip path that CI takes (lines 115-117).
- Scope matches plan.md section 6 exactly (all workflows, Option A for the Dockerfile), with no unrelated edits.

## Test Coverage Assessment

| Workspace | Unit | E2E | Accessibility | Statement coverage |
|---|---|---|---|---|
| `e2e-tests` (`run-with-credentials.js`) | None. It's a top-level script with no exports, and exporting functions only to test them would break CLAUDE.md pitfall 13. | N/A | N/A | N/A |
| `.github/workflows` | N/A. Verified statically with actionlint and the expression scan. | Exercised by PR CI and the post-merge pipeline | N/A | N/A |
| `Dockerfile` | N/A (comment only) | N/A | N/A | N/A |

No `libs/` or `apps/` workspace changed (`git diff --name-only`), so `yarn test:coverage` was skipped: coverage is N/A.

The tasks that need live infrastructure are pending verification, not implementation gaps:
- the Key Vault local runs (scenarios 1-2)
- PR CI and the preview deploy (4a, 5)
- `@ready`/`@analyse` (6)
- the CI E2E env-present path (3)
- the FoD audit and re-scan (8)

Scenarios 4a/5 matter most for the deploy-path files (`job.helm-deploy.yml`, `job.build-and-publish-images.yml`, `job.promote-images.yml`, `job.helm-publish.yml`). The promote-images and helm-cleanup paths only run after merge.

## Acceptance Criteria Verification

- [x] No test-account emails logged by `run-with-credentials.js`. The email/account block is gone, replaced by a count line at `e2e-tests/run-with-credentials.js:82`. The per-secret log is removed and the failure log shows the env var name and error code only (`:61-69`). The outer handler no longer prints `error.message` (`:127`). No `console.*` call references an `*_EMAIL`/`*_ACCOUNT` value or a secret name.
- [x] Workflow expressions moved to `env:` in both workflows, and in all workflows per plan section 6:
  - `.github/workflows/claude.yml:300-325`, `:478-489`, `:617-631`
  - `.github/workflows/job.detect-changes.yml:72-74`, `:88-116`
  - The repo-wide scan finds 0 `${{` in `run:` blocks (127 on master). actionlint reports no new findings.
- [~] Dockerfile pinned, or findings marked Risk Accepted in FoD with justification.
  - **Done:** Option A rationale comment at `Dockerfile:9-11`.
  - **Missing:** The Risk Accepted audit on FoD IDs 46920786, 46920748, 46920785 and 46920749.
- [ ] Next Fortify scan shows these findings as Fixed or audited. There's no evidence yet: this can only be met after merge, when the nightly FoD scan runs.

## Next Steps

- [ ] (Optional, recommended) Apply suggestion 1 (`run-with-credentials.js:82`) before merge to lower the chance of a repeat Privacy Violation finding
- [ ] Correct the Biome task note in tasks.md (suggestion 3)
- [ ] Open the PR. Confirm CI is green, including the preview helm-deploy: release name `cath-service-pr-<n>`, namespace, image tags. Confirm "Check for changes" logs `origin/master` (scenarios 4a, 5)
- [ ] Run scenarios 1-2 locally with `az login` and check the log has no emails or secret names
- [ ] Trigger `@ready` and `@analyse` on a throwaway issue (scenario 6)
- [ ] FoD: mark the 4 Dockerfile findings Risk Accepted with the plan section 4 justification
- [ ] After merge: check promote-images/helm-cleanup on master. Check the next nightly FoD scan, audit any `envVarName` finding as "Not an Issue", and comment the scan ID on #2072

## Overall Assessment

**NEEDS CHANGES**

This verdict comes procedurally from the two AC items that depend on Fortify (the FoD audit and the post-merge re-scan). The implementation itself is correct: I found no behavioural, quoting, scoping or secret-exposure defects in any of the 23 workflow conversions, the credential helper or the Dockerfile comment. No code change is required before raising the PR. Suggestion 1 is a cheap way to reduce re-scan noise.
