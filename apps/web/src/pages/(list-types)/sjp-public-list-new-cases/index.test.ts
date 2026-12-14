import { describe, expect, it } from "vitest";
import * as fullDownload from "../sjp-public-list/download.js";
import * as fullIndex from "../sjp-public-list/index.js";
import * as deltaDownload from "./download.js";
import * as deltaIndex from "./index.js";

describe("sjp-public-list-new-cases routes", () => {
  it.each([
    ["index", deltaIndex, fullIndex],
    ["download", deltaDownload, fullDownload]
  ])("%s serves the sjp-public-list handlers", (_route, delta, full) => {
    // Arrange
    const expected = Object.keys(full).sort();

    // Act
    const actual = Object.keys(delta).sort();

    // Assert
    expect(actual).toEqual(expected);
    for (const method of expected) {
      expect(delta[method as keyof typeof delta]).toBe(full[method as keyof typeof full]);
    }
  });
});
