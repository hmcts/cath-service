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
    artefact: { findUnique: vi.fn() },
    listType: { findUnique: vi.fn() }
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
  const givenList = (name: string) => {
    vi.mocked(prisma.artefact.findUnique).mockImplementation((async (args: { select?: unknown }) =>
      args.select ? { listType: { name } } : { artefactId: ARTEFACT_ID, listTypeId: 7 }) as never);
    vi.mocked(prisma.listType.findUnique).mockResolvedValue({ id: 7, name, allowedProvenance: ["PI_AAD"] } as never);
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should let a user of the press list's provenance through", async () => {
    // Arrange
    givenList("SJP_PRESS_LIST");
    const next = vi.fn() as NextFunction;
    const res = response();

    // Act
    await requireListDownloadAccess(request({ role: "VERIFIED", provenance: "PI_AAD" }), res, next);

    // Assert
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it("should send a verified user of another provenance to sign in for a press list", async () => {
    // Arrange
    givenList("SJP_DELTA_PRESS_LIST");
    const next = vi.fn() as NextFunction;
    const res = response();

    // Act
    await requireListDownloadAccess(request({ role: "VERIFIED", provenance: "CFT_IDAM" }), res, next);

    // Assert
    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith("/sign-in");
  });

  it("should let any verified user through for a public list", async () => {
    // Arrange
    givenList("SJP_PUBLIC_LIST");
    const next = vi.fn() as NextFunction;

    // Act
    await requireListDownloadAccess(request({ role: "VERIFIED", provenance: "CFT_IDAM" }), response(), next);

    // Assert
    expect(next).toHaveBeenCalled();
  });

  it("should send a user who is not verified to sign in", async () => {
    // Arrange
    givenList("SJP_PUBLIC_LIST");
    const next = vi.fn() as NextFunction;
    const res = response();

    // Act
    await requireListDownloadAccess(request(undefined), res, next);

    // Assert
    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith("/sign-in");
  });
});
