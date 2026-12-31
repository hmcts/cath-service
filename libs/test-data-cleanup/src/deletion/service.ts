import { prisma } from "@hmcts/postgres-prisma";
import { type CleanupCounts, type CleanupCriteria, DATA_TYPES, type DataType, emptyCounts, totalCount } from "../criteria/model.js";
import {
  buildArtefactWhere,
  buildJurisdictionWhere,
  buildListTypeWhere,
  buildLocationWhere,
  buildMediaApplicationWhere,
  buildRegionWhere,
  buildSubJurisdictionWhere,
  buildSubscriptionWhere,
  buildThirdPartyUserWhere,
  buildUserArchiveWhere,
  buildUserWhere
} from "../matching/where-builders.js";
import { type BlobFailure, deleteArtefactBlobs } from "./blob-deletion.js";

// Deleting these while their artefacts remain would orphan the artefacts (location) or fail on the foreign key (list type)
const STEPS_NEEDING_ARTEFACTS_GONE: ReadonlySet<DataType> = new Set(["locations", "listTypes"]);

const DELETERS: Record<Exclude<DataType, "artefacts">, (criteria: CleanupCriteria) => Promise<number>> = {
  subscriptions: async (criteria) => deleteWhere(await buildSubscriptionWhere(criteria), (where) => prisma.subscription.deleteMany({ where })),
  users: (criteria) => deleteWhere(buildUserWhere(criteria), (where) => prisma.user.deleteMany({ where })),
  userArchives: (criteria) => deleteWhere(buildUserArchiveWhere(criteria), (where) => prisma.userArchive.deleteMany({ where })),
  // CASCADE handles the location junction tables
  locations: (criteria) => deleteWhere(buildLocationWhere(criteria), (where) => prisma.location.deleteMany({ where })),
  listTypes: (criteria) => deleteWhere(buildListTypeWhere(criteria), (where) => prisma.listType.deleteMany({ where })),
  subJurisdictions: deleteSubJurisdictions,
  jurisdictions: (criteria) => deleteWhere(buildJurisdictionWhere(criteria), (where) => prisma.jurisdiction.deleteMany({ where })),
  regions: deleteRegions,
  mediaApplications: (criteria) => deleteWhere(buildMediaApplicationWhere(criteria), (where) => prisma.mediaApplication.deleteMany({ where })),
  thirdPartyUsers: (criteria) => deleteWhere(buildThirdPartyUserWhere(criteria), (where) => prisma.thirdPartyUser.deleteMany({ where }))
};

// Steps run independently so one failure does not leave everything after it behind
export async function runCleanup(criteria: CleanupCriteria): Promise<CleanupResult> {
  const deleted = emptyCounts();
  const blobFiles = { artefact: 0, publications: 0 };
  const blobFailures: BlobFailure[] = [];
  const failures: CleanupFailure[] = [];
  const skippedSteps: DataType[] = [];
  let isArtefactStepIncomplete = false;

  for (const step of DATA_TYPES) {
    if (isArtefactStepIncomplete && STEPS_NEEDING_ARTEFACTS_GONE.has(step)) {
      skippedSteps.push(step);
      continue;
    }

    try {
      if (step === "artefacts") {
        const outcome = await deleteArtefacts(criteria, blobFiles);
        deleted.artefacts = outcome.count;
        blobFailures.push(...outcome.blobFailures);
        isArtefactStepIncomplete = outcome.blobFailures.length > 0;
      } else {
        deleted[step] = await DELETERS[step](criteria);
      }
    } catch (error) {
      console.error(`Cleanup step ${step} failed for prefix ${criteria.prefix}:`, error);
      failures.push({ step, error: error instanceof Error ? error.message : String(error) });
      if (step === "artefacts") {
        isArtefactStepIncomplete = true;
      }
    }
  }

  return { deleted, blobFiles, blobFailures, failures, skippedSteps };
}

// Every data type, no filters: the contract of DELETE /test-support/cleanup
export async function cleanupByPrefix(prefix: string): Promise<PrefixCleanupResult> {
  const result = await runCleanup({ prefix, dataTypes: [...DATA_TYPES], sourceSystems: [] });
  return {
    prefix,
    deleted: totalCount(result.deleted),
    details: result.deleted,
    blobFiles: result.blobFiles,
    blobFailures: result.blobFailures,
    skippedSteps: result.skippedSteps,
    failures: result.failures
  };
}

// Files are removed first and a row is only deleted once all of its files are gone, so no file is left without a record pointing at it
async function deleteArtefacts(criteria: CleanupCriteria, blobFiles: CleanupResult["blobFiles"]): Promise<{ count: number; blobFailures: BlobFailure[] }> {
  const where = await buildArtefactWhere(criteria);
  if (!where) return { count: 0, blobFailures: [] };

  const artefacts = await prisma.artefact.findMany({ where, select: { artefactId: true, sourceArtefactId: true } });
  if (artefacts.length === 0) return { count: 0, blobFailures: [] };

  const blobResult = await deleteArtefactBlobs(artefacts);
  blobFiles.artefact += blobResult.artefact;
  blobFiles.publications += blobResult.publications;

  const failedIds = new Set(blobResult.failures.map((failure) => failure.artefactId));
  const deletableIds = artefacts.map((artefact) => artefact.artefactId).filter((id) => !failedIds.has(id));
  if (deletableIds.length === 0) return { count: 0, blobFailures: blobResult.failures };

  const result = await prisma.artefact.deleteMany({ where: { artefactId: { in: deletableIds } } });
  return { count: result.count, blobFailures: blobResult.failures };
}

async function deleteWhere<W>(where: W | null, remove: (where: W) => Promise<{ count: number }>): Promise<number> {
  if (!where) return 0;
  return (await remove(where)).count;
}

// The link tables cascade from location and list type but not from sub-jurisdiction, so links to unprefixed rows are removed first
async function deleteSubJurisdictions(criteria: CleanupCriteria): Promise<number> {
  const where = buildSubJurisdictionWhere(criteria);
  if (!where) return 0;

  const rows = await prisma.subJurisdiction.findMany({ where, select: { subJurisdictionId: true } });
  const ids = rows.map((row) => row.subJurisdictionId);
  if (ids.length === 0) return 0;

  await prisma.locationSubJurisdiction.deleteMany({ where: { subJurisdictionId: { in: ids } } });
  await prisma.listTypeSubJurisdiction.deleteMany({ where: { subJurisdictionId: { in: ids } } });
  return (await prisma.subJurisdiction.deleteMany({ where: { subJurisdictionId: { in: ids } } })).count;
}

async function deleteRegions(criteria: CleanupCriteria): Promise<number> {
  const where = buildRegionWhere(criteria);
  if (!where) return 0;

  const rows = await prisma.region.findMany({ where, select: { regionId: true } });
  const ids = rows.map((row) => row.regionId);
  if (ids.length === 0) return 0;

  await prisma.locationRegion.deleteMany({ where: { regionId: { in: ids } } });
  return (await prisma.region.deleteMany({ where: { regionId: { in: ids } } })).count;
}

export interface CleanupFailure {
  step: DataType;
  error: string;
}

export interface CleanupResult {
  deleted: CleanupCounts;
  blobFiles: { artefact: number; publications: number };
  // Artefacts kept because one of their files could not be deleted
  blobFailures: BlobFailure[];
  // DB steps that threw
  failures: CleanupFailure[];
  // Steps not run because artefacts they hold could not all be deleted
  skippedSteps: DataType[];
}

export interface PrefixCleanupResult {
  prefix: string;
  deleted: number;
  details: CleanupCounts;
  blobFiles: CleanupResult["blobFiles"];
  blobFailures: BlobFailure[];
  skippedSteps: DataType[];
  failures: CleanupFailure[];
}
