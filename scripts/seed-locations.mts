#!/usr/bin/env tsx

// Loads an OG reference data CSV into the database through the same parse, validate and upsert path
// as System Admin > Reference data upload, so a local database gets OG CaTH's location IDs. The CSV
// is shared within the team, not committed (produce one with
// libs/location/reference-data/convert-og-reference-data.ts). Run `yarn db:seed` first: the upload resolves regions and
// sub-jurisdictions by name.
//
// Usage: yarn db:seed:locations <path-to-reference-data.csv> [--force]
//
// It refuses to write to anything but a local database (ENVIRONMENT set, or a host other than
// localhost) unless --force is passed: a shell holding a deployed environment's POSTGRES_* would
// otherwise get the local reference data written to that environment.

import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { seedLocationMetadata } from "@hmcts/location";
import { prisma } from "@hmcts/postgres-prisma";
import { loadReferenceDataCsv } from "@hmcts/system-admin-pages";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "[::1]"];
const RESET_COMMAND = "yarn db:drop && yarn db:migrate && yarn db:seed && yarn db:seed:locations <path-to-csv>";
const RESET_HINT = [
  "If a sub-jurisdiction or region is not found, run `yarn db:seed` first.",
  "If a location name already exists with a different location ID, the database still holds the old seeded",
  `locations (IDs 1-27). Reset it with \`${RESET_COMMAND}\`.`
].join("\n");

const { values: options, positionals } = parseArgs({ options: { force: { type: "boolean", default: false } }, allowPositionals: true });

seedLocations(positionals[0], options.force)
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error) => {
    console.error("Loading reference data failed:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

async function seedLocations(csvPath: string | undefined, isForced: boolean): Promise<number> {
  const refusal = nonLocalDatabaseReason();
  if (refusal && !isForced) {
    console.error(`Refusing to load reference data: ${refusal}. Pass --force to load it anyway.`);
    return 1;
  }

  if (!csvPath || !existsSync(csvPath)) {
    console.error(csvPath ? `Reference data CSV not found: ${csvPath}` : "Pass the path to the reference data CSV: yarn db:seed:locations <path-to-csv>");
    return 1;
  }

  console.log(`Loading locations from ${csvPath}...`);
  const result = await loadReferenceDataCsv(readFileSync(csvPath));

  if ("errors" in result) {
    if (await hasLegacySeededLocations()) {
      console.error(`The database still holds the old seeded locations. Reset it with: ${RESET_COMMAND}\n`);
    }
    console.error(`Nothing was loaded. ${result.errors.length} problem(s) with ${csvPath}:`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    console.error(`\n${RESET_HINT}`);
    return 1;
  }

  await seedLocationMetadata();
  console.log(`Loaded ${result.loaded} locations from ${csvPath}`);
  return 0;
}

// DATABASE_URL as @hmcts/postgres-prisma resolved it on import (from POSTGRES_* when they are set)
function nonLocalDatabaseReason(): string | null {
  const { ENVIRONMENT, DATABASE_URL } = process.env;
  if (ENVIRONMENT) return `ENVIRONMENT is set to "${ENVIRONMENT}"`;
  const host = databaseHost(DATABASE_URL ?? "");
  return host !== null && LOCAL_HOSTS.includes(host) ? null : `the database host "${host ?? "unknown"}" is not local`;
}

function databaseHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

// The deploy seed used to write reference rows named seedref_<id> for the 27 fixture locations
async function hasLegacySeededLocations(): Promise<boolean> {
  const legacy = await prisma.locationReference.count({ where: { locationReferenceId: { startsWith: "seedref_" } } });
  return legacy > 0;
}
