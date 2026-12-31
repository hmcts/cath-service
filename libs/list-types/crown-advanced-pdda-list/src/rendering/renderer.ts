import { formatCrownLastUpdated, formatPddaDefendantName } from "@hmcts/list-types-common";
import { getLocationById } from "@hmcts/location";
import { DateTime } from "luxon";
import { formatShortDate } from "../date-formatting.js";
import type {
  CrownAdvanceCaseRow,
  CrownAdvanceListData,
  GroupedHearingCategory,
  PddaCase,
  PddaCourtListEntry,
  PddaDefendant,
  RenderOptions
} from "../models/types.js";

export const TO_BE_ALLOCATED_KEY = "TO_BE_ALLOCATED";
const CUSTODY_STATUSES = new Set(["On remand", "In custody", "In care"]);

export async function renderCrownAdvanceListData(jsonData: CrownAdvanceListData, options: RenderOptions) {
  const { WarnedList } = jsonData;
  const location = await getLocationById(Number.parseInt(options.locationId, 10));
  const locationName = options.locale === "cy" && location?.welshName ? location.welshName : location?.name || WarnedList.CrownCourt.CourtHouseName;

  const header = {
    locationName,
    addressLines: formatAddress(WarnedList.CrownCourt.CourtHouseAddress),
    dateRange: formatDateRange(WarnedList.ListHeader.StartDate, WarnedList.ListHeader.EndDate, options.locale),
    lastUpdated: WarnedList.ListHeader.PublishedTime ? formatCrownLastUpdated(WarnedList.ListHeader.PublishedTime, options.locale) : "",
    version: WarnedList.ListHeader.Version || ""
  };

  const openJustice = {
    venueName: WarnedList.CrownCourt.CourtHouseName,
    email: "",
    phone: WarnedList.CrownCourt.CourtHouseTelephone || ""
  };

  return { header, openJustice, groupedCategories: groupCasesByCategory(WarnedList.CourtLists) };
}

function formatDateRange(startDate: string | undefined, endDate: string | undefined, locale: string): string {
  const formattedStart = startDate ? formatLongDate(startDate, locale) : "";
  const formattedEnd = endDate ? formatLongDate(endDate, locale) : "";
  if (formattedStart && formattedEnd) {
    const dateSeparator = locale === "cy" ? "i" : "to";
    return `${formattedStart} ${dateSeparator} ${formattedEnd}`;
  }
  return formattedStart || formattedEnd || "";
}

// Map insertion order is the display order of the categories. The to-be-allocated
// category is registered as soon as a WithoutFixedDate entry is seen, even before it has cases.
function groupCasesByCategory(courtLists: CrownAdvanceListData["WarnedList"]["CourtLists"]): GroupedHearingCategory[] {
  const categoryMap = new Map<string, CrownAdvanceCaseRow[]>();

  for (const courtList of courtLists) {
    for (const entry of courtList.WithFixedDate ?? []) {
      for (const { caseItem, fixedDate, hearing } of expandHearings(entry)) {
        addToCategory(categoryMap, hearing?.HearingDescription || "", processCase(caseItem, fixedDate, hearing));
      }
    }

    for (const entry of courtList.WithoutFixedDate ?? []) {
      addToCategory(categoryMap, TO_BE_ALLOCATED_KEY);
      for (const { caseItem, fixedDate, hearing } of expandHearings(entry)) {
        addToCategory(categoryMap, TO_BE_ALLOCATED_KEY, processCase(caseItem, fixedDate, hearing));
      }
    }
  }

  for (const cases of categoryMap.values()) {
    cases.sort((a, b) => fixedForTime(a.fixedFor) - fixedForTime(b.fixedFor));
  }

  return [...categoryMap.entries()].filter(([, cases]) => cases.length > 0).map(([category, cases]) => ({ category, cases }));
}

// A case with no hearings still produces one row, with no hearing attached.
function expandHearings(entry: PddaCourtListEntry): HearingRow[] {
  return (entry.Fixture ?? []).flatMap((fixture) =>
    (fixture.Cases ?? []).flatMap((caseItem) => {
      const hearings = caseItem.Hearing ?? [];
      const iterations = hearings.length > 0 ? hearings : [undefined];
      return iterations.map((hearing) => ({ caseItem, fixedDate: fixture.FixedDate, hearing }));
    })
  );
}

function addToCategory(categoryMap: Map<string, CrownAdvanceCaseRow[]>, category: string, row?: CrownAdvanceCaseRow): void {
  const cases = categoryMap.get(category) ?? [];
  if (!categoryMap.has(category)) categoryMap.set(category, cases);
  if (row) cases.push(row);
}

function fixedForTime(fixedFor: string): number {
  return fixedFor ? new Date(fixedFor.split("/").reverse().join("-")).getTime() : 0;
}

function formatAddress(address: CrownAdvanceListData["WarnedList"]["CrownCourt"]["CourtHouseAddress"]): string[] {
  if (!address) return [];
  const parts: string[] = [];
  for (const line of address.Line ?? []) {
    if (line && line.length > 0) parts.push(line);
  }
  if (address.PostCode && address.PostCode.length > 0) parts.push(address.PostCode);
  return parts;
}

function formatLongDate(dateStr: string | undefined, locale: string): string {
  if (!dateStr) return "";
  const localeCode = locale === "cy" ? "cy-GB" : "en-GB";
  const dt = DateTime.fromISO(dateStr);
  if (!dt.isValid) return dateStr;
  return dt.toJSDate().toLocaleDateString(localeCode, { day: "numeric", month: "long", year: "numeric" });
}

function formatDefendantName(defendant: PddaDefendant): string {
  return formatPddaDefendantName(defendant.PersonalDetails);
}

function isDefendantInCustody(defendant: PddaDefendant): boolean {
  return CUSTODY_STATUSES.has(defendant.PersonalDetails.CustodyStatus ?? "");
}

function processCase(caseItem: PddaCase, fixedDate: string | undefined, hearing: Hearing | undefined): CrownAdvanceCaseRow {
  const defendants = caseItem.Defendants ?? [];
  const names = defendants.map(formatDefendantName).filter((n) => n.length > 0);
  const inCustody = defendants.some(isDefendantInCustody);
  const linkedCases = (caseItem.LinkedCases ?? []).map((lc) => lc.CaseNumber ?? "").filter((n) => n.length > 0);

  return {
    fixedFor: formatShortDate(fixedDate),
    caseNumber: caseItem.CaseNumberCaTH ?? caseItem.CaseNumber ?? "",
    defendants: names.join(", "),
    prosecutingAuthority: caseItem.Prosecution?.ProsecutingAuthority ?? "",
    linkedCases: linkedCases.join(", "),
    listingNotes: hearing?.ListNote ?? "",
    isInCustody: inCustody
  };
}

type Hearing = NonNullable<PddaCase["Hearing"]>[0];

interface HearingRow {
  caseItem: PddaCase;
  fixedDate: string | undefined;
  hearing: Hearing | undefined;
}
