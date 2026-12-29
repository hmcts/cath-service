import { describe, expect, it } from "vitest";
import { formatSize } from "./size-formatting.js";

const UNITS = ["bytes", "KB", "MB", "GB"];

describe("formatSize", () => {
  it.each([
    [0, "0 bytes"],
    [512, "512 bytes"],
    [1536, "1.5 KB"],
    [5 * 1024 ** 2, "5.0 MB"],
    [3 * 1024 ** 4, "3072.0 GB"]
  ])("should format %d as %s", (bytes, expected) => {
    expect(formatSize(bytes, UNITS)).toBe(expected);
  });
});
