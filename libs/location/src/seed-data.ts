import { prisma } from "@hmcts/postgres-prisma";
import { locationData } from "./location-data.js";
import { seedListTypes } from "./seed-list-types.js";

// Local-only seed path: `yarn db:seed` runs this single-process, so there is no
// cross-process race. Deploys seed via apps/postgres/start.sh, which applies
// atomic ON CONFLICT SQL generated from this same source of truth.
// Locations are not seeded: they come from OG CaTH through System Admin > Migration > Locations.
export async function seedReferenceData() {
  console.log("Seeding reference data...");

  for (const region of locationData.regions) {
    await prisma.region.upsert({
      where: { regionId: region.regionId },
      create: { regionId: region.regionId, name: region.name, welshName: region.welshName },
      update: { name: region.name, welshName: region.welshName }
    });
  }

  for (const jurisdiction of locationData.jurisdictions) {
    await prisma.jurisdiction.upsert({
      where: { jurisdictionId: jurisdiction.jurisdictionId },
      create: { jurisdictionId: jurisdiction.jurisdictionId, name: jurisdiction.name, welshName: jurisdiction.welshName },
      update: { name: jurisdiction.name, welshName: jurisdiction.welshName }
    });
  }

  for (const subJurisdiction of locationData.subJurisdictions) {
    await prisma.subJurisdiction.upsert({
      where: { subJurisdictionId: subJurisdiction.subJurisdictionId },
      create: {
        subJurisdictionId: subJurisdiction.subJurisdictionId,
        name: subJurisdiction.name,
        welshName: subJurisdiction.welshName,
        jurisdictionId: subJurisdiction.jurisdictionId
      },
      update: {
        name: subJurisdiction.name,
        welshName: subJurisdiction.welshName,
        jurisdictionId: subJurisdiction.jurisdictionId
      }
    });
  }

  await seedListTypes();

  console.log("Reference data seeding completed successfully");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedReferenceData()
    .then(() => {
      console.log("Seed script completed");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Seed script failed:", error);
      process.exit(1);
    });
}
