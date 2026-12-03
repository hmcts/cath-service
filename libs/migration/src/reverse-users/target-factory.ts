import { isMigrationUsersSourceConfigured } from "@hmcts/pip-api-client";
import { createFixtureOgCathTarget } from "./fixture-target.js";
import { createHttpOgCathTarget } from "./http-target.js";
import type { OgCathTarget } from "./og-cath-target.js";

export const REVERSE_TARGET = { HTTP: "http", FIXTURE: "fixture" } as const;

// MIGRATION_REVERSE_TARGET is http only in non-prod helm values (plan Decision U8). Anything else, including the empty
// string prod renders, is undefined: the page then says migration to OG CaTH is not configured.
export function createOgCathTarget(): OgCathTarget | undefined {
  const target = readTargetSetting();

  if (target === REVERSE_TARGET.HTTP) {
    return isMigrationUsersSourceConfigured() ? createHttpOgCathTarget() : undefined;
  }

  if (target === REVERSE_TARGET.FIXTURE) {
    return isFixtureAllowed() ? createFixtureOgCathTarget() : undefined;
  }

  return undefined;
}

export function isOgCathTargetConfigured(): boolean {
  return createOgCathTarget() !== undefined;
}

export function isFixtureTargetActive(): boolean {
  return readTargetSetting() === REVERSE_TARGET.FIXTURE && isFixtureAllowed();
}

function readTargetSetting(): string {
  return process.env.MIGRATION_REVERSE_TARGET?.trim().toLowerCase() ?? "";
}

// The same guard apps/web/src/app.ts puts on the test-support routes
function isFixtureAllowed(): boolean {
  const isAllowed = process.env.NODE_ENV !== "production" || process.env.ENABLE_TEST_SUPPORT === "true";
  if (!isAllowed) {
    console.error("MIGRATION_REVERSE_TARGET=fixture is refused in production; migration to OG CaTH is not configured");
  }
  return isAllowed;
}
