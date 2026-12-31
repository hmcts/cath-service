import type { CaseSummary } from "@hmcts/list-types-common";
import type { IacCourtList, IacDailyList, IacHearing } from "../models/types.js";
import { extractCaseParties } from "../rendering/renderer.js";

export { formatCaseSummaryForEmail, SPECIAL_CATEGORY_DATA_WARNING } from "@hmcts/list-types-common";

// Mirrors pip-data-management's IacDailyListSummaryData: one entry per case with the
// Appellant/Applicant (claimant), Prosecuting authority, and Case reference fields.
export function extractCaseSummary(jsonData: IacDailyList): CaseSummary[] {
  return collectHearings(jsonData.courtLists).flatMap(buildHearingSummaries);
}

// IAC payloads have always been walked defensively, unlike the shared flatMapHearings,
// so a partially populated court list still yields the cases it does contain.
function collectHearings(courtLists: IacCourtList[] | undefined): IacHearing[] {
  return (courtLists ?? []).flatMap((courtList) =>
    (courtList.courtHouse.courtRoom ?? []).flatMap((courtRoom) =>
      (courtRoom.session ?? []).flatMap((session) => (session.sittings ?? []).flatMap((sitting) => sitting.hearing ?? []))
    )
  );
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
