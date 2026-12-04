import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { roleGuard } = vi.hoisted(() => ({ roleGuard: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()) }));

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => roleGuard),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

const { createCourtSuccessHandlers } = await import("./success-handlers.js");

const content = {
  pageTitle: "Court added",
  panelTitle: "Court added",
  locationIdText: (locationId: number) => `Location ID: ${locationId}`,
  noReferenceText: "No reference",
  anotherCourtLinkText: "Add another court",
  anotherCourtLinkHref: "/add-court-details?new=true",
  backToReferenceDataText: "Back to reference data"
};

const RESULT = { mode: "add" as const, locationId: 390, name: "Newport Court", welshName: "Llys Casnewydd", hasReference: false };

function lastHandler(handlers: RequestHandler[]) {
  return handlers[handlers.length - 1] as (req: Request, res: Response) => Promise<void>;
}

function buildResponse(locale = "en") {
  return { locals: { locale }, render: vi.fn(), redirect: vi.fn(), setHeader: vi.fn() } as unknown as Response;
}

describe("court success handlers", () => {
  const { GET } = createCourtSuccessHandlers("add", { en: content, cy: { ...content, panelTitle: "Llys wedi'i ychwanegu" } });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should put the role guard first", () => {
    // Assert
    expect(GET[0]).toBe(roleGuard);
  });

  it("should redirect to the reference data hub without a saved court", async () => {
    // Arrange
    const res = buildResponse();

    // Act
    await lastHandler(GET)({ session: {} } as unknown as Request, res);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith("/reference-data");
    expect(res.render).not.toHaveBeenCalled();
  });

  it("should render the panel with no-store headers and keep the result for a refresh", async () => {
    // Arrange
    const session = { addCourtSuccess: RESULT };
    const res = buildResponse();

    // Act
    await lastHandler(GET)({ session } as unknown as Request, res);
    await lastHandler(GET)({ session } as unknown as Request, res);

    // Assert
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, no-cache, must-revalidate, private");
    expect(res.render).toHaveBeenCalledTimes(2);
    expect(res.render).toHaveBeenCalledWith(
      "add-court-success/index",
      expect.objectContaining({ courtName: "Newport Court", locationIdText: "Location ID: 390", hasReference: false, referenceDataLink: "/reference-data" })
    );
    expect(session.addCourtSuccess).toEqual(RESULT);
  });

  it("should show the Welsh name in Welsh", async () => {
    // Arrange
    const res = buildResponse("cy");

    // Act
    await lastHandler(GET)({ session: { addCourtSuccess: RESULT } } as unknown as Request, res);

    // Assert
    expect(res.render).toHaveBeenCalledWith("add-court-success/index", expect.objectContaining({ courtName: "Llys Casnewydd" }));
  });

  it("should not read the other journey's result", async () => {
    // Arrange
    const res = buildResponse();

    // Act
    await lastHandler(GET)({ session: { updateCourtSuccess: RESULT } } as unknown as Request, res);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith("/reference-data");
  });
});
