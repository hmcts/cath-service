import type { Prisma } from "@hmcts/postgres-prisma";

const LOCATION_SUBSCRIPTION = "LOCATION_ID";

export async function loadAiLocations(client: Prisma.TransactionClient): Promise<LocationRecord[]> {
  const rows = await client.location.findMany({
    include: {
      locationRegions: { select: { regionId: true } },
      locationSubJurisdictions: { select: { subJurisdictionId: true } },
      locationReferences: { select: { provenance: true, provenanceLocationId: true, provenanceLocationType: true } }
    },
    orderBy: { locationId: "asc" }
  });

  return rows.map((row) => ({
    locationId: row.locationId,
    name: row.name,
    welshName: row.welshName,
    email: row.email || null,
    contactNo: row.contactNo || null,
    locationType: row.locationType ?? null,
    regionIds: row.locationRegions.map(({ regionId }) => regionId),
    subJurisdictionIds: row.locationSubJurisdictions.map(({ subJurisdictionId }) => subJurisdictionId),
    references: row.locationReferences.map(({ provenance, provenanceLocationId, provenanceLocationType }) => ({
      provenance,
      provenanceLocationId,
      provenanceLocationType
    }))
  }));
}

export async function loadTaxonomy(client: Prisma.TransactionClient): Promise<Taxonomy> {
  const regions = await client.region.findMany({ select: { regionId: true, name: true } });
  const subJurisdictions = await client.subJurisdiction.findMany({
    select: { subJurisdictionId: true, name: true, jurisdiction: { select: { name: true } } }
  });

  return {
    regions: regions.map(({ regionId, name }) => ({ id: regionId, name })),
    subJurisdictions: subJurisdictions.map(({ subJurisdictionId, name, jurisdiction }) => ({
      id: subJurisdictionId,
      name,
      jurisdictionName: jurisdiction.name
    }))
  };
}

// Grouped over the whole tables rather than per location so orphaned records (at an ID no location has) can be reported too
export async function loadDependents(client: Prisma.TransactionClient): Promise<DependentIndex> {
  const artefacts = await client.artefact.groupBy({ by: ["locationId"], _count: { _all: true } });
  const archivedArtefacts = await client.artefactArchive.groupBy({ by: ["locationId"], _count: { _all: true } });
  const subscriptions = await client.subscription.groupBy({
    by: ["searchValue"],
    where: { searchType: LOCATION_SUBSCRIPTION },
    _count: { _all: true }
  });
  const locationMetadata = await client.locationMetadata.findMany({ select: { locationId: true } });

  return {
    artefacts: new Map(artefacts.map((row) => [row.locationId, row._count._all])),
    archivedArtefacts: new Map(archivedArtefacts.map((row) => [row.locationId, row._count._all])),
    subscriptions: new Map(subscriptions.map((row) => [row.searchValue, row._count._all])),
    locationMetadata: new Set(locationMetadata.map(({ locationId }) => locationId))
  };
}

export interface LocationReferenceRecord {
  provenance: string;
  provenanceLocationId: string;
  provenanceLocationType: string;
}

export interface LocationRecord {
  locationId: number;
  name: string;
  welshName: string;
  email: string | null;
  contactNo: string | null;
  locationType: string | null;
  regionIds: number[];
  subJurisdictionIds: number[];
  references: LocationReferenceRecord[];
}

export interface Taxonomy {
  regions: { id: number; name: string }[];
  subJurisdictions: { id: number; name: string; jurisdictionName: string }[];
}

export interface DependentIndex {
  artefacts: Map<string, number>;
  archivedArtefacts: Map<string, number>;
  subscriptions: Map<string, number>;
  locationMetadata: Set<number>;
}
