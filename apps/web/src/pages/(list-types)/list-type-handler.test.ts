import type { Artefact } from "@hmcts/publication";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCauseListRender, createMultiListGuardAndRender, createSimpleListTypeHandler, resolveDataSource } from "./list-type-handler.js";

vi.mock("@hmcts/publication", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/publication")>();
  return {
    getArtefactById: vi.fn(),
    getPublicationJson: vi.fn(),
    canAccessPublicationData: vi.fn(),
    resolveListType: vi.fn(),
    getProvenanceLabel: actual.getProvenanceLabel,
    PROVENANCE_LABELS: actual.PROVENANCE_LABELS
  };
});

import { canAccessPublicationData, getArtefactById, getPublicationJson, resolveListType } from "@hmcts/publication";

const mockValidate = vi.fn().mockReturnValue({ isValid: true, errors: [] });
const mockRender = vi.fn();

const handlerOptions = {
  en: {
    error403Title: "Access Denied",
    error403Message: "You do not have permission to view this list."
  },
  cy: {
    error403Title: "Mynediad Gwrthodwyd",
    error403Message: "Nid oes gennych ganiatâd i weld y rhestr hon."
  },
  validate: mockValidate,
  logPrefix: "test-handler",
  render: mockRender
};

const mockArtefact = {
  artefactId: "test-artefact-id",
  locationId: "1",
  listTypeId: 999,
  listTypeName: "TEST_LIST_TYPE",
  contentDate: new Date("2025-01-01"),
  lastReceivedDate: new Date("2025-01-01T12:00:00Z"),
  sensitivity: "CLASSIFIED",
  provenance: "MANUAL_UPLOAD",
  isFlatFile: false,
  supersededCount: 0
};

describe("createSimpleListTypeHandler — access control", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      query: { artefactId: "test-artefact-id" },
      user: undefined
    };

    res = {
      status: vi.fn().mockReturnThis(),
      render: vi.fn(),
      setHeader: vi.fn(),
      locals: { locale: "en" }
    };

    vi.mocked(getArtefactById).mockResolvedValue(mockArtefact as any);
    vi.mocked(resolveListType).mockResolvedValue({ id: 999, provenance: "CFT_IDAM", isNonStrategic: true });
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
    vi.mocked(getPublicationJson).mockResolvedValue([]);
  });

  it("should return 404 when the artefact's list type is hidden", async () => {
    // Arrange — getArtefactById resolves to null for artefacts whose list type is hidden
    vi.mocked(getArtefactById).mockResolvedValue(null);
    const handler = createSimpleListTypeHandler(handlerOptions);

    // Act
    await handler(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/common", expect.any(Object));
    expect(getPublicationJson).not.toHaveBeenCalled();
    expect(mockRender).not.toHaveBeenCalled();
  });

  it("should return 403 when unauthenticated user requests a CLASSIFIED artefact", async () => {
    // Arrange
    vi.mocked(canAccessPublicationData).mockReturnValue(false);
    const handler = createSimpleListTypeHandler(handlerOptions);

    // Act
    await handler(req as Request, res as Response);

    // Assert
    expect(canAccessPublicationData).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({ artefactId: "test-artefact-id" }),
      expect.objectContaining({ id: 999, provenance: "CFT_IDAM", isNonStrategic: true })
    );
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.render).toHaveBeenCalledWith("errors/403", expect.any(Object));
  });

  it("should return 403 when unauthenticated user requests a PRIVATE artefact", async () => {
    // Arrange
    vi.mocked(getArtefactById).mockResolvedValue({ ...mockArtefact, sensitivity: "PRIVATE" } as any);
    vi.mocked(canAccessPublicationData).mockReturnValue(false);
    const handler = createSimpleListTypeHandler(handlerOptions);

    // Act
    await handler(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.render).toHaveBeenCalledWith("errors/403", expect.any(Object));
  });

  it("should render page normally when unauthenticated user requests a PUBLIC artefact", async () => {
    // Arrange — canAccessPublicationData returns true (PUBLIC content is accessible to everyone)
    vi.mocked(getArtefactById).mockResolvedValue({ ...mockArtefact, sensitivity: "PUBLIC" } as any);
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
    vi.mocked(getPublicationJson).mockResolvedValue([{}]);
    mockRender.mockResolvedValue(undefined);
    const handler = createSimpleListTypeHandler(handlerOptions);

    // Act
    await handler(req as Request, res as Response);

    // Assert
    expect(res.status).not.toHaveBeenCalledWith(403);
    expect(mockRender).toHaveBeenCalled();
  });

  it("should render page normally when SYSTEM_ADMIN requests a CLASSIFIED artefact", async () => {
    // Arrange
    req.user = { role: "SYSTEM_ADMIN", provenance: "SSO" } as any;
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
    vi.mocked(getPublicationJson).mockResolvedValue([{}]);
    mockRender.mockResolvedValue(undefined);
    const handler = createSimpleListTypeHandler(handlerOptions);

    // Act
    await handler(req as Request, res as Response);

    // Assert
    expect(res.status).not.toHaveBeenCalledWith(403);
    expect(mockRender).toHaveBeenCalled();
  });

  it("should render page normally when verified user with matching provenance requests a CLASSIFIED artefact", async () => {
    // Arrange
    req.user = { role: "VERIFIED", provenance: "CFT_IDAM" } as any;
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
    vi.mocked(getPublicationJson).mockResolvedValue([{}]);
    mockRender.mockResolvedValue(undefined);
    const handler = createSimpleListTypeHandler(handlerOptions);

    // Act
    await handler(req as Request, res as Response);

    // Assert
    expect(res.status).not.toHaveBeenCalledWith(403);
    expect(mockRender).toHaveBeenCalled();
  });

  it("should return 403 when INTERNAL_ADMIN_CTSC user requests a CLASSIFIED artefact", async () => {
    // Arrange
    req.user = { roles: ["INTERNAL_ADMIN_CTSC"], provenance: "SSO" } as any;
    vi.mocked(canAccessPublicationData).mockReturnValue(false);
    const handler = createSimpleListTypeHandler(handlerOptions);

    // Act
    await handler(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.render).toHaveBeenCalledWith("errors/403", expect.any(Object));
  });
});

describe("resolveDataSource", () => {
  it("should use the locale label when the locale defines one", () => {
    // Arrange
    const t = { provenanceLabels: { MANUAL_UPLOAD: "Lanlwytho â Llaw" } };

    // Act
    const result = resolveDataSource("MANUAL_UPLOAD", t);

    // Assert
    expect(result).toBe("Lanlwytho â Llaw");
  });

  it("should fall back to PROVENANCE_LABELS when no locale is given", () => {
    // Act
    const result = resolveDataSource("CP_CATH");

    // Assert
    expect(result).toBe("Libra");
  });

  it("should fall back to PROVENANCE_LABELS when the locale has no label for the provenance", () => {
    // Arrange
    const t = { provenanceLabels: { MANUAL_UPLOAD: "Manual Upload" } };

    // Act
    const result = resolveDataSource("CP_CATH", t);

    // Assert
    expect(result).toBe("Libra");
  });

  it("should return the raw code when no label exists", () => {
    // Act
    const result = resolveDataSource("UNKNOWN_PROVENANCE");

    // Assert
    expect(result).toBe("UNKNOWN_PROVENANCE");
  });
});

describe("createCauseListRender — data source", () => {
  const renderFn = vi.fn().mockResolvedValue({ header: {}, openJustice: {}, listData: {} });
  const en = { title: "Cause list" };
  const cy = { title: "Rhestr achosion" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["cy", "Lanlwytho â Llaw"],
    ["en", "Manual Upload"]
  ])("should render the %s data source label for a MANUAL_UPLOAD publication", async (locale, expected) => {
    // Arrange
    const res = { render: vi.fn() } as unknown as Response;
    const render = createCauseListRender(renderFn, "cause-list", en, cy);

    // Act
    await render({ artefact: mockArtefact as unknown as Artefact, jsonData: {}, locale, res });

    // Assert
    expect(res.render).toHaveBeenCalledWith("cause-list", expect.objectContaining({ dataSource: expected }));
  });
});

describe("createMultiListGuardAndRender — data source", () => {
  const renderFn = vi.fn().mockReturnValue({ header: { listTitle: "Test list" }, hearings: [] });
  const listTypeConfig = { TEST_LIST_TYPE: { en: "Test list", cy: "Rhestr prawf", template: "test-list" } };
  const { render } = createMultiListGuardAndRender({
    en: { title: "Test list" },
    cy: { title: "Rhestr prawf" },
    listTypeConfig,
    renderFn,
    resolveTemplate: (listConfig) => listConfig.template
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["cy", "Lanlwytho â Llaw"],
    ["en", "Manual Upload"]
  ])("should fall back to the %s provenance label when the locale has no provenance labels", (locale, expected) => {
    // Arrange
    const res = { render: vi.fn() } as unknown as Response;

    // Act
    render({ artefact: mockArtefact as unknown as Artefact, jsonData: {}, locale, res });

    // Assert
    expect(res.render).toHaveBeenCalledWith("test-list", expect.objectContaining({ dataSource: expected }));
  });

  it("should show the raw provenance code when it has no label", () => {
    // Arrange
    const res = { render: vi.fn() } as unknown as Response;
    const artefact = { ...mockArtefact, provenance: "UNKNOWN_SOURCE" } as unknown as Artefact;

    // Act
    render({ artefact, jsonData: {}, locale: "en", res });

    // Assert
    expect(res.render).toHaveBeenCalledWith("test-list", expect.objectContaining({ dataSource: "UNKNOWN_SOURCE" }));
  });
});
