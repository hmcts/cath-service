import type ExcelJS from "exceljs";

// The same colours as the locations comparison workbook, so every migration spreadsheet reads the same way
export const WORKBOOK_FILLS = {
  added: "FFC6EFCE",
  changed: "FFFFEB9C",
  differs: "FFBDD7EE",
  failed: "FFFFC7CE",
  removed: "FFFFC7CE",
  skipped: "FFD9D9D9"
} as const;

export function fillCells<T extends string>(row: ExcelJS.Row, columns: readonly T[], filled: readonly T[], argb: string): void {
  for (const column of filled) {
    row.getCell(columns.indexOf(column) + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
  }
}
