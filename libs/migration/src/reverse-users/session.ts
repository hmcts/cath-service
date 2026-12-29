import "express-session";
import type { ReverseUserMigrationOptions } from "./options-validation.js";

declare module "express-session" {
  interface SessionData {
    migrationReverseUsers?: MigrationReverseUsersSession;
  }
}

export interface MigrationReverseUsersSession {
  // Options chosen on /migration-reverse-users, held until the admin confirms on /migration-reverse-users-confirm
  pendingOptions?: ReverseUserMigrationOptions;
}
