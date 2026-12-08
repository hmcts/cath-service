import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { validateCivilFamilyCauseList } from "@hmcts/civil-and-family-daily-cause-list";
import { validateCrownFirmList } from "@hmcts/crown-firm-list";
import { validateMagistratesPublicList } from "@hmcts/magistrates-public-list";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PAYLOAD_SHAPES, type PayloadShape } from "../src/payload-shapes.js";
import { writePayloads } from "./generate-payloads.js";

const VALIDATORS: Record<string, (data: unknown) => { isValid: boolean; errors: unknown[] }> = {
  CIVIL_AND_FAMILY_DAILY_CAUSE_LIST: validateCivilFamilyCauseList,
  CROWN_FIRM_PDDA_LIST: validateCrownFirmList,
  MAGISTRATES_PUBLIC_LIST: validateMagistratesPublicList
};

const MB = 1024 * 1024;

function shape(name: string): PayloadShape {
  const found = PAYLOAD_SHAPES.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no shape ${name}`);
  return found;
}

function caseNumbers(payload: Buffer): string[] {
  return payload.toString().match(/"caseNumber":"[^"]+"/g) ?? [];
}

let resourcesFolder: string;

beforeEach(async () => {
  resourcesFolder = await mkdtemp(path.join(tmpdir(), "perf-payloads-"));
});

afterEach(async () => {
  await rm(resourcesFolder, { recursive: true, force: true });
});

async function written(candidate: PayloadShape): Promise<Buffer> {
  await writePayloads([candidate], resourcesFolder);
  return readFile(path.join(resourcesFolder, candidate.file));
}

describe("writePayloads", () => {
  // The large shapes are left out: validating 50 MB takes longer than a unit test should, and they are the same builder
  const smallJsonShapes = PAYLOAD_SHAPES.filter((candidate) => candidate.format === "json" && "cases" in candidate.spec);

  it.each(smallJsonShapes.map((candidate) => [candidate.name, candidate] as const))(
    "should write a %s payload that passes its list type schema",
    async (_, candidate) => {
      // Act
      const payload = await written(candidate);

      // Assert
      const result = VALIDATORS[candidate.listType](JSON.parse(payload.toString()));
      expect(result.errors).toEqual([]);
      expect(result.isValid).toBe(true);
    }
  );

  it.each([2, 50, 100, 200])("should write a civil and family list with exactly %i cases", async (cases) => {
    // Act
    const payload = await written(shape(`civil-and-family-${cases}-cases`));

    // Assert
    expect(caseNumbers(payload)).toHaveLength(cases);
  });

  it("should size a payload given in bytes to at least its target", async () => {
    // Act
    const payload = await written(shape("civil-and-family-10mb"));

    // Assert
    expect(payload.length).toBeGreaterThanOrEqual(10 * MB);
    expect(payload.length).toBeLessThan(11 * MB);
  });

  it("should write a flat-file PDF of the target size with a PDF header and trailer", async () => {
    // Act
    const payload = await written(shape("flat-file-pdf"));

    // Assert
    expect(payload).toHaveLength(2 * MB);
    expect(payload.subarray(0, 8).toString()).toBe("%PDF-1.4");
    expect(payload.subarray(-6).toString()).toBe("%%EOF\n");
  });

  it("should write every shape to its own file when the directories do not exist yet", async () => {
    // Arrange
    const shapes = [shape("civil-and-family-2-cases"), shape("crown-firm-pdda"), shape("flat-file-pdf")];

    // Act
    await writePayloads(shapes, resourcesFolder);

    // Assert
    const sizes = await Promise.all(shapes.map(async (candidate) => (await readFile(path.join(resourcesFolder, candidate.file))).length));
    expect(sizes.every((size) => size > 0)).toBe(true);
  });

  it("should write nothing when given no shapes", async () => {
    // Act
    await writePayloads([], resourcesFolder);

    // Assert
    expect(await readdir(resourcesFolder)).toEqual([]);
  });

  it("should throw for a list type with no builder", async () => {
    // Arrange
    const unknown: PayloadShape = { ...shape("civil-and-family-2-cases"), listType: "UNKNOWN_LIST" };

    // Act & Assert
    await expect(writePayloads([unknown], resourcesFolder)).rejects.toThrow("No payload builder for list type UNKNOWN_LIST");
  });
});
