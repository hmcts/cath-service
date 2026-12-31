import { prisma } from "@hmcts/postgres-prisma";

export async function findAllThirdPartyUsers() {
  return await prisma.legacyThirdPartyUser.findMany({
    orderBy: {
      createdDate: "desc"
    },
    select: {
      id: true,
      name: true,
      createdDate: true,
      subscriptions: {
        select: {
          id: true,
          userId: true,
          listTypeId: true,
          createdDate: true
        }
      }
    }
  });
}

export async function findThirdPartyUserById(id: string) {
  return await prisma.legacyThirdPartyUser.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      createdDate: true,
      subscriptions: {
        select: {
          id: true,
          userId: true,
          listTypeId: true,
          createdDate: true
        }
      }
    }
  });
}

export async function findThirdPartyUserByName(name: string) {
  return await prisma.legacyThirdPartyUser.findFirst({
    where: { name: { equals: name.trim(), mode: "insensitive" } },
    select: { id: true, name: true }
  });
}

export async function createThirdPartyUser(name: string) {
  return await prisma.legacyThirdPartyUser.create({
    data: {
      name: name.trim()
    }
  });
}

export async function deleteThirdPartyUser(id: string) {
  return await prisma.legacyThirdPartyUser.delete({
    where: { id }
  });
}

export async function updateThirdPartySubscriptions(userId: string, subscriptions: Array<{ listTypeId: number }>) {
  return await prisma.$transaction(async (tx) => {
    await tx.legacyThirdPartySubscription.deleteMany({
      where: { userId }
    });

    if (subscriptions.length > 0) {
      await tx.legacyThirdPartySubscription.createMany({
        data: subscriptions.map((sub) => ({ userId, listTypeId: sub.listTypeId }))
      });
    }
  });
}
