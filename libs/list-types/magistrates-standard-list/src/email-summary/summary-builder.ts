import { type CaseSummary, flatMapHearings } from "@hmcts/list-types-common";
import type { Hearing, MagistratesStandardList, Party } from "../models/types.js";

export { formatCaseSummaryForEmail } from "@hmcts/list-types-common";

export function extractCaseSummary(jsonData: MagistratesStandardList): CaseSummary[] {
  return flatMapHearings(jsonData.courtLists, buildHearingSummaries);
}

function buildHearingSummaries(hearing: Hearing): CaseSummary[] {
  const caseSummaries = (hearing.case ?? []).map((caseItem) =>
    buildEntrySummary(
      caseItem.party?.find((p) => p.partyRole === "DEFENDANT"),
      findProsecutor(caseItem.party),
      caseItem.caseUrn,
      hearing.hearingType
    )
  );

  const applicationSummaries = (hearing.application ?? []).map((application) =>
    buildEntrySummary(
      application.party?.find((p) => p.subject === true),
      findProsecutor(application.party),
      application.applicationReference,
      hearing.hearingType
    )
  );

  return [...caseSummaries, ...applicationSummaries];
}

function findProsecutor(parties: Party[] | undefined): Party | undefined {
  return parties?.find((p) => p.partyRole === "PROSECUTING_AUTHORITY");
}

function buildEntrySummary(namedParty: Party | undefined, prosecutor: Party | undefined, reference: string, hearingType: string | undefined): CaseSummary {
  const name = namedParty ? extractPartyName(namedParty) : "";
  const offences = namedParty ? extractOffenceTitles(namedParty) : "";
  const fields: CaseSummary = [];

  if (name) fields.push({ label: "Name", value: name });
  fields.push({ label: "Prosecuting authority", value: prosecutor ? extractPartyName(prosecutor) : "" }, { label: "Reference", value: reference });
  if (hearingType) fields.push({ label: "Hearing type", value: hearingType });
  if (offences) fields.push({ label: "Offence", value: offences });

  return fields;
}

function extractPartyName(party: Party): string {
  if (party.individualDetails) {
    const { individualForenames, individualMiddleName, individualSurname } = party.individualDetails;
    const forenames = [individualForenames, individualMiddleName].filter(Boolean).join(" ");
    const name = [individualSurname, forenames].filter(Boolean).join(", ");
    if (name) return name;
  }
  if (party.organisationDetails) {
    return party.organisationDetails.organisationName;
  }
  return "";
}

function extractOffenceTitles(party: Party): string {
  const titles = (party.offence ?? []).map((o) => o.offenceTitle).filter(Boolean) as string[];
  return titles.join(", ");
}
