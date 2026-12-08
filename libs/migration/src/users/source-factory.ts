import { isMigrationUsersSourceConfigured } from "@hmcts/pip-api-client";
import { createFixtureUserSource } from "./fixture-source.js";
import { createHttpUserSource } from "./http-source.js";
import type { UserSource } from "./source.js";

// undefined means not configured: the page then says so instead of showing the form
export function createUserSource(): UserSource | undefined {
  const source = process.env.MIGRATION_USER_SOURCE?.trim().toLowerCase();

  if (source === "http") {
    return isMigrationUsersSourceConfigured() ? createHttpUserSource() : undefined;
  }

  if (source === "fixture") {
    // The same guard apps/web/src/app.ts puts on the test-support routes
    const isFixtureAllowed = process.env.NODE_ENV !== "production" || process.env.ENABLE_TEST_SUPPORT === "true";
    if (!isFixtureAllowed) {
      console.error("MIGRATION_USER_SOURCE=fixture is refused in production; migration from OG CaTH is not configured");
      return undefined;
    }
    return createFixtureUserSource();
  }

  return undefined;
}

export function isUserSourceConfigured(): boolean {
  return createUserSource() !== undefined;
}
