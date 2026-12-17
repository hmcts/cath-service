import { type Prisma, prisma } from "@hmcts/postgres-prisma";
import { isUniqueViolation } from "../run/unique-violation.js";
import { MIGRATED_SEARCH_TYPES, subscriptionKey, type TargetSubscription, type TargetUser } from "./mapping.js";

export const NO_LIST_TYPES: ListTypePreferences = { listTypeIds: [], listLanguage: [] };

export async function findExistingUsers(provenanceIds: string[], userIds: string[]): Promise<ExistingUsers> {
  if (provenanceIds.length === 0 && userIds.length === 0) {
    return { userIdByProvenanceId: new Map(), takenUserIds: new Set(), detailsByUserId: new Map() };
  }

  const users = await prisma.user.findMany({
    where: { OR: [{ userProvenanceId: { in: provenanceIds } }, { userId: { in: userIds } }] },
    select: { userId: true, userProvenanceId: true, email: true, firstName: true, surname: true, role: true }
  });
  const matched = users.filter((user) => provenanceIds.includes(user.userProvenanceId));

  return {
    userIdByProvenanceId: new Map(matched.map((user) => [user.userProvenanceId, user.userId])),
    takenUserIds: new Set(users.map((user) => user.userId)),
    detailsByUserId: new Map(matched.map(({ userId, email, firstName, surname, role }) => [userId, { email, firstName, surname, role }]))
  };
}

export async function findSubscriptionKeys(userIds: string[]): Promise<Map<string, Set<string>>> {
  const keysByUser = new Map<string, Set<string>>();
  if (userIds.length === 0) return keysByUser;

  const subscriptions = await prisma.subscription.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, searchType: true, searchValue: true }
  });
  for (const subscription of subscriptions) {
    const keys = keysByUser.get(subscription.userId) ?? new Set<string>();
    keys.add(subscriptionKey(subscription));
    keysByUser.set(subscription.userId, keys);
  }
  return keysByUser;
}

export async function findListTypePreferences(userIds: string[]): Promise<Map<string, ListTypePreferences>> {
  if (userIds.length === 0) return new Map();
  const preferences = await prisma.subscriptionListType.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, listTypeIds: true, listLanguage: true }
  });
  return new Map(preferences.map(({ userId, listTypeIds, listLanguage }) => [userId, { listTypeIds, listLanguage }]));
}

// One transaction per user, user first, so a user is never half-migrated. OG CaTH is the source of truth for an
// existing user's names, role, subscriptions and list type preferences, so a re-run updates, adds and removes them to
// match. The email is never overwritten, as the user signs in to AI CaTH with it
export async function writeMigratedUser(plan: WritePlan): Promise<WriteOutcome> {
  try {
    return await writeInTransaction(plan);
  } catch (error) {
    if (plan.existingUserId || !isUniqueViolation(error)) throw error;

    // The user signed in to AI CaTH during the run, or the PIP user ID belongs to someone else
    const existing = await prisma.user.findUnique({ where: { userProvenanceId: plan.user.userProvenanceId }, select: { userId: true } });
    if (!existing) return { kind: "user-id-conflict" };
    return writeInTransaction({ ...plan, existingUserId: existing.userId });
  }
}

async function writeInTransaction(plan: WritePlan): Promise<WriteOutcome> {
  return prisma.$transaction(async (tx) => {
    const isUserCreated = !plan.existingUserId;
    const userId = plan.existingUserId ?? (await tx.user.create({ data: plan.user, select: { userId: true } })).userId;
    if (!isUserCreated) {
      await tx.user.update({ where: { userId }, data: { firstName: plan.user.firstName, surname: plan.user.surname, role: plan.user.role } });
    }

    const subscriptionsRemoved = isUserCreated ? 0 : await removeSubscriptionsNotInOg(tx, userId, plan.ogSubscriptionKeys);
    const subscriptionsCreated =
      plan.subscriptions.length === 0
        ? 0
        : (await tx.subscription.createMany({ data: plan.subscriptions.map((subscription) => ({ ...subscription, userId })), skipDuplicates: true })).count;

    const hasPreferences = plan.listTypeIds.length > 0 || plan.listLanguage.length > 0;
    // List type preferences only filter court subscriptions (as in OG CaTH), so a user with no court has nothing to apply them to
    const shouldWriteListTypes = hasPreferences && (await tx.subscription.count({ where: { userId, searchType: "LOCATION_ID" } })) > 0;
    const listTypes = shouldWriteListTypes ? { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage } : NO_LIST_TYPES;

    if (shouldWriteListTypes) {
      await tx.subscriptionListType.upsert({ where: { userId }, create: { userId, ...listTypes }, update: listTypes });
    } else if (!isUserCreated) {
      await tx.subscriptionListType.deleteMany({ where: { userId } });
    }

    return { kind: "written", userId, isUserCreated, subscriptionsCreated, subscriptionsRemoved, listTypes };
  });
}

async function removeSubscriptionsNotInOg(tx: Prisma.TransactionClient, userId: string, ogSubscriptionKeys: string[]): Promise<number> {
  const kept = new Set(ogSubscriptionKeys);
  const existing = await tx.subscription.findMany({
    where: { userId, searchType: { in: MIGRATED_SEARCH_TYPES } },
    select: { subscriptionId: true, searchType: true, searchValue: true }
  });
  const removedIds = existing.filter((subscription) => !kept.has(subscriptionKey(subscription))).map(({ subscriptionId }) => subscriptionId);
  if (removedIds.length === 0) return 0;
  return (await tx.subscription.deleteMany({ where: { subscriptionId: { in: removedIds } } })).count;
}

export interface ExistingUsers {
  userIdByProvenanceId: Map<string, string>;
  takenUserIds: Set<string>;
  detailsByUserId: Map<string, ExistingUserDetails>;
}

export interface ExistingUserDetails {
  email: string;
  firstName: string | null;
  surname: string | null;
  role: string;
}

export interface ListTypePreferences {
  listTypeIds: number[];
  listLanguage: string[];
}

export interface WritePlan {
  user: TargetUser;
  existingUserId?: string;
  subscriptions: TargetSubscription[];
  ogSubscriptionKeys: string[];
  listTypeIds: number[];
  listLanguage: string[];
}

export type WriteOutcome =
  // listTypes is what the user's list type row holds after the write: empty when it was skipped or deleted
  | { kind: "written"; userId: string; isUserCreated: boolean; subscriptionsCreated: number; subscriptionsRemoved: number; listTypes: ListTypePreferences }
  | { kind: "user-id-conflict" };
