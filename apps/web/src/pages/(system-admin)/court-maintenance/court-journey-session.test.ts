import { courtMaintenanceEn } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  clearJourneyState,
  clearSaveResult,
  getJourneyState,
  getSaveResult,
  isChangingAnswer,
  renderCourtNotFound,
  setJourneyState,
  setSaveResult,
  takeFormErrors
} from "./court-journey-session.js";

describe("court journey session", () => {
  it("should keep the add and update journeys in separate session keys", () => {
    // Arrange
    const req = { session: {} } as unknown as Request;

    // Act
    setJourneyState(req, "add", { completedSteps: [] });
    setJourneyState(req, "update", { completedSteps: ["details"] });
    clearJourneyState(req, "add");

    // Assert
    expect(getJourneyState(req, "add")).toBeUndefined();
    expect(getJourneyState(req, "update")).toEqual({ completedSteps: ["details"] });
  });

  it("should store and clear the save result per mode", () => {
    // Arrange
    const req = { session: {} } as unknown as Request;
    const result = { mode: "update" as const, locationId: 1, name: "A", welshName: "B", hasReference: true };

    // Act
    setSaveResult(req, "update", result);

    // Assert
    expect(getSaveResult(req, "update")).toEqual(result);
    expect(getSaveResult(req, "add")).toBeUndefined();
    clearSaveResult(req, "update");
    expect(getSaveResult(req, "update")).toBeUndefined();
  });

  it.each([
    { name: "no errors are saved", session: { courtFormData: { path: "/add-court", data: {} } } },
    { name: "no form data is saved", session: { courtFormErrors: [{ text: "Enter a name", href: "#name" }] } },
    {
      name: "the saved form is for another page",
      session: { courtFormErrors: [{ text: "Enter a name", href: "#name" }], courtFormData: { path: "/other", data: {} } }
    }
  ])("should take nothing and clear the saved form when $name", ({ session }) => {
    // Arrange
    const req = { session: { ...session } } as unknown as Request;

    // Act
    const result = takeFormErrors(req, "/add-court");

    // Assert
    expect(result).toBeUndefined();
    expect(req.session).toEqual({});
  });

  it("should take the saved errors and form data once for the same page", () => {
    // Arrange
    const errors = [{ text: "Enter a name", href: "#name" }];
    const req = { session: { courtFormErrors: errors, courtFormData: { path: "/add-court", data: { name: "" } } } } as unknown as Request;

    // Act
    const first = takeFormErrors(req, "/add-court");
    const second = takeFormErrors(req, "/add-court");

    // Assert
    expect(first).toEqual({ data: { name: "" }, errors });
    expect(second).toBeUndefined();
  });

  it("should detect a change from the query string or the hidden field", () => {
    // Act & Assert
    expect(isChangingAnswer({ query: { change: "true" }, body: {} } as unknown as Request)).toBe(true);
    expect(isChangingAnswer({ query: {}, body: { change: "true" } } as unknown as Request)).toBe(true);
    expect(isChangingAnswer({ query: { change: "https://evil.example" }, body: undefined } as unknown as Request)).toBe(false);
  });

  it("should render court not found with 404 in English, clear the update journey and skip the audit entry", () => {
    // Arrange
    const session: Record<string, unknown> = { updateCourt: { completedSteps: [] } };
    const res = { locals: { locale: "en" }, status: vi.fn(), render: vi.fn() } as unknown as Response;
    vi.mocked(res.status).mockReturnValue(res);
    const req = { session } as unknown as Request;

    // Act
    renderCourtNotFound(req, res);

    // Assert
    expect(req.auditMetadata).toEqual({ shouldLog: false });
    expect(session.updateCourt).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("update-court-search/court-not-found", { t: courtMaintenanceEn });
  });
});
