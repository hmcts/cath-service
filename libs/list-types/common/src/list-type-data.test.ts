import { describe, expect, it } from "vitest";
import { listTypeData } from "./list-type-data.js";

describe("listTypeData", () => {
  describe("ET_DAILY_LIST", () => {
    it("should use the Daily Hearing List names, keep its URL path and default to Public", () => {
      // Arrange
      const name = "ET_DAILY_LIST";

      // Act
      const entry = listTypeData.find((listType) => listType.name === name);

      // Assert
      expect(entry).toMatchObject({
        englishFriendlyName: "Employment Tribunal Daily Hearing List",
        welshFriendlyName: "Rhestr Gwrandawiadau Dyddiol y Tribiwnlys Cyflogaeth",
        shortenedFriendlyName: "ET Daily Hearing List",
        urlPath: "et-daily-list",
        defaultSensitivity: "Public"
      });
    });
  });

  describe("ET_FORTNIGHTLY_PRESS_LIST", () => {
    it("should use the Advance Hearing List names, keep its URL path and default to Public", () => {
      // Arrange
      const name = "ET_FORTNIGHTLY_PRESS_LIST";

      // Act
      const entry = listTypeData.find((listType) => listType.name === name);

      // Assert
      expect(entry).toMatchObject({
        englishFriendlyName: "Employment Tribunal Advance Hearing List",
        welshFriendlyName: "Rhestr Gwrandawiadau Ymlaen llaw y Tribiwnlys Cyflogaeth",
        shortenedFriendlyName: "ET Advance Hearing List",
        urlPath: "et-fortnightly-list",
        defaultSensitivity: "Public"
      });
    });
  });

  it("should flag only the magistrates daily list types as scheduled subscriptions", () => {
    // Arrange
    const expectedNames = ["MAGISTRATES_ADULT_COURT_LIST_DAILY", "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY"];

    // Act
    const scheduledNames = listTypeData.filter((listType) => listType.isScheduledSubscription).map((listType) => listType.name);

    // Assert
    expect(scheduledNames.sort()).toEqual(expectedNames.sort());
  });

  it.each(["MAGISTRATES_ADULT_COURT_LIST_FUTURE", "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE"])("should not flag %s as a scheduled subscription", (name) => {
    // Arrange
    const listType = listTypeData.find((entry) => entry.name === name);

    // Act
    const isScheduled = listType?.isScheduledSubscription;

    // Assert
    expect(listType).toBeDefined();
    expect(isScheduled).toBeFalsy();
  });
});
