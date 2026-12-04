import { describe, expect, it } from "vitest";
import {
  buildChangeHref,
  type CourtJourneyState,
  getBackLinkPath,
  getFirstErrorStep,
  getJourneyGuardRedirect,
  getNextStepPath,
  getStepErrors,
  isJourneyComplete,
  markStepComplete,
  saveStepAnswers,
  withLocale
} from "./journey.js";

const COMPLETE_STATE: CourtJourneyState = { completedSteps: ["details", "regions", "subJurisdictions", "provenance"] };

describe("court journey", () => {
  describe("getJourneyGuardRedirect", () => {
    it("should send the add journey to the details page when there is no state", () => {
      // Act
      const result = getJourneyGuardRedirect("add", undefined, "regions");

      // Assert
      expect(result).toBe("/add-court-details");
    });

    it("should send the update journey to the search page when there is no state", () => {
      // Act
      const result = getJourneyGuardRedirect("update", undefined, "details");

      // Assert
      expect(result).toBe("/update-court-search");
    });

    it("should allow the details page with an empty state", () => {
      // Act
      const result = getJourneyGuardRedirect("add", { completedSteps: [] }, "details");

      // Assert
      expect(result).toBeNull();
    });

    it("should send a skipped step to the first incomplete step", () => {
      // Arrange
      const state: CourtJourneyState = { completedSteps: ["details"] };

      // Act
      const result = getJourneyGuardRedirect("update", state, "provenance");

      // Assert
      expect(result).toBe("/update-court-regions");
    });

    it("should only allow the check page when every question step is complete", () => {
      // Arrange
      const state: CourtJourneyState = { completedSteps: ["details", "regions", "subJurisdictions"] };

      // Act
      const blocked = getJourneyGuardRedirect("add", state, "check");
      const allowed = getJourneyGuardRedirect("add", COMPLETE_STATE, "check");

      // Assert
      expect(blocked).toBe("/add-court-provenance");
      expect(allowed).toBeNull();
    });
  });

  describe("markStepComplete", () => {
    it("should add the step without mutating the original state", () => {
      // Arrange
      const state: CourtJourneyState = { completedSteps: ["details"] };

      // Act
      const result = markStepComplete(state, "regions");

      // Assert
      expect(result.completedSteps).toEqual(["details", "regions"]);
      expect(state.completedSteps).toEqual(["details"]);
    });

    it("should not add a step twice", () => {
      // Act
      const result = markStepComplete({ completedSteps: ["details"] }, "details");

      // Assert
      expect(result.completedSteps).toEqual(["details"]);
    });
  });

  describe("saveStepAnswers", () => {
    it("should merge the answers, mark the step complete and clear that step's pending errors", () => {
      // Arrange
      const state: CourtJourneyState = {
        completedSteps: ["details", "regions", "subJurisdictions", "provenance"],
        pendingErrors: [
          { field: "name", key: "nameInUse" },
          { field: "provenanceLocationId", key: "referenceInUse" }
        ]
      };

      // Act
      const result = saveStepAnswers(state, "details", { name: "New Court" });

      // Assert
      expect(result.name).toBe("New Court");
      expect(result.pendingErrors).toEqual([{ field: "provenanceLocationId", key: "referenceInUse" }]);
      expect(state.pendingErrors).toHaveLength(2);
    });

    it("should drop pendingErrors once none remain", () => {
      // Arrange
      const state: CourtJourneyState = { completedSteps: [], pendingErrors: [{ field: "regionIds", key: "regionUnknown" }] };

      // Act
      const result = saveStepAnswers(state, "regions", { regionIds: [1] });

      // Assert
      expect(result.pendingErrors).toBeUndefined();
      expect(result.completedSteps).toEqual(["regions"]);
    });
  });

  describe("getNextStepPath", () => {
    it("should go to the next step when not changing", () => {
      // Act
      const result = getNextStepPath("add", COMPLETE_STATE, "regions", false);

      // Assert
      expect(result).toBe("/add-court-sub-jurisdictions");
    });

    it("should go to the check page after the last question step", () => {
      // Act
      const result = getNextStepPath("update", COMPLETE_STATE, "provenance", false);

      // Assert
      expect(result).toBe("/update-court-check");
    });

    it("should return to the check page when changing and every step is complete", () => {
      // Act
      const result = getNextStepPath("add", COMPLETE_STATE, "details", true);

      // Assert
      expect(result).toBe("/add-court-check");
    });

    it("should go to the next step when changing but steps are still incomplete", () => {
      // Act
      const result = getNextStepPath("add", { completedSteps: ["details"] }, "details", true);

      // Assert
      expect(result).toBe("/add-court-regions");
    });

    it("should go to the next step with a pending error when changing", () => {
      // Arrange
      const state: CourtJourneyState = { ...COMPLETE_STATE, pendingErrors: [{ field: "provenanceLocationId", key: "referenceInUse" }] };

      // Act
      const result = getNextStepPath("add", state, "details", true);

      // Assert
      expect(result).toBe("/add-court-provenance?change=true");
    });
  });

  describe("getBackLinkPath", () => {
    it("should point the add details page at the reference data hub", () => {
      // Act & Assert
      expect(getBackLinkPath("add", "details", false)).toBe("/reference-data");
    });

    it("should point the update details page at the search", () => {
      // Act & Assert
      expect(getBackLinkPath("update", "details", false)).toBe("/update-court-search");
    });

    it("should point a step at the previous step", () => {
      // Act & Assert
      expect(getBackLinkPath("add", "subJurisdictions", false)).toBe("/add-court-regions");
      expect(getBackLinkPath("update", "check", false)).toBe("/update-court-provenance");
    });

    it("should point a change visit at the check page", () => {
      // Act & Assert
      expect(getBackLinkPath("add", "regions", true)).toBe("/add-court-check");
    });
  });

  describe("buildChangeHref", () => {
    it("should build the step path with the change flag", () => {
      // Act & Assert
      expect(buildChangeHref("update", "subJurisdictions")).toBe("/update-court-sub-jurisdictions?change=true");
    });
  });

  describe("getFirstErrorStep", () => {
    it("should pick the earliest step with an error", () => {
      // Act
      const result = getFirstErrorStep([
        { field: "provenanceLocationId", key: "referenceInUse" },
        { field: "welshName", key: "welshNameInUse" },
        { field: "regionIds", key: "regionUnknown" }
      ]);

      // Assert
      expect(result).toBe("details");
    });

    it("should return null when there are no errors", () => {
      // Act & Assert
      expect(getFirstErrorStep([])).toBeNull();
    });
  });

  describe("getStepErrors", () => {
    it("should keep only the errors for the step", () => {
      // Act
      const result = getStepErrors(
        [
          { field: "name", key: "nameInUse" },
          { field: "regionIds", key: "regionUnknown" }
        ],
        "regions"
      );

      // Assert
      expect(result).toEqual([{ field: "regionIds", key: "regionUnknown" }]);
    });

    it("should return an empty list without errors", () => {
      // Act & Assert
      expect(getStepErrors(undefined, "details")).toEqual([]);
    });
  });

  describe("isJourneyComplete", () => {
    it("should be true only when every question step is complete", () => {
      // Act & Assert
      expect(isJourneyComplete(COMPLETE_STATE)).toBe(true);
      expect(isJourneyComplete({ completedSteps: ["details"] })).toBe(false);
    });
  });

  describe("withLocale", () => {
    it("should leave English paths alone", () => {
      // Act & Assert
      expect(withLocale("/add-court-regions", "en")).toBe("/add-court-regions");
    });

    it("should add the Welsh flag with the right separator", () => {
      // Act & Assert
      expect(withLocale("/add-court-regions", "cy")).toBe("/add-court-regions?lng=cy");
      expect(withLocale("/add-court-regions?change=true", "cy")).toBe("/add-court-regions?change=true&lng=cy");
    });
  });
});
