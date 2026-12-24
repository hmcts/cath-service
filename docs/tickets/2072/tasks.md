# Tasks: #2072 Fortify SAST low-risk hardening

## Implementation Tasks

### Pre-work
- [x] Get answers to the plan's clarifications: Dockerfile Option A (Risk Accepted) vs Option B (digest pin), who holds FoD audit rights, and whether to add the Dockerfile comment (other-workflow scope is resolved: in scope)

### E2E credential helper (`e2e-tests/run-with-credentials.js`)
- [x] Remove the per-secret `✓ Loaded secret: ${secretName} → ${envVarName}` line (FoD line 65)
- [x] Change the fetch-failure log to `Failed to load ${envVarName} (${error.code ?? error.name})`, so it shows no secret name and no `error.message` (FoD line 67)
- [x] Apply the same `error.code ?? error.name` form to the outer `Failed to load credentials from Key Vault` line
- [x] Replace the SSO/CFT email block (FoD lines 83-92) with a single `Loaded N credentials from Key Vault` line
- [x] Keep the vault-name line, the `Missing credentials` (env var names) line and the troubleshooting hints
- [x] Syntax-check the file with `node --check` (Biome excludes `**/*.js`, so `yarn lint:fix` does not cover it)
- [ ] Test scenario 1: run locally with a mapped env var unset after `az login`. You should see the count line, Playwright should start, and no emails or secret names should appear
- [ ] Test scenario 2: run locally without Azure auth. You should see the env var name and error code, exit code 1, and no values, secret names or emails

### `.github/workflows/claude.yml`
- [x] "Update GitHub Project Status":
  - Add `REPO_OWNER`, `REPO_NAME` and `ISSUE_NUMBER` to `env:`
  - Declare `$repo: String!` in the query and use `repository(name: $repo)`
  - Pass `-f org="$REPO_OWNER" -f repo="$REPO_NAME" -F number="$ISSUE_NUMBER"`
- [x] "Process Welsh translations and post spec": add `ISSUE_NUMBER` to `env:` and use `gh issue comment "$ISSUE_NUMBER"`
- [x] "Post analysis to issue":
  - Add `ISSUE_NUMBER`, `ANALYSIS_OUTCOME` and `RUN_URL` to `env:`
  - Replace every `${{ }}` in the script with quoted `"$VAR"`

### `.github/workflows/job.detect-changes.yml`
- [x] "Check for changes": add `PR_BASE_REF`, `BASE_REF` and `EVENT_BEFORE` to the existing `env:` block
- [x] Replace every `${{ github.event.pull_request.base.ref }}`, `${{ github.base_ref }}` and `${{ github.event.before }}` in the script with the quoted env vars, keeping the branch logic unchanged

### Remaining workflows (plan section 6)
- [x] `job.helm-deploy.yml`: move inputs to step `env:`, replace `${{ env.* }}` with `$VAR`, keep deliberate word-splitting with a shellcheck disable comment
- [x] `job.build-and-publish-images.yml`: `github.sha` → `$GITHUB_SHA`; needs/matrix/steps outputs → `env:`; `${{ env.* }}` → `$VAR`
- [x] `job.promote-images.yml`: inputs, matrix, steps outputs → `env:`; `${{ env.REGISTRY }}` → `$REGISTRY`
- [x] `job.helm-publish.yml`: `inputs.short-sha` → `env:`; `${{ env.REGISTRY }}` → `$REGISTRY`
- [x] `job.helm-cleanup.yml`: `release-name`, `namespace` → `env:`
- [x] `job.smoke-test.yml`, `job.e2e-test.yml`: `urls`, `run-publication-smoke`, `steps.urls.outputs.urls` → `env:`
- [x] `job.lint.yml`, `job.test.yml`: use `$GITHUB_EVENT_NAME` / `$GITHUB_BASE_REF`
- [x] `job.resolve-promoted-images.yml`: `inputs.sha` → `env:`
- [x] `job.save-successful-sha.yml`, `stage.promote-images.yml`: `$GITHUB_SHA`
- [x] `watchdog.yml`: `$GITHUB_RUN_ID`, `$GITHUB_SERVER_URL`
- [x] `one-shot.*.yml` (9 files): `AZURE_CREDENTIALS` via `env:` and `printf '%s' "$AZURE_CREDENTIALS"`

### Workflow verification
- [x] Test scenario 4: `actionlint .github/workflows/*.yml` reports no new errors
- [x] Test scenario 4: the run-script scan reports 0 `${{` inside any `run:` block across all workflows
- [ ] Test scenario 4a: PR CI is green end to end, including the preview helm-deploy (check release name, namespace, image tag); after merge, check promote-images and helm-cleanup on master
- [ ] Test scenario 5: in the PR run log, "Check for changes" compares against `origin/master`. After merge, check that the master push run takes the cached-SHA or `event.before` path and that `has-changes` is correct
- [ ] Test scenario 6: on a throwaway issue, `@ready` updates the project status and `@analyse` posts its comment with the right issue number

### Dockerfile
- [x] Option A (recommended): optionally add the rationale comment above `ARG NODE_IMAGE`
- [ ] Option B (only if agreed): not applicable, Option A chosen
  - Pin `NODE_IMAGE` to the multi-arch index digest
  - Extend the `.github/renovate.json` regex with `currentDigest`, point `packageNameTemplate` at the mirror and add ACR `hostRules`
  - Run `scripts/verify-renovate-automerge.mjs`
  - Leave `apk` unpinned
- [ ] Test scenario 3: the CI E2E job (`job.e2e-test.yml`) passes and logs "already present in environment"
- [ ] Test scenario 7 (if the Dockerfile changed): `docker build --target web .` and `docker build --target ui-baseline .` succeed, and CI `job.build-and-publish-images.yml` is green

### Fortify audit (outside the code)
- [ ] In FoD release 208563, mark 46920786, 46920748, 46920785 and 46920749 as Risk Accepted with the justification in plan section 4. Under Option B, only 46920748 and 46920749 (apk)
- [ ] Test scenario 8: after merge, check the next nightly FoD scan. The 10 fixed findings should show as Fixed/Removed. Audit any new `envVarName` finding as "Not an Issue". Comment the scan ID on #2072
