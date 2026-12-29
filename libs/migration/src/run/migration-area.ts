import type { MigrationLocale } from "./failure-csv.js";

// Keyed by area code, so a page can link to the active run of any area without importing every area
const RUN_PATH_BY_AREA: Record<string, string> = {
  USERS: "/migration-users-run",
  REVERSE_USERS: "/migration-reverse-users-run"
};

export function runPagePath(areaCode: string, runId: string): string | undefined {
  const runPath = RUN_PATH_BY_AREA[areaCode];
  return runPath ? `${runPath}/${runId}` : undefined;
}

// What the generic run report, history and failure code needs from an area
export interface MigrationArea {
  code: string;
  recordTypes: string[];
  failureReasonOrder: string[];
  skipReasonOrder: string[];
  labels: (t: MigrationLocale) => AreaLabels;
  describeOptions: (options: unknown, t: MigrationLocale) => string;
}

export interface AreaLabels {
  failureReasons: Record<string, string>;
  skipReasons: Record<string, string>;
  userIdHeading: string;
}
