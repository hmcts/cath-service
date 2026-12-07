import { describe, expect, it } from "vitest";
import { stripTrailingSlashes } from "./trailing-slashes.js";

describe("stripTrailingSlashes", () => {
  it.each([
    ["api://app-id", "api://app-id"],
    ["api://app-id/", "api://app-id"],
    ["api://app-id///", "api://app-id"],
    ["/base/path//", "/base/path"],
    ["/", ""],
    ["///", ""],
    ["", ""]
  ])("should turn %j into %j", (value, expected) => {
    // Act
    const result = stripTrailingSlashes(value);

    // Assert
    expect(result).toBe(expected);
  });

  it("should keep slashes that are not at the end", () => {
    // Act
    const result = stripTrailingSlashes("a//b/c/");

    // Assert
    expect(result).toBe("a//b/c");
  });
});
