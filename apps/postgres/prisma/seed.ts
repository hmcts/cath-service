import { seedReferenceData } from "@hmcts/location";
import { prisma } from "@hmcts/postgres-prisma";

async function main() {
  console.log("Starting seed...");
  await seedReferenceData();

  console.log("Seed completed successfully!");
}

try {
  await main();
  await prisma.$disconnect();
} catch (e) {
  console.error("Error during seed:", e);
  await prisma.$disconnect();
  process.exit(1);
}
