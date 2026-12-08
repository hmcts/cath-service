import { describe, expect, it } from "vitest";
import { PAYLOAD_SHAPES, selectShapes } from "./payload-shapes.js";

function totalWeight(shapes: { weight: number }[]): number {
  return shapes.reduce((sum, shape) => sum + shape.weight, 0);
}

describe("PAYLOAD_SHAPES", () => {
  it("should weight the full mix to exactly 100 percent", () => {
    // Act & Assert
    expect(totalWeight([...PAYLOAD_SHAPES])).toBe(100);
  });

  it("should give every shape its own name and file", () => {
    // Act & Assert
    expect(new Set(PAYLOAD_SHAPES.map((shape) => shape.name)).size).toBe(PAYLOAD_SHAPES.length);
    expect(new Set(PAYLOAD_SHAPES.map((shape) => shape.file)).size).toBe(PAYLOAD_SHAPES.length);
  });
});

describe("selectShapes", () => {
  it("should select every shape when the selection is empty", () => {
    // Act
    const shapes = selectShapes("");

    // Assert
    expect(shapes.map((shape) => shape.name)).toEqual(PAYLOAD_SHAPES.map((shape) => shape.name));
  });

  it("should rescale a subset's weights to sum to 100 in their original proportions", () => {
    // Act
    const shapes = selectShapes("civil-and-family-10mb, civil-and-family-50mb");

    // Assert
    expect(shapes.map((shape) => [shape.name, shape.weight])).toEqual([
      ["civil-and-family-10mb", 80],
      ["civil-and-family-50mb", 20]
    ]);
  });

  it("should throw naming any unknown shape", () => {
    // Act & Assert
    expect(() => selectShapes("civil-and-family-2-cases,nope")).toThrow("Unknown payload shape(s): nope");
  });
});
