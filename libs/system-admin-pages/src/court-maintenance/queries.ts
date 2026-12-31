import { prisma } from "@hmcts/postgres-prisma";
import { replaceLocationJurisdictions } from "../jurisdiction-management/queries.js";
import type { CourtReferenceInput } from "./journey.js";

export async function findLocationById(locationId: number) {
  return await prisma.location.findUnique({
    where: { locationId },
    select: { locationId: true, name: true, welshName: true }
  });
}

export async function findLocationByNameInsensitive(name: string, excludeLocationId?: number) {
  return await prisma.location.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, ...excludeLocation(excludeLocationId) },
    select: { locationId: true, name: true }
  });
}

export async function findLocationByWelshNameInsensitive(welshName: string, excludeLocationId?: number) {
  return await prisma.location.findFirst({
    where: { welshName: { equals: welshName, mode: "insensitive" }, ...excludeLocation(excludeLocationId) },
    select: { locationId: true, welshName: true }
  });
}

export async function findHighestLocationId(): Promise<number | null> {
  const result = await prisma.location.aggregate({ _max: { locationId: true } });
  return result._max.locationId ?? null;
}

export async function findLocationReference(provenance: string, provenanceLocationId: string) {
  return await prisma.locationReference.findUnique({
    where: { provenance_provenanceLocationId: { provenance, provenanceLocationId } },
    select: { locationReferenceId: true, locationId: true, location: { select: { name: true } } }
  });
}

export async function findCourtForUpdate(locationId: number) {
  return await prisma.location.findUnique({
    where: { locationId },
    select: {
      locationId: true,
      name: true,
      welshName: true,
      email: true,
      contactNo: true,
      locationRegions: { select: { regionId: true } },
      locationSubJurisdictions: { select: { subJurisdictionId: true } },
      locationReferences: {
        select: { locationReferenceId: true, provenance: true, provenanceLocationId: true, provenanceLocationType: true },
        orderBy: [{ provenance: "asc" }, { provenanceLocationId: "asc" }]
      }
    }
  });
}

export async function findExistingRegionIds(regionIds: number[]): Promise<number[]> {
  const regions = await prisma.region.findMany({ where: { regionId: { in: regionIds } }, select: { regionId: true } });
  return regions.map((region) => region.regionId);
}

export async function findExistingSubJurisdictionIds(subJurisdictionIds: number[]): Promise<number[]> {
  const subJurisdictions = await prisma.subJurisdiction.findMany({
    where: { subJurisdictionId: { in: subJurisdictionIds } },
    select: { subJurisdictionId: true }
  });
  return subJurisdictions.map((subJurisdiction) => subJurisdiction.subJurisdictionId);
}

export async function createCourtRecord(data: CourtRecordData): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.location.create({
      data: {
        locationId: data.locationId,
        name: data.name,
        welshName: data.welshName,
        email: data.email || null,
        contactNo: data.contactNo || null,
        locationRegions: { create: data.regionIds.map((regionId) => ({ regionId })) },
        locationSubJurisdictions: { create: data.subJurisdictionIds.map((subJurisdictionId) => ({ subJurisdictionId })) },
        ...(data.newReferences.length > 0 ? { locationReferences: { create: data.newReferences } } : {})
      }
    });
  });
}

// Removed references are deleted before the new ones are created, so a reference can be replaced with a different type in one save
export async function updateCourtRecord(data: CourtRecordData & { removeReferenceIds: string[] }): Promise<number> {
  return await prisma.$transaction(async (tx) => {
    const { locationId } = data;

    await tx.location.update({
      where: { locationId },
      data: { name: data.name, welshName: data.welshName, email: data.email || null, contactNo: data.contactNo || null }
    });

    await replaceLocationJurisdictions(tx, locationId, data.subJurisdictionIds, data.regionIds);

    if (data.removeReferenceIds.length > 0) {
      await tx.locationReference.deleteMany({ where: { locationId, locationReferenceId: { in: data.removeReferenceIds } } });
    }

    if (data.newReferences.length > 0) {
      await tx.locationReference.createMany({ data: data.newReferences.map((reference) => ({ locationId, ...reference })) });
    }

    return tx.locationReference.count({ where: { locationId } });
  });
}

function excludeLocation(excludeLocationId?: number) {
  return excludeLocationId === undefined ? {} : { NOT: { locationId: excludeLocationId } };
}

export interface CourtRecordData {
  locationId: number;
  name: string;
  welshName: string;
  email: string;
  contactNo: string;
  regionIds: number[];
  subJurisdictionIds: number[];
  newReferences: CourtReferenceInput[];
}
