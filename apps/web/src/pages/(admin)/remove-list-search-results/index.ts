import { LANGUAGE_LABELS, SENSITIVITY_LABELS } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationById } from "@hmcts/location";
import { getArtefactsByLocation } from "@hmcts/publication";
import { findAllListTypes } from "@hmcts/system-admin-pages";
import { saveSession } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const NO_DATE = "—";
const SORT_COLUMNS: readonly SortColumn[] = ["listType", "courtName", "contentDate", "language", "sensitivity"];
const SORT_ORDERS: readonly SortOrder[] = ["asc", "desc"];
const DEFAULT_SORT_COLUMN: SortColumn = "contentDate";
const DEFAULT_SORT_ORDER: SortOrder = "desc";

function formatDateString(date: Date): string {
  return date.toLocaleDateString("en-GB", { year: "numeric", month: "long", day: "numeric" });
}

// Display dates are optional on publications ingested via the inbound publication API.
function formatDateRangeString(from: Date | null, to: Date | null): string {
  return `${from ? formatDateString(from) : NO_DATE} to ${to ? formatDateString(to) : NO_DATE}`;
}

function parseSortQuery(query: Request["query"]): { sortBy: SortColumn; order: SortOrder } {
  const sortBy = SORT_COLUMNS.find((column) => column === query.sort) ?? DEFAULT_SORT_COLUMN;
  const order = SORT_ORDERS.find((value) => value === query.order) ?? DEFAULT_SORT_ORDER;
  return { sortBy, order };
}

function sortArtefacts(rows: ArtefactRow[], sortBy: SortColumn, order: SortOrder): ArtefactRow[] {
  return [...rows].sort((a, b) => {
    let comparison = 0;

    if (sortBy === "contentDate") {
      comparison = a.contentDateRaw.getTime() - b.contentDateRaw.getTime();
    } else {
      const aValue = a[sortBy].toLowerCase();
      const bValue = b[sortBy].toLowerCase();
      comparison = aValue.localeCompare(bValue);
    }

    return order === "asc" ? comparison : -comparison;
  });
}

async function buildArtefactRows(
  locationId: string,
  sortBy: SortColumn,
  order: SortOrder
): Promise<{ artefactRows: ArtefactRow[]; resultCount: number; courtName: string }> {
  const artefacts = await getArtefactsByLocation(locationId);
  const location = await getLocationById(Number.parseInt(locationId, 10));
  const courtName = location ? location.name : locationId;

  const listTypes = await findAllListTypes();
  const listTypeMap = new Map(listTypes.map((lt) => [lt.id, lt]));

  const artefactRows = sortArtefacts(
    artefacts.map((artefact) => {
      const listType = listTypeMap.get(artefact.listTypeId);
      const listTypeName = listType?.friendlyName || String(artefact.listTypeId);

      return {
        artefactId: artefact.artefactId,
        listType: listTypeName,
        courtName,
        contentDate: formatDateString(artefact.contentDate),
        contentDateRaw: artefact.contentDate,
        contentDateSortValue: artefact.contentDate.getTime(),
        displayDates: formatDateRangeString(artefact.displayFrom, artefact.displayTo),
        language: LANGUAGE_LABELS[artefact.language] || artefact.language,
        sensitivity: SENSITIVITY_LABELS[artefact.sensitivity] || artefact.sensitivity
      };
    }),
    sortBy,
    order
  );

  return { artefactRows, resultCount: artefacts.length, courtName };
}

const getHandler = async (req: Request, res: Response) => {
  const sessionData = req.session.removalData;
  if (!sessionData?.locationId) {
    return res.redirect("/remove-list-search");
  }

  const { sortBy, order } = parseSortQuery(req.query);

  const { artefactRows, resultCount } = await buildArtefactRows(sessionData.locationId, sortBy, order);

  res.render("remove-list-search-results/index", {
    pageTitle: en.pageTitle,
    heading: en.heading,
    subHeading: en.subHeading,
    showingResults: en.showingResults,
    resultsText: en.resultsText,
    noResults: en.noResults,
    tableHeaders: en.tableHeaders,
    continueButton: en.continueButton,
    artefactRows,
    resultCount,
    sortBy,
    order
  });
};

const postHandler = async (req: Request, res: Response) => {
  const sessionData = req.session.removalData;
  if (!sessionData?.locationId) {
    return res.redirect("/remove-list-search");
  }

  const selectedArtefacts = Array.isArray(req.body.artefacts) ? req.body.artefacts : req.body.artefacts ? [req.body.artefacts] : [];

  if (selectedArtefacts.length === 0) {
    const { sortBy, order } = parseSortQuery(req.query);

    const { artefactRows, resultCount } = await buildArtefactRows(sessionData.locationId, sortBy, order);

    return res.render("remove-list-search-results/index", {
      pageTitle: en.pageTitle,
      heading: en.heading,
      subHeading: en.subHeading,
      showingResults: en.showingResults,
      resultsText: en.resultsText,
      noResults: en.noResults,
      tableHeaders: en.tableHeaders,
      continueButton: en.continueButton,
      artefactRows,
      resultCount,
      sortBy,
      order,
      errors: [
        {
          text: en.errorNoSelection,
          href: "#artefacts"
        }
      ],
      errorSummaryTitle: en.errorSummaryTitle
    });
  }

  sessionData.selectedArtefacts = selectedArtefacts;

  await saveSession(req.session);

  res.redirect("/remove-list-confirmation");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), postHandler];

type SortColumn = "listType" | "courtName" | "contentDate" | "language" | "sensitivity";
type SortOrder = "asc" | "desc";

interface ArtefactRow {
  artefactId: string;
  listType: string;
  courtName: string;
  contentDate: string;
  contentDateRaw: Date;
  contentDateSortValue: number;
  displayDates: string;
  language: string;
  sensitivity: string;
}
