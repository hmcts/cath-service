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

  await parkNames(
    tx,
    plan.entries.filter(needsNameParked).map((entry) => entry.ai?.locationId as number)
  );
  await moveLocationIds(tx, plan.idChanges);
  await moveDependentRecords(tx, plan.idChanges);

  // Cleared for every written location before any is written, so a reference can move to another location
  // without breaking the unique (provenance, provenance_location_id). writeLocation's own delete is then a no-op
  const targetIds = plan.writes.map((write) => write.locationId);
  if (targetIds.length > 0) {
    await tx.locationReference.deleteMany({ where: { locationId: { in: targetIds } } });
  }
  // Each write is several dependent statements on the transaction's single connection, so locations are written one at a time
  for (const write of plan.writes) {
    await writeLocation(tx, write); // NOSONAR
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

async function parkNames(tx: Prisma.TransactionClient, locationIds: number[]): Promise<void> {
  if (locationIds.length === 0) {
    return;
  }
  await tx.$executeRaw`
    UPDATE location
    SET name = ${PARKED_NAME_PREFIX}::text || location_id::text, welsh_name = ${PARKED_WELSH_NAME_PREFIX}::text || location_id::text
    WHERE location_id = ANY(${locationIds}::int[])`;
}

// Postgres checks unique constraints row by row, so a chain (1→300, 300→5) or a swap (1↔2) only works through
// temporary IDs. AI CaTH's IDs are positive, so each location is first parked at its negative. ON UPDATE CASCADE
// moves its regions, sub-jurisdictions, references and metadata with it.
async function moveLocationIds(tx: Prisma.TransactionClient, idChanges: IdChange[]): Promise<void> {
  if (idChanges.length === 0) {
    return;
  }
  const fromIds = idChanges.map(({ fromId }) => fromId);
  const toIds = idChanges.map(({ toId }) => toId);
  await tx.$executeRaw`
    UPDATE location
    SET location_id = -location_id
    WHERE location_id = ANY(${fromIds}::int[])`;
  await tx.$executeRaw`
    UPDATE location
    SET location_id = change.to_id
    FROM unnest(${fromIds}::int[], ${toIds}::int[]) AS change(from_id, to_id)
    WHERE location.location_id = -change.from_id`;
}

// These columns hold the location ID as text with no foreign key. Every mapping moves to its own temporary value
// before any moves to its final one, so a record moved by one mapping is never moved again by another.
async function moveDependentRecords(tx: Prisma.TransactionClient, idChanges: IdChange[]): Promise<void> {
  if (idChanges.length === 0) {
    return;
  }
  const fromValues = idChanges.map(({ fromId }) => String(fromId));
  const temporaryValues = idChanges.map(({ fromId }) => `${PARKED_NAME_PREFIX}${fromId}`);
  const toValues = idChanges.map(({ toId }) => String(toId));
  await remapDependentRecords(tx, fromValues, temporaryValues);
  await remapDependentRecords(tx, temporaryValues, toValues);
}

async function remapDependentRecords(tx: Prisma.TransactionClient, fromValues: string[], toValues: string[]): Promise<void> {
  await tx.$executeRaw`
    UPDATE artefact
    SET location_id = change.to_value
    FROM unnest(${fromValues}::text[], ${toValues}::text[]) AS change(from_value, to_value)
    WHERE artefact.location_id = change.from_value`;
  await tx.$executeRaw`
    UPDATE artefact_archive
    SET location_id = change.to_value
    FROM unnest(${fromValues}::text[], ${toValues}::text[]) AS change(from_value, to_value)
    WHERE artefact_archive.location_id = change.from_value`;
  await tx.$executeRaw`
    UPDATE subscription
    SET search_value = change.to_value
    FROM unnest(${fromValues}::text[], ${toValues}::text[]) AS change(from_value, to_value)
    WHERE subscription.search_type = ${LOCATION_SUBSCRIPTION} AND subscription.search_value = change.from_value`;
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
