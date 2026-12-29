import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findNoMatchArtefacts } from "./queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    artefact: {
      findMany: vi.fn()
    }
  }
}));

describe("findNoMatchArtefacts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should query artefacts whose location id starts with NoMatch, ordered by last received date", async () => {
    // Arrange
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([]);

    // Act
    await findNoMatchArtefacts();

    // Assert
    expect(prisma.artefact.findMany).toHaveBeenCalledWith({
      where: { locationId: { startsWith: "NoMatch" } },
      select: { artefactId: true, provenance: true, locationId: true },
      orderBy: { lastReceivedDate: "asc" }
    });
  });

  it("should return the rows Prisma returns", async () => {
    // Arrange
    const rows = [
      { artefactId: "artefact-1", provenance: "MANUAL_UPLOAD", locationId: "NoMatch123" },
      { artefactId: "artefact-2", provenance: "SNL", locationId: "NoMatch456" }
    ];
    vi.mocked(prisma.artefact.findMany).mockResolvedValue(rows as never);

    // Act
    const result = await findNoMatchArtefacts();

    // Assert
    expect(result).toEqual(rows);
  });
});
