import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONVERTER = path.join(__dirname, "convert-og-reference-data.ts");
const OG_CSV = [
  '"CONTACT NO","COURT DESC","EMAIL","JURISDICTION TYPE","P&I ID","PROVENANCE","PROVENANCE LOCATION ID","PROVENANCE LOCATION TYPE","REGION","WELSH COURT DESC"',
  '"01234 567890","Test Court","court@example.com","Civil Court","1","SNL","100","venue","South East","Llys Prawf"'
].join("\n");

describe("convert-og-reference-data CLI", () => {
  let workDir: string;

  beforeEach(() => {
    workDir = mkdtempSync(path.join(tmpdir(), "og-reference-data-cli-"));
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it("should write the CSV and report and exit 0 when given valid paths", () => {
    // Arrange
    const inputPath = path.join(workDir, "og.csv");
    const outputPath = path.join(workDir, "out.csv");
    const reportPath = path.join(workDir, "report.md");
    writeFileSync(inputPath, OG_CSV);

    // Act
    const result = runCli([inputPath, outputPath, reportPath]);

    // Assert
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("1 OG locations -> 1 written");
    expect(existsSync(outputPath)).toBe(true);
    expect(existsSync(reportPath)).toBe(true);
  });

  it("should print the error and exit 1 when the conversion fails", () => {
    // Arrange
    const inputPath = path.join(workDir, "og.csv");
    writeFileSync(inputPath, OG_CSV.replace('"1","SNL"', '"9a","SNL"'));

    // Act
    const result = runCli([inputPath, path.join(workDir, "out.csv"), path.join(workDir, "report.md")]);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('OG location ID "9a" is not an integer');
  });

  it("should print usage and exit 1 when paths are missing", () => {
    // Act
    const result = runCli([]);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Usage: tsx convert-og-reference-data.ts <og-export.csv> <output.csv> <report.md>");
  });
});

function runCli(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", CONVERTER, ...args], { encoding: "utf8" });
}
