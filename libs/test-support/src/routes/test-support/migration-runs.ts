import { prisma } from "@hmcts/postgres-prisma";
import type { Request, Response } from "express";

// Match FIXTURE_PROVENANCE_ID_PREFIX in libs/migration/src/users/fixture-source.ts and reverse-users/fixture-target.ts.
// Not imported, because @hmcts/system-admin-pages (which @hmcts/migration depends on) depends on this package.
const FIXTURE_PROVENANCE_ID_PREFIX = "E2E_MIGRATION_";
const PROVENANCE_ID_PREFIX_BY_AREA: Record<string, string> = {
  USERS: FIXTURE_PROVENANCE_ID_PREFIX,
  REVERSE_USERS: "E2E_REVERSE_"
};

// Deletes the users a fixture migration created (their subscriptions and list types cascade) and the migration
// runs the given admin started since startedAfter (the start of the E2E session), so the next E2E run starts from
// the same counts and no earlier run history is touched
export const DELETE = async (req: Request, res: Response) => {
  try {
    const { startedByEmail, startedAfter, area } = req.body ?? {};
    const since = typeof startedAfter === "string" ? new Date(startedAfter) : undefined;

    if (typeof startedByEmail !== "string" || !startedByEmail.trim() || !since || Number.isNaN(since.getTime())) {
      return res.status(400).json({ error: "startedByEmail and startedAfter (an ISO date) are required" });
    }
    if (area !== undefined && !(area in PROVENANCE_ID_PREFIX_BY_AREA)) {
      return res.status(400).json({ error: `area must be one of ${Object.keys(PROVENANCE_ID_PREFIX_BY_AREA).join(", ")}` });
    }

    // With an area, only that area's runs and users go, so one spec's cleanup never deletes another's run in progress
    const prefix = area ? PROVENANCE_ID_PREFIX_BY_AREA[area] : FIXTURE_PROVENANCE_ID_PREFIX;
    const [users, runs] = await prisma.$transaction([
      prisma.user.deleteMany({ where: { userProvenanceId: { startsWith: prefix } } }),
      prisma.migrationRun.deleteMany({
        where: { startedByEmail: { equals: startedByEmail.trim(), mode: "insensitive" }, startedAt: { gte: since }, ...(area ? { area } : {}) }
      })
    ]);

    return res.json({ deletedUsers: users.count, deletedRuns: runs.count });
  } catch (error) {
    console.error("Error deleting migration test data:", error);
    return res.status(500).json({ error: "Failed to delete migration test data" });
  }
};
