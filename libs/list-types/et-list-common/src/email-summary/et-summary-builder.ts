import { type CaseSummary, type CauseListData, flatMapHearings, type Hearing } from "@hmcts/list-types-common";
import { extractEtParty } from "../party-formatting.js";

// Employment Tribunal daily and fortnightly press lists share the same email summary fields:
// Claimant (applicant), Respondent, Case reference, and Hearing type — one entry per case.
export function extractEtCaseSummary(jsonData: CauseListData): CaseSummary[] {
  return flatMapHearings(jsonData.courtLists, buildHearingSummaries);
}

function buildHearingSummaries(hearing: Hearing): CaseSummary[] {
  return hearing.case.map((caseItem) => [
    { label: "Claimant", value: extractEtParty(caseItem, "APPLICANT_PETITIONER") },
    { label: "Respondent", value: extractEtParty(caseItem, "RESPONDENT") },
    { label: "Case reference", value: caseItem.caseNumber || "" },
    { label: "Hearing type", value: hearing.hearingType || "" }
  ]);
}
