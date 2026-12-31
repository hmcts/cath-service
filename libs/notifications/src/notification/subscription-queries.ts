import { prisma } from "@hmcts/postgres-prisma";

export interface SubscriptionWithUser {
  subscriptionId: string;
  userId: string;
  searchType: string;
  searchValue: string;
  user: {
    email: string;
    firstName: string | null;
    surname: string | null;
  };
}

export interface ListTypeSubscriberWithUser {
  userId: string;
  user: {
    email: string;
    firstName: string | null;
    surname: string | null;
  };
}

export async function findActiveSubscriptionsByLocation(locationId: number): Promise<SubscriptionWithUser[]> {
  return await prisma.subscription.findMany({
    where: {
      searchType: "LOCATION_ID",
      searchValue: locationId.toString(),
      user: { subscriptionListTypes: { none: {} } }
    },
    select: {
      subscriptionId: true,
      userId: true,
      searchType: true,
      searchValue: true,
      user: {
        select: {
          email: true,
          firstName: true,
          surname: true
        }
      }
    }
  });
}

export interface CaseSubscriberWithUser {
  subscriptionId: string;
  userId: string;
  user: {
    email: string;
    firstName: string | null;
    surname: string | null;
  };
}

export async function findActiveSubscriptionsByCaseNumber(caseNumber: string): Promise<CaseSubscriberWithUser[]> {
  return await prisma.subscription.findMany({
    where: {
      searchType: "CASE_NUMBER",
      searchValue: caseNumber
    },
    select: {
      subscriptionId: true,
      userId: true,
      user: {
        select: {
          email: true,
          firstName: true,
          surname: true
        }
      }
    }
  });
}

export async function findActiveSubscriptionsByCaseName(caseName: string): Promise<CaseSubscriberWithUser[]> {
  return await prisma.subscription.findMany({
    where: {
      searchType: "CASE_NAME",
      searchValue: { equals: caseName, mode: "insensitive" }
    },
    select: {
      subscriptionId: true,
      userId: true,
      user: {
        select: {
          email: true,
          firstName: true,
          surname: true
        }
      }
    }
  });
}

export async function findCaseSubscriptionsByUserIds(userIds: string[]): Promise<{ userId: string; searchValue: string }[]> {
  if (userIds.length === 0) return [];
  return await prisma.subscription.findMany({
    where: { userId: { in: userIds }, searchType: { in: ["CASE_NUMBER", "CASE_NAME"] } },
    select: { userId: true, searchValue: true }
  });
}

export async function findListTypeSubscribersByListTypeAndLanguage(listTypeId: number, language: string): Promise<ListTypeSubscriberWithUser[]> {
  return await prisma.subscriptionListType.findMany({
    where: {
      listTypeIds: { has: listTypeId },
      listLanguage: { has: language }
    },
    select: {
      userId: true,
      user: {
        select: {
          email: true,
          firstName: true,
          surname: true
        }
      }
    }
  });
}
