import { describe, expect, it } from "vitest";
import { positiveInteger } from "./cli-options.js";

describe("positiveInteger", () => {
  it("should parse a positive whole number", () => {
    // Act
    const parsed = positiveInteger("50", "--locations");

    // Assert
    expect(parsed).toBe(50);
  });

  it.each(["0", "-1", "1.5", "abc", ""])("should reject '%s' with the option name", (value) => {
    // Act & Assert
    expect(() => positiveInteger(value, "--locations")).toThrow(`--locations must be a positive integer, got '${value}'`);
  });
});
