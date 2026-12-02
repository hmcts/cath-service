import { isMigrationPublicationsSourceConfigured } from "@hmcts/pip-api-client";
import { createFixturePublicationSource } from "./fixture-source.js";
import { createHttpPublicationSource } from "./http-source.js";
import type { PublicationSource } from "./source.js";

// undefined means not configured: the page then says so instead of showing the form
export function createPublicationSource(): PublicationSource | undefined {
  const source = process.env.MIGRATION_PUBLICATION_SOURCE?.trim().toLowerCase();

  if (source === "http") {
    return isMigrationPublicationsSourceConfigured() ? createHttpPublicationSource() : undefined;
  }

  if (source === "fixture") {
    // The same guard apps/web/src/app.ts puts on the test-support routes
    const isFixtureAllowed = process.env.NODE_ENV !== "production" || process.env.ENABLE_TEST_SUPPORT === "true";
    if (!isFixtureAllowed) {
      console.error("MIGRATION_PUBLICATION_SOURCE=fixture is refused in production; migration from OG CaTH is not configured");
      return undefined;
    }
    return createFixturePublicationSource();
  }

  return undefined;
}

export function isPublicationSourceConfigured(): boolean {
  return createPublicationSource() !== undefined;
}
