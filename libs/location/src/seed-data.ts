import { prisma } from "@hmcts/postgres-prisma";
import { locationData } from "./location-data.js";
import { seedListTypes } from "./seed-list-types.js";

async function shouldSeed(): Promise<boolean> {
  // Skip seeding in production only — STG and other non-prod environments should be seeded.
  // Use ENVIRONMENT (set via Helm to the cluster environment name e.g. "stg", "prod")
  // rather than NODE_ENV, which is always "production" for any deployed Node.js server.
  if (process.env.ENVIRONMENT === "prod") {
    console.log("Skipping seed: ENVIRONMENT is prod");
    return false;
  }

  if (process.env.CI === "true") {
    console.log("Skipping seed: Running in CI environment");
    return false;
  }

  // Check if tables are empty
  const regionCount = await prisma.region.count();
  const jurisdictionCount = await prisma.jurisdiction.count();
  const subJurisdictionCount = await prisma.subJurisdiction.count();

  // Only seed if all tables are empty — checking subJurisdiction prevents partial state issues
  const isEmpty = regionCount === 0 && jurisdictionCount === 0 && subJurisdictionCount === 0;

  if (!isEmpty) {
    console.log("Skipping seed: Tables already contain data");
    return false;
  }

  return true;
}

// Local-only seed path: `yarn db:seed` runs this single-process, so there is no
// cross-process race. Deploys seed via apps/postgres/start.sh, which applies
// atomic ON CONFLICT SQL generated from this same source of truth.
// Locations are not seeded here: `yarn db:seed:locations <csv>` loads them from an OG reference
// data CSV, which needs the regions and sub-jurisdictions seeded first.
export async function seedLocationData() {
  console.log("Checking if location data seeding is needed...");

  const needsSeeding = await shouldSeed();
  if (!needsSeeding) {
    // Upsert all reference data even for existing DBs to pick up new entries added since initial seed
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
    await seedLocationMetadata();
    return;
  }

  console.log("Seeding location reference data...");

  // Seed regions
  console.log("Seeding regions...");
  for (const region of locationData.regions) {
    await prisma.region.upsert({
      where: { regionId: region.regionId },
      create: {
        regionId: region.regionId,
        name: region.name,
        welshName: region.welshName
      },
      update: {
        name: region.name,
        welshName: region.welshName
      }
    });
  }
  console.log(`Seeded ${locationData.regions.length} regions`);

  // Seed jurisdictions
  console.log("Seeding jurisdictions...");
  for (const jurisdiction of locationData.jurisdictions) {
    await prisma.jurisdiction.upsert({
      where: { jurisdictionId: jurisdiction.jurisdictionId },
      create: {
        jurisdictionId: jurisdiction.jurisdictionId,
        name: jurisdiction.name,
        welshName: jurisdiction.welshName
      },
      update: {
        name: jurisdiction.name,
        welshName: jurisdiction.welshName
      }
    });
  }
  console.log(`Seeded ${locationData.jurisdictions.length} jurisdictions`);

  // Seed sub-jurisdictions
  console.log("Seeding sub-jurisdictions...");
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
  console.log(`Seeded ${locationData.subJurisdictions.length} sub-jurisdictions`);

  // Seed list types
  await seedListTypes();

  await seedLocationMetadata();

  console.log("Location reference data seeding completed successfully");
}

// Create-only: an existing row belongs to admins (location-metadata-manage), so leave it untouched.
// Metadata for a location not loaded yet is skipped; it is created once the location exists.
export async function seedLocationMetadata(): Promise<void> {
  for (const metadata of locationData.locationMetadata) {
    const location = await prisma.location.findUnique({
      where: { locationId: metadata.locationId },
      select: { locationId: true }
    });

    if (!location) {
      console.log(`Skipping location metadata for location ${metadata.locationId}: location not loaded yet`);
      continue;
    }

    await prisma.locationMetadata.upsert({
      where: { locationId: metadata.locationId },
      create: {
        locationId: metadata.locationId,
        cautionMessage: metadata.cautionMessage,
        welshCautionMessage: metadata.welshCautionMessage
      },
      update: {}
    });
  }
}

// Allow running directly
if (import.meta.url === `file://${process.argv[1]}`) {
  seedLocationData()
    .then(() => {
      console.log("Seed script completed");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Seed script failed:", error);
      process.exit(1);
    });
}
