import { prisma } from "@hmcts/postgres-prisma";
import { cleanupByPrefix, type PrefixCleanupResult } from "@hmcts/test-data-cleanup";

// Matches the run prefix E2E_{Date.now()}_ and its hyphenated form used for UI-created third party users
const RUN_PREFIX_PATTERN = /^E2E[_-](\d{13})[_-]/;

// Cleans up after runs whose own teardown never ran or failed; the age cutoff keeps runs still in progress safe
export async function cleanupStaleRuns(olderThan: Date): Promise<PrefixCleanupResult[]> {
  const prefixes = await findStaleRunPrefixes(olderThan);
  const results: PrefixCleanupResult[] = [];
  for (const prefix of prefixes) {
    results.push(await cleanupByPrefix(prefix));
  }
  return results;
}

async function findStaleRunPrefixes(olderThan: Date): Promise<string[]> {
  const startsWithE2E = { startsWith: "E2E_" };
  const [listTypes, locations, users, subscriptions, mediaApplications, thirdPartyUsers, subJurisdictions, jurisdictions, regions] = await Promise.all([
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
    prisma.region.findMany({ where: { name: startsWithE2E }, select: { name: true } })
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
    ...regions.map((r) => r.name)
  ];

  const staleTimestamps = values
    .map((value) => RUN_PREFIX_PATTERN.exec(value)?.[1])
    .filter((timestamp): timestamp is string => timestamp !== undefined && Number(timestamp) < olderThan.getTime());

  return [...new Set(staleTimestamps)].sort((a, b) => Number(a) - Number(b)).map((timestamp) => `E2E_${timestamp}_`);
}
