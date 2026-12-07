import type { Prisma } from "@hmcts/postgres-prisma";

export async function writeLocation(tx: Prisma.TransactionClient, location: LocationWrite): Promise<void> {
  const { locationId } = location;
  const fields = {
    name: location.name,
    welshName: location.welshName,
    email: location.email || null,
    contactNo: location.contactNo || null,
    ...(location.locationType === undefined ? {} : { locationType: location.locationType })
  };

  await tx.location.upsert({ where: { locationId }, create: { locationId, ...fields }, update: fields });

  await tx.locationSubJurisdiction.deleteMany({ where: { locationId } });
  await tx.locationRegion.deleteMany({ where: { locationId } });
  if (location.subJurisdictionIds.length > 0) {
    await tx.locationSubJurisdiction.createMany({ data: location.subJurisdictionIds.map((subJurisdictionId) => ({ locationId, subJurisdictionId })) });
  }
  if (location.regionIds.length > 0) {
    await tx.locationRegion.createMany({ data: location.regionIds.map((regionId) => ({ locationId, regionId })) });
  }

  await tx.locationReference.deleteMany({ where: { locationId } });
  if (location.references.length > 0) {
    await tx.locationReference.createMany({
      data: location.references.map(({ provenance, provenanceLocationId, provenanceLocationType }) => ({
        locationId,
        provenance,
        provenanceLocationId,
        provenanceLocationType
      }))
    });
  }
}

export interface LocationWrite {
  locationId: number;
  name: string;
  welshName: string;
  email: string | null;
  contactNo: string | null;
  // Left out to keep the stored type, so a write that does not know it never clears it
  locationType?: string | null;
  regionIds: number[];
  subJurisdictionIds: number[];
  references: { provenance: string; provenanceLocationId: string; provenanceLocationType: string }[];
}
