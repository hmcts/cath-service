import { requireRole } from "@hmcts/auth";
import { listCommunications, type UserCommunicationSummary } from "@hmcts/user-communication";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => (_req: Request, _res: Response, next: () => void) => next()),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/user-communication", () => ({
  listCommunications: vi.fn(),
  formatCommunicationType: vi.fn((type: string, locale: string) => `${type}-${locale}`),
  formatTargets: vi.fn((targets: { value: string }[]) => targets.map((target) => `target ${target.value}`)),
  formatLastUpdated: vi.fn(() => "2 December 2026 at 10:30")
}));

const ROLE_GUARD_CALLS = [...vi.mocked(requireRole).mock.calls];

function buildSummary(overrides: Partial<UserCommunicationSummary> = {}): UserCommunicationSummary {
  return {
    id: "0b8f7e9c-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
    communicationType: "VENUE",
    message: "Court closed",
    welshMessage: "Llys ar gau",
    userRoles: [],
    userProvenances: [],
    locationIds: [12],
    subJurisdictionIds: [],
    createdAt: new Date("2026-12-01T09:00:00Z"),
    updatedAt: new Date("2026-12-02T10:30:00Z"),
    targets: [{ kind: "location", value: "12", name: "Court", welshName: "Llys", isFound: true }],
    ...overrides
  };
}

describe("user-communication-management page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: {} };
    res = { render: vi.fn(), locals: { locale: "en" } };
  });

  it("should restrict GET to system admins only", () => {
    expect(ROLE_GUARD_CALLS).toEqual([[["SYSTEM_ADMIN"]]]);
    expect(GET).toHaveLength(2);
  });

  it("should render every communication with formatted fields", async () => {
    // Arrange
    vi.mocked(listCommunications).mockResolvedValue([
      buildSummary(),
      buildSummary({ id: "second", communicationType: "ALL_USERS", targets: [], welshMessage: null })
    ]);
    const handler = GET[GET.length - 1];

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith("user-communication-management/index", {
      en,
      cy,
      t: en,
      rows: [
        {
          id: "0b8f7e9c-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
          number: 1,
          type: "VENUE-en",
          targets: ["target 12"],
          message: "Court closed",
          welshMessage: "Llys ar gau",
          lastUpdated: "2 December 2026 at 10:30"
        },
        { id: "second", number: 2, type: "ALL_USERS-en", targets: [], message: "Court closed", welshMessage: null, lastUpdated: "2 December 2026 at 10:30" }
      ]
    });
  });

  it("should render an empty list when there are no communications", async () => {
    // Arrange
    vi.mocked(listCommunications).mockResolvedValue([]);
    const handler = GET[GET.length - 1];

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith("user-communication-management/index", expect.objectContaining({ rows: [] }));
  });

  it("should use Welsh content and labels when the locale is Welsh", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(listCommunications).mockResolvedValue([buildSummary()]);
    const handler = GET[GET.length - 1];

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(
      "user-communication-management/index",
      expect.objectContaining({ t: cy, rows: [expect.objectContaining({ type: "VENUE-cy" })] })
    );
  });
});
