# #1676: Blob Explorer – JSON file page shows Publication Type "JSON" for non-strategic Excel uploads

**State:** OPEN
**Assignees:** HarveyMoj
**Author:** ashwini-mv
**Labels:** bug
**Created:** 2026-11-24T15:45:49Z
**Updated:** 2026-12-14T16:49:17Z

## Description

## Summary
On the **Blob Explorer – JSON file** page (`/blob-explorer-json-file`), publications uploaded as a **non-strategic Excel file** (`.xlsx` via `/non-strategic-upload`) show **Publication Type: JSON**. The file the user uploaded was an Excel file, so this is wrong.

## Steps to reproduce
1. Sign in as a system admin.
2. Go to Non-strategic upload and upload an Excel list, e.g. `e2e-tests/MOCKS/data/non-strategic/cst-weekly-hearing-list/cstWeeklyHearingList.xlsx` (CST Weekly Hearing List).
3. Go to Blob Explorer, open the location, then open the uploaded publication.
4. Look at the **Metadata** section.

**Expected:** Publication Type shows that the publication came from an Excel upload, or the row isn't shown at all (see discussion point below).
**Actual:** Publication Type shows `JSON`.

## Cause
`libs/publication/src/repository/queries.ts` (around line 277) sets the value as:

```ts
publicationType: artefact.isFlatFile ? "Flat File" : "JSON",
```

Non-strategic Excel uploads are converted to JSON before they're stored, so `is_flat_file` is `false`. The artefact record doesn't store the original upload format, so the page can't tell an Excel upload from a JSON upload.

## To discuss
We need to agree **whether Publication Type should be shown on this page at all**:
- **If it stays:** decide what values it can have (e.g. JSON / Excel / Flat File) and where the original upload format comes from. Today it isn't stored on the artefact, so this probably needs a schema change or has to be worked out from `list_types.is_non_strategic`.
- **If it goes:** remove the row from the JSON file page (and maybe the Flat File page too, to keep them consistent) and update the en/cy locale files and template tests.

## Acceptance criteria
- [ ] Decision recorded on whether Publication Type is shown.
- [ ] If shown: Excel uploads no longer show `JSON`, and the English and Welsh labels are correct.
- [ ] If removed: the row is gone from the page, and the locale keys and tests are updated.

🤖 Generated with [Claude Code](https://claude.com/claude-code)


## Comments

No comments on this issue.
