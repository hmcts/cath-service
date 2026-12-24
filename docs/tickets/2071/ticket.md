# #2071: Fortify SAST: fix OAuth client secret exposure and OpenAPI security findings (21)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** priority:3-medium, type:story
**Created:** 2026-12-14T12:20:19Z
**Updated:** 2026-12-14T14:01:57Z

## Description

Source: Fortify on Demand SAST scan `2661570` of commit `8f386a1a9` (14 Dec 2026), [FoD release 208563](https://emea.fortify.com/redirect/Releases/208563). Scan added to the nightly workflow in #2068 (#615).

## Summary
Findings that point at real weaknesses and need code or spec changes.

| Area | Count | Problem | Suggested fix |
|---|---|---|---|
| Privacy Violation: OAuth client secret | 12 (Critical) | `third-party-subscribers/[id]/oauth-config` re-renders the client secret into the `govukPasswordInput` value (GET from session, and on validation-error re-render). The field is masked on screen but the secret is in the HTML response and can end up in browser cache/history. | Never send the secret back to the browser: render the field empty, and if left blank keep the value already held in the session. Show a hint that a secret is already set. |
| OpenAPI: missing security requirements | 3 (Critical) | `docs/api/openapi.yaml` declares no `securitySchemes` / global `security`, so the spec describes the API as unauthenticated. | Add the OAuth2/bearer security scheme and a global `security` requirement that matches what the API enforces. |
| OpenAPI: missing error handling | 6 (Low) | `docs/api/openapi.yaml` and `infrastructure/resources/**/api-swagger.json` define no error responses. | Add `4XX`/`5XX` (or `default`) error responses. |

## False positives to mark "Not an Issue"
None in this group.

## Findings
| FoD ID | Severity | Category | Location | Action |
|---|---|---|---|---|
| 46920747 | Critical | OpenAPI Misconfiguration: Credential Leakage | `docs/api/openapi.yaml:1` | Fix |
| 46920860 | Critical | OpenAPI Misconfiguration: Empty Operation Security Requirement | `docs/api/openapi.yaml:1` | Fix |
| 46920674 | Low | OpenAPI Misconfiguration: Missing Error Handling | `docs/api/openapi.yaml:1` | Fix |
| 46920743 | Low | OpenAPI Misconfiguration: Missing Error Handling | `docs/api/openapi.yaml:1` | Fix |
| 46920762 | Low | OpenAPI Misconfiguration: Missing Error Handling | `infrastructure/resources/otp/swagger/api-swagger.json:1` | Fix |
| 46920727 | Low | OpenAPI Misconfiguration: Missing Error Handling | `infrastructure/resources/swagger/api-swagger.json:1` | Fix |
| 46920791 | Low | OpenAPI Misconfiguration: Missing Error Handling | `infrastructure/resources/swagger/api-swagger.json:1` | Fix |
| 46920763 | Low | OpenAPI Misconfiguration: Missing Error Handling | `infrastructure/resources/testing-support/swagger/api-swagger.json:1` | Fix |
| 46920707 | Critical | OpenAPI Misconfiguration: Missing Global Security Requirement | `docs/api/openapi.yaml:1` | Fix |
| 46933589 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:33` | Fix |
| 46933595 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:33` | Fix |
| 46933620 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:33` | Fix |
| 46933617 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:61` | Fix |
| 46933621 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:61` | Fix |
| 46933584 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:102` | Fix |
| 46933586 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:102` | Fix |
| 46933587 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:102` | Fix |
| 46933607 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:102` | Fix |
| 46933613 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:102` | Fix |
| 46933615 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:102` | Fix |
| 46933616 | Critical | Privacy Violation | `libs/system-admin-pages/src/pages/third-party-subscribers/[id]/oauth-config/index.ts:102` | Fix |

## Acceptance criteria
- [ ] OAuth config page never includes the client secret in rendered HTML; existing secret is retained when the field is left blank; unit and template tests cover both
- [ ] OpenAPI spec declares its security scheme and global requirement
- [ ] Error responses defined in all flagged specs
- [ ] Next Fortify scan shows these findings as Fixed

🤖 Generated with [Claude Code](https://claude.com/claude-code)


## Comments

No comments on this issue.
