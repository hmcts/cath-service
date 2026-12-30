import { type CaseSummary, flatMapHearings, formatCaseSummaryForEmail, SPECIAL_CATEGORY_DATA_WARNING } from "@hmcts/list-types-common";
import type { IacDailyList, IacHearing } from "../models/types.js";
import { extractCaseParties } from "../rendering/renderer.js";

export { formatCaseSummaryForEmail, SPECIAL_CATEGORY_DATA_WARNING };

// Mirrors pip-data-management's IacDailyListSummaryData: one entry per case with the
// Appellant/Applicant (claimant), Prosecuting authority, and Case reference fields.
export function extractCaseSummary(jsonData: IacDailyList): CaseSummary[] {
  return flatMapHearings(jsonData.courtLists, buildHearingSummaries);
}

function buildHearingSummaries(hearing: IacHearing): CaseSummary[] {
  return (hearing.case ?? []).map((caseItem) => {
    const parties = extractCaseParties(caseItem.party);
    return [
      { label: "Appellant/Applicant", value: parties.appellant },
      { label: "Prosecuting authority", value: parties.prosecutingAuthority },
      { label: "Case reference", value: caseItem.caseNumber ?? "" }
    ];
  });
}
