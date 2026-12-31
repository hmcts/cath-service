import { type CaseSummary, flatMapHearings } from "@hmcts/list-types-common";
import { buildPartyName } from "../rendering/party-name.js";
import type { MagistratesPublicListData } from "../rendering/renderer.js";

export { formatCaseSummaryForEmail } from "@hmcts/list-types-common";

export function extractCaseSummary(jsonData: MagistratesPublicListData): CaseSummary[] {
  return flatMapHearings(jsonData.courtLists, buildHearingSummaries);
}

function buildHearingSummaries(hearing: HearingData): CaseSummary[] {
  const caseSummaries = (hearing.case ?? []).map((caseItem): CaseSummary => {
    const parties = (caseItem.party as PartyData[] | undefined) ?? [];
    return [
      { label: "Name", value: buildPartyName(parties.find((p) => p.partyRole === "DEFENDANT")) },
      { label: "Prosecuting authority", value: buildPartyName(findProsecutor(parties)) },
      { label: "URN", value: caseItem.caseUrn ?? "" },
      { label: "Hearing type", value: hearing.hearingType ?? "" }
    ];
  });

  const applicationSummaries = (hearing.application ?? []).map((application): CaseSummary => {
    const parties = (application.party as PartyData[] | undefined) ?? [];
    return [
      { label: "Name", value: buildPartyName(parties.find((p) => p.subject === true)) },
      { label: "Prosecuting authority", value: buildPartyName(findProsecutor(parties)) },
      { label: "URN", value: application.applicationReference ?? "" }
    ];
  });

  return [...caseSummaries, ...applicationSummaries];
}

function findProsecutor(parties: PartyData[]): PartyData | undefined {
  return parties.find((p) => p.partyRole === "PROSECUTING_AUTHORITY");
}

interface PartyData {
  partyRole?: string;
  subject?: boolean;
  individualDetails?: { individualForenames?: string; individualSurname?: string };
  organisationDetails?: { organisationName?: string };
}

type HearingData = MagistratesPublicListData["courtLists"][number]["courtHouse"]["courtRoom"][number]["session"][number]["sittings"][number]["hearing"][number];
