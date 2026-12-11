import { prisma } from "@hmcts/postgres-prisma";
import { type CleanupCounts, type CleanupCriteria, DATA_TYPES, type DataType, isExcludedByDateFilter } from "../criteria/model.js";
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

const SAMPLE_SIZE = 5;

const NO_MATCHES: TypePreview = { count: 0, samples: [] };

const PREVIEWERS: Record<DataType, (criteria: CleanupCriteria, includeSamples: boolean) => Promise<TypePreview>> = {
  artefacts: async (criteria, includeSamples) =>
    previewMatches(
      await buildArtefactWhere(criteria),
      includeSamples,
      (where) => prisma.artefact.count({ where }),
      (where) =>
        prisma.artefact.findMany({
          where,
          take: SAMPLE_SIZE,
          orderBy: { lastReceivedDate: "desc" },
          select: { artefactId: true, locationId: true, provenance: true, lastReceivedDate: true, listType: { select: { name: true } } }
        }),
      (row) => ({
        id: row.artefactId,
        label: `${row.listType.name} (${row.provenance}, location ${row.locationId})`,
        date: row.lastReceivedDate
      })
    ),
  subscriptions: async (criteria, includeSamples) =>
    previewMatches(
      await buildSubscriptionWhere(criteria),
      includeSamples,
      (where) => prisma.subscription.count({ where }),
      (where) =>
        prisma.subscription.findMany({
          where,
          take: SAMPLE_SIZE,
          orderBy: { dateAdded: "desc" },
          select: { subscriptionId: true, searchType: true, searchValue: true, dateAdded: true }
        }),
      (row) => ({ id: row.subscriptionId, label: `${row.searchType}: ${row.searchValue}`, date: row.dateAdded })
    ),
  users: async (criteria, includeSamples) =>
    previewMatches(
      buildUserWhere(criteria),
      includeSamples,
      (where) => prisma.user.count({ where }),
      (where) =>
        prisma.user.findMany({
          where,
          take: SAMPLE_SIZE,
          orderBy: { createdDate: "desc" },
          select: { userId: true, email: true, userProvenance: true, createdDate: true }
        }),
      (row) => ({ id: row.userId, label: `${row.email} (${row.userProvenance})`, date: row.createdDate })
    ),
  userArchives: async (criteria, includeSamples) =>
    previewMatches(
      buildUserArchiveWhere(criteria),
      includeSamples,
      (where) => prisma.userArchive.count({ where }),
      (where) =>
        prisma.userArchive.findMany({
          where,
          take: SAMPLE_SIZE,
          orderBy: { archivedDate: "desc" },
          select: { userId: true, email: true, provenanceUserId: true, archivedDate: true }
        }),
      (row) => ({ id: row.userId, label: row.email ?? row.provenanceUserId ?? row.userId, date: row.archivedDate })
    ),
  locations: async (criteria, includeSamples) =>
    previewMatches(
      buildLocationWhere(criteria),
      includeSamples,
      (where) => prisma.location.count({ where }),
      (where) => prisma.location.findMany({ where, take: SAMPLE_SIZE, orderBy: { name: "asc" }, select: { locationId: true, name: true } }),
      (row) => ({ id: row.locationId.toString(), label: row.name, date: null })
    ),
  listTypes: async (criteria, includeSamples) =>
    previewMatches(
      buildListTypeWhere(criteria),
      includeSamples,
      (where) => prisma.listType.count({ where }),
      (where) =>
        prisma.listType.findMany({ where, take: SAMPLE_SIZE, orderBy: { createdAt: "desc" }, select: { name: true, friendlyName: true, createdAt: true } }),
      (row) => ({ id: row.name, label: row.friendlyName ?? row.name, date: row.createdAt })
    ),
  subJurisdictions: async (criteria, includeSamples) =>
    previewMatches(
      buildSubJurisdictionWhere(criteria),
      includeSamples,
      (where) => prisma.subJurisdiction.count({ where }),
      (where) => prisma.subJurisdiction.findMany({ where, take: SAMPLE_SIZE, orderBy: { name: "asc" }, select: { subJurisdictionId: true, name: true } }),
      (row) => ({ id: row.subJurisdictionId.toString(), label: row.name, date: null })
    ),
  jurisdictions: async (criteria, includeSamples) =>
    previewMatches(
      buildJurisdictionWhere(criteria),
      includeSamples,
      (where) => prisma.jurisdiction.count({ where }),
      (where) => prisma.jurisdiction.findMany({ where, take: SAMPLE_SIZE, orderBy: { name: "asc" }, select: { jurisdictionId: true, name: true } }),
      (row) => ({ id: row.jurisdictionId.toString(), label: row.name, date: null })
    ),
  regions: async (criteria, includeSamples) =>
    previewMatches(
      buildRegionWhere(criteria),
      includeSamples,
      (where) => prisma.region.count({ where }),
      (where) => prisma.region.findMany({ where, take: SAMPLE_SIZE, orderBy: { name: "asc" }, select: { regionId: true, name: true } }),
      (row) => ({ id: row.regionId.toString(), label: row.name, date: null })
    ),
  mediaApplications: async (criteria, includeSamples) =>
    previewMatches(
      buildMediaApplicationWhere(criteria),
      includeSamples,
      (where) => prisma.mediaApplication.count({ where }),
      (where) =>
        prisma.mediaApplication.findMany({
          where,
          take: SAMPLE_SIZE,
          orderBy: { appliedDate: "desc" },
          select: { id: true, name: true, email: true, appliedDate: true }
        }),
      (row) => ({ id: row.id, label: `${row.name} (${row.email})`, date: row.appliedDate })
    ),
  thirdPartyUsers: async (criteria, includeSamples) =>
    previewMatches(
      buildThirdPartyUserWhere(criteria),
      includeSamples,
      (where) => prisma.thirdPartyUser.count({ where }),
      (where) =>
        prisma.thirdPartyUser.findMany({ where, take: SAMPLE_SIZE, orderBy: { createdAt: "desc" }, select: { id: true, name: true, createdAt: true } }),
      (row) => ({ id: row.id, label: row.name, date: row.createdAt })
    )
};

export async function previewCleanup(criteria: CleanupCriteria): Promise<CleanupPreview> {
  const previews = await runPreviewers(criteria, true);
  return {
    counts: toCounts(previews),
    samples: Object.fromEntries(DATA_TYPES.map((type, index) => [type, previews[index].samples])) as Record<DataType, SampleRecord[]>,
    excludedByDateFilter: DATA_TYPES.filter((type) => criteria.dataTypes.includes(type) && isExcludedByDateFilter(type, criteria))
  };
}

export async function countCleanupMatches(criteria: CleanupCriteria): Promise<CleanupCounts> {
  return toCounts(await runPreviewers(criteria, false));
}

// groupBy runs GROUP BY in Postgres; findMany with distinct de-duplicates in Node after fetching every artefact row
export async function listSourceSystems(): Promise<string[]> {
  const rows = await prisma.artefact.groupBy({ by: ["provenance"], orderBy: { provenance: "asc" } });
  return rows.map((row) => row.provenance);
}

function runPreviewers(criteria: CleanupCriteria, includeSamples: boolean): Promise<TypePreview[]> {
  return Promise.all(DATA_TYPES.map((type) => PREVIEWERS[type](criteria, includeSamples)));
}

function toCounts(previews: TypePreview[]): CleanupCounts {
  return Object.fromEntries(DATA_TYPES.map((type, index) => [type, previews[index].count])) as CleanupCounts;
}

async function previewMatches<W, R>(
  where: W | null,
  includeSamples: boolean,
  count: (where: W) => Promise<number>,
  findSamples: (where: W) => Promise<R[]>,
  toSample: (row: R) => SampleRecord
): Promise<TypePreview> {
  if (!where) return NO_MATCHES;
  const [total, rows] = await Promise.all([count(where), includeSamples ? findSamples(where) : Promise.resolve([] as R[])]);
  return { count: total, samples: rows.map(toSample) };
}

interface TypePreview {
  count: number;
  samples: SampleRecord[];
}

export interface SampleRecord {
  id: string;
  label: string;
  date: Date | null;
}

export interface CleanupPreview {
  counts: CleanupCounts;
  samples: Record<DataType, SampleRecord[]>;
  excludedByDateFilter: DataType[];
}
