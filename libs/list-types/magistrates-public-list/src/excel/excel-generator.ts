import { autoFitColumns, sanitiseCellValue, saveExcelToStorage } from "@hmcts/list-types-common";
import ExcelJS from "exceljs";
import { cy as cyLocale } from "../locales/cy.js";
import { en as enLocale } from "../locales/en.js";
import { type MagistratesPublicListData, renderMagistratesPublicListData } from "../rendering/renderer.js";

const UNALLOCATED_COURT_ROOM = "to be allocated";

interface ExcelGenerationOptions {
  artefactId: string;
  locationId: string;
  contentDate: Date;
  locale: string;
  jsonData: MagistratesPublicListData;
}

interface ExcelGenerationResult {
  success: boolean;
  excelPath?: string;
  error?: string;
}

export async function generateMagistratesPublicListExcel(options: ExcelGenerationOptions): Promise<ExcelGenerationResult> {
  const { artefactId, locationId, contentDate, locale, jsonData } = options;

  try {
    const t = locale === "cy" ? cyLocale : enLocale;
    const cols = t.excelColumns;

    const { header, listData } = await renderMagistratesPublicListData(jsonData, { locationId, contentDate, locale });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(t.title);

    const headerRow = worksheet.addRow([
      cols.courtHouse,
      cols.courtRoom,
      cols.sittingAt,
      cols.urn,
      cols.name,
      cols.hearingType,
      cols.prosecutingAuthority,
      cols.offenceDetails,
      cols.reportingRestrictions
    ]);
    headerRow.font = { bold: true };

    for (const row of buildRows(listData, header.locationName, t.reportingRestrictionText)) {
      worksheet.addRow(row.map((value) => sanitiseCellValue(value)));
    }

    autoFitColumns(worksheet);

    const buffer = await workbook.xlsx.writeBuffer();
    const { excelPath } = await saveExcelToStorage(artefactId, Buffer.from(buffer));

    return { success: true, excelPath };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to generate MPL Excel: ${errorMessage}` };
  }
}

function buildRows(listData: MagistratesPublicListData, courtHouseName: string, reportingRestrictionText: string): string[][] {
  return listData.courtLists.flatMap((courtList) =>
    courtList.courtHouse.courtRoom.flatMap((courtRoom) =>
      courtRoom.session.flatMap((session) => {
        const courtRoomName = formatCourtRoomName(courtRoom.courtRoomName, session.formattedJudiciaries);
        return session.sittings.flatMap((sitting) =>
          sitting.hearing.flatMap((hearing) => buildHearingRows(hearing, [courtHouseName, courtRoomName, sitting.time ?? ""], reportingRestrictionText))
        );
      })
    )
  );
}

function formatCourtRoomName(courtRoomName: string, formattedJudiciaries: string | undefined): string {
  const isUnallocated = courtRoomName.trim().toLowerCase() === UNALLOCATED_COURT_ROOM;
  return formattedJudiciaries && !isUnallocated ? `${courtRoomName}: ${formattedJudiciaries}` : courtRoomName;
}

function buildHearingRows(hearing: HearingRendered, context: string[], reportingRestrictionText: string): string[][] {
  const caseRows = (hearing.case ?? []).map((caseItem) => [
    ...context,
    caseItem.caseUrn ?? "",
    caseItem.defendant ?? "",
    hearing.hearingType ?? "",
    caseItem.prosecutingAuthority ?? "",
    (caseItem.offences ?? []).join(", "),
    caseItem.reportingRestriction ? reportingRestrictionText : ""
  ]);

  const applicationRows = (hearing.application ?? []).map((application) => [
    ...context,
    application.applicationReference ?? "",
    application.defendant ?? "",
    "",
    application.prosecutingAuthority ?? "",
    (application.offences ?? []).join(", "),
    ""
  ]);

  return [...caseRows, ...applicationRows];
}

type HearingRendered =
  MagistratesPublicListData["courtLists"][number]["courtHouse"]["courtRoom"][number]["session"][number]["sittings"][number]["hearing"][number];
