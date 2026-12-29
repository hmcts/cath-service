import { prisma } from "@hmcts/postgres-prisma";
import { cleanupByPrefix, type PrefixCleanupResult } from "@hmcts/test-data-cleanup";

// Matches the run prefix E2E_{Date.now()}_ and its hyphenated form used for UI-created third party users
const RUN_PREFIX_PATTERN = /^E2E[_-](\d{13})[_-]/;

// A run's test data plus the clean-up requests its E2E journeys raised. The requests are deleted here, in test-support only,
// because the shared engine also serves the System Admin screen, where request rows are the audit trail and must stay.
export async function cleanupRunByPrefix(prefix: string): Promise<RunCleanupResult> {
  const result = await cleanupByPrefix(prefix);
  const userCommunications = await deleteUserCommunications(prefix);
  try {
    const { count } = await prisma.testDataCleanupRequest.deleteMany({ where: { prefix: { startsWith: escapeLikePattern(prefix) } } });
    return { ...result, ...userCommunications, cleanupRequests: count };
  } catch (error) {
    console.error(`Failed to delete clean-up requests for prefix ${prefix}:`, error);
    return { ...result, ...userCommunications, cleanupRequests: 0, cleanupRequestsError: error instanceof Error ? error.message : String(error) };
  }
}

// Cleans up after runs whose own teardown never ran or failed; the age cutoff keeps runs still in progress safe
export async function cleanupStaleRuns(olderThan: Date): Promise<RunCleanupResult[]> {
  const prefixes = await findStaleRunPrefixes(olderThan);
  const results: RunCleanupResult[] = [];
  for (const prefix of prefixes) {
    results.push(await cleanupRunByPrefix(prefix));
  }
  return results;
}

async function findStaleRunPrefixes(olderThan: Date): Promise<string[]> {
  const startsWithE2E = { startsWith: "E2E_" };
  const [
    listTypes,
    locations,
    users,
    subscriptions,
    mediaApplications,
    thirdPartyUsers,
    subJurisdictions,
    jurisdictions,
    regions,
    cleanupRequests,
    userCommunications
  ] = await Promise.all([
    prisma.listType.findMany({ where: { name: startsWithE2E }, select: { name: true } }),
    prisma.location.findMany({ where: { name: startsWithE2E }, select: { name: true } }),
    prisma.user.findMany({
      where: { OR: [{ email: startsWithE2E }, { userProvenanceId: startsWithE2E }] },
      select: { email: true, userProvenanceId: true }
    }),
    prisma.subscription.findMany({ where: { searchValue: startsWithE2E }, select: { searchValue: true } }),
    prisma.mediaApplication.findMany({ where: { OR: [{ name: startsWithE2E }, { email: startsWithE2E }] }, select: { name: true, email: true } }),
    prisma.thirdPartyUser.findMany({ where: { OR: [{ name: startsWithE2E }, { name: { startsWith: "E2E-" } }] }, select: { name: true } }),
    prisma.subJurisdiction.findMany({ where: { name: startsWithE2E }, select: { name: true } }),
    prisma.jurisdiction.findMany({ where: { name: startsWithE2E }, select: { name: true } }),
    prisma.region.findMany({ where: { name: startsWithE2E }, select: { name: true } }),
    // A run whose data is already gone can still have request rows left, e.g. from before teardown deleted them
    prisma.testDataCleanupRequest.findMany({ where: { prefix: startsWithE2E }, select: { prefix: true } }),
    prisma.userCommunication.findMany({ where: { message: startsWithE2E }, select: { message: true } })
  ]);

  const values = [
    ...listTypes.map((r) => r.name),
    ...locations.map((r) => r.name),
    ...users.flatMap((r) => [r.email, r.userProvenanceId]),
    ...subscriptions.map((r) => r.searchValue),
    ...mediaApplications.flatMap((r) => [r.name, r.email]),
    ...thirdPartyUsers.map((r) => r.name),
    ...subJurisdictions.map((r) => r.name),
    ...jurisdictions.map((r) => r.name),
    ...regions.map((r) => r.name),
    ...cleanupRequests.map((r) => r.prefix),
    ...userCommunications.map((r) => r.message)
  ];

  const staleTimestamps = values
    .map((value) => RUN_PREFIX_PATTERN.exec(value)?.[1])
    .filter((timestamp): timestamp is string => timestamp !== undefined && Number(timestamp) < olderThan.getTime());

  return [...new Set(staleTimestamps)].sort((a, b) => Number(a) - Number(b)).map((timestamp) => `E2E_${timestamp}_`);
}

// Banners created by E2E journeys carry the run prefix in their message; they are not a System Admin clean-up data type
async function deleteUserCommunications(prefix: string): Promise<Pick<RunCleanupResult, "userCommunications" | "userCommunicationsError">> {
  try {
    const { count } = await prisma.userCommunication.deleteMany({ where: { message: { startsWith: escapeLikePattern(prefix) } } });
    return { userCommunications: count };
  } catch (error) {
    console.error(`Failed to delete user communications for prefix ${prefix}:`, error);
    return { userCommunications: 0, userCommunicationsError: error instanceof Error ? error.message : String(error) };
  }
}

// Prisma passes startsWith straight into LIKE without escaping, so the underscores in E2E_{timestamp}_ would match any character
function escapeLikePattern(prefix: string): string {
  return prefix.replace(/[\\%_]/g, "\\$&");
}

export interface RunCleanupResult extends PrefixCleanupResult {
  cleanupRequests: number;
  cleanupRequestsError?: string;
  userCommunications: number;
  userCommunicationsError?: string;
}
