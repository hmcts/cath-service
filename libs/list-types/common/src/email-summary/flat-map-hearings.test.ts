import { describe, expect, it } from "vitest";
import { flatMapHearings } from "./flat-map-hearings.js";

interface TestHearing {
  id: string;
  cases?: string[];
}

function buildCourtList(rooms: TestHearing[][][]) {
  return {
    courtHouse: {
      courtRoom: rooms.map((sessions) => ({
        session: sessions.map((hearings) => ({ sittings: [{ hearing: hearings }] }))
      }))
    }
  };
}

describe("flatMapHearings", () => {
  it("should map every hearing in tree order across court lists, rooms, sessions and sittings", () => {
    // Arrange
    const courtLists = [
      buildCourtList([[[{ id: "h1" }, { id: "h2" }], [{ id: "h3" }]], [[{ id: "h4" }]]]),
      {
        courtHouse: {
          courtRoom: [{ session: [{ sittings: [{ hearing: [{ id: "h5" }] }, { hearing: [{ id: "h6" }] }] }] }]
        }
      }
    ];

    // Act
    const result = flatMapHearings(courtLists, (hearing: TestHearing) => [hearing.id]);

    // Assert
    expect(result).toEqual(["h1", "h2", "h3", "h4", "h5", "h6"]);
  });

  it("should flatten multiple results per hearing and skip hearings that return none", () => {
    // Arrange
    const courtLists = [buildCourtList([[[{ id: "h1", cases: ["a", "b"] }, { id: "h2" }, { id: "h3", cases: ["c"] }]]])];

    // Act
    const result = flatMapHearings(courtLists, (hearing: TestHearing) => hearing.cases ?? []);

    // Assert
    expect(result).toEqual(["a", "b", "c"]);
  });

  it("should return an empty array when court lists are undefined or empty", () => {
    // Act
    const fromUndefined = flatMapHearings<TestHearing, string>(undefined, (hearing) => [hearing.id]);
    const fromEmpty = flatMapHearings<TestHearing, string>([], (hearing) => [hearing.id]);

    // Assert
    expect(fromUndefined).toEqual([]);
    expect(fromEmpty).toEqual([]);
  });

  it.each([
    { level: "courtRoom", courtList: { courtHouse: {} } },
    { level: "session", courtList: { courtHouse: { courtRoom: [{}] } } },
    { level: "sittings", courtList: { courtHouse: { courtRoom: [{ session: [{}] }] } } },
    { level: "hearing", courtList: { courtHouse: { courtRoom: [{ session: [{ sittings: [{}] }] }] } } }
  ])("should tolerate a missing $level array", ({ courtList }) => {
    // Act
    const result = flatMapHearings<TestHearing, string>([courtList, buildCourtList([[[{ id: "h1" }]]])], (hearing) => [hearing.id]);

    // Assert
    expect(result).toEqual(["h1"]);
  });
});
