import { writeLocation } from "@hmcts/location";
import type { Prisma } from "@hmcts/postgres-prisma";
import { normaliseOgLocations } from "../og-locations/og-location-normaliser.js";
import type { OgLocation } from "../og-locations/og-location-parser.js";
import { loadAiLocations, loadDependents, loadTaxonomy, type Taxonomy } from "../plan/ai-location-queries.js";
import { buildMigrationPlan, type IdChange, type MigrationPlan, type PlanEntry } from "../plan/migration-plan.js";

const LOCATION_SUBSCRIPTION = "LOCATION_ID";
const PARKED_NAME_PREFIX = "__location_migration_";
const PARKED_WELSH_NAME_PREFIX = "__location_migration_w_";

export async function applyMigrationPlan(tx: Prisma.TransactionClient, { ogLocations, expectedPlanHash }: ApplyInput): Promise<ApplyResult> {
  // Blocks inserts (publication ingestion, new subscriptions) for the few seconds this takes, so nothing is written under an old ID after it moves
  await tx.$executeRaw`LOCK TABLE location, artefact, artefact_archive, subscription IN SHARE ROW EXCLUSIVE MODE`;

  const taxonomy = await loadTaxonomy(tx);
  const plan = buildMigrationPlan({
    og: normaliseOgLocations(ogLocations, taxonomy),
    ai: await loadAiLocations(tx),
    dependents: await loadDependents(tx)
  });

  if (plan.blockingIssues.length > 0) {
    return { kind: "blocked", plan, taxonomy };
  }
  if (plan.planHash !== expectedPlanHash) {
    return { kind: "plan-changed", plan, taxonomy };
  }

  if (plan.removals.length > 0) {
    await tx.location.deleteMany({ where: { locationId: { in: plan.removals } } });
  }

  for (const locationId of plan.entries.filter(needsNameParked).map((entry) => entry.ai?.locationId as number)) {
    await tx.location.update({
      where: { locationId },
      data: { name: `${PARKED_NAME_PREFIX}${locationId}`, welshName: `${PARKED_WELSH_NAME_PREFIX}${locationId}` }
    });
  }

  await moveLocationIds(tx, plan.idChanges);
  await moveDependentRecords(tx, plan.idChanges);

  // Cleared for every written location before any is written, so a reference can move to another location
  // without breaking the unique (provenance, provenance_location_id). writeLocation's own delete is then a no-op
  const targetIds = plan.writes.map((write) => write.locationId);
  if (targetIds.length > 0) {
    await tx.locationReference.deleteMany({ where: { locationId: { in: targetIds } } });
  }
  for (const write of plan.writes) {
    await writeLocation(tx, write);
  }

  return { kind: "applied", plan, taxonomy };
}

function needsNameParked(entry: PlanEntry): boolean {
  return (
    entry.og !== null &&
    entry.ai !== null &&
    (entry.status === "idChanged" || entry.changedFields.includes("name") || entry.changedFields.includes("welshName"))
  );
}

// Postgres checks unique constraints row by row, so a chain (1→300, 300→5) or a swap (1↔2) only works through
// temporary IDs. AI CaTH's IDs are positive, so each location is first parked at its negative. ON UPDATE CASCADE
// moves its regions, sub-jurisdictions, references and metadata with it.
async function moveLocationIds(tx: Prisma.TransactionClient, idChanges: IdChange[]): Promise<void> {
  for (const { fromId } of idChanges) {
    await tx.location.update({ where: { locationId: fromId }, data: { locationId: -fromId } });
  }
  for (const { fromId, toId } of idChanges) {
    await tx.location.update({ where: { locationId: -fromId }, data: { locationId: toId } });
  }
}

// These columns hold the location ID as text with no foreign key. Every mapping moves to its own temporary value
// before any moves to its final one, so a record moved by one mapping is never moved again by another.
async function moveDependentRecords(tx: Prisma.TransactionClient, idChanges: IdChange[]): Promise<void> {
  const temporary = ({ fromId }: IdChange) => `${PARKED_NAME_PREFIX}${fromId}`;
  const phases: [(change: IdChange) => string, (change: IdChange) => string][] = [
    [({ fromId }) => String(fromId), temporary],
    [temporary, ({ toId }) => String(toId)]
  ];

  for (const [from, to] of phases) {
    for (const change of idChanges) {
      await tx.artefact.updateMany({ where: { locationId: from(change) }, data: { locationId: to(change) } });
      await tx.artefactArchive.updateMany({ where: { locationId: from(change) }, data: { locationId: to(change) } });
      await tx.subscription.updateMany({
        where: { searchType: LOCATION_SUBSCRIPTION, searchValue: from(change) },
        data: { searchValue: to(change) }
      });
    }
  }
}

interface ApplyInput {
  ogLocations: OgLocation[];
  expectedPlanHash: string;
}

export interface ApplyResult {
  kind: "applied" | "blocked" | "plan-changed";
  plan: MigrationPlan;
  taxonomy: Taxonomy;
}
