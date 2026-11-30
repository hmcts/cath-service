import { prisma } from "@hmcts/postgres-prisma";
import type { Request, Response } from "express";

// Matches FIXTURE_PROVENANCE_ID_PREFIX in libs/migration/src/users/fixture-source.ts. Not imported, because
// @hmcts/system-admin-pages (which @hmcts/migration depends on) depends on this package.
const FIXTURE_PROVENANCE_ID_PREFIX = "E2E_MIGRATION_";

// Deletes the users a fixture migration created (their subscriptions and list types cascade) and the migration
// runs the given admin started since startedAfter (the start of the E2E session), so the next E2E run starts from
// the same counts and no earlier run history is touched
export const DELETE = async (req: Request, res: Response) => {
  try {
    const { startedByEmail, startedAfter } = req.body ?? {};
    const since = typeof startedAfter === "string" ? new Date(startedAfter) : undefined;

    if (typeof startedByEmail !== "string" || !startedByEmail.trim() || !since || Number.isNaN(since.getTime())) {
      return res.status(400).json({ error: "startedByEmail and startedAfter (an ISO date) are required" });
    }

    const [users, runs] = await prisma.$transaction([
      prisma.user.deleteMany({ where: { userProvenanceId: { startsWith: FIXTURE_PROVENANCE_ID_PREFIX } } }),
      prisma.migrationRun.deleteMany({ where: { startedByEmail: { equals: startedByEmail.trim(), mode: "insensitive" }, startedAt: { gte: since } } })
    ]);

    return res.json({ deletedUsers: users.count, deletedRuns: runs.count });
  } catch (error) {
    console.error("Error deleting migration test data:", error);
    return res.status(500).json({ error: "Failed to delete migration test data" });
  }
};
