import { prisma } from "@hmcts/postgres-prisma";
import { countCleanupMatches, DATA_TYPES } from "@hmcts/test-data-cleanup";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./test-data-cleanup-requests.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { testDataCleanupRequest: { create: vi.fn() } }
}));

vi.mock("@hmcts/test-data-cleanup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/test-data-cleanup")>()),
  countCleanupMatches: vi.fn()
}));

const COUNTS = {
  artefacts: 1,
  subscriptions: 0,
  users: 1,
  locations: 1,
  listTypes: 0,
  subJurisdictions: 0,
  jurisdictions: 0,
  regions: 0,
  mediaApplications: 0,
  thirdPartyUsers: 0
};

describe("test-data-cleanup-requests route", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: { prefix: "E2E_123_", requestedByEmail: "synthetic@example.com" } };
    res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    vi.mocked(countCleanupMatches).mockResolvedValue(COUNTS);
    vi.mocked(prisma.testDataCleanupRequest.create).mockResolvedValue({ id: "req-1" } as any);
  });

  it("should create a pending request for every data type raised by a synthetic admin with the current counts", async () => {
    // Act
    await POST(req as Request, res as Response);

    // Assert
    const data = vi.mocked(prisma.testDataCleanupRequest.create).mock.calls[0][0].data as any;
    expect(data).toEqual(expect.objectContaining({ prefix: "E2E_123_", previewCounts: COUNTS, requestedByEmail: "synthetic@example.com", sourceSystems: [] }));
    expect(data.dataTypes).toEqual([...DATA_TYPES]);
    expect(data.requestedById).toMatch(/^e2e-synthetic-admin-/);
    expect(data.status).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: "req-1", previewCounts: COUNTS });
  });

  it.each([
    [{ requestedByEmail: "a@example.com" }],
    [{ prefix: "E2E", requestedByEmail: "a@example.com" }],
    [{ prefix: "E2E_123_" }],
    [{ prefix: "E2E_123_", requestedByEmail: "" }]
  ])("should return 400 for body %j", async (body) => {
    // Arrange
    req.body = body;

    // Act
    await POST(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prisma.testDataCleanupRequest.create).not.toHaveBeenCalled();
  });

  it("should return 500 when the request cannot be created", async () => {
    // Arrange
    vi.mocked(prisma.testDataCleanupRequest.create).mockRejectedValue(new Error("DB error"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    // Act
    await POST(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(500);
  });
});
