import { prisma } from "@hmcts/postgres-prisma";
import { isUniqueViolation } from "../run/unique-violation.js";
import { subscriptionKey, type TargetSubscription, type TargetUser } from "./mapping.js";

export async function findExistingUsers(provenanceIds: string[], userIds: string[]): Promise<ExistingUsers> {
  if (provenanceIds.length === 0 && userIds.length === 0) {
    return { userIdByProvenanceId: new Map(), takenUserIds: new Set() };
  }

  const users = await prisma.user.findMany({
    where: { OR: [{ userProvenanceId: { in: provenanceIds } }, { userId: { in: userIds } }] },
    select: { userId: true, userProvenanceId: true }
  });

  return {
    userIdByProvenanceId: new Map(users.filter((user) => provenanceIds.includes(user.userProvenanceId)).map((user) => [user.userProvenanceId, user.userId])),
    takenUserIds: new Set(users.map((user) => user.userId))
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

// One transaction per user, user first, so a user is never half-migrated. An existing user's fields are never
// overwritten (Decision 6): only missing subscriptions and list types are added.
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

    const subscriptionsCreated =
      plan.subscriptions.length === 0
        ? 0
        : (await tx.subscription.createMany({ data: plan.subscriptions.map((subscription) => ({ ...subscription, userId })), skipDuplicates: true })).count;

    if (plan.listTypeIds.length > 0 || plan.listLanguage.length > 0) {
      const existing = await tx.subscriptionListType.findUnique({ where: { userId }, select: { listTypeIds: true, listLanguage: true } });
      const listTypeIds = union(existing?.listTypeIds ?? [], plan.listTypeIds);
      const listLanguage = union(existing?.listLanguage ?? [], plan.listLanguage);
      await tx.subscriptionListType.upsert({ where: { userId }, create: { userId, listTypeIds, listLanguage }, update: { listTypeIds, listLanguage } });
    }

    return { kind: "written", userId, isUserCreated, subscriptionsCreated };
  });
}

function union<T>(existing: T[], added: T[]): T[] {
  return [...new Set([...existing, ...added])];
}

export interface ExistingUsers {
  userIdByProvenanceId: Map<string, string>;
  takenUserIds: Set<string>;
}

export interface WritePlan {
  user: TargetUser;
  existingUserId?: string;
  subscriptions: TargetSubscription[];
  listTypeIds: number[];
  listLanguage: string[];
}

export type WriteOutcome = { kind: "written"; userId: string; isUserCreated: boolean; subscriptionsCreated: number } | { kind: "user-id-conflict" };
