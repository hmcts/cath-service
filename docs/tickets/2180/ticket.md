# #2180: SJP press list ignores sensitivity and only allows PI_AAD users, unlike OG CaTH

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** HarveyMoj
**Labels:** status:new, type:story
**Created:** 2026-12-22T17:11:49Z
**Updated:** 2026-12-23T14:11:01Z

## Description

## Problem

A verified user signed in with a MyHMCTS (CFT IDAM) account can't view an SJP press list, even when it was uploaded as **Public**. They get sent to `/sign-in`.

The SJP press list routes run `createRequireVerifiedWithProvenance` (`apps/web/src/pages/(list-types)/sjp-press-list/require-verified-with-provenance.ts`) before the normal sensitivity check. It requires `role === "VERIFIED"` and a provenance in the list type's `allowedProvenance`, which is `{PI_AAD}` for every SJP list type, whatever the artefact's sensitivity. The handler's own `canAccessPublicationData` check, which does take sensitivity into account, never gets a chance to run.

The check is used on:
- `sjp-press-list/index.ts`: GET and POST (system admin allowed)
- `sjp-press-list/download.ts`: GET (system admin not allowed)
- `sjp-download-shared.ts`: the shared SJP download routes

It's been on master since #661 and was last changed in #1137.

## How OG CaTH behaves

OG CaTH (`pip-account-management`, `SensitivityService.checkAuthorisation`) decides by sensitivity:

- **System admin:** always allowed
- **Public:** everyone, including users who aren't signed in
- **Private:** any verified user
- **Classified:** verified users whose provenance is in the list type's allowed provenances (`PI_AAD` for SJP lists), or third parties with an allowed role

The OG `/sjp-press-list` route (`pip-frontend`) has no guard of its own. Access comes entirely from the sensitivity check above. The service team has confirmed that a CFT account should be able to see SJP press lists within the display from/to date range.

## Steps to reproduce

1. Manually upload an `SJP_PRESS_LIST` with sensitivity **Public**.
2. Sign in with a MyHMCTS (CFT IDAM) verified account.
3. Open the list from the summary of publications, or go to `/sjp-press-list?artefactId=<id>`.
4. You are redirected to `/sign-in`.

## Expected

Access to SJP press list pages and downloads follows the publication's sensitivity, the same as OG CaTH and the other list types:

- A Public SJP press list can be viewed by anyone.
- A Private one can be viewed by any verified user.
- A Classified one can only be viewed by `PI_AAD` verified users, plus system admin.

## Suggested fix

- Remove the `createRequireVerifiedWithProvenance` guard from the SJP press list GET/POST, download and shared download routes. Rely on `canAccessPublicationData` (already in the GET handler) and add the same check where it's missing.
- Keep the "list not found / outside display window" behaviour as it is.
- Update the unit tests for the guard and routes, and `e2e-tests/tests/sjp-press-list.spec.ts`.
- Check with the service team whether system admin should also be allowed to download, as OG allows it.


## Comments

No comments on this issue.
