import { type CaseSummary, formatCaseSummaryForEmail, formatPddaDefendantName, SPECIAL_CATEGORY_DATA_WARNING } from "@hmcts/list-types-common";
import { formatShortDate } from "../date-formatting.js";
import type { CrownAdvanceListData, PddaCase, PddaCourtListEntry } from "../models/types.js";

export { formatCaseSummaryForEmail, SPECIAL_CATEGORY_DATA_WARNING };

export function extractCaseSummary(jsonData: CrownAdvanceListData): CaseSummary[] {
  return jsonData.WarnedList.CourtLists.flatMap((courtList) => [
    ...collectFixtureCases(courtList.WithFixedDate),
    ...collectFixtureCases(courtList.WithoutFixedDate)
  ]);
}

function collectFixtureCases(entries: PddaCourtListEntry[] | undefined): CaseSummary[] {
  return (entries ?? []).flatMap((entry) =>
    (entry.Fixture ?? []).flatMap((fixture) => (fixture.Cases ?? []).map((caseItem) => buildCaseSummary(caseItem, fixture.FixedDate)))
  );
}

function buildCaseSummary(caseItem: PddaCase, fixedDate: string | undefined): CaseSummary {
  const defendants = (caseItem.Defendants ?? []).map((d) => formatPddaDefendantName(d.PersonalDetails)).filter((n) => n.length > 0);
  const fields: CaseSummary = [];

  fields.push({ label: "Fixed for", value: formatShortDate(fixedDate) });
  fields.push({ label: "Case Reference", value: caseItem.CaseNumberCaTH ?? caseItem.CaseNumber ?? "" });

  if (defendants.length > 0) {
    fields.push({ label: "Defendant Name(s)", value: defendants.join(", ") });
  }

  fields.push({ label: "Prosecuting Authority", value: caseItem.Prosecution?.ProsecutingAuthority || "" });

  return fields;
}
