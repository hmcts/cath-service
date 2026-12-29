import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

// Admin and System Admin pages are internal staff tools and are English only (issue #1946)
const ENGLISH_ONLY_DIRS = ["apps/web/src/pages/(admin)", "apps/web/src/pages/(system-admin)", "libs/system-admin-pages/src", "libs/admin-pages/src"];

const WELSH_FILE_PATTERN = /(^|-)cy\.ts$/;
const WELSH_IMPORT_PATTERN = /from\s+["'][^"']*(\/|-)cy\.js["']/;

describe("guard: Admin and System Admin pages are English only", () => {
  const sourceFiles = ENGLISH_ONLY_DIRS.flatMap(listSourceFiles);

  it("should scan at least one source file", () => {
    expect(sourceFiles.length).toBeGreaterThan(0);
  });

  it("should contain no Welsh content files", () => {
    const violations = sourceFiles.filter((file) => WELSH_FILE_PATTERN.test(path.basename(file)));

    expect(violations).toEqual([]);
  });

  it("should not import Welsh content files", () => {
    const violations = sourceFiles.filter((file) => WELSH_IMPORT_PATTERN.test(readFileSync(path.join(REPO_ROOT, file), "utf-8")));

    expect(violations).toEqual([]);
  });
});

function listSourceFiles(relativeDir: string): string[] {
  const absoluteDir = path.join(REPO_ROOT, relativeDir);
  if (!existsSync(absoluteDir)) return [];

  return readdirSync(absoluteDir, { recursive: true, encoding: "utf-8" })
    .filter((file) => file.endsWith(".ts") && !file.includes("node_modules"))
    .map((file) => path.join(relativeDir, file));
}
