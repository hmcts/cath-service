import { type CaseSummary, flatMapHearings } from "@hmcts/list-types-common";
import type { CauseListData, Hearing } from "../models/types.js";
import { extractParty } from "./party-extractor.js";

export function extractDailyCauseListCaseSummary(jsonData: CauseListData): CaseSummary[] {
  return flatMapHearings(jsonData.courtLists, buildHearingSummaries);
}

function buildHearingSummaries(hearing: Hearing): CaseSummary[] {
  return hearing.case.map((caseItem) => {
    const applicant = extractParty(caseItem, "APPLICANT_PETITIONER");
    const fields: CaseSummary = applicant ? [{ label: "Applicant", value: applicant }] : [];

    return [
      ...fields,
      { label: "Case reference", value: caseItem.caseNumber || "" },
      { label: "Case name", value: caseItem.caseName || "" },
      { label: "Case type", value: caseItem.caseType || "" },
      { label: "Hearing type", value: hearing.hearingType || "" }
    ];
  });
}
