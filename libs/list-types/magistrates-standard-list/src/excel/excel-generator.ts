import { autoFitColumns, formatDdMmYyyyDate, sanitiseCellValue, saveExcelToStorage } from "@hmcts/list-types-common";
import ExcelJS from "exceljs";
import { cy as cyLocale } from "../locales/cy.js";
import { en as enLocale } from "../locales/en.js";
import type { MagistratesStandardList, RenderedCourtRoom, RenderedHearing, RenderedOffence } from "../models/types.js";
import { renderMagistratesStandardListData } from "../rendering/renderer.js";

const EMPTY_OFFENCE_COLUMNS = ["", "", "", "", "", "", "", "", ""];

interface ExcelGenerationOptions {
  artefactId: string;
  locationId: string;
  contentDate: Date;
  locale: string;
  jsonData: MagistratesStandardList;
}

interface ExcelGenerationResult {
  success: boolean;
  excelPath?: string;
  error?: string;
}

export async function generateMagistratesStandardListExcel(options: ExcelGenerationOptions): Promise<ExcelGenerationResult> {
  const { artefactId, locationId, contentDate, locale, jsonData } = options;

  try {
    const t = locale === "cy" ? cyLocale : enLocale;
    const cols = t.excelColumns;
    const formatDate = (date: string) => formatDdMmYyyyDate(date, locale);

    const { listData } = await renderMagistratesStandardListData(jsonData, { locale, locationId, contentDate });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(t.title);

    const headerRow = worksheet.addRow([
      cols.courtHouse,
      cols.lja,
      cols.courtRoom,
      cols.sittingAt,
      cols.name,
      cols.applicationParticulars,
      cols.dob,
      cols.age,
      cols.address,
      cols.prosecutingAuthorityName,
      cols.attendanceMethod,
      cols.reference,
      cols.applicationType,
      cols.asn,
      cols.hearingType,
      cols.panel,
      cols.reportingRestrictions,
      cols.offenceCode,
      cols.offenceTitle,
      cols.offenceDetails,
      cols.legislation,
      cols.maxPenalty,
      cols.plea,
      cols.dateOfPlea,
      cols.convictedOn,
      cols.adjournedFrom
    ]);
    headerRow.font = { bold: true };

    for (const row of buildRows(listData, formatDate, t.adjournedText)) {
      worksheet.addRow(row.map((value) => sanitiseCellValue(value)));
    }

    autoFitColumns(worksheet);

    const buffer = await workbook.xlsx.writeBuffer();
    const { excelPath } = await saveExcelToStorage(artefactId, Buffer.from(buffer));

    return { success: true, excelPath };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to generate MSL Excel: ${errorMessage}` };
  }
}

function buildRows(listData: RenderedCourtRoom[], formatDate: (date: string) => string, adjournedText: string): string[][] {
  return listData.flatMap((courtRoom) =>
    courtRoom.sittings.flatMap((sitting) =>
      sitting.hearings.flatMap((hearing) => {
        const hearingColumns = [
          courtRoom.courtHouseName,
          courtRoom.lja,
          courtRoom.courtRoomName,
          sitting.sittingHeading,
          ...buildHearingColumns(hearing, formatDate)
        ];

        if (hearing.offences.length === 0) {
          return [[...hearingColumns, ...EMPTY_OFFENCE_COLUMNS]];
        }
        return hearing.offences.map((offence) => [...hearingColumns, ...buildOffenceColumns(offence, formatDate, adjournedText)]);
      })
    )
  );
}

function buildHearingColumns(hearing: RenderedHearing, formatDate: (date: string) => string): string[] {
  return [
    hearing.partyInfo.name,
    hearing.applicationParticulars,
    formatDate(hearing.partyInfo.dob),
    hearing.partyInfo.age,
    hearing.partyInfo.address,
    hearing.prosecutingAuthority,
    hearing.attendanceMethod,
    hearing.reference,
    hearing.applicationType,
    hearing.partyInfo.asn,
    hearing.hearingType,
    hearing.panel,
    hearing.reportingRestriction ? hearing.reportingRestrictionDetails : ""
  ];
}

function buildOffenceColumns(offence: RenderedOffence, formatDate: (date: string) => string, adjournedText: string): string[] {
  return [
    offence.offenceCode,
    offence.offenceTitle,
    offence.offenceWording,
    offence.offenceLegislation,
    offence.offenceMaxPenalty,
    offence.plea,
    formatDate(offence.pleaDate),
    formatDate(offence.convictionDate),
    offence.adjournedDate ? `${formatDate(offence.adjournedDate)} - ${adjournedText}` : ""
  ];
}
