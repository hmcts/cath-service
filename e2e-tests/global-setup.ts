import type { FullConfig } from "@playwright/test";
import { warnInCi } from "./utils/ci-warning.js";
import { seedListTypes } from "./utils/seed-list-types.js";
import { ensureSjpLocation, seedLocationData } from "./utils/seed-location-data.js";
import { seedAllReferenceData } from "./utils/seed-reference-data.js";
import { generateTestPrefix, setTestPrefix } from "./utils/test-prefix.js";
import { checkTestSupportHealth, cleanupStaleTestRuns, ensureListSearchConfig } from "./utils/test-support-api.js";
import { verifySeedData } from "./utils/verify-seed-data.js";

// Well above the E2E job timeout, so a run still in progress is never cleaned up underneath itself
const STALE_RUN_MINUTES = 120;

async function globalSetup(_config: FullConfig) {
  try {
    // Step 1: Generate and store test prefix for this run
    const testPrefix = generateTestPrefix();
    setTestPrefix(testPrefix);
    console.log(`\n=== E2E Test Run: ${testPrefix} ===\n`);

    // Step 2: Wait for API and database to be ready
    console.log("Waiting for API and database to be ready...");
    const maxRetries = 90;
    let ready = false;

    for (let i = 0; i < maxRetries; i++) {
      try {
        const health = await checkTestSupportHealth();
        if (health.status === "healthy" && health.migrations === "complete") {
          console.log("API and database are ready");
          ready = true;
          break;
        }
        if (health.migrations === "pending") {
          console.log(`Attempt ${i + 1}/${maxRetries}: Database migrations pending...`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`Attempt ${i + 1}/${maxRetries}: Waiting for API... (${message})`);
      }

      if (i === maxRetries - 1) {
        throw new Error("API or database did not become ready. Please ensure the API server is running and migrations have been applied.");
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }

    if (!ready) {
      throw new Error("API or database did not become ready");
    }

    // Remove data left by earlier runs whose teardown never ran or failed. Non-fatal: leftovers must not block this run
    console.log(`Cleaning up E2E data from runs older than ${STALE_RUN_MINUTES} minutes...`);
    try {
      const stale = await cleanupStaleTestRuns(STALE_RUN_MINUTES);
      console.log(`Stale cleanup complete: ${stale.runs.length} run(s), deleted ${stale.deleted} records`);
    } catch (error) {
      warnInCi(`Stale E2E data cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    // Step 3: Seed reference data (jurisdictions, sub-jurisdictions, regions)
    // These don't use the prefix as they're stable lookup data
    console.log("Seeding reference data (jurisdictions, sub-jurisdictions, regions)...");
    await seedAllReferenceData();

    // Step 4: Seed list types with test prefix
    console.log("Seeding list types...");
    await seedListTypes(testPrefix);

    // Step 5: Seed location data with test prefix
    console.log("Seeding test location data...");
    await seedLocationData(testPrefix);
    await ensureSjpLocation();

    // Step 6: Case subscription tests need case search data extracted from CIVIL_DAILY_CAUSE_LIST uploads
    console.log("Ensuring list search config for CIVIL_DAILY_CAUSE_LIST...");
    await ensureListSearchConfig({ listTypeName: "CIVIL_DAILY_CAUSE_LIST", caseNumberFieldName: "caseNumber", caseNameFieldName: "caseName" });

    // Step 7: Verify all seed data is correct
    console.log("\nVerifying seed data...");
    const verificationResult = await verifySeedData();

    if (!verificationResult.success) {
      throw new Error(`Seed data verification failed:\n${verificationResult.errors.join("\n")}`);
    }

    if (verificationResult.warnings.length > 0) {
      console.warn("Seed data has warnings (non-fatal):", verificationResult.warnings);
    }

    console.log(`\n=== Setup Complete: ${testPrefix} ===\n`);
  } catch (error) {
    console.error("Error during setup:", error);
    throw error;
  }
}

export default globalSetup;
