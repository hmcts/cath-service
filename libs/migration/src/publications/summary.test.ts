import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findActiveRun, findLatestRun } from "../run/run-queries.js";
import { findLatestRunSourceSummary } from "./run-summary-queries.js";
import { getPublicationMigrationSummary } from "./summary.js";

vi.mock("@hmcts/postgres-prisma", () => ({ prisma: { artefact: { count: vi.fn(), groupBy: vi.fn() } } }));
vi.mock("../run/run-queries.js", () => ({ findActiveRun: vi.fn(), findLatestRun: vi.fn() }));
vi.mock("./run-summary-queries.js", () => ({ findLatestRunSourceSummary: vi.fn() }));
vi.mock("./publication-migration.js", () => ({ PUBLICATION_MIGRATION_AREA: "PUBLICATIONS" }));

const SUMMARY = {
  artefacts: 15,
  flatFiles: 2,
  payloadKb: 7,
  byProvenance: { SNL: 4, PDDA: 2 },
  files: 19,
  bytes: 6000,
  bytesCopied: 2000,
  checksumOnlyFiles: 0
};
const AS_AT = new Date("2026-11-30T10:00:00Z");
const ALL_AS_AT = new Date("2026-11-29T10:00:00Z");

describe("getPublicationMigrationSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.artefact.count).mockResolvedValueOnce(40).mockResolvedValueOnce(3);
    vi.mocked(prisma.artefact.groupBy).mockResolvedValue([
      { provenance: "SNL", _count: { _all: 30 } },
      { provenance: "MANUAL_UPLOAD", _count: { _all: 10 } }
    ] as never);
    vi.mocked(findLatestRun).mockResolvedValue(null);
    vi.mocked(findActiveRun).mockResolvedValue(null);
  });

  it("should give live AI CaTH counts and OG CaTH counts from the latest runs, without calling PIP", async () => {
    // Arrange
    vi.mocked(findLatestRunSourceSummary)
      .mockResolvedValueOnce({ runId: "latest", startedAt: AS_AT, status: "FAILED", summary: SUMMARY })
      .mockResolvedValueOnce({ runId: "all", startedAt: ALL_AS_AT, status: "COMPLETED_WITH_ERRORS", summary: { ...SUMMARY, files: 21, bytes: 7000 } });

    // Act
    const summary = await getPublicationMigrationSummary();

    // Assert
    expect(summary).toEqual({
      aiCath: { artefacts: 40, flatFiles: 3, byProvenance: { SNL: 30, MANUAL_UPLOAD: 10 } },
      ogCath: { artefacts: 15, flatFiles: 2, byProvenance: { SNL: 4, PDDA: 2 }, asAt: AS_AT, files: { count: 21, bytes: 7000, asAt: ALL_AS_AT } },
      lastRun: undefined,
      activeRun: null
    });
    expect(prisma.artefact.count).toHaveBeenCalledWith({ where: { isFlatFile: true } });
    expect(findLatestRunSourceSummary).toHaveBeenCalledWith("PUBLICATIONS", { isFullRun: true });
  });

  it("should leave out file counts when the latest all-publications run did not finish", async () => {
    // Arrange
    vi.mocked(findLatestRunSourceSummary)
      .mockResolvedValueOnce({ runId: "latest", startedAt: AS_AT, status: "IN_PROGRESS", summary: SUMMARY })
      .mockResolvedValueOnce({ runId: "latest", startedAt: AS_AT, status: "IN_PROGRESS", summary: SUMMARY });

    // Act
    const summary = await getPublicationMigrationSummary();

    // Assert
    expect(summary.ogCath?.files).toBeUndefined();
  });

  it("should have no OG CaTH counts before the first run, and give the last and active runs", async () => {
    // Arrange
    const lastRun = { runId: "r1", status: "COMPLETED" };
    const activeRun = { runId: "r2", area: "USERS", mode: "MIGRATE", startedByEmail: "a@example.com", startedAt: AS_AT };
    vi.mocked(findLatestRunSourceSummary).mockResolvedValue(undefined);
    vi.mocked(findLatestRun).mockResolvedValue(lastRun as never);
    vi.mocked(findActiveRun).mockResolvedValue(activeRun);

    // Act
    const summary = await getPublicationMigrationSummary();

    // Assert
    expect(summary.ogCath).toBeUndefined();
    expect(summary.lastRun).toBe(lastRun);
    expect(summary.activeRun).toBe(activeRun);
    expect(findLatestRun).toHaveBeenCalledWith("PUBLICATIONS", { modes: ["MIGRATE", "DRY_RUN"] });
  });
});
