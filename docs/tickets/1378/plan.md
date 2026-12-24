# Technical Plan: #1378 Crown Advance List - Defendant in custody

## 1. Technical Approach

This is a bug fix in an existing feature. The custody marker is already wired through, but it never shows for real data:

1. **Wrong field path (root cause).** `isDefendantInCustody()` in `libs/list-types/crown-advanced-pdda-list/src/rendering/renderer.ts` reads `defendant.PersonalDetails.CustodyStatus`. The schema (`src/schemas/crown-advanced-pdda-list.json`) defines `CustodyStatus` on each `Defendants[]` item, alongside `PersonalDetails`. The ui-baseline fixture, the pip-frontend mock and pip-data-management all agree with the schema. As a result `isInCustody` is always `false`. The types in `src/models/types.ts` and the existing tests use the same wrong shape, so the tests pass anyway.
2. **Wrong position.** The web template (`crown-advance-list.njk:118`) and the PDF template (`pdf-template.njk:94`) put the `*` before the whole defendants string (`*John Smith`). The ticket wants it after the name.
3. **Wrong granularity.** CaTH sets one flag per case (`defendants.some(...)`). The legacy services mark each defendant separately.
4. **Wrong status set.** CaTH treats `On remand`, `In custody` and `In care` as custody. Legacy only treats `In custody` as custody.
5. **Masked names leak (in scope by decision of 2026-12-11).** All three PDDA crown schemas (`crown-advanced-pdda-list`, `crown-daily-list`, `crown-firm-list`) define `IsMasked` as `"yes" | "no"`. The shared `formatPddaDefendantName` (`libs/list-types/common/src/rendering/crown-utilities.ts:71`) checks `=== "YES"`, so with real payloads masking never triggers and the **real name is shown**. It also falls back to the real name when `MaskedName` is missing. On the Crown Firm List, solicitor names that are persons (`crown-firm-list/src/rendering/renderer.ts:108`) are formatted with `formatPddaCitizenName` and never checked for masking.

**Recommended approach: build the `*` into the `defendants` string in the renderer, the same way legacy does.**

Legacy does this in one place. pip-frontend has `CrownAdvancePddaListService.formatCrownAdvanceDefendantName`. pip-data-management has `CrownAdvancePddaListHelper.formatDefendantNameWithCustody`, and that one helper feeds the PDF, the Excel file (`CrownAdvancePddaListFileConverter`) and the email summary (`CrownAdvancePddaListSummaryData`). The logic is:

```
name + (name && defendant.CustodyStatus === "In custody" ? "*" : "")
```

The names are then joined with `", "`.

Why this option and not a per-defendant flag for the templates:
- **KISS/YAGNI.** One string field, one formatter. The templates go back to plain `{{ case.defendants }}`. We remove `isInCustody` instead of replacing it with a `{ name, isInCustody }[]` array that every template would have to loop over.
- **Parity.** The web page, PDF, Excel and email all come out exactly as they did in legacy.
- **Accessibility.** The `*` becomes plain text, so screen readers read it, and the existing legend ("*denotes a defendant in custody") explains what it means. Today's `aria-hidden` span hides custody information from screen-reader users. That fails WCAG 1.3.1, and the fix removes it. Decision: **do not keep `aria-hidden`.**

## 2. Implementation Details

TEMPLATE SOURCE: n/a — existing view; parity reference pip-frontend src/main/service/listManipulation/CrownAdvancePddaListService.ts formatCrownAdvanceDefendantName

All paths are under `libs/list-types/crown-advanced-pdda-list/src/` unless stated.

**`models/types.ts`**
- Move `CustodyStatus?: string` from `PddaPersonalDetails` to `PddaDefendant`.
- Remove `isInCustody` from `CrownAdvanceCaseRow`.

**New `rendering/defendant-formatting.ts`**
- Export `formatCrownAdvanceDefendantNames(defendants: PddaDefendant[]): string`.
- Add a module constant `IN_CUSTODY = "In custody"`.
- Per defendant: `const name = formatPddaDefendantName(d.PersonalDetails)`. Return `name && d.CustodyStatus === IN_CUSTODY ? `${name}*` : name`.
- Filter out empty names and join with `", "`.
- This file exists so the renderer and the email summary builder share one function (DRY). It is not exported from `index.ts`.

**`rendering/renderer.ts`**
- Delete `CUSTODY_STATUSES`, `formatDefendantName` and `isDefendantInCustody`.
- In `processCase`, set `defendants: formatCrownAdvanceDefendantNames(caseItem.Defendants ?? [])` and remove `isInCustody`.

**`apps/web/src/pages/(list-types)/crown-advance-list/crown-advance-list.njk`** (line 118)
- Change it to `<td class="govuk-table__cell">{{ case.defendants }}</td>`.
- The legend at line 57 (`t.headingP3`) stays as it is.

**`pdf/pdf-template.njk`** (line 94)
- Change it to `<td>{{ case.defendants }}</td>`.
- The legend at line 51 stays.

**`excel/excel-generator.ts`**
- No code change. `row.defendants` now carries the `*`, which matches pip-data-management's Excel output.
- No legend row, which also matches legacy.

**`email-summary/summary-builder.ts`**
- It already shows "Defendant Name(s)" and builds them itself with `formatPddaDefendantName`.
- Switch it to `formatCrownAdvanceDefendantNames` so the email matches legacy (`CrownAdvancePddaListSummaryData` uses the same `defendantNames`, with the asterisk).
- Keep the "only push the field when it is non-empty" check.

### Masking fix (all PDDA crown lists)

Parity reference: pip-frontend `src/main/service/listManipulation/CrownPddaListService.ts` `useMaskedNameIfRequested`:

```
if (nameDetails.IsMasked && nameDetails.IsMasked == 'yes') return nameDetails.MaskedName ? nameDetails.MaskedName : '';
return this.formatIndividualName(nameDetails.Name);
```

**`libs/list-types/common/src/rendering/crown-utilities.ts`**
- `formatPddaDefendantName`: change the parameter type to `IsMasked?: "yes" | "no"`. Logic: `if (personalDetails.IsMasked === "yes") return personalDetails.MaskedName ?? "";`, otherwise `formatPddaCitizenName(personalDetails.Name)`. A masked name with no `MaskedName` now returns `""`, which callers already filter out. It must never fall back to the real name.
- The inline `Defendants` type at line 93 changes to the same lowercase union. That helper calls `formatPddaDefendantName` at line 107, so it is fixed by the same change.

**Types: change `IsMasked: "YES" | "NO"` to `"yes" | "no"`**
- `libs/list-types/crown-advanced-pdda-list/src/models/types.ts:11`
- `libs/list-types/crown-daily-list/src/models/types.ts:12`
- `libs/list-types/crown-firm-list/src/models/types.ts:12` and `:23` (`SolicitorParty`)

**`libs/list-types/crown-firm-list/src/rendering/renderer.ts:108`**
- For a person solicitor, use `formatPddaDefendantName(solicitor.Party.Person.PersonalDetails)` in place of `formatPddaCitizenName(...Name)`, so masking applies, as in pip's `formatRepresentativeName`.
- Keep the existing non-empty filter.
- Leave the existing Organisation-first ordering alone: a party is one or the other.

**Tests that currently use `"YES"` and must move to the lowercase schema value:**
- `libs/list-types/common/src/rendering/crown-utilities.test.ts`
- `libs/list-types/common/src/rendering/pdda-name-formatting.test.ts`
- `libs/list-types/crown-daily-list/src/rendering/renderer.test.ts`
- `libs/list-types/crown-firm-list/src/rendering/renderer.test.ts`
- `libs/list-types/crown-advanced-pdda-list/src/rendering/renderer.test.ts`
- `libs/list-types/crown-advanced-pdda-list/src/email-summary/summary-builder.test.ts`

Out of scope: the Crown Daily List does not render representatives today, so nothing there needs masking beyond the shared function.

**No changes needed:**
- Locales: the en and cy `headingP3` legend already exists.
- Schema, controller (`index.ts`), Prisma.

## 3. Error Handling & Edge Cases

| Case | Behaviour |
|---|---|
| No `Defendants` / empty array | `defendants` is `""`. No asterisk. The email summary leaves out the field (unchanged). |
| Empty formatted name and `In custody` | No standalone `*`: the `name &&` guard returns `""`, and the empty entry is filtered out. Matches legacy. |
| Masked defendant (`IsMasked: "yes"`) with `MaskedName` | Shows `MaskedName`, plus `*` if in custody (for example `Restricted*`). The custody marker does not reveal identity. |
| Masked defendant without `MaskedName` | `""`, filtered out. No real name and no stray `*`. |
| `IsMasked` missing or `"no"` | Real name, as before. |
| Masked person solicitor (Crown Firm List) | Shows `MaskedName`, or is omitted when it is missing. |
| `CustodyStatus` missing, or `On bail` / `On remand` / `In care` / `Not applicable` | No asterisk. |
| Multi-defendant, mixed statuses | Only the custody defendants get the marker, for example `John Smith*, Jane Doe`. |
| `WithoutFixedDate` ("To be allocated") path | Uses the same `processCase`, so it behaves the same way. Covered by a test. |
| Case with several `Hearing` entries | Each row reuses the same formatted string, so the marker is consistent across rows. |
| HTML escaping | `*` is plain text. Nunjucks autoescape is unaffected. `*` is not in the Excel formula-injection set (`= + - @`). |

## 4. Acceptance Criteria Mapping

| AC | Delivered by | Verified by |
|---|---|---|
| An asterisk is displayed after the defendant's name on the crown advance list when the defendant is in custody | Field-path fix (`types.ts`), `formatCrownAdvanceDefendantNames`, the template change to `{{ case.defendants }}` | Renderer tests T1–T6, template test T8 |
| (Agreed 2026-12-11) Same on the PDF, Excel and email outputs of the list | Shared formatter, PDF template change, summary builder switch | T7, T9, T10 |
| (Agreed 2026-12-11) Masked defendant and solicitor names are never shown in the clear on any PDDA crown list | Lowercase `IsMasked` fix in `formatPddaDefendantName`, empty-string fallback, Crown Firm solicitor masking | T12–T15 |

## 5. Test Scenarios

Every renderer and summary fixture must use the schema shape: `CustodyStatus` on the defendant, alongside `PersonalDetails`.

| ID | Scenario | File | Task |
|---|---|---|---|
| T1 | Single defendant `In custody` gives `John Smith*` | `rendering/renderer.test.ts` | 5 |
| T2 | Multi-defendant mixed gives `John Smith*, Jane Doe` | `rendering/renderer.test.ts` | 5 |
| T3 | `On bail`, `On remand`, `In care`, `Not applicable` each give no asterisk (`it.each`) | `rendering/renderer.test.ts` | 5 |
| T4 | `CustodyStatus` missing gives no asterisk | `rendering/renderer.test.ts` | 5 |
| T5 | `CustodyStatus` wrongly nested under `PersonalDetails` gives no asterisk (regression guard on the field path) | `rendering/renderer.test.ts` | 5 |
| T6 | `WithoutFixedDate` case `In custody` gives an asterisk under `TO_BE_ALLOCATED` | `rendering/renderer.test.ts` | 5 |
| T6a | Empty name with `In custody` gives `""`, with no stray `*` | `rendering/renderer.test.ts` | 5 |
| T7 | Masked name with `In custody` gives `Restricted*` | `rendering/renderer.test.ts` | 5 |
| T8 | Template renders `defendants` as given (`John Smith*`, with no `span[aria-hidden]`). Remove the old `*John Smith` / `*Jane Doe` assertions and `isInCustody` from `buildCase` | `apps/web/.../crown-advance-list.njk.test.ts` | 6 |
| T9 | Excel: replace the "no asterisk prefix" test with "defendant cell is written as rendered, e.g. `Smith, John*`". Keep the "no legend row" test. Remove `isInCustody` from `buildRow` | `excel/excel-generator.test.ts` | 7 |
| T10 | Email summary: `In custody` gives `Tom Hardy*`. Change the existing `On remand` fixture to the schema shape and assert no asterisk | `email-summary/summary-builder.test.ts` | 8 |
| T11 | PDF generator test: remove `isInCustody` from the mocked rendered data (type change only) | `pdf/pdf-generator.test.ts` | 7 |
| T12 | `formatPddaDefendantName`: `"yes"` with `MaskedName` gives `MaskedName`; `"yes"` without `MaskedName` gives `""`; `"no"` or missing gives the real name | `common/.../crown-utilities.test.ts`, `pdda-name-formatting.test.ts` | 11 |
| T13 | Crown Daily renderer: a masked defendant shows `MaskedName` and not the real name | `crown-daily-list/.../renderer.test.ts` | 12 |
| T14 | Crown Firm renderer: a masked defendant shows `MaskedName`; a masked person solicitor shows `MaskedName`, or is omitted when it is missing | `crown-firm-list/.../renderer.test.ts` | 12 |
| T15 | Crown Advance renderer and email summary: a masked defendant never shows the real name (covered with T7 and T10, using a lowercase fixture) | `crown-advanced-pdda-list/...` | 5, 8 |

**E2E:** there is no crown advance spec under `e2e-tests/tests/`; it only appears in `e2e-tests/utils/seed-list-types.ts`. This is a rendering bug fix on an existing page, and the unit and template tests above cover it fully. No new E2E spec.

## 6. Decisions (resolved 2026-12-11)

1. **Status set:** `In custody` only, matching pip. `On remand`, `In care`, `On bail` and `Not applicable` get no asterisk.
2. **Excel:** the asterisk is shown in the defendant cell. No legend row (legacy parity).
3. **Email summary:** the asterisk is included in `Defendant Name(s)`.
4. **Masked names:** fixed as part of this ticket, following pip's `useMaskedNameIfRequested`. This covers all PDDA crown lists, plus solicitor persons on the Crown Firm List. See "Masking fix" in section 2.

## CLARIFICATIONS NEEDED

None outstanding.
