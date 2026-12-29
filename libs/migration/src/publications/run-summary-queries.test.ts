import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findLatestRunSourceSummary, findRunSourceSummary, parseRunSourceSummary, saveRunSourceSummary } from "./run-summary-queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { migrationRun: { update: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() } }
}));

const SUMMARY = {
  artefacts: 3,
  flatFiles: 1,
  payloadKb: 2.5,
  byProvenance: { SNL: 2, PDDA: 1 },
  files: 5,
  bytes: 1000,
  bytesCopied: 800,
  checksumOnlyFiles: 1
};
const FULL_RUN = { scope: "ALL", sourceSystems: [], includeExpired: true };

describe("run-summary-queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should save the summary on the run", async () => {
    // Act
    await saveRunSourceSummary("run-1", SUMMARY);

    // Assert
    expect(prisma.migrationRun.update).toHaveBeenCalledWith({ where: { runId: "run-1" }, data: { sourceSummary: SUMMARY } });
  });

  it("should return the latest run of the area that has a summary", async () => {
    // Arrange
    const startedAt = new Date("2026-06-01T00:00:00Z");
    vi.mocked(prisma.migrationRun.findMany).mockResolvedValue([
      { runId: "stopped-early", startedAt, status: "FAILED", options: FULL_RUN, sourceSummary: null },
      { runId: "run-1", startedAt, status: "COMPLETED", options: FULL_RUN, sourceSummary: SUMMARY }
    ] as never);

    // Act
    const latest = await findLatestRunSourceSummary("PUBLICATIONS", { isFullRun: true });

    // Assert
    expect(latest).toEqual({ runId: "run-1", startedAt, status: "COMPLETED", summary: SUMMARY });
    expect(vi.mocked(prisma.migrationRun.findMany).mock.calls[0][0]).toMatchObject({
      where: {
        area: "PUBLICATIONS",
        AND: [
          { options: { path: ["scope"], equals: "ALL" } },
          { options: { path: ["includeExpired"], equals: true } },
          { options: { path: ["sourceSystems"], equals: [] } }
        ]
      },
      orderBy: { startedAt: "desc" }
    });
  });

  it.each([
    ["filtered by source system", { ...FULL_RUN, sourceSystems: ["SNL"] }],
    ["excluding expired publications", { ...FULL_RUN, includeExpired: false }],
    ["of a date range", { scope: "DATE_RANGE", dateFrom: "2026-01-01", dateTo: "2026-01-02", sourceSystems: [], includeExpired: true }]
  ])("should not take a full run's figures from a run %s", async (_name, options) => {
    // Arrange
    vi.mocked(prisma.migrationRun.findMany).mockResolvedValue([
      { runId: "filtered", startedAt: new Date(), status: "COMPLETED", options, sourceSummary: SUMMARY }
    ] as never);

    // Act & Assert
    await expect(findLatestRunSourceSummary("PUBLICATIONS", { isFullRun: true })).resolves.toBeUndefined();
  });

  it("should take any run's summary when a full run is not asked for", async () => {
    // Arrange
    vi.mocked(prisma.migrationRun.findMany).mockResolvedValue([
      { runId: "filtered", startedAt: new Date(), status: "COMPLETED", options: { scope: "INDIVIDUAL" }, sourceSummary: SUMMARY }
    ] as never);

    // Act & Assert
    await expect(findLatestRunSourceSummary("PUBLICATIONS")).resolves.toMatchObject({ runId: "filtered" });
  });

  it("should return undefined when no recent run has a summary", async () => {
    // Arrange
    vi.mocked(prisma.migrationRun.findMany).mockResolvedValue([]);

    // Act & Assert
    await expect(findLatestRunSourceSummary("PUBLICATIONS")).resolves.toBeUndefined();
    expect(vi.mocked(prisma.migrationRun.findMany).mock.calls[0][0]?.where).toEqual({ area: "PUBLICATIONS" });
  });

  it("should read one run's summary", async () => {
    vi.mocked(prisma.migrationRun.findUnique)
      .mockResolvedValueOnce({ sourceSummary: SUMMARY } as never)
      .mockResolvedValueOnce(null);
    await expect(findRunSourceSummary("run-1")).resolves.toEqual(SUMMARY);
    await expect(findRunSourceSummary("run-2")).resolves.toBeUndefined();
  });

  it("should read a partial or malformed summary with zeros and drop non-numeric counts", () => {
    expect(parseRunSourceSummary({ artefacts: 2, byProvenance: { SNL: 2, PDDA: "x" } })).toEqual({
      artefacts: 2,
      flatFiles: 0,
      payloadKb: 0,
      byProvenance: { SNL: 2 },
      files: 0,
      bytes: 0,
      bytesCopied: 0,
      checksumOnlyFiles: 0
    });
    expect(parseRunSourceSummary("nope")).toBeUndefined();
    expect(parseRunSourceSummary(null)).toBeUndefined();
    expect(parseRunSourceSummary({ byProvenance: null })?.byProvenance).toEqual({});
  });
});
