import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { roleGuard } = vi.hoisted(() => ({ roleGuard: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()) }));

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => roleGuard),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/system-admin-pages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/system-admin-pages")>();
  return { ...actual, loadCourtForUpdate: vi.fn() };
});

const { loadCourtForUpdate } = await import("@hmcts/system-admin-pages");
const { GET, POST } = await import("./index.js");
const { cy } = await import("./cy.js");
const { en } = await import("./en.js");

const COURT_STATE = {
  locationId: 390,
  originalName: "Newport Court",
  name: "Newport Court",
  completedSteps: ["details", "regions", "subJurisdictions"] as const
};

function lastHandler(handlers: RequestHandler[]) {
  return handlers[handlers.length - 1] as (req: Request, res: Response) => Promise<void>;
}

function buildRequest(session: Record<string, unknown>, body: Record<string, unknown> = {}) {
  return { session, query: {}, body } as unknown as Request;
}

function buildResponse(locale = "en") {
  return { locals: { locale }, render: vi.fn(), redirect: vi.fn() } as unknown as Response;
}

describe("update-court-search page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should put the role guard first", () => {
    // Assert
    expect(GET[0]).toBe(roleGuard);
    expect(POST[0]).toBe(roleGuard);
  });

  it("should render the search and pop any flashed errors", async () => {
    // Arrange
    const errors = [{ text: en.locationNotFound, href: "#location-search" }];
    const session: Record<string, unknown> = { updateCourtSearchErrors: errors };
    const res = buildResponse();

    // Act
    await lastHandler(GET)(buildRequest(session), res);

    // Assert
    expect(res.render).toHaveBeenCalledWith("update-court-search/index", expect.objectContaining({ t: en, errors }));
    expect(session.updateCourtSearchErrors).toBeUndefined();
  });

  it("should require a search when nothing is entered", async () => {
    // Arrange
    const session: Record<string, unknown> = {};
    const res = buildResponse();

    // Act
    await lastHandler(POST)(buildRequest(session, { locationId: "" }), res);

    // Assert
    expect(session.updateCourtSearchErrors).toEqual([{ text: en.locationNameRequired, href: "#location-search" }]);
    expect(res.redirect).toHaveBeenCalledWith("/update-court-search");
  });

  it("should say there are no results when text was typed but nothing picked", async () => {
    // Arrange
    const session: Record<string, unknown> = {};
    const res = buildResponse("cy");

    // Act
    await lastHandler(POST)(buildRequest(session, { locationId: "", "location-search-display": "Newp" }), res);

    // Assert
    expect(session.updateCourtSearchErrors).toEqual([{ text: cy.locationNotFound, href: "#location-search" }]);
    expect(res.redirect).toHaveBeenCalledWith("/update-court-search?lng=cy");
  });

  it("should say there are no results for free text, an out-of-range ID or an unknown court", async () => {
    // Arrange
    vi.mocked(loadCourtForUpdate).mockResolvedValue(null);
    const freeText: Record<string, unknown> = {};
    const outOfRange: Record<string, unknown> = {};
    const unknown: Record<string, unknown> = {};

    // Act
    await lastHandler(POST)(buildRequest(freeText, { locationId: "Newport" }), buildResponse());
    await lastHandler(POST)(buildRequest(outOfRange, { locationId: "99999999999" }), buildResponse());
    await lastHandler(POST)(buildRequest(unknown, { locationId: "99999" }), buildResponse());

    // Assert
    expect(loadCourtForUpdate).toHaveBeenCalledTimes(1);
    expect(loadCourtForUpdate).toHaveBeenCalledWith(99999);
    for (const session of [freeText, outOfRange, unknown]) {
      expect(session.updateCourtSearchErrors).toEqual([{ text: en.locationNotFound, href: "#location-search" }]);
    }
  });

  it("should load the court into a fresh update journey and go to its details", async () => {
    // Arrange
    vi.mocked(loadCourtForUpdate).mockResolvedValue({ ...COURT_STATE, completedSteps: [...COURT_STATE.completedSteps] });
    const session: Record<string, unknown> = { updateCourt: { locationId: 1, completedSteps: [] }, updateCourtSuccess: { locationId: 1 } };
    const res = buildResponse();

    // Act
    await lastHandler(POST)(buildRequest(session, { locationId: "390" }), res);

    // Assert
    expect(loadCourtForUpdate).toHaveBeenCalledWith(390);
    expect(session.updateCourt).toEqual(COURT_STATE);
    expect(session.updateCourtSuccess).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith("/update-court-details");
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
