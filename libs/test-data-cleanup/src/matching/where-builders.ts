import { type Prisma, prisma } from "@hmcts/postgres-prisma";
import { type CleanupCriteria, isSelected } from "../criteria/model.js";

// Each builder returns null when the data type is not part of the clean-up, so callers skip it.
// Preview counts and deletes both use these builders, so the two can only differ if the data changes in between.

const LOCATION_SUBSCRIPTION_TYPE = "LOCATION_ID";

// Artefacts have no prefixed column of their own, so they are found through a prefixed location or list type.
// Artefacts under a location or list type being deleted are always included: they would be orphaned, or block the delete.
export async function buildArtefactWhere(criteria: CleanupCriteria): Promise<Prisma.ArtefactWhereInput | null> {
  const isArtefactsSelected = isSelected("artefacts", criteria);
  const isLocationsSelected = isSelected("locations", criteria);
  const listTypeWhere = buildListTypeWhere(criteria);

  if (!isArtefactsSelected && !isLocationsSelected && !listTypeWhere) {
    return null;
  }

  const locationIds = await findPrefixedLocationIds(criteria.prefix);
  const conditions: Prisma.ArtefactWhereInput[] = [];

  if (isArtefactsSelected) {
    conditions.push({
      OR: [{ locationId: { in: locationIds } }, { listType: { name: prefixMatch(criteria.prefix) } }],
      lastReceivedDate: dateRange(criteria),
      provenance: criteria.sourceSystems.length > 0 ? { in: criteria.sourceSystems } : undefined
    });
  }
  if (isLocationsSelected) {
    conditions.push({ locationId: { in: locationIds } });
  }
  if (listTypeWhere) {
    conditions.push({ listType: listTypeWhere });
  }

  return { OR: conditions };
}

// One OR clause, so a subscription matched for more than one reason is only counted once
export async function buildSubscriptionWhere(criteria: CleanupCriteria): Promise<Prisma.SubscriptionWhereInput | null> {
  const conditions: Prisma.SubscriptionWhereInput[] = [];

  if (isSelected("subscriptions", criteria)) {
    const [userIds, locationIds] = await Promise.all([findUserIds(buildPrefixedUserWhere(criteria.prefix)), findPrefixedLocationIds(criteria.prefix)]);
    conditions.push({
      OR: [
        { searchValue: prefixMatch(criteria.prefix) },
        ...(userIds.length > 0 ? [{ userId: { in: userIds } }] : []),
        ...(locationIds.length > 0 ? [{ searchType: LOCATION_SUBSCRIPTION_TYPE, searchValue: { in: locationIds } }] : [])
      ],
      dateAdded: dateRange(criteria)
    });
  }

  // Subscriptions of users or locations being deleted go with them, whatever their own date
  const userWhere = buildUserWhere(criteria);
  if (userWhere) {
    const userIds = await findUserIds(userWhere);
    if (userIds.length > 0) {
      conditions.push({ userId: { in: userIds } });
    }
  }
  if (isSelected("locations", criteria)) {
    const locationIds = await findPrefixedLocationIds(criteria.prefix);
    if (locationIds.length > 0) {
      conditions.push({ searchType: LOCATION_SUBSCRIPTION_TYPE, searchValue: { in: locationIds } });
    }
  }

  return conditions.length > 0 ? { OR: conditions } : null;
}

// Notification subscribers share the real CFT test account email, so they are only recognisable by their prefixed provenance id
export function buildUserWhere(criteria: CleanupCriteria): Prisma.UserWhereInput | null {
  if (!isSelected("users", criteria)) return null;
  return { ...buildPrefixedUserWhere(criteria.prefix), createdDate: dateRange(criteria) };
}

// Archive rows are written when a prefixed user is deleted through the System Admin journey, so they carry the same prefix
export function buildUserArchiveWhere(criteria: CleanupCriteria): Prisma.UserArchiveWhereInput | null {
  if (!isSelected("userArchives", criteria)) return null;
  return {
    OR: [{ email: prefixMatch(criteria.prefix) }, { provenanceUserId: prefixMatch(criteria.prefix) }],
    archivedDate: dateRange(criteria)
  };
}

export function buildLocationWhere(criteria: CleanupCriteria): Prisma.LocationWhereInput | null {
  if (!isSelected("locations", criteria)) return null;
  return { name: prefixMatch(criteria.prefix) };
}

export function buildListTypeWhere(criteria: CleanupCriteria): Prisma.ListTypeWhereInput | null {
  if (!isSelected("listTypes", criteria)) return null;
  return { name: prefixMatch(criteria.prefix), createdAt: dateRange(criteria) };
}

export function buildSubJurisdictionWhere(criteria: CleanupCriteria): Prisma.SubJurisdictionWhereInput | null {
  if (!isSelected("subJurisdictions", criteria)) return null;
  return { name: prefixMatch(criteria.prefix) };
}

// A prefixed jurisdiction is only removed once all of its sub-jurisdictions are being removed too, so real data is never deleted with it
export function buildJurisdictionWhere(criteria: CleanupCriteria): Prisma.JurisdictionWhereInput | null {
  if (!isSelected("jurisdictions", criteria)) return null;
  const subJurisdictions = isSelected("subJurisdictions", criteria) ? { every: { name: prefixMatch(criteria.prefix) } } : { none: {} };
  return { name: prefixMatch(criteria.prefix), subJurisdictions };
}

export function buildRegionWhere(criteria: CleanupCriteria): Prisma.RegionWhereInput | null {
  if (!isSelected("regions", criteria)) return null;
  return { name: prefixMatch(criteria.prefix) };
}

export function buildMediaApplicationWhere(criteria: CleanupCriteria): Prisma.MediaApplicationWhereInput | null {
  if (!isSelected("mediaApplications", criteria)) return null;
  return {
    OR: [{ name: prefixMatch(criteria.prefix) }, { email: prefixMatch(criteria.prefix) }],
    appliedDate: dateRange(criteria)
  };
}

// UI-created third party users use a hyphenated prefix because underscores are not valid there
export function buildThirdPartyUserWhere(criteria: CleanupCriteria): Prisma.ThirdPartyUserWhereInput | null {
  if (!isSelected("thirdPartyUsers", criteria)) return null;
  return {
    OR: [{ name: prefixMatch(criteria.prefix) }, { name: prefixMatch(criteria.prefix.replaceAll("_", "-")) }],
    createdAt: dateRange(criteria)
  };
}

// Prisma passes startsWith straight into LIKE without escaping, so an underscore would otherwise match any character
function prefixMatch(prefix: string): { startsWith: string } {
  return { startsWith: prefix.replace(/[\\%_]/g, String.raw`\$&`) };
}

function buildPrefixedUserWhere(prefix: string): Prisma.UserWhereInput {
  return { OR: [{ email: prefixMatch(prefix) }, { userProvenanceId: prefixMatch(prefix) }] };
}

// Prisma ignores undefined filters, so no date range leaves the column unfiltered
function dateRange(criteria: CleanupCriteria): { gte?: Date; lte?: Date } | undefined {
  if (!criteria.createdFrom && !criteria.createdTo) return undefined;
  return {
    gte: criteria.createdFrom ? new Date(`${criteria.createdFrom}T00:00:00.000Z`) : undefined,
    lte: criteria.createdTo ? new Date(`${criteria.createdTo}T23:59:59.999Z`) : undefined
  };
}

// Artefact location ids and subscription search values are strings, while location ids are integers
async function findPrefixedLocationIds(prefix: string): Promise<string[]> {
  const locations = await prisma.location.findMany({ where: { name: prefixMatch(prefix) }, select: { locationId: true } });
  return locations.map((location) => location.locationId.toString());
}

async function findUserIds(where: Prisma.UserWhereInput): Promise<string[]> {
  const users = await prisma.user.findMany({ where, select: { userId: true } });
  return users.map((user) => user.userId);
}
