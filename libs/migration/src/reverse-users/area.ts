import { USER_RECORD_TYPES } from "../run/batch-tally.js";
import type { MigrationLocale } from "../run/failure-csv.js";
import type { MigrationArea } from "../run/migration-area.js";
import { REVERSE_FAILURE_REASON, REVERSE_SKIP_REASON } from "./mapping.js";
import { parseReverseUserMigrationOptions } from "./options-validation.js";

export const REVERSE_USER_MIGRATION_AREA = "REVERSE_USERS";

export const REVERSE_USERS_AREA: MigrationArea = {
  code: REVERSE_USER_MIGRATION_AREA,
  recordTypes: USER_RECORD_TYPES,
  failureReasonOrder: Object.values(REVERSE_FAILURE_REASON),
  skipReasonOrder: Object.values(REVERSE_SKIP_REASON),
  labels: (t) => ({ failureReasons: t.reverseUsers.failureReasons, skipReasons: t.reverseUsers.skipReasons, userIdHeading: t.reverseUsers.userIdHeading }),
  describeOptions: (options, t) => describeReverseUserMigrationOptions(options, t)
};

export function describeReverseUserMigrationOptions(value: unknown, t: MigrationLocale): string {
  const options = parseReverseUserMigrationOptions(value);
  if (!options) return "";
  if (options.scope === "DATE_RANGE") {
    return `${t.reverseUsers.scopes.DATE_RANGE}: ${t.dateRange(t.formatDate(options.changedFrom), t.formatDate(options.changedTo))}`;
  }
  return t.reverseUsers.scopes.ALL;
}
