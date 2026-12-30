import { type CaseSummary, flatMapHearings, formatCaseSummaryForEmail, SPECIAL_CATEGORY_DATA_WARNING } from "@hmcts/list-types-common";
import type { CauseListData, Hearing } from "../models/types.js";

export { formatCaseSummaryForEmail, SPECIAL_CATEGORY_DATA_WARNING };

/**
 * Builds an ungrouped list of case summaries for the COP Daily Cause List email.
 * Ports CopDailyCauseListSummaryData.java: one entry per case with four fields —
 * Case reference, Case details, Case type and Hearing type.
 */
export function extractCaseSummary(jsonData: CauseListData): CaseSummary[] {
  return flatMapHearings(jsonData.courtLists, buildHearingSummaries);
}

function buildHearingSummaries(hearing: Hearing): CaseSummary[] {
  return hearing.case.map((caseItem) => [
    { label: "Case reference", value: caseItem.caseNumber || "" },
    { label: "Case details", value: caseItem.caseName || "" },
    { label: "Case type", value: caseItem.caseType || "" },
    { label: "Hearing type", value: hearing.hearingType || "" }
  ]);
}
