import { warnInCi } from "./utils/ci-warning.js";
import { clearTestPrefix, getTestPrefix, getTestRunStartedAt } from "./utils/test-prefix.js";
import { cleanupTestDataByPrefix, deleteMigrationTestData } from "./utils/test-support-api.js";

async function globalTeardown() {
  try {
    console.log("\n=== Cleaning up E2E test data ===\n");

    let testPrefix: string;
    try {
      testPrefix = getTestPrefix();
    } catch {
      console.log("No test prefix found - skipping cleanup");
      return;
    }

    console.log(`Cleaning up data with prefix: ${testPrefix}`);

    try {
      const result = await cleanupTestDataByPrefix(testPrefix);
      console.log(`Cleanup complete: deleted ${result.deleted} records`);
      console.log("Details:", result.details);
    } catch (error) {
      // Not failing the run so a cleanup problem never blocks a deploy; the next run's stale cleanup retries it
      warnInCi(`Cleanup of ${testPrefix} failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    // Migration fixture users have fixed provenance IDs rather than the run's prefix (#1483)
    const systemAdminEmail = process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL;
    if (systemAdminEmail) {
      try {
        const result = await deleteMigrationTestData(systemAdminEmail, getTestRunStartedAt());
        console.log(`Migration cleanup: deleted ${result.deletedUsers} users and ${result.deletedRuns} runs`);
      } catch (error) {
        warnInCi(`Migration cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // Clear the prefix file
    clearTestPrefix();

    console.log(`\n=== Teardown Complete: ${testPrefix} ===\n`);
  } catch (error) {
    console.error("Error during teardown:", error);
    // Don't throw - teardown errors shouldn't fail the test run
  }
}

export default globalTeardown;
