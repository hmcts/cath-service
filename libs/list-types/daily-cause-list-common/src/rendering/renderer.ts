import { getLocationById } from "@hmcts/location";
import { DateTime } from "luxon";
import { createPartyDetails } from "../email-summary/party-extractor.js";
import type { CauseListCase, CauseListData, RenderOptions, Session, Sitting } from "../models/types.js";

const PARTY_FIELDS = ["applicant", "applicantRepresentative", "respondent", "respondentRepresentative"] as const;

const PARTY_ROLE_FIELDS = new Map<string, PartyField>([
  ["APPLICANT_PETITIONER", "applicant"],
  ["APPLICANT_PETITIONER_REPRESENTATIVE", "applicantRepresentative"],
  ["RESPONDENT", "respondent"],
  ["RESPONDENT_REPRESENTATIVE", "respondentRepresentative"]
]);

function formatTime(isoDateTime: string): string {
  const dt = DateTime.fromISO(isoDateTime).setZone("Europe/London");
  const hours = dt.hour;
  const minutes = dt.minute;
  const period = hours >= 12 ? "pm" : "am";
  const hour12 = hours % 12 || 12;
  const minuteStr = minutes > 0 ? `:${minutes.toString().padStart(2, "0")}` : "";
  return `${hour12}${minuteStr}${period}`;
}

function formatContentDate(date: Date, locale: string): string {
  const localeCode = locale === "cy" ? "cy-GB" : "en-GB";
  return date.toLocaleDateString(localeCode, {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function formatPublicationDateTime(isoDateTime: string, locale: string): string {
  const dt = DateTime.fromISO(isoDateTime).setZone("Europe/London").setLocale(locale);

  const dateStr = dt.toFormat("d MMMM yyyy");

  const hours = dt.hour;
  const minutes = dt.minute;
  const period = hours >= 12 ? "pm" : "am";
  const hour12 = hours % 12 || 12;

  const minuteStr = minutes > 0 ? `:${minutes.toString().padStart(2, "0")}` : "";
  const timeStr = `${hour12}${minuteStr}${period}`;

  return `${dateStr} at ${timeStr}`;
}

function formatAddress(address: CauseListData["venue"]["venueAddress"]): string[] {
  const parts: string[] = [];

  if (!address) {
    return parts;
  }

  for (const line of address.line ?? []) {
    if (line && line.length > 0) {
      parts.push(line);
    }
  }

  // Town and county are deliberately not emitted: the published list must show only the
  // address lines and postcode, even when the payload supplies them.
  if (address.postCode && address.postCode.length > 0) {
    parts.push(address.postCode);
  }

  return parts;
}

function formatJudiciaries(session: Session): string {
  const judiciaries: string[] = [];

  for (const judiciary of session.judiciary ?? []) {
    const name = judiciary.johKnownAs?.trim();
    if (name) {
      if (judiciary.isPresiding) {
        judiciaries.unshift(name);
      } else {
        judiciaries.push(name);
      }
    }
  }

  return judiciaries.join(", ");
}

function calculateDuration(sitting: Sitting): void {
  if (sitting.sittingStart) {
    (sitting as any).time = formatTime(sitting.sittingStart);
  }

  if (!sitting.sittingStart || !sitting.sittingEnd) {
    (sitting as any).duration = "";
    (sitting as any).durationAsHours = 0;
    (sitting as any).durationAsMinutes = 0;
    return;
  }

  const start = new Date(sitting.sittingStart);
  const end = new Date(sitting.sittingEnd);

  const totalMinutes = Math.round((end.getTime() - start.getTime()) / (1000 * 60));

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  (sitting as any).durationAsHours = hours;
  (sitting as any).durationAsMinutes = minutes;
}

function formatHearingChannel(sitting: Sitting, session: Session): void {
  let channel = "";

  if (sitting.channel && sitting.channel.length > 0) {
    channel = sitting.channel.join(", ");
  } else if (session.sessionChannel && session.sessionChannel.length > 0) {
    channel = session.sessionChannel.join(", ");
  }

  (sitting as any).caseHearingChannel = channel;
}

function processParties(caseItem: CauseListCase): void {
  const namesByField = new Map<PartyField, string[]>(PARTY_FIELDS.map((field) => [field, []]));

  for (const party of caseItem.party ?? []) {
    const field = PARTY_ROLE_FIELDS.get(party.partyRole ?? "");
    const details = createPartyDetails(party).trim();
    if (field && details) namesByField.get(field)?.push(details);
  }

  for (const field of PARTY_FIELDS) {
    (caseItem as any)[field] = (namesByField.get(field) ?? []).join(", ").replace(/,\s*$/, "").trim();
  }
}

function formatReportingRestrictions(caseItem: CauseListCase): void {
  const restrictions = caseItem.reportingRestrictionDetail?.filter((r: string) => r.length > 0) || [];
  (caseItem as any).formattedReportingRestriction = restrictions.join(", ");
}

export async function renderCauseListData(jsonData: CauseListData, options: RenderOptions) {
  const location = await getLocationById(Number.parseInt(options.locationId, 10));
  const locationName = options.locale === "cy" && location?.welshName ? location.welshName : location?.name || jsonData.venue.venueName;

  const header = {
    locationName: locationName,
    addressLines: formatAddress(jsonData.venue.venueAddress),
    contentDate: formatContentDate(options.contentDate, options.locale),
    lastUpdated: formatPublicationDateTime(jsonData.document.publicationDate, options.locale)
  };

  const openJustice = {
    // The open justice statement must name the court resolved from the location table, not the
    // JSON venue name, so readers are told the court they can actually apply to observe at.
    venueName: locationName,
    email: jsonData.venue.venueContact?.venueEmail || "",
    phone: jsonData.venue.venueContact?.venueTelephone || ""
  };

  for (const courtList of jsonData.courtLists) {
    for (const courtRoom of courtList.courtHouse.courtRoom) {
      for (const session of courtRoom.session) {
        processSession(session);
      }
    }
  }

  return {
    header,
    openJustice,
    listData: jsonData
  };
}

function processSession(session: Session): void {
  (session as any).formattedJudiciaries = formatJudiciaries(session);

  for (const sitting of session.sittings) {
    calculateDuration(sitting);
    formatHearingChannel(sitting, session);

    for (const hearing of sitting.hearing) {
      for (const caseItem of hearing.case) {
        processParties(caseItem);
        formatReportingRestrictions(caseItem);
      }
    }
  }
}

type PartyField = (typeof PARTY_FIELDS)[number];
