import { describe, expect, it } from "vitest";
import { parseOptionalBoolean, toArray } from "./form-field-values.js";

describe("toArray", () => {
  it("should return an array value as it is", () => {
    // Arrange
    const value = ["1", "2"];

    // Act
    const result = toArray(value);

    // Assert
    expect(result).toBe(value);
  });

  it("should wrap a single value in an array", () => {
    // Act
    const result = toArray("1");

    // Assert
    expect(result).toEqual(["1"]);
  });

  it.each([
    { name: "undefined", value: undefined },
    { name: "null", value: null },
    { name: "an empty string", value: "" }
  ])("should return an empty array when the value is $name", ({ value }) => {
    // Act
    const result = toArray(value);

    // Assert
    expect(result).toEqual([]);
  });
});

describe("parseOptionalBoolean", () => {
  it.each([
    { value: "true", expected: true },
    { value: "false", expected: false },
    { value: undefined, expected: null },
    { value: "", expected: null },
    { value: "yes", expected: null },
    { value: ["true"], expected: null }
  ])("should parse $value as $expected", ({ value, expected }) => {
    // Act
    const result = parseOptionalBoolean(value);

    // Assert
    expect(result).toBe(expected);
  });
});
