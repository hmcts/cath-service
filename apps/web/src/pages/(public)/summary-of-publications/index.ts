import { getLocationById, getLocationMetadataByLocationId } from "@hmcts/location";
import { prisma } from "@hmcts/postgres-prisma";
import { filterPublicationsForSummary, type ListType } from "@hmcts/publication";
import { findAllListTypes } from "@hmcts/system-admin-pages";
import { getLocationMessages } from "@hmcts/user-communication";
import { formatDateAndLocale } from "@hmcts/web-core";
import type { Request, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const IAC_ORDER: Record<string, number> = {
  IAC_DAILY_LIST: 0,
  IAC_DAILY_LIST_ADDITIONAL_CASES: 1
};

export const GET = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;

  // Validate locationId presence
  const locationIdParam = req.query.locationId;
  if (!locationIdParam) {
    return res.redirect("/400");
  }

  // Validate locationId format
  const locationId = Number.parseInt(locationIdParam as string, 10);
  if (Number.isNaN(locationId)) {
    return res.redirect("/400");
  }

  // Fetch location
  const location = await getLocationById(locationId);
  if (!location) {
    return res.redirect("/400");
  }

  // Get location name based on locale
  const locationName = locale === "cy" ? location.welshName : location.name;
  const pageTitle = `${t.titlePrefix} ${locationName}${t.titleSuffix}`;

  // Query real artefacts from database, ordered by lastReceivedDate desc to get latest first
  const allArtefacts = await prisma.artefact.findMany({
    where: {
      locationId: locationId.toString(),
      listType: { isHidden: false },
      // A null display date means the window is unbounded at that end. Prisma excludes
      // NULL from lte/gte comparisons, so those rows need an explicit OR branch.
      AND: [{ OR: [{ displayFrom: null }, { displayFrom: { lte: new Date() } }] }, { OR: [{ displayTo: null }, { displayTo: { gte: new Date() } }] }]
    },
    orderBy: [{ lastReceivedDate: "desc" }]
  });

  // Fetch list types from database and create a map for quick lookup
  const dbListTypes = await findAllListTypes();
  const listTypeMap = new Map(dbListTypes.map((lt) => [lt.id, lt]));

  // Map database list types to the ListType interface for authorization
  const listTypes: ListType[] = dbListTypes.map((lt) => ({
    id: lt.id,
    provenance: lt.allowedProvenance,
    isNonStrategic: lt.isNonStrategic
  }));

  // Filter artefacts based on user metadata access rights
  // System admins see all publications; CTSC/Local admins see only PUBLIC; verified users see based on provenance
  const artefacts = filterPublicationsForSummary(req.user, allArtefacts, listTypes);

  // Map list types and format dates
  const publicationsWithDetails = artefacts.map((artefact: (typeof artefacts)[number]) => {
    const listType = listTypeMap.get(artefact.listTypeId);
    const listTypeName = locale === "cy" ? listType?.welshFriendlyName || "Unknown" : listType?.friendlyName || "Unknown";

    // Get language label based on publication language
    const languageLabel = artefact.language === "ENGLISH" ? t.languageEnglish : t.languageWelsh;

    const formattedDate = formatDateAndLocale(artefact.contentDate.toISOString(), locale);
    const weekCommencingText = listType?.name?.includes("WEEKLY_HEARING_LIST") ? ` ${t.forWeekCommencing}` : "";
    const displayName = `${listTypeName}${weekCommencingText} ${formattedDate}`;

    return {
      id: artefact.artefactId,
      listTypeName,
      name: listType?.name ?? "",
      listTypeId: artefact.listTypeId,
      contentDate: artefact.contentDate,
      language: artefact.language,
      formattedDate,
      displayName,
      languageLabel,
      urlPath: listType?.url,
      isFlatFile: artefact.isFlatFile,
      locationId: artefact.locationId
    };
  });

  // Deduplicate: keep only the latest publication for each unique combination of list type, content date, and language
  const seen = new Set<string>();
  const uniquePublications = publicationsWithDetails.filter((pub: (typeof publicationsWithDetails)[number]) => {
    const key = `${pub.listTypeId}-${pub.contentDate.toISOString()}-${pub.language}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });

  // Sort by list name, then by content date descending, then by language
  uniquePublications.sort((a: (typeof uniquePublications)[number], b: (typeof uniquePublications)[number]) => {
    // IAC Daily List must always appear before its Additional Cases list, regardless
    // of publish order or locale. Keyed on the stable list-type name, so no other
    // list type's ordering is affected.
    if (a.name in IAC_ORDER && b.name in IAC_ORDER) {
      return IAC_ORDER[a.name] - IAC_ORDER[b.name];
    }
    // First sort by list name
    if (a.listTypeName !== b.listTypeName) {
      return a.listTypeName.localeCompare(b.listTypeName);
    }
    // Then by date descending (newest first)
    const dateComparison = new Date(b.contentDate).getTime() - new Date(a.contentDate).getTime();
    if (dateComparison !== 0) {
      return dateComparison;
    }
    // Finally by language
    return a.language.localeCompare(b.language);
  });

  // Fetch location metadata for caution and no-list messages, and the venue and jurisdiction banner messages
  const [locationMetadata, locationMessages] = await Promise.all([getLocationMetadataByLocationId(locationId), getLocationMessages(location, locale)]);

  // Determine which messages to display based on locale
  const cautionMessage = locale === "cy" ? locationMetadata?.welshCautionMessage : locationMetadata?.cautionMessage;
  const noListMessage = locale === "cy" ? locationMetadata?.welshNoListMessage : locationMetadata?.noListMessage;

  const communicationMessages = [...(res.locals.communicationMessages ?? []), ...locationMessages];

  res.render("summary-of-publications/index", {
    en,
    cy,
    title: pageTitle,
    noPublicationsMessage: t.noPublicationsMessage,
    selectListMessage: t.selectListMessage,
    publications: uniquePublications,
    cautionMessage,
    noListMessage,
    factLinkText: t.factLinkText,
    factLinkUrl: t.factLinkUrl,
    factAdditionalText: t.factAdditionalText,
    communicationMessages
  });
};
