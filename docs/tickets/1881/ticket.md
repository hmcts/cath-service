# #1881: Redirect OG CaTH page URLs to their renamed AI CaTH pages so bookmarks and links keep working

**State:** OPEN
**Assignees:** 
**Author:** junaidiqbalmoj
**Labels:** status:new, type:story
**Created:** 2026-12-04T17:08:25Z
**Updated:** 2026-12-11T16:32:34Z

## Description

AI CaTH has renamed or merged many of OG CaTH's (pip-frontend) page URLs, and it has no redirects for any of them. When the service switches over, users' bookmarks, links in old subscription emails, and links from other systems to OG CaTH URLs will return 404s.

Add a redirect map in the web app so that each OG CaTH URL sends a `301` to its AI CaTH equivalent.

## Why
- Public and media users bookmark search pages and publications. Links to publications (`/<list-path>?artefactId=…`) also appear in subscription emails and in other systems.
- Several AI CaTH pages merge more than one OG CaTH page (e.g. the seven regional SSCS lists now share `/sscs-daily-hearing-list`). Renaming the AI pages back is therefore not possible, so redirects are the fix.

## Source of comparison
- OG CaTH: every path in [`pip-frontend/src/main/routes/routes.ts`](https://github.com/hmcts/pip-frontend/blob/master/src/main/routes/routes.ts) (218 paths).
- AI CaTH: page directories under `apps/web/src/pages/` (with `(group)` folders stripped), `urlPath` in `libs/list-types/common/src/list-type-data.ts`, and the aliases in the multi-list handlers.

Unchanged paths, which need no redirect: `/`, `/search`, `/view-option`, `/summary-of-publications`, `/subscription-management`, `/account-home`, the cookie, accessibility and publishing policy pages, and most list types.

## Redirects required

### 1. Public and verified-user pages

| OG CaTH | AI CaTH |
|---|---|
| `/alphabetical-search` | `/courts-tribunals-list` |
| `/case-reference-number-search` | `/case-reference-search` |
| `/case-reference-number-search-results` | `/case-search-results` |
| `/subscription-add` | `/add-email-subscription` |

### 3. Admin and System Admin pages (internal users; lower priority)

| OG CaTH | AI CaTH |
|---|---|
| `/user-management` | `/find-users` |
| `/audit-log-viewer` | `/audit-log-list` |
| `/download-mi-report` | `/mi-report` |
| `/delete-court-reference-data` | `/delete-court` |

## Acceptance criteria
- [ ] Every OG CaTH URL in sections 1 and 2 returns `301` to its AI CaTH URL, keeping the query string (`artefactId`, `locationId`, `lng`, etc.).
- [ ] `/file-publication?artefactId=X` redirects to `/publication/X`, and `/manage-user?id=X` redirects to `/manage-user/X`.
- [ ] The redirect map is a single data file in a lib (e.g. `libs/web-core`), applied by one middleware registered before page routes. It is not spread across page controllers.
- [ ] Redirect targets are only paths from the map, so the redirect cannot be used as an open redirect.
- [ ] Unit tests cover the map and the middleware (path redirect, query string kept, ID moved into the path, unknown path passed through).
- [ ] A test fails if a redirect target is not a real AI CaTH route.
- [ ] A decision is recorded for each page in "no AI CaTH equivalent".
- [ ] Merged list-type pages render the correct list title when reached through a redirect.


## Comments

### Comment by junaidiqbalmoj on 2026-12-09T12:37:05Z
Update Azure Frontdoor because it has page names in it.

### Comment by matt2415 on 2026-12-11T14:31:27Z
Addressed in #1808, by renaming routes rather than adding a redirect map.

## Approach

AI CaTH's routes are renamed to OG CaTH's (pip-frontend's) paths and query parameter names, so OG URLs are served where they are, with no redirect hop. Where one AI CaTH page used to cover several OG pages, it now answers at each OG URL:

- the two case search results pages
- the three location metadata confirmations
- the list pages shared between list types, through `ROUTES`; for example the seven regional SSCS lists each have their own pip URL again

Each list type's `urlPath` is pip's path, so CaTH's own links follow, and the deploy seed SQL updates existing rows. `apps/ui-baseline/routes/route-map.json` records what happened to every pip route. The ui-baseline check requests every pip URL on CaTH, in English and Welsh, and fails on an error, a different landing page, a temporary redirect or a dropped query. Against local CaTH, 0 of 396 pip URLs fail.

The redirect-specific acceptance criteria (one map file, one middleware, ID moved into the path) don't apply under this approach. `/file-publication?artefactId=` and `/manage-user?id=` take pip's query parameters directly.

## Not covered, or still open

- **`/file-publication?artefactId=` returns 500** for an existing publication. It renders `publication-not-implemented`, and no template of that name exists. Master's `/publication/[id]` has the same problem. Fixing it means building the page, so it needs a separate ticket.
- **Pages with no AI CaTH equivalent:** each one has a decision recorded in the route map and the PR description, but most are pending product owner sign-off. That includes the 19 pip list types CaTH has no page for.
- **Old AI CaTH paths now return 404** (for example `/courts-tribunals-list` and `/sscs-daily-hearing-list`). This matters only if anything outside the app links to them.
- **pip query parameters CaTH doesn't read yet:** SJP `filterValues` and `clear`, the user-management filters, and the audit log's `filterDate-*`. Suggest a follow-up ticket.
- **No unit test checks that every target is a real route.** The ui-baseline URL check covers this instead.
- **Section 2 is missing from this issue's body**, though the acceptance criteria refer to it. If it listed URLs beyond those above, it's worth checking them against the route map.


### Comment by junaidiqbalmoj on 2026-12-11T16:32:34Z
url renaming has been done as part of PR: https://github.com/hmcts/cath-service/pull/1808
In this ticket, just update azure frontdoor configuration for the new pages name

