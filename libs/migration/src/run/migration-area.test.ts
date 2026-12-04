import { describe, expect, it } from "vitest";
import { runPagePath } from "./migration-area.js";

describe("runPagePath", () => {
  it.each([
    { area: "USERS", expected: "/migration-users-run/run-1" },
    { area: "REVERSE_USERS", expected: "/migration-reverse-users-run/run-1" },
    { area: "PUBLICATIONS", expected: undefined }
  ])("should give the run page of a $area run", ({ area, expected }) => {
    expect(runPagePath(area, "run-1")).toBe(expected);
  });
});
