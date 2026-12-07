import { describe, expect, it } from "vitest";
import { splitOgList, toOgLocationCsvHeader } from "./og-location-csv.js";

describe("og-location-csv", () => {
  describe("toOgLocationCsvHeader", () => {
    it.each([
      ["P&I ID", "P&I ID"],
      ["Court Desc", "COURT DESC"],
      [" contact no ", "CONTACT NO"],
      ["\uFEFFP&I ID", "P&I ID"]
    ])("should normalise %j to %j", (header, expected) => {
      // Act & Assert
      expect(toOgLocationCsvHeader(header)).toBe(expected);
    });
  });

  describe("splitOgList", () => {
    it("should split on semicolons, trimming items and dropping blanks", () => {
      // Act & Assert
      expect(splitOgList("South East; London;; ")).toEqual(["South East", "London"]);
    });

    it("should return an empty list for a blank or missing value", () => {
      // Act & Assert
      expect(splitOgList("")).toEqual([]);
      expect(splitOgList(undefined)).toEqual([]);
    });
  });
});
