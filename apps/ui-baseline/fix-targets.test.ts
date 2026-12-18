import { describe, expect, it } from "vitest";
import { type FixTarget, fixMarker, onlyFindings, pageLabel, slug, targetsInMarker } from "./fix-targets.js";

const finding = (id: string) => ({ id, area: "lists", category: "text", change: "changed", detail: id, pages: ["civil-daily en"] });
const CIVIL: FixTarget = {
  id: "CIVIL_DAILY_CAUSE_LIST",
  kind: "list-type",
  label: "CIVIL_DAILY_CAUSE_LIST",
  locales: ["en"],
  findings: [finding("f-a"), finding("f-b")]
};

describe("onlyFindings", () => {
  it("should keep every finding when none are given", () => {
    // Act
    const kept = onlyFindings([CIVIL], []);

    // Assert
    expect(kept).toEqual([CIVIL]);
  });

  it("should keep only the findings given", () => {
    // Act
    const kept = onlyFindings([CIVIL], ["f-b"]);

    // Assert
    expect(kept).toEqual([{ ...CIVIL, findings: [finding("f-b")] }]);
  });

  it("should throw for a finding the targets do not have", () => {
    // Act & Assert
    expect(() => onlyFindings([CIVIL], ["f-0000000000"])).toThrow("no finding f-0000000000 in what was asked for");
  });
});

describe("fixMarker", () => {
  it("should be read back to the targets it names", () => {
    // Arrange
    const body = `Fixes what the check found.\n\n${fixMarker("7d3f4c1e-2b6a-4f0e-9c8d-1a2b3c4d5e6f", ["CROWN_DAILY_LIST", "/search"])}\n`;

    // Act
    const targets = targetsInMarker(body);

    // Assert
    expect(targets).toEqual(["CROWN_DAILY_LIST", "/search"]);
  });

  it("should read no targets from a body without a marker", () => {
    // Act & Assert
    expect(targetsInMarker("A pull request")).toEqual([]);
    expect(targetsInMarker(null)).toEqual([]);
  });
});

describe("slug", () => {
  it("should make a branch name segment of a list type or a route", () => {
    // Act & Assert
    expect(slug("CIVIL_DAILY_CAUSE_LIST")).toBe("civil-daily-cause-list");
    expect(slug("/summary-of-publications")).toBe("summary-of-publications");
    expect(slug("/admin/upload-confirmation")).toBe("admin-upload-confirmation");
    expect(slug("/")).toBe("home");
    expect(slug("shared")).toBe("shared");
  });
});

describe("pageLabel", () => {
  it("should name a page by its capture, language and any state but the default", () => {
    // Act & Assert
    expect(pageLabel({ id: "civil-daily", locale: "cy", state: "default" })).toBe("civil-daily cy");
    expect(pageLabel({ id: "civil-daily", locale: "en", state: "mobile" })).toBe("civil-daily en (mobile)");
  });
});
