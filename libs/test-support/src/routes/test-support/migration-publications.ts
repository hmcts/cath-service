import { CONTAINER, deleteBlob } from "@hmcts/azure-blob";
import { prisma } from "@hmcts/postgres-prisma";
import type { Request, Response } from "express";

// Matches FIXTURE_ARTEFACT_ID_PREFIX in libs/migration/src/publications/fixture-source.ts: each fixture ID is the
// prefix and a two-digit number. Not imported, because @hmcts/system-admin-pages (which @hmcts/migration depends
// on) depends on this package.
const FIXTURE_ARTEFACT_ID_PREFIX = "e2e1484a-0000-4000-8000-0000000000";
const FIXTURE_ARTEFACT_IDS = Array.from({ length: 99 }, (_, index) => `${FIXTURE_ARTEFACT_ID_PREFIX}${String(index + 1).padStart(2, "0")}`);

// Deletes the artefacts a fixture publications migration created (their search rows cascade), their blobs, and
// the publications runs the given admin started since startedAfter, so the next E2E run starts from the same counts
export const DELETE = async (req: Request, res: Response) => {
  try {
    const { startedByEmail, startedAfter } = req.body ?? {};
    const since = typeof startedAfter === "string" ? new Date(startedAfter) : undefined;

    if (typeof startedByEmail !== "string" || !startedByEmail.trim() || !since || Number.isNaN(since.getTime())) {
      return res.status(400).json({ error: "startedByEmail and startedAfter (an ISO date) are required" });
    }

    const migrated = await prisma.artefact.findMany({ where: { artefactId: { in: FIXTURE_ARTEFACT_IDS } }, select: { artefactId: true } });
    for (const { artefactId } of migrated) {
      await deleteBlob(artefactId, CONTAINER.ARTEFACT);
      await deleteBlob(`${artefactId}.pdf`, CONTAINER.PUBLICATIONS);
      await deleteBlob(`${artefactId}.xlsx`, CONTAINER.PUBLICATIONS);
    }

    const [artefacts, runs] = await prisma.$transaction([
      prisma.artefact.deleteMany({ where: { artefactId: { in: FIXTURE_ARTEFACT_IDS } } }),
      prisma.migrationRun.deleteMany({
        where: { area: "PUBLICATIONS", startedByEmail: { equals: startedByEmail.trim(), mode: "insensitive" }, startedAt: { gte: since } }
      })
    ]);

    return res.json({ deletedArtefacts: artefacts.count, deletedRuns: runs.count });
  } catch (error) {
    console.error("Error deleting publication migration test data:", error);
    return res.status(500).json({ error: "Failed to delete publication migration test data" });
  }
};
