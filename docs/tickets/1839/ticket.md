# #1839: System Admin: Migration > Locations screen to move location reference data from OG CaTH to AI CaTH

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-12-03T11:37:03Z
**Updated:** 2026-12-03T11:38:17Z

## Description

Add a **Locations** tile under the System Admin **Migration** tile (see #1483). The screen lets a System Admin replace AI CaTH's location reference data with OG CaTH's (PIP), so that publications and subscriptions migrated from OG CaTH find the same courts under the same location IDs.

Related: #1484 (publications migration), #1807 (OG CaTH data analysis; the OG reference data converter in `libs/location/reference-data/` came from #1821).

## Why
AI CaTH's locations come from its own seed data (`libs/location/src/location-data.ts`), not from OG CaTH. Location IDs, names, Welsh names, regions, jurisdictions and provenance references differ, so OG CaTH publications and subscriptions can map to the wrong court or to none.

## Source of the data
- Read OG CaTH's locations from data-management's `GET /locations`. It returns every location with:
  - `locationId`, `name`, `welshName`
  - `region` / `welshRegion`, `jurisdiction` / `welshJurisdiction`, `jurisdictionType` / `welshJurisdictionType`
  - `locationType`, `email`, `contactNo`
  - `locationReferenceList` (provenance, provenance location ID and type)
- Map OG CaTH's region, jurisdiction and jurisdiction type names to AI CaTH's region, jurisdiction and sub-jurisdiction records. Reuse the rules in `libs/location/reference-data/og-reference-data-converter.ts`:
  - duplicate provenance references are resolved;
  - the employment tribunal sub-jurisdiction is added where OG files a court under Civil and Family only;
  - every row for one location must agree on its regions and jurisdictions.

## How it works
- **Matching:** each OG CaTH location is matched to an AI CaTH location by location ID. Where the IDs differ for the same court, it is matched by name (or provenance reference), and the location ID changes to OG CaTH's.
- **Dry run / preview:**
  - runs the full comparison and writes nothing;
  - produces an **Excel file** comparing OG CaTH and AI CaTH, one row per location, with OG and AI values side by side. Cells are coloured:
    - green: the location is only in OG CaTH, so it will be added;
    - amber: a field changes (the changed cells are highlighted);
    - blue: the location ID changes;
    - red: the location is only in AI CaTH, so it will be removed;
    - no colour: no change.
  - a second sheet lists, for each location ID change or removal, how many artefacts, archived artefacts, subscriptions and location metadata records it affects;
  - a summary on screen shows the counts (added, changed, ID changed, removed, unchanged). The Excel file can be downloaded from the screen and from the run history.
- **Confirmation:** a confirmation page shows the same counts and the number of dependent records that will change before the migration starts.
- **Migration:** in a single transaction, so a failure leaves AI CaTH unchanged:
  - adds, updates and removes locations, with their regions, sub-jurisdictions and provenance references, to match OG CaTH;
  - where a location ID changes, moves every record that refers to it to the new ID:
    - `artefact.location_id`
    - `artefact_archive.location_id`
    - `subscription.search_value` where `search_type` is `LOCATION_ID`
    - `location_metadata`
    - any other table found to hold a location ID;
  - a location only in AI CaTH that still has artefacts or subscriptions is not removed; it is reported for the admin to resolve.
- **Seeding:**
  - Once the migration has run, the deploy seed (`apps/postgres/prisma/generate-seed-sql.ts`) and the local seed must not re-add or overwrite locations. That stops OG CaTH's data being replaced on the next deploy.
  - Decide whether location seeding stops entirely, or only when a completed location migration exists.
- **Re-running:** a run can be repeated safely. When AI CaTH already matches OG CaTH, a dry run reports no changes.
- **Audit:** every run, dry run or not, is written to the audit log, recording who ran it and the counts.

## Page layout (GOV.UK Design System)
- **Summary panel:** the number of locations in OG CaTH and AI CaTH, and when the last run happened.
- **Buttons:** **Dry run**, then **Start migration** (via the confirmation page).
- **Run history table:**
  - when each run started and who ran it;
  - a **Dry run** tag where relevant;
  - a status tag (green Completed, blue In progress, red Failed);
  - the counts;
  - a link to that run's Excel file.
- **Locations not removed:** locations that were not removed because records still use them, with the reason.

## Acceptance criteria
- Only System Admins can see and use the Migration > Locations tile.
- A dry run produces the colour-coded Excel comparison and writes nothing.
- The migration makes AI CaTH's locations, regions, sub-jurisdictions and provenance references match OG CaTH's.
- Where a location ID changes, every artefact, archived artefact, subscription and location metadata record that used the old ID uses the new one, and none is left pointing at a missing location.
- A location still in use is never deleted.
- Deploys and local seeding do not undo a completed location migration.
- Running the migration again makes no further changes.
- Run history is shown, and the audit log is updated.
- The page meets the WCAG 2.2 AA accessibility standard, with Welsh content for every page.


## Comments

No comments on this issue.
