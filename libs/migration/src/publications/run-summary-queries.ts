import { type Prisma, prisma } from "@hmcts/postgres-prisma";
import { parsePublicationMigrationOptions } from "./options-validation.js";
import type { SourceSummary } from "./selection.js";

const RUNS_SEARCHED = 20;
const FULL_RUN_OPTIONS = [
  { options: { path: ["scope"], equals: "ALL" } },
  { options: { path: ["includeExpired"], equals: true } },
  { options: { path: ["sourceSystems"], equals: [] } }
];

export async function saveRunSourceSummary(runId: string, summary: RunSourceSummary): Promise<void> {
  await prisma.migrationRun.update({ where: { runId }, data: { sourceSummary: summary as unknown as Prisma.InputJsonValue } });
}

// The metadata call is unfiltered, so every run's summary counts all of OG CaTH's artefacts. Its files and bytes,
// though, count only the run's selection, so with isFullRun only a run of every publication (all source systems,
// expired included) is read. A run that stopped before fetching has no summary, so the latest few runs are read
// and the first with one is used.
export async function findLatestRunSourceSummary(area: string, filter: { isFullRun?: boolean } = {}): Promise<RunSourceSummaryRecord | undefined> {
  const runs = await prisma.migrationRun.findMany({
    where: { area, ...(filter.isFullRun ? { AND: FULL_RUN_OPTIONS } : {}) },
    orderBy: { startedAt: "desc" },
    take: RUNS_SEARCHED,
    select: { runId: true, startedAt: true, status: true, options: true, sourceSummary: true }
  });
  for (const run of runs) {
    const summary = parseRunSourceSummary(run.sourceSummary);
    if (summary && (!filter.isFullRun || isFullRun(run.options))) return { runId: run.runId, startedAt: run.startedAt, status: run.status, summary };
  }
  return undefined;
}

export async function findRunSourceSummary(runId: string): Promise<RunSourceSummary | undefined> {
  const run = await prisma.migrationRun.findUnique({ where: { runId }, select: { sourceSummary: true } });
  return run ? parseRunSourceSummary(run.sourceSummary) : undefined;
}

export function parseRunSourceSummary(value: unknown): RunSourceSummary | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const summary = value as Record<string, unknown>;
  const number = (key: string) => (typeof summary[key] === "number" ? (summary[key] as number) : 0);
  const byProvenance = typeof summary.byProvenance === "object" && summary.byProvenance !== null ? (summary.byProvenance as Record<string, unknown>) : {};
  return {
    artefacts: number("artefacts"),
    flatFiles: number("flatFiles"),
    payloadKb: number("payloadKb"),
    byProvenance: Object.fromEntries(Object.entries(byProvenance).filter((entry): entry is [string, number] => typeof entry[1] === "number")),
    files: number("files"),
    bytes: number("bytes"),
    bytesCopied: number("bytesCopied"),
    checksumOnlyFiles: number("checksumOnlyFiles")
  };
}

// The database filter does the work; this guards against a JSON match the filter reads differently
function isFullRun(value: unknown): boolean {
  const options = parsePublicationMigrationOptions(value);
  return options?.scope === "ALL" && options.includeExpired && options.sourceSystems.length === 0;
}

// OG CaTH as a whole (artefacts, flat files, per provenance), then the selection's files as the manifests list them
// (files, bytes), the bytes this run copied (would copy, in a dry run), and how many of the copied files OG CaTH
// gave no size for, so were checked by CRC-32 only
export interface RunSourceSummary extends SourceSummary {
  files: number;
  bytes: number;
  bytesCopied: number;
  checksumOnlyFiles: number;
}

export interface RunSourceSummaryRecord {
  runId: string;
  startedAt: Date;
  status: string;
  summary: RunSourceSummary;
}
