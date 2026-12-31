import { formatContentDate, formatCrownLastUpdated, formatPddaCitizenName, formatPddaDefendantName, formatPddaSittingTime } from "@hmcts/list-types-common";
import { getLocationById } from "@hmcts/location";
import { DateTime } from "luxon";
import type {
  CrownFirmCaseRendered,
  CrownFirmDaySitting,
  CrownFirmGroupedDay,
  CrownFirmHearingRendered,
  CrownFirmListData,
  PddaCourtHouse,
  PddaDefendant,
  PddaJudiciary,
  RenderOptions
} from "../models/types.js";

export async function renderCrownFirmListData(jsonData: CrownFirmListData, options: RenderOptions) {
  const { FirmList } = jsonData;
  const location = await getLocationById(Number.parseInt(options.locationId, 10));
  const locationName = options.locale === "cy" && location?.welshName ? location.welshName : location?.name || FirmList.CrownCourt.CourtHouseName;

  const publishedTime = FirmList.ListHeader.PublishedTime;
  const lastUpdated = publishedTime ? formatCrownLastUpdated(publishedTime, options.locale) : "";

  const startDate = FirmList.ListHeader.StartDate;
  const endDate = FirmList.ListHeader.EndDate;

  const formattedStart = startDate ? formatContentDate(new Date(startDate), options.locale) : formatContentDate(options.contentDate, options.locale);
  const formattedEnd = endDate ? formatContentDate(new Date(endDate), options.locale) : "";
  const dateSeparator = options.locale === "cy" ? "i" : "to";
  const contentDate = formattedEnd ? `${formattedStart} ${dateSeparator} ${formattedEnd}` : formattedStart;

  const header = {
    locationName,
    addressLines: formatAddress(FirmList.CrownCourt),
    contentDate,
    lastUpdated,
    version: FirmList.ListHeader.Version || ""
  };

  const openJustice = {
    venueName: FirmList.CrownCourt.CourtHouseName,
    email: "",
    phone: FirmList.CrownCourt.CourtHouseTelephone || ""
  };

  const groupedListData = buildGroupedListData(jsonData, options.locale);

  return { header, openJustice, listData: null, groupedListData };
}

function formatAddress(court: CrownFirmListData["FirmList"]["CrownCourt"]): string[] {
  const parts: string[] = [];
  const addr = court.CourtHouseAddress;
  if (!addr) return parts;
  for (const line of addr.Line ?? []) {
    if (line) parts.push(line);
  }
  if (addr.PostCode) parts.push(addr.PostCode);
  return parts;
}

function formatSittingDate(dateStr: string, locale: string): string {
  const localeCode = locale === "cy" ? "cy-GB" : "en-GB";
  const dt = DateTime.fromISO(dateStr);
  if (!dt.isValid) return dateStr;
  const weekday = dt.toJSDate().toLocaleDateString(localeCode, { weekday: "long" });
  const date = dt.toJSDate().toLocaleDateString(localeCode, { day: "numeric", month: "long", year: "numeric" });
  return `${weekday} ${date}`;
}

function formatCourtHouseInfo(courtHouse: PddaCourtHouse) {
  const addressLines: string[] = [];
  for (const line of courtHouse.CourtHouseAddress?.Line ?? []) {
    if (line) addressLines.push(line);
  }
  if (courtHouse.CourtHouseAddress?.PostCode) {
    addressLines.push(courtHouse.CourtHouseAddress.PostCode);
  }
  return {
    name: courtHouse.CourtHouseName,
    addressLines,
    phone: courtHouse.CourtHouseTelephone || ""
  };
}

function formatJudiciary(judiciary: PddaJudiciary): string {
  const names: string[] = [];
  const judge = formatPddaCitizenName(judiciary.Judge).trim();
  if (judge) names.push(judge);
  for (const justice of judiciary.Justice ?? []) {
    const name = formatPddaCitizenName(justice).trim();
    if (name) names.push(name);
  }
  return names.join(", ");
}

function formatDefendantName(defendant: PddaDefendant): string {
  return formatPddaDefendantName(defendant.PersonalDetails);
}

function extractRepresentative(defendants: PddaDefendant[]): string {
  return defendants
    .flatMap((defendant) => defendant.Counsel ?? [])
    .flatMap((counsel) => counsel.Solicitor ?? [])
    .map(formatSolicitorName)
    .filter(Boolean)
    .join(", ");
}

function formatSolicitorName(solicitor: Solicitor): string {
  const organisationName = solicitor.Party?.Organisation?.OrganisationName;
  if (organisationName) return organisationName;

  const personName = solicitor.Party?.Person?.PersonalDetails?.Name;
  return personName ? formatPddaCitizenName(personName) : "";
}

function renderHearing(hearing: NonNullable<CrownFirmListData["FirmList"]["CourtLists"][0]["Sittings"][0]["Hearings"]>[0]): CrownFirmHearingRendered {
  const defendants = hearing.Defendants ?? [];
  const caseRendered: CrownFirmCaseRendered = {
    caseNumber: hearing.CaseNumberCaTH || hearing.CaseNumber,
    timeMarkingNote: hearing.TimeMarkingNote || "",
    prosecutingAuthority: hearing.Prosecution?.ProsecutingAuthority || "",
    listingNotes: hearing.ListNote || "",
    defendants: defendants.map(formatDefendantName).filter(Boolean).join(", "),
    representative: extractRepresentative(defendants),
    formattedReportingRestriction: ""
  };

  return {
    displayHearingType: hearing.HearingDetails.HearingDescription || hearing.HearingDetails.HearingType || "",
    case: [caseRendered]
  };
}

function buildGroupedListData(jsonData: CrownFirmListData, locale: string): CrownFirmGroupedDay[] {
  const dayMap = new Map<string, { courtHouseInfo: ReturnType<typeof formatCourtHouseInfo>; sittings: CrownFirmDaySitting[] }>();

  for (const courtList of jsonData.FirmList.CourtLists) {
    const day = formatSittingDate(courtList.SittingDate, locale);
    const courtHouseInfo = formatCourtHouseInfo(courtList.CourtHouse);

    for (const sitting of courtList.Sittings) {
      const daySitting: CrownFirmDaySitting = {
        courtRoomName: String(sitting.CourtRoomNumber),
        formattedJudiciaries: formatJudiciary(sitting.Judiciary),
        time: formatPddaSittingTime(sitting.SittingAt),
        hearing: (sitting.Hearings ?? []).map(renderHearing)
      };

      const existing = dayMap.get(day);
      if (existing) {
        existing.sittings.push(daySitting);
      } else {
        dayMap.set(day, { courtHouseInfo, sittings: [daySitting] });
      }
    }
  }

  return Array.from(dayMap.entries()).map(([day, data]) => ({ day, courtHouseInfo: data.courtHouseInfo, sittings: data.sittings }));
}

type Solicitor = NonNullable<NonNullable<PddaDefendant["Counsel"]>[number]["Solicitor"]>[number];
