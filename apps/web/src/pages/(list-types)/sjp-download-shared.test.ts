import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@hmcts/azure-blob", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/azure-blob")>();
  return {
    ...actual,
    getBlobProperties: vi.fn(),
    downloadBlob: vi.fn()
  };
});

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    artefact: { findUnique: vi.fn() }
  }
}));

import { CONTAINER, getBlobProperties } from "@hmcts/azure-blob";
import { prisma } from "@hmcts/postgres-prisma";
import type { NextFunction, Request, Response } from "express";
import { hasDownloadableFiles, requireListDownloadAccess } from "./sjp-download-shared.js";

const ARTEFACT_ID = "12345678-1234-1234-1234-123456789abc";

const givenBlobs = (blobs: { pdf?: boolean; xlsx?: boolean }) => {
  vi.mocked(getBlobProperties).mockImplementation(async (blobName: string) => {
    if (blobName.endsWith(".pdf")) return blobs.pdf ? { size: 1024 } : null;
    if (blobName.endsWith(".xlsx")) return blobs.xlsx ? { size: 2048 } : null;
    return null;
  });
};

const expectPublicationsContainerQueried = () => {
  expect(getBlobProperties).toHaveBeenCalledWith(`${ARTEFACT_ID}.pdf`, CONTAINER.PUBLICATIONS);
  expect(getBlobProperties).toHaveBeenCalledWith(`${ARTEFACT_ID}.xlsx`, CONTAINER.PUBLICATIONS);
};

describe("hasDownloadableFiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return true when only the PDF blob exists", async () => {
    // Arrange
    givenBlobs({ pdf: true });

    // Act
    const result = await hasDownloadableFiles(ARTEFACT_ID);

    // Assert
    expect(result).toBe(true);
    expectPublicationsContainerQueried();
  });

  it("should return true when only the Excel blob exists", async () => {
    // Arrange
    givenBlobs({ xlsx: true });

    // Act
    const result = await hasDownloadableFiles(ARTEFACT_ID);

    // Assert
    expect(result).toBe(true);
    expectPublicationsContainerQueried();
  });

  it("should return false when neither blob exists", async () => {
    // Arrange
    givenBlobs({});

    // Act
    const result = await hasDownloadableFiles(ARTEFACT_ID);

    // Assert
    expect(result).toBe(false);
    expectPublicationsContainerQueried();
  });

  it("should return false and log the error when Blob Storage errors", async () => {
    // Arrange
    const error = new Error("Blob Storage unavailable");
    vi.mocked(getBlobProperties).mockRejectedValue(error);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Act
    const result = await hasDownloadableFiles(ARTEFACT_ID);

    // Assert
    expect(result).toBe(false);
    expect(consoleErrorSpy).toHaveBeenCalledWith(`Failed to check downloadable files for artefact ${ARTEFACT_ID}`, error);
    expectPublicationsContainerQueried();
    consoleErrorSpy.mockRestore();
  });
});

describe("requireListDownloadAccess", () => {
  const request = (user: object | undefined) =>
    ({ user, query: { artefactId: ARTEFACT_ID }, body: {}, session: {}, originalUrl: `/list-download-files?artefactId=${ARTEFACT_ID}` }) as unknown as Request;
  const response = () => ({ redirect: vi.fn() }) as unknown as Response;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["PI_AAD verified user", { role: "VERIFIED", provenance: "PI_AAD" }],
    ["CFT_IDAM verified user", { role: "VERIFIED", provenance: "CFT_IDAM" }],
    ["system admin", { role: "SYSTEM_ADMIN", provenance: "SSO" }]
  ])("should let a %s through without querying the database", (_label, user) => {
    // Arrange
    const next = vi.fn() as NextFunction;
    const res = response();

    // Act
    requireListDownloadAccess(request(user), res, next);

    // Assert
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(prisma.artefact.findUnique).not.toHaveBeenCalled();
  });

  it("should send an unauthenticated user to sign in and remember the return URL", () => {
    // Arrange
    const next = vi.fn() as NextFunction;
    const res = response();
    const req = request(undefined);

    // Act
    requireListDownloadAccess(req, res, next);

    // Assert
    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    expect(req.session.returnTo).toBe(`/list-download-files?artefactId=${ARTEFACT_ID}`);
  });

  it.each([
    ["non-verified user", { role: "BASIC" }],
    ["CTSC admin", { role: "INTERNAL_ADMIN_CTSC" }]
  ])("should send a %s to sign in", (_label, user) => {
    // Arrange
    const next = vi.fn() as NextFunction;
    const res = response();

    // Act
    requireListDownloadAccess(request(user), res, next);

    // Assert
    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith("/sign-in");
  });
});
