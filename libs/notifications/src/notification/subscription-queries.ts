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

export async function findActiveSubscriptionsByLocation(locationId: number): Promise<SubscriptionWithUser[]> {
  return prisma.subscription.findMany({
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
  return prisma.subscription.findMany({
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
  return prisma.subscription.findMany({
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
  return prisma.subscription.findMany({
    where: { userId: { in: userIds }, searchType: { in: ["CASE_NUMBER", "CASE_NAME"] } },
    select: { userId: true, searchValue: true }
  });
}

export async function findListTypeSubscriptionsByLocation(locationId: number, listTypeId: number, language: string): Promise<SubscriptionWithUser[]> {
  return prisma.subscription.findMany({
    where: {
      searchType: "LOCATION_ID",
      searchValue: locationId.toString(),
      user: { subscriptionListTypes: { some: { listTypeIds: { has: listTypeId }, listLanguage: { has: language } } } }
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
