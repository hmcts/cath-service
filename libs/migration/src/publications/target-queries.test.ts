import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TargetArtefact } from "./mapping.js";
import {
  finaliseMigratedArtefact,
  findArtefactSnapshot,
  findExistingArtefacts,
  findSupersedeKeyHolders,
  restoreArtefactSnapshot,
  writeMigratedArtefact
} from "./target-queries.js";

const tx = {
  artefact: { upsert: vi.fn(), update: vi.fn() },
  artefactSearch: { deleteMany: vi.fn(), createMany: vi.fn() }
};

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    artefact: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx))
  }
}));

const ARTEFACT: TargetArtefact = {
  artefactId: "a1",
  type: "LIST",
  locationId: "240",
  listTypeId: 999,
  listTypeName: "CIVIL_DAILY_CAUSE_LIST",
  contentDate: new Date("2026-06-10T00:00:00Z"),
  sensitivity: "PUBLIC",
  language: "ENGLISH",
  displayFrom: null,
  displayTo: null,
  lastReceivedDate: new Date("2026-06-09T10:00:00Z"),
  isFlatFile: false,
  provenance: "SNL",
  supersededCount: 1,
  sourceArtefactId: null
};

describe("target-queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("findExistingArtefacts", () => {
    it("should map each existing artefact ID to its last received date", async () => {
      // Arrange
      const received = new Date("2026-06-01T00:00:00Z");
      vi.mocked(prisma.artefact.findMany).mockResolvedValue([{ artefactId: "a1", lastReceivedDate: received }] as never);

      // Act
      const existing = await findExistingArtefacts(["a1", "a2"]);

      // Assert
      expect(existing).toEqual(new Map([["a1", received]]));
      expect(prisma.artefact.findMany).toHaveBeenCalledWith({
        where: { artefactId: { in: ["a1", "a2"] } },
        select: { artefactId: true, lastReceivedDate: true }
      });
    });

    it("should not query for no IDs", async () => {
      expect(await findExistingArtefacts([])).toEqual(new Map());
      expect(prisma.artefact.findMany).not.toHaveBeenCalled();
    });
  });

  describe("findSupersedeKeyHolders", () => {
    it("should look up every key in one query and map each key to its holder", async () => {
      // Arrange
      vi.mocked(prisma.artefact.findMany).mockResolvedValue([
        { artefactId: "ai-1", locationId: "240", listTypeId: 999, contentDate: ARTEFACT.contentDate, language: "ENGLISH", provenance: "SNL" }
      ] as never);

      // Act
      const holders = await findSupersedeKeyHolders([ARTEFACT]);

      // Assert
      expect(holders).toEqual(new Map([["240|999|2026-06-10|ENGLISH|SNL", "ai-1"]]));
      expect(vi.mocked(prisma.artefact.findMany).mock.calls[0][0]).toMatchObject({
        where: { OR: [{ locationId: "240", listTypeId: 999, contentDate: ARTEFACT.contentDate, language: "ENGLISH", provenance: "SNL" }] }
      });
    });

    it("should not query for no artefacts", async () => {
      expect(await findSupersedeKeyHolders([])).toEqual(new Map());
      expect(prisma.artefact.findMany).not.toHaveBeenCalled();
    });
  });

  describe("writeMigratedArtefact", () => {
    it("should upsert the artefact under its OG CaTH ID and replace its search rows in one transaction", async () => {
      // Act
      await writeMigratedArtefact(ARTEFACT, [{ caseNumber: "C1", caseName: null }]);

      // Assert
      const { listTypeName: _name, artefactId: _id, ...fields } = ARTEFACT;
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.artefact.upsert).toHaveBeenCalledWith({ where: { artefactId: "a1" }, create: { artefactId: "a1", ...fields }, update: fields });
      expect(tx.artefactSearch.deleteMany).toHaveBeenCalledWith({ where: { artefactId: "a1" } });
      expect(tx.artefactSearch.createMany).toHaveBeenCalledWith({ data: [{ artefactId: "a1", caseNumber: "C1", caseName: null }] });
    });

    it("should write no search rows when there are none", async () => {
      // Act
      await writeMigratedArtefact(ARTEFACT, []);

      // Assert
      expect(tx.artefactSearch.deleteMany).toHaveBeenCalled();
      expect(tx.artefactSearch.createMany).not.toHaveBeenCalled();
    });

    it("should write the held-back fields in place of the new ones", async () => {
      // Arrange
      const heldBack = { sensitivity: "CLASSIFIED", lastReceivedDate: new Date("2026-01-01T00:00:00Z") };

      // Act
      await writeMigratedArtefact(ARTEFACT, [], heldBack);

      // Assert
      expect(tx.artefact.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: expect.objectContaining(heldBack), create: expect.objectContaining(heldBack) })
      );
    });
  });

  describe("finaliseMigratedArtefact", () => {
    it("should write the sensitivity and last received date an update held back", async () => {
      // Act
      await finaliseMigratedArtefact(ARTEFACT);

      // Assert
      expect(prisma.artefact.update).toHaveBeenCalledWith({
        where: { artefactId: "a1" },
        data: { sensitivity: "PUBLIC", lastReceivedDate: ARTEFACT.lastReceivedDate }
      });
    });
  });

  describe("findArtefactSnapshot", () => {
    it("should read AI CaTH's row and search rows", async () => {
      // Arrange
      const { listTypeName: _name, artefactId: _id, ...fields } = ARTEFACT;
      vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ ...fields, artefactSearches: [{ caseNumber: "C1", caseName: null }] } as never);

      // Act
      const snapshot = await findArtefactSnapshot("a1");

      // Assert
      expect(snapshot).toEqual({ fields, search: [{ caseNumber: "C1", caseName: null }] });
      expect(vi.mocked(prisma.artefact.findUnique).mock.calls[0][0]).toMatchObject({ where: { artefactId: "a1" } });
    });

    it("should return null when the artefact is not in AI CaTH", async () => {
      vi.mocked(prisma.artefact.findUnique).mockResolvedValue(null);
      await expect(findArtefactSnapshot("a1")).resolves.toBeNull();
    });
  });

  describe("restoreArtefactSnapshot", () => {
    it("should put the row and its search rows back in one transaction", async () => {
      // Arrange
      const { listTypeName: _name, artefactId: _id, ...fields } = ARTEFACT;

      // Act
      await restoreArtefactSnapshot("a1", { fields, search: [{ caseNumber: "C1", caseName: null }] });

      // Assert
      expect(tx.artefact.update).toHaveBeenCalledWith({ where: { artefactId: "a1" }, data: fields });
      expect(tx.artefactSearch.deleteMany).toHaveBeenCalledWith({ where: { artefactId: "a1" } });
      expect(tx.artefactSearch.createMany).toHaveBeenCalledWith({ data: [{ artefactId: "a1", caseNumber: "C1", caseName: null }] });
    });

    it("should write no search rows when the snapshot had none", async () => {
      // Arrange
      const { listTypeName: _name, artefactId: _id, ...fields } = ARTEFACT;

      // Act
      await restoreArtefactSnapshot("a1", { fields, search: [] });

      // Assert
      expect(tx.artefactSearch.createMany).not.toHaveBeenCalled();
    });
  });
});
