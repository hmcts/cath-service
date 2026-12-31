import { type Prisma, prisma } from "@hmcts/postgres-prisma";
import { type ReverseUserMigrationOptions, toSelectionWindow } from "./options-validation.js";
import type { AdminIdentity } from "./requester.js";

const AI_USER_SELECT = {
  userId: true,
  email: true,
  firstName: true,
  surname: true,
  userProvenance: true,
  userProvenanceId: true,
  role: true,
  createdDate: true,
  lastSignedInDate: true,
  lastVerifiedDate: true,
  subscriptions: {
    select: { searchType: true, searchValue: true, caseName: true, caseNumber: true, dateAdded: true },
    orderBy: [{ searchType: "asc" }, { searchValue: "asc" }]
  },
  subscriptionListTypes: { select: { listTypeIds: true, listLanguage: true } }
} satisfies Prisma.UserSelect;

// AI CaTH has no updated_at, so a date range selects users created, last signed in, or who added a subscription in it.
// Every AI CaTH sign-in updates last_signed_in_date, and every change needs a signed-in session (plan.md section 2).
export async function countSelection(options: ReverseUserMigrationOptions): Promise<SelectionCounts> {
  const where = toWhere(options);
  const [users, subscriptions] = await Promise.all([prisma.user.count({ where }), prisma.subscription.count({ where: { user: where } })]);
  return { users, subscriptions };
}

// Keyset paged on user_id, so users added or removed during the run never shift a page
export async function findSelectionPage(options: ReverseUserMigrationOptions, afterUserId: string | undefined, take: number): Promise<AiUser[]> {
  const where = toWhere(options);
  return await prisma.user.findMany({
    where: afterUserId ? { AND: [where, { userId: { gt: afterUserId } }] } : where,
    orderBy: { userId: "asc" },
    take,
    select: AI_USER_SELECT
  });
}

// The selection's VERIFIED PI_AAD users, keyset paged the same way: the only users whose create needs the running
// admin as requester, read before any write to decide whether the requester check applies
export async function findMediaSelectionPage(options: ReverseUserMigrationOptions, afterUserId: string | undefined, take: number): Promise<AiUser[]> {
  const where: Prisma.UserWhereInput = { AND: [toWhere(options), { userProvenance: "PI_AAD", role: "VERIFIED" }] };
  return await prisma.user.findMany({
    where: afterUserId ? { AND: [where, { userId: { gt: afterUserId } }] } : where,
    orderBy: { userId: "asc" },
    take,
    select: AI_USER_SELECT
  });
}

// The sign-in identity of the admin who started the run (migration_run.started_by_user_id is their AI CaTH user ID)
export async function findAdminIdentity(userId: string): Promise<AdminIdentity | null> {
  return await prisma.user.findUnique({ where: { userId }, select: { userProvenance: true, userProvenanceId: true } });
}

// Re-read just before writing, so a user deleted from AI CaTH mid-run is not recreated in OG CaTH
export async function findUserForWrite(userId: string): Promise<AiUser | null> {
  return await prisma.user.findUnique({ where: { userId }, select: AI_USER_SELECT });
}

function toWhere(options: ReverseUserMigrationOptions): Prisma.UserWhereInput {
  const window = toSelectionWindow(options);
  if (!window) return {};
  const inWindow = { gte: window.from, lt: window.before };
  return { OR: [{ createdDate: inWindow }, { lastSignedInDate: inWindow }, { subscriptions: { some: { dateAdded: inWindow } } }] };
}

export type AiUser = Prisma.UserGetPayload<{ select: typeof AI_USER_SELECT }>;

export interface SelectionCounts {
  users: number;
  subscriptions: number;
}
