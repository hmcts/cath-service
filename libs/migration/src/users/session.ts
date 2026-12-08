import "express-session";
import type { UserMigrationOptions } from "./options-validation.js";

declare module "express-session" {
  interface SessionData {
    migrationUsers?: MigrationUsersSession;
  }
}

export interface MigrationUsersSession {
  // Options chosen on /migration-users, held until the admin confirms on /migration-users-confirm
  pendingOptions?: UserMigrationOptions;
  // Set when the confirmation page could not find the individual user, and shown on /migration-users
  lookupError?: { kind: "not-found" | "ambiguous"; query: string };
}
