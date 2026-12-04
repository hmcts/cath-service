import { prisma } from "@hmcts/postgres-prisma";
import { RUN_MODE } from "../run/run-lifecycle.js";
import { type ActiveRun, findActiveRun, findLatestRun, type MigrationRunRecord } from "../run/run-queries.js";
import { PUBLICATION_MIGRATION_AREA } from "./publication-migration.js";
import { findLatestRunSourceSummary } from "./run-summary-queries.js";

const ALL_MODES = [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN];
// A run that stopped part way has counted only some of the files
const FINISHED_STATUSES = ["COMPLETED", "COMPLETED_WITH_ERRORS"];

// Loading the page never calls PIP, so it still works when PIP is down. OG CaTH counts come from the latest run's
// summary of the unfiltered metadata; file counts only from a finished run of every publication (all source systems,
// expired included), as any filter narrows what the run downloads. AI CaTH is live.
export async function getPublicationMigrationSummary(): Promise<PublicationMigrationSummary> {
  const [aiArtefacts, aiFlatFiles, aiByProvenance, latestSummary, latestAllSummary, lastRun, activeRun] = await Promise.all([
    prisma.artefact.count(),
    prisma.artefact.count({ where: { isFlatFile: true } }),
    prisma.artefact.groupBy({ by: ["provenance"], _count: { _all: true } }),
    findLatestRunSourceSummary(PUBLICATION_MIGRATION_AREA),
    findLatestRunSourceSummary(PUBLICATION_MIGRATION_AREA, { isFullRun: true }),
    findLatestRun(PUBLICATION_MIGRATION_AREA, { modes: ALL_MODES }),
    findActiveRun()
  ]);
  const isAllRunFinished = latestAllSummary !== undefined && FINISHED_STATUSES.includes(latestAllSummary.status);

  return {
    aiCath: {
      artefacts: aiArtefacts,
      flatFiles: aiFlatFiles,
      byProvenance: Object.fromEntries(aiByProvenance.map((group) => [group.provenance, group._count._all]))
    },
    ogCath: latestSummary
      ? {
          artefacts: latestSummary.summary.artefacts,
          flatFiles: latestSummary.summary.flatFiles,
          byProvenance: latestSummary.summary.byProvenance,
          asAt: latestSummary.startedAt,
          files: isAllRunFinished
            ? { count: latestAllSummary.summary.files, bytes: latestAllSummary.summary.bytes, asAt: latestAllSummary.startedAt }
            : undefined
        }
      : undefined,
    lastRun: lastRun ?? undefined,
    activeRun
  };
}

export interface PublicationMigrationSummary {
  aiCath: { artefacts: number; flatFiles: number; byProvenance: Record<string, number> };
  ogCath?: {
    artefacts: number;
    flatFiles: number;
    byProvenance: Record<string, number>;
    asAt: Date;
    // The publication files (payloads, PDFs and Excel files) the latest finished full run found
    files?: { count: number; bytes: number; asAt: Date };
  };
  lastRun?: MigrationRunRecord;
  activeRun: ActiveRun | null;
}
