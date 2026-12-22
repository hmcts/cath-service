# Technical Plan: #2072 Fortify SAST: low-risk hardening (E2E logging, Dockerfile pinning, workflow expressions)

TEMPLATE SOURCE: n/a

## 1. Technical Approach

There are three separate changes, all small, and none of them changes runtime behaviour.

| Area | FoD IDs | Decision |
|---|---|---|
| E2E credential helper (8 x Critical, Privacy Violation) | 46920761, 46920732, 46920829, 46920728, 46920684, 46920765, 46920716, 46920781 | **Fix.** Remove the email lines and the per-secret lines. Log one count line. On failure, log the env var name. |
| GitHub Actions expressions (2 x Critical, Command Injection) | 46920754, 46920859 | **Fix.** Move every `${{ github.event.* }}` / `${{ github.base_ref }}` expansion in a `run:` block of the two flagged files into step `env:`, and reference it as `"$VAR"`. |
| Dockerfile (4 x High, Dependency Confusion) | 46920786, 46920748, 46920785, 46920749 | **Recommend Risk Accepted** in FoD with the justification below. Pinning stays available as an option, pending the clarification. |

### Key considerations

**Credential helper**
- CLAUDE.md says "No sensitive data in logs", and that applies here. Test-account emails are half of a credential pair, and they end up in terminal scrollback and in shared screenshots or recordings.
- In CI the risk is already reduced. `job.e2e-test.yml` and `nightly.yml` export every secret through `export_secret`, which calls `::add-mask::` first. `credentialsAlreadyInEnvironment()` is then true, so the Key Vault branch (lines 51-112) never runs. The flagged lines run only on developer machines, which is why the fix needs no CI change.
- Useful diagnostics stay: the vault name, a loaded-count line, the env var name of a secret that failed or is missing, and the existing auth troubleshooting hints.
- `run-with-credentials.js` has **no unit test**, and none of `e2e-tests/` is unit-tested. Every statement runs at import time: it calls `runPlaywright()` and `process.exit`. Testing it would mean exporting functions purely to test them, which CLAUDE.md pitfall 13 forbids. Verification is a manual local run (see section 5).

**Workflow expressions**
- None of the flagged values can be controlled by an attacker from a fork. `repository.name` and `issue.number` are fixed by GitHub, and `base.ref` must be an existing branch in this repo. Git ref names *can* contain `$`, `(`, `)` and `;`, so expanding them straight into shell is still the pattern GitHub warns against. Moving them to `env:` costs nothing.
- **Scope: fix every occurrence in the two flagged files, not only the two flagged lines.** The AC says "Workflow expressions moved to `env:` in both workflows". A half-converted step, or a sibling step in the same file, would be inconsistent and would probably be flagged in the next scan. In detail:
  - `claude.yml`:
    - "Update GitHub Project Status" (`repository.name` and `issue.number`; FoD flagged this one).
    - "Process Welsh translations and post spec" (`issue.number`).
    - "Post analysis to issue" (`issue.number`).
  - `job.detect-changes.yml`: the "Check for changes" step (`github.event.pull_request.base.ref`, `github.base_ref`, `github.event.before`). This is all one script, so convert it all at once.
- In "Update GitHub Project Status", the repository name is currently spliced into the GraphQL query text (`repository(name: "'${{ ... }}'")`). That is GraphQL string building as well as shell expansion. Replace it with a proper GraphQL variable `$repo: String!` passed via `-f repo="$REPO_NAME"`.
- **All other workflows are also in scope** (section 6), at the ticket owner's request.
- Expressions in `prompt:` / `with:` inputs of `anthropics/claude-code-action` are not shell, so they are out of scope.

**Dockerfile: why Risk Accepted rather than pinning**
- `NODE_IMAGE` is set **only** by the `ARG` default on line 9 (`hmctspublic.azurecr.io/base/node:24-alpine`). `job.build-and-publish-images.yml` passes only `GIT_COMMIT` as a build-arg, and there is no Jenkinsfile. Lines 13 and 26 therefore always resolve to a fully qualified HMCTS-owned ACR reference. "Dependency confusion" means being tricked into pulling a public look-alike, and that cannot happen with a fully qualified private-registry name.
- Renovate **does** manage this image, but only the tag. The regex manager in `.github/renovate.json` matches `ARG NODE_IMAGE=...node:<ver>-alpine`. It resolves against **Docker Hub `node`** (`packageNameTemplate: "node"`), because the mirror needs auth to list tags (this is documented in the config). Consequences:
  - A digest pin would be the HMCTS mirror's digest (today `sha256:df57c397...`). Renovate can't refresh it: it would look up Docker Hub's `node:24-alpine` digest, which is a different image. Making Renovate track the mirror means `hostRules` with ACR credentials, plus a different `packageNameTemplate`.
  - The current regex requires whitespace or end of line after `-alpine`. Adding `@sha256:...` would make the manager **silently stop matching**, so Node version bumps for the Dockerfile would stop as well.
  - Without automated refresh, the pin goes stale and the images stop picking up the base-image CVE rebuilds HMCTS publishes under `24-alpine`. That trades a theoretical finding for a real patching gap.
- `apk` version pins (`chromium=<ver>-r<n>`, `tar=`, `zip=`) are fragile on Alpine. Each Alpine branch repo keeps only the current version of a package, so a pinned version disappears when it's updated and `apk add` fails. Chromium gets security releases every few weeks, so this would break `web`, `api` and `ui-baseline` builds regularly. Renovate has no native `apk` manager, so pins would need a custom regex manager plus a Repology datasource, and that setup is itself flaky. We want Chromium security fixes as soon as they're released, because it renders PDFs.
- Recommendation: mark all 4 as **Risk Accepted** in FoD using the justification text in section 4. Optionally add a one-line `why` comment above `ARG NODE_IMAGE` so the decision isn't re-raised. If the team chooses to pin instead, see option B in section 2.3 and the clarifications.

**No API, database, Prisma schema, page, template or locale changes are expected.**

## 2. Implementation Details

### 2.1 `e2e-tests/run-with-credentials.js`

Lines 61-70 (FoD lines 65 and 67):

```js
// Before
for (const [secretName, envVarName] of Object.entries(SECRET_MAPPINGS)) {
  try {
    const secret = await client.getSecret(secretName);
    credentials[envVarName] = secret.value;
    console.log(`  ✓ Loaded secret: ${secretName} → ${envVarName}`);
  } catch (error) {
    console.error(`  ❌ Failed to fetch secret: ${secretName} (${error.message})`);
    throw error;
  }
}
```

```js
// After
for (const [secretName, envVarName] of Object.entries(SECRET_MAPPINGS)) {
  try {
    const secret = await client.getSecret(secretName);
    credentials[envVarName] = secret.value;
  } catch (error) {
    console.error(`  ❌ Failed to load ${envVarName} (${error.code ?? error.name})`);
    throw error;
  }
}
```

Use `error.code` or `error.name` (for example `SecretNotFound`, `Forbidden`, `CredentialUnavailableError`) rather than `error.message`. Azure SDK messages can include the vault URL and the secret name. The error is rethrown, and the outer handler prints `error.message` on line 136. Change that line to the same `error.code ?? error.name` form, so the Key Vault secret name doesn't leak there either.

Lines 81-92 (FoD lines 84-87 and 90-91):

```js
// Before
console.log('✅ Test credentials loaded successfully from Key Vault');
console.log('');
console.log('SSO Credentials:');
console.log(`  - System Admin: ${credentials.SSO_TEST_SYSTEM_ADMIN_EMAIL}`);
// ... Local Admin, CTSC Admin, No Roles User, CFT Valid, CFT Invalid
console.log('');
```

```js
// After
console.log(`✅ Loaded ${Object.keys(credentials).length} credentials from Key Vault`);
console.log('');
```

The `Missing credentials: ${missingCreds.join(', ')}` line (line 78) lists env var names only, so it stays.

### 2.2 `.github/workflows/claude.yml`

"Update GitHub Project Status" (around line 300):

```yaml
# Before
- name: Update GitHub Project Status
  env:
    GH_TOKEN: ${{ steps.app-token.outputs.token }}
  run: |
    ITEM_ID=$(gh api graphql -f query='
      query($org: String!, $number: Int!, $projectNumber: Int!) {
        organization(login: $org) {
          repository(name: "'${{ github.event.repository.name }}'") {
    ...
    ' -f org="${{ github.repository_owner }}" -F number=${{ github.event.issue.number }} -F projectNumber=43 --jq '...')
```

```yaml
# After
- name: Update GitHub Project Status
  env:
    GH_TOKEN: ${{ steps.app-token.outputs.token }}
    REPO_OWNER: ${{ github.repository_owner }}
    REPO_NAME: ${{ github.event.repository.name }}
    ISSUE_NUMBER: ${{ github.event.issue.number }}
  run: |
    ITEM_ID=$(gh api graphql -f query='
      query($org: String!, $repo: String!, $number: Int!, $projectNumber: Int!) {
        organization(login: $org) {
          repository(name: $repo) {
    ...
    ' -f org="$REPO_OWNER" -f repo="$REPO_NAME" -F number="$ISSUE_NUMBER" -F projectNumber=43 --jq '...')
```

`github.repository_owner` isn't in the FoD list. It moves as well because it's on the same command line and keeps the step consistent.

"Process Welsh translations and post spec":

```yaml
env:
  GH_TOKEN: ${{ steps.app-token.outputs.token }}
  ISSUE_NUMBER: ${{ github.event.issue.number }}
run: |
  ...
  gh issue comment "$ISSUE_NUMBER" --body-file /tmp/spec-translated.md
```

"Post analysis to issue": add `ISSUE_NUMBER`, `ANALYSIS_OUTCOME: ${{ steps.claude-analysis.outcome }}` and `RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}` to `env:`. Then:

```bash
if [ "$ANALYSIS_OUTCOME" != "success" ] || [ ! -s /tmp/analysis-output.md ]; then
  printf '...Issue #%s...[workflow run](%s)...' "$ISSUE_NUMBER" "$RUN_URL" > /tmp/analysis-output.md
fi
gh issue comment "$ISSUE_NUMBER" --body-file /tmp/analysis-output.md
echo "✅ Analysis posted to issue #$ISSUE_NUMBER"
```

The step outcome and run URL aren't in scope for the finding. They move only so the script is completely free of `${{ }}`, which is cheap to do. The existing `[ ! -f ... ] || [ ! -s ... ]` check can collapse to `[ ! -s ... ]`, because `-s` is false for a missing file. That cleanup is optional; leave the check as it is if you'd rather keep the diff minimal.

### 2.3 `.github/workflows/job.detect-changes.yml`, step "Check for changes" (around line 66)

```yaml
# After: add to the existing env block
env:
  PATTERN: ${{ inputs.paths }}
  CACHE_KEY: ${{ inputs.cache-key }}
  CACHE_HIT: ${{ steps.last-success.outputs.cache-hit }}
  PR_BASE_REF: ${{ github.event.pull_request.base.ref }}
  BASE_REF: ${{ github.base_ref }}
  EVENT_BEFORE: ${{ github.event.before }}
run: |
  ...
  if [ -n "$PR_BASE_REF" ]; then
    BASE_SHA="origin/$PR_BASE_REF"
  ...
  elif [ -n "$BASE_REF" ]; then
    BASE_SHA="origin/$BASE_REF"
  elif [ -n "$EVENT_BEFORE" ] && [ "$EVENT_BEFORE" != "0000000000000000000000000000000000000000" ]; then
    BASE_SHA="$EVENT_BEFORE"
  ...
```

Make the same substitution at every expansion site (lines 85, 86, 96, 97, 105, 106, 108, 109, 112 and 113). Branch logic doesn't change. This is a reusable workflow, so `github.event` is still the caller's event and the values are unchanged.

### 2.4 Dockerfile

**Option A (recommended): Risk Accepted.** The only code change is an optional comment above line 9:

```dockerfile
# Tag, not digest: HMCTS rebuilds this tag with base-image patches, and Renovate can only
# track the tag (the mirror needs auth to read). Alpine keeps one version per package, so
# apk packages are deliberately unpinned. See #2072.
ARG NODE_IMAGE=hmctspublic.azurecr.io/base/node:24-alpine
```

**Option B (only if the clarification goes this way): digest pin for the base image.** This covers lines 13 and 26 only. Leave `apk` unpinned and mark lines 21 and 138 Risk Accepted regardless.

```dockerfile
ARG NODE_IMAGE=hmctspublic.azurecr.io/base/node:24-alpine@sha256:<index digest>
```

It also needs a `.github/renovate.json` change:
- Extend the regex with `(?:@(?<currentDigest>sha256:[a-f0-9]{64}))?`.
- Point `packageNameTemplate` at `hmctspublic.azurecr.io/base/node`.
- Add a `hostRules` entry with ACR pull credentials as a Renovate secret.

Then run `scripts/verify-renovate-automerge.mjs` / the `renovate-config.yml` workflow. Without the `hostRules` change, Option B leaves a pin that nobody maintains, and it shouldn't be done.

## 3. Error Handling & Edge Cases

- **Diagnostics still useful**:
  - A failed fetch still names the env var (`SSO_TEST_CTSC_ADMIN_PASSWORD`). That maps one-to-one to the Key Vault secret through `SECRET_MAPPINGS`, so you can still debug.
  - The error code still shows whether it's auth (`CredentialUnavailableError`) or a missing secret (`SecretNotFound`).
  - The troubleshooting hints in the catch block don't change.
- **Fortify may still flag `envVarName`**, because the names contain `PASSWORD`/`SECRET`. If the re-scan flags it, audit it as "Not an Issue": it's an identifier, not a value.
- **`error.code` undefined**: `?? error.name` always yields a string for `Error` subclasses.
- **Shell quoting**: always use `"$VAR"` in double quotes. `-F number="$ISSUE_NUMBER"` keeps `gh`'s typed-integer handling. An empty `ISSUE_NUMBER` can't happen in this job, because it's gated on `issue_comment`.
- **Empty base ref**:
  - On `push` and `schedule` events, `PR_BASE_REF` and `BASE_REF` are empty strings in `env:`, the same as the current expression output. The `[ -n ... ]` fallbacks behave exactly as before.
  - On a new-branch push, `github.event.before` is all zeros, and that comparison stays.
- **GraphQL variable**: `repository(name: $repo)` needs `$repo: String!` declared in the query signature. If you forget it, `gh` returns a GraphQL error and `ITEM_ID` is empty. The step then logs "Issue not found in project 43" instead of failing loudly, so check this on a real `@ready` run.
- **Digest drift (Option B)**:
  - A digest pin overrides the tag, so the tag on its own no longer means anything.
  - When Renovate bumps the Node version, it must also update the digest. Otherwise the line has a new tag and an old digest, and Docker silently uses the digest.
  - A multi-arch index digest must be used, not a per-platform manifest digest.
- **apk version removal**: this is the reason pins aren't recommended. A pinned `chromium=x-rN` fails with `unable to select packages` as soon as Alpine publishes a fix. That would break every image that uses `toolchain-chromium`.

## 4. Acceptance Criteria Mapping

| AC | How it's met | Verification |
|---|---|---|
| No test-account emails logged by `run-with-credentials.js` | Section 2.1 | Run locally with the SSO/CFT env vars unset (forces the Key Vault path). The output shows the count line and no `@` addresses. Also `grep -n "EMAIL\|_ACCOUNT}" e2e-tests/run-with-credentials.js` returns only `SECRET_MAPPINGS` entries. |
| Workflow expressions moved to `env:` in both workflows (extended to all workflows) | Sections 2.2, 2.3 and 6 | `actionlint .github/workflows/*.yml` with no new errors. The run-script scan in scenario 4 reports zero `${{ }}` inside any `run:` block. CI runs on the PR exercise `job.detect-changes.yml` on both a `pull_request` and a `push` (master merge). Run `claude.yml` with an `@ready` / `@analyse` comment on a test issue. |
| Dockerfile pinned, or findings marked Risk Accepted with justification | Section 2.4, Option A | In FoD release 208563, mark 46920786, 46920748, 46920785 and 46920749 as **Risk Accepted**. Suggested justification: "Base image is a fully qualified reference to the HMCTS-owned registry hmctspublic.azurecr.io (no public look-alike can be resolved). The tag is rebuilt by HMCTS with security patches and tracked by Renovate. A digest pin cannot be refreshed by Renovate (mirror requires auth) and would block patches. Alpine repositories retain only the current package version, so apk version pins break builds on every security update. See issue #2072." |
| Next Fortify scan shows these findings as Fixed or audited | Manual, outside the code | After merge, the nightly workflow runs the FoD scan (#2068). Check release 208563: the 10 fixed findings show as Fixed/Removed, and the 4 Dockerfile findings show the Risk Accepted audit. Audit any new `envVarName` finding as "Not an Issue" (section 3). Record the scan ID in a comment on the issue before closing it. |

## 5. Test Scenarios

There are no unit or E2E test changes. The helper is an untested top-level script (see section 1), and no page behaviour changes.

1. **Credential helper, Key Vault path**:
   - Run `az login`.
   - Unset at least one mapped env var.
   - Run `yarn workspace e2e-tests run test:e2e -- --list`.
   - Expect the vault line, one `Loaded 27 credentials` line, no email addresses, and no secret names. Playwright still starts.
2. **Credential helper, failure path**:
   - Run with no Azure login (or `AZURE_CONFIG_DIR` pointed at an empty dir).
   - Expect an env var name plus an error code, and no secret value, secret name or email. The exit code is 1.
3. **Credential helper, env-present path**: CI E2E (`job.e2e-test.yml`) passes, and its log shows "already present in environment".
4. **Workflow lint and scan**: run `actionlint .github/workflows/*.yml` locally (installed at `/opt/homebrew/bin/actionlint`; it runs shellcheck on `run:` scripts when shellcheck is installed). Then run a small Python one-off that walks every `run:` block in `.github/workflows/*.yml` and counts `${{` occurrences; it must report 0. Don't commit the script.
4a. **Pipeline behaviour**: the PR's own CI exercises lint, test, detect-changes, build-and-publish-images, helm-publish, helm-deploy (preview), e2e and smoke. All must stay green, and the preview deploy must use the right release name, namespace and image tag. After merge, check the master run's promote-images and helm-cleanup jobs.
5. **detect-changes behaviour**:
   - The PR run's "Check for changes" log shows `comparing against base branch: origin/master`.
   - After merge, the master push run shows the cached-SHA or `event.before` path.
   - `has-changes` outputs match what you'd expect.
6. **claude.yml behaviour**: on a throwaway issue, trigger `@ready` and check that the project status update logs "Updated issue status". Trigger `@analyse` and check that the comment posts with the right issue number.
7. **Docker build** (only if Option B or the Dockerfile comment is applied): `docker build --target ui-baseline .` and `docker build --target web .` succeed. CI `job.build-and-publish-images.yml` is green.
8. **FoD re-scan audit**: check the next nightly scan as in section 4.

## 6. Remaining workflows (in scope)

Agreed with the ticket owner (22 Dec 2026): convert every `${{ }}` inside a `run:` script in **all** workflows as part of this ticket, not only the two FoD flagged. No follow-up ticket. Counted on master: about 105 expressions in 21 files besides `claude.yml` and `job.detect-changes.yml`.

Three kinds of conversion, applied per step:

1. **`${{ env.X }}`**: `X` is already an environment variable, so replace it with `"$X"` (or `${X}` inside a longer string). No `env:` change needed.
2. **`${{ inputs.* }}`, `${{ github.* }}`, `${{ matrix.* }}`, `${{ steps.*.outputs.* }}`, `${{ needs.*.outputs.* }}`**: add an UPPER_SNAKE entry to the step's `env:` block and reference it quoted. Reuse an existing env name when the step already maps the value. For `github.*` values that have a default runner variable (`github.sha` → `$GITHUB_SHA`, `github.run_id` → `$GITHUB_RUN_ID`, `github.server_url` → `$GITHUB_SERVER_URL`, `github.event_name` → `$GITHUB_EVENT_NAME`, `github.base_ref` → `$GITHUB_BASE_REF`), use the built-in variable and skip the `env:` entry. Caveat: in a reusable (`workflow_call`) workflow, the defaults reflect the caller's run, same as the `github` context, so this is safe.
3. **`${{ secrets.* }}` in `one-shot.*.yml`**: today `echo '${{ secrets.AZURE_CREDENTIALS_SDS_X }}' | python3 ...` breaks if the JSON ever contains a `'`, and it puts the secret in the script text. Move it to `env: AZURE_CREDENTIALS: ${{ secrets.AZURE_CREDENTIALS_SDS_X }}` and use `printf '%s' "$AZURE_CREDENTIALS" | python3 ...`. These are manual one-off workflows; convert them anyway so a repo-wide check stays clean.

| File | Expressions | Kinds |
|---|---|---|
| `job.helm-deploy.yml` | 16 | inputs (environment, cluster-suffix, timestamp, short-sha, affected-apps, helm-apps, image-tag), env (CHANGE_ID, TEAM_NAME, RELEASE_NAME) |
| `job.build-and-publish-images.yml` | 14 | github.sha, needs.get-last-successful-sha.outputs.sha, matrix.app, steps.metadata.outputs.short-sha, env (CHANGE_ID, REGISTRY_NAME) |
| `job.promote-images.yml` | 11 | inputs (change-id, short-sha), matrix.app, steps.metadata.outputs.registry-prefix, env.REGISTRY |
| `job.helm-publish.yml` | 7 | inputs.short-sha, env.REGISTRY |
| `job.helm-cleanup.yml` | 6 | inputs (release-name, namespace) |
| `job.smoke-test.yml` | 6 | inputs (urls, run-publication-smoke), steps.urls.outputs.urls |
| `job.lint.yml`, `job.test.yml` | 4 each | github.event_name, github.base_ref |
| `job.e2e-test.yml` | 1 | inputs.urls |
| `job.resolve-promoted-images.yml` | 1 | inputs.sha |
| `job.save-successful-sha.yml`, `stage.promote-images.yml` | 1 each | github.sha |
| `watchdog.yml` | 4 | github.run_id, github.server_url |
| `one-shot.*.yml` (9 files) | 2-4 each | secrets.AZURE_CREDENTIALS_SDS_* |

Rules:
- Only `run:` scripts change. `with:`, `if:`, `env:` values, `uses:` and job-level `name:` keep their `${{ }}`; those aren't shell.
- Behaviour must not change. Quote every substituted variable. Where an expression was deliberately unquoted to word-split (for example a space-separated `affected-apps` / `helm-apps` / `urls` list fed to `for x in ...`), keep it unquoted and add `# shellcheck disable=SC2086` on that line so the intent is explicit.
- `$GITHUB_STEP_SUMMARY` writes that used `${{ inputs.* }}` inside backticks: the backticks are inside double quotes and escaped already (`\``), so swapping in `${VAR}` is safe.
- Deploy-path files (`job.helm-deploy.yml`, `job.build-and-publish-images.yml`, `job.promote-images.yml`, `job.helm-publish.yml`) are only exercised for real on a PR preview deploy and after merge. Review those diffs line by line.

## CLARIFICATIONS NEEDED

1. **Dockerfile: Risk Accepted (Option A) or digest pin (Option B)?** Option A is recommended. Option B is only worth doing if someone can add ACR pull credentials as a Renovate `hostRules` secret. Without them, Renovate can't refresh the digest, and the pin goes stale.
2. **Who has FoD audit rights** on release 208563 to set Risk Accepted and to confirm the re-scan? This step is outside the PR and has to happen before the issue closes.
3. **Dockerfile comment**: add the one-line rationale comment above `ARG NODE_IMAGE` (recommended), or leave the Dockerfile untouched and record the justification only in FoD?
4. ~~Optional scope~~ Resolved: all workflows are converted in this ticket (section 6).

## Addendum: one-shot workflows removed

All 10 `one-shot.*.yml` workflows were deleted instead of converted. Each was written to be run once and then deleted, and each had already run (the last on 26 Oct 2026). `one-shot.fix-rg-state.yml` also had a `push` trigger on its own path, so merging the converted version would have re-run it on master. The `AZURE_CREDENTIALS_SDS_*` secrets are still used by `job.helm-cleanup.yml`, so they stay.
