import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Papa from "papaparse";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONVERTER = path.join(__dirname, "convert-og-reference-data.ts");
const OG_HEADERS = [
  "CONTACT NO",
  "COURT DESC",
  "EMAIL",
  "JURISDICTION",
  "JURISDICTION TYPE",
  "P&I ID",
  "PROVENANCE",
  "PROVENANCE LOCATION ID",
  "PROVENANCE LOCATION TYPE",
  "REGION",
  "WELSH COURT DESC",
  "WELSH JURISDICTION",
  "WELSH JURISDICTION TYPE",
  "WELSH REGION"
];

describe("convert-og-reference-data", () => {
  let workDir: string;

  beforeEach(() => {
    workDir = mkdtempSync(path.join(tmpdir(), "og-reference-data-"));
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it("should keep OG location IDs and write the reference data upload format", () => {
    // Arrange
    const input = [
      buildOgRow({ "P&I ID": "3", "COURT DESC": "Oxford Combined Court Centre", "JURISDICTION TYPE": "Civil Court; Crown Court", PROVENANCE: "SNL" }),
      buildOgRow({ "P&I ID": "3", "COURT DESC": "Oxford Combined Court Centre", PROVENANCE: "PDDA", "PROVENANCE LOCATION ID": "445" })
    ];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.status).toBe(0);
    expect(result.rows).toEqual([
      {
        LOCATION_ID: "3",
        LOCATION_NAME: "Oxford Combined Court Centre",
        WELSH_LOCATION_NAME: "Llys Prawf",
        EMAIL: "court@example.com",
        CONTACT_NO: "01234 567890",
        SUB_JURISDICTION_NAME: "Civil Court;Crown Court",
        REGION_NAME: "South East",
        PROVENANCE: "SNL;PDDA",
        PROVENANCE_LOCATION_ID: "100;445",
        PROVENANCE_LOCATION_TYPE: "VENUE;VENUE"
      }
    ]);
  });

  it("should normalise OG region, sub-jurisdiction and provenance type names", () => {
    // Arrange
    const input = [
      buildOgRow({
        REGION: "Wales and South West; Nothern Ireland",
        "JURISDICTION TYPE": "Residential Property Tribunal",
        "PROVENANCE LOCATION TYPE": "owning hearing location"
      })
    ];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.rows[0].REGION_NAME).toBe("Wales;South West;Northern Ireland");
    expect(result.rows[0].SUB_JURISDICTION_NAME).toBe("First-tier Tribunal (Property Chamber) - Residential Property Division");
    expect(result.rows[0].PROVENANCE_LOCATION_TYPE).toBe("OWNING_HEARING_LOCATION");
  });

  it("should add the Employment Tribunal sub-jurisdiction to a court named Employment Tribunal and report it", () => {
    // Arrange
    const input = [buildOgRow({ "P&I ID": "310", "COURT DESC": "Manchester Employment Tribunal", "JURISDICTION TYPE": "Civil Court; Family Court" })];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.rows[0].SUB_JURISDICTION_NAME).toBe("Civil Court;Family Court;Employment Tribunal");
    expect(result.report).toContain("## Deliberate deviations from OG: Employment Tribunal sub-jurisdiction added (1)");
    expect(result.report).toContain("- 310 — Manchester Employment Tribunal (OG: Civil Court; Family Court)");
  });

  it("should not add Employment Tribunal twice or to other courts", () => {
    // Arrange
    const input = [
      buildOgRow({ "P&I ID": "1", "COURT DESC": "Leeds Employment Tribunal", "JURISDICTION TYPE": "Employment Tribunal", "PROVENANCE LOCATION ID": "1" }),
      buildOgRow({ "P&I ID": "2", "COURT DESC": "Leeds Crown Court", "JURISDICTION TYPE": "Crown Court", "PROVENANCE LOCATION ID": "2" })
    ];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.rows.map((row) => row.SUB_JURISDICTION_NAME)).toEqual(["Employment Tribunal", "Crown Court"]);
    expect(result.report).toContain("Employment Tribunal sub-jurisdiction added (0)");
  });

  it("should exclude a location with no valid reference and list it in the report", () => {
    // Arrange
    const input = [
      buildOgRow({ "P&I ID": "10", "COURT DESC": "Sutton Social Security and Child Support", PROVENANCE: "ListAssist", "PROVENANCE LOCATION ID": "10" }),
      buildOgRow({ "P&I ID": "11", "COURT DESC": "Kept Court", "PROVENANCE LOCATION ID": "11" })
    ];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.rows.map((row) => row.LOCATION_ID)).toEqual(["11"]);
    expect(result.report).toContain("## Excluded locations (1)");
    expect(result.report).toContain("- 10 — Sutton Social Security and Child Support (no valid reference)");
  });

  it("should drop a shared reference from every location except its owner", () => {
    // Arrange
    const input = [
      buildOgRow({ "P&I ID": "9", "COURT DESC": "Single Justice Procedure", PROVENANCE: "COMMON_PLATFORM", "PROVENANCE LOCATION ID": "0" }),
      buildOgRow({ "P&I ID": "195", "COURT DESC": "Maidstone Magistrates' Court", PROVENANCE: "COMMON_PLATFORM", "PROVENANCE LOCATION ID": "0" }),
      buildOgRow({ "P&I ID": "195", "COURT DESC": "Maidstone Magistrates' Court", PROVENANCE: "SNL", "PROVENANCE LOCATION ID": "195" })
    ];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.rows.map((row) => [row.LOCATION_ID, row.PROVENANCE, row.PROVENANCE_LOCATION_ID])).toEqual([
      ["9", "COMMON_PLATFORM", "0"],
      ["195", "SNL", "195"]
    ]);
    expect(result.report).toContain("- 195 — Maidstone Magistrates' Court: COMMON_PLATFORM::0 (duplicate — kept on 9)");
  });

  it("should fail without writing a CSV when two kept locations share a reference with no owner", () => {
    // Arrange
    const input = [buildOgRow({ "P&I ID": "1", "COURT DESC": "Court One" }), buildOgRow({ "P&I ID": "2", "COURT DESC": "Court Two" })];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("SNL::100 is on locations 1 and 2");
    expect(result.isOutputWritten).toBe(false);
  });

  it("should fail on an unknown provenance location type", () => {
    // Arrange
    const input = [buildOgRow({ "PROVENANCE LOCATION TYPE": "building" })];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('unknown provenance location type "building"');
  });

  it.each(["9a", "NaN", "", "3.5"])("should fail without writing a CSV when an OG location ID is %j", (rawId) => {
    // Arrange
    const input = [buildOgRow({ "P&I ID": rawId })];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`OG location ID "${rawId}" is not an integer`);
    expect(result.isOutputWritten).toBe(false);
  });

  it.each([
    ["COURT DESC", "Oxford Combined Court Centre", "Oxford Crown Court"],
    ["WELSH COURT DESC", "Llys Prawf", "Llys Arall"],
    ["EMAIL", "court@example.com", "other@example.com"],
    ["CONTACT NO", "01234 567890", "09876 543210"]
  ])("should fail without writing a CSV when rows for one OG location disagree on %s", (field, first, second) => {
    // Arrange
    const input = [
      buildOgRow({ "P&I ID": "3", [field]: first }),
      buildOgRow({ "P&I ID": "3", [field]: second, PROVENANCE: "PDDA", "PROVENANCE LOCATION ID": "445" })
    ];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`OG location 3: rows disagree on ${field}: "${first}", "${second}"`);
    expect(result.isOutputWritten).toBe(false);
  });

  it("should treat rows whose fields differ only by surrounding spaces as agreeing", () => {
    // Arrange
    const input = [
      buildOgRow({ "P&I ID": "3", EMAIL: "court@example.com" }),
      buildOgRow({ "P&I ID": "3", EMAIL: " court@example.com ", PROVENANCE: "PDDA", "PROVENANCE LOCATION ID": "445" })
    ];

    // Act
    const result = runConverter(input);

    // Assert
    expect(result.status).toBe(0);
    expect(result.rows.map((row) => [row.LOCATION_ID, row.EMAIL])).toEqual([["3", "court@example.com"]]);
  });

  it("should print usage and exit 1 when paths are missing", () => {
    // Act
    const result = spawnSync(process.execPath, ["--import", "tsx", CONVERTER], { encoding: "utf8" });

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Usage: tsx convert-og-reference-data.ts <og-export.csv> <output.csv> <report.md>");
  });

  function runConverter(ogRows: Record<string, string>[]) {
    const inputPath = path.join(workDir, "og.csv");
    const outputPath = path.join(workDir, "out.csv");
    const reportPath = path.join(workDir, "report.md");
    writeFileSync(inputPath, `﻿${Papa.unparse({ fields: OG_HEADERS, data: ogRows }, { quotes: true })}`);

    const result = spawnSync(process.execPath, ["--import", "tsx", CONVERTER, inputPath, outputPath, reportPath], { encoding: "utf8" });
    const rows = result.status === 0 ? Papa.parse<Record<string, string>>(readFileSync(outputPath, "utf8"), { header: true, skipEmptyLines: true }).data : [];
    const report = result.status === 0 ? readFileSync(reportPath, "utf8") : "";
    return { status: result.status, stderr: result.stderr, rows, report, isOutputWritten: existsSync(outputPath) };
  }
});

function buildOgRow(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    "CONTACT NO": "01234 567890",
    "COURT DESC": "Test Court",
    EMAIL: "court@example.com",
    JURISDICTION: "Civil",
    "JURISDICTION TYPE": "Civil Court",
    "P&I ID": "1",
    PROVENANCE: "SNL",
    "PROVENANCE LOCATION ID": "100",
    "PROVENANCE LOCATION TYPE": "venue",
    REGION: "South East",
    "WELSH COURT DESC": "Llys Prawf",
    "WELSH JURISDICTION": "Sifil",
    "WELSH JURISDICTION TYPE": "Llys Sifil",
    "WELSH REGION": "De-ddwyrain Lloegr",
    ...overrides
  };
}
