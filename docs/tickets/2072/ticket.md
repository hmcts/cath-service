# #2072: Fortify SAST: low-risk hardening — E2E logging, Dockerfile pinning, workflow expressions (14)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** priority:5-lowest, type:story
**Created:** 2026-12-14T12:20:21Z
**Updated:** 2026-12-22T12:20:13Z

## Description

Source: Fortify on Demand SAST scan `2661570` of commit `8f386a1a9` (14 Dec 2026), [FoD release 208563](https://emea.fortify.com/redirect/Releases/208563). Scan added to the nightly workflow in #2068 (#615).

## Summary
Low-risk findings. Not exploitable in practice today, but cheap to bring in line with good practice.

| Area | Count | Problem | Suggested fix |
|---|---|---|---|
| Privacy Violation: E2E credential helper | 8 (Critical) | `e2e-tests/run-with-credentials.js` prints test-account emails and Key Vault secret names to the console. | Drop the email lines; log counts or env var names only. |
| Dockerfile Misconfiguration: Dependency Confusion | 4 (High) | `FROM ${NODE_IMAGE}` and `apk add` with unpinned packages. | Pin the base image by digest and `apk` package versions (or accept with justification if Renovate manages the image). |
| Command Injection: GitHub Actions | 2 (Critical) | `${{ github.event.repository.name }}`, `${{ github.event.issue.number }}` (`claude.yml:300`) and `${{ github.event.pull_request.base.ref }}` (`job.detect-changes.yml:66`) are expanded directly inside `run:` scripts. None is attacker-controlled, but this is the pattern GitHub warns against. | Pass them through `env:` and reference `"$VAR"` in the script. |

## False positives to mark "Not an Issue"
None in this group. If the team decides not to pin the Dockerfile packages, mark those 4 as "Risk Accepted" with the reason instead.

## Findings
| FoD ID | Severity | Category | Location | Action |
|---|---|---|---|---|
| 46920754 | Critical | Command Injection: GitHub Actions | `.github/workflows/claude.yml:300` | Fix |
| 46920859 | Critical | Command Injection: GitHub Actions | `.github/workflows/job.detect-changes.yml:66` | Fix |
| 46920786 | High | Dockerfile Misconfiguration: Dependency Confusion | `Dockerfile:13` | Fix |
| 46920748 | High | Dockerfile Misconfiguration: Dependency Confusion | `Dockerfile:21` | Fix |
| 46920785 | High | Dockerfile Misconfiguration: Dependency Confusion | `Dockerfile:26` | Fix |
| 46920749 | High | Dockerfile Misconfiguration: Dependency Confusion | `Dockerfile:138` | Fix |
| 46920761 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:65` | Fix |
| 46920732 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:67` | Fix |
| 46920829 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:84` | Fix |
| 46920728 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:85` | Fix |
| 46920684 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:86` | Fix |
| 46920765 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:87` | Fix |
| 46920716 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:90` | Fix |
| 46920781 | Critical | Privacy Violation | `e2e-tests/run-with-credentials.js:91` | Fix |

## Acceptance criteria
- [ ] No test-account emails logged by `run-with-credentials.js`
- [ ] Workflow expressions moved to `env:` in both workflows
- [ ] Dockerfile pinned, or findings marked Risk Accepted in FoD with justification
- [ ] Next Fortify scan shows these findings as Fixed or audited

🤖 Generated with [Claude Code](https://claude.com/claude-code)


## Comments

No comments on this issue.
