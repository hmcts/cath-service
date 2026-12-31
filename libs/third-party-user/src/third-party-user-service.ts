import { prisma } from "@hmcts/postgres-prisma";
import type { ThirdPartyUserStatus } from "./subscriber-status.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function findAllThirdPartyUsers() {
  return await prisma.thirdPartyUser.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      _count: { select: { subscriptions: true } }
    }
  });
}

export async function findThirdPartyUserById(id: string) {
  if (!UUID_PATTERN.test(id)) {
    return null;
  }

  return await prisma.thirdPartyUser.findUnique({
    where: { id },
    include: { subscriptions: true }
  });
}

export async function findThirdPartyUserByName(name: string) {
  return await prisma.thirdPartyUser.findFirst({
    where: { name: { equals: name.trim(), mode: "insensitive" } },
    select: { id: true, name: true }
  });
}

export async function createThirdPartyUser(name: string) {
  const existing = await prisma.thirdPartyUser.findFirst({ where: { name } });
  if (existing) {
    return existing;
  }
  return prisma.thirdPartyUser.create({ data: { name } });
}

export async function updateThirdPartySubscriptions(userId: string, subscriptions: Record<string, string>) {
  const entries = Object.entries(subscriptions).filter(([, sensitivity]) => sensitivity !== "UNSELECTED" && sensitivity !== "");

  await prisma.$transaction(async (tx) => {
    await tx.thirdPartySubscription.deleteMany({ where: { thirdPartyUserId: userId } });

    if (entries.length > 0) {
      const listTypeNames = entries.map(([name]) => name);
      const listTypes = await tx.listType.findMany({
        where: { name: { in: listTypeNames } },
        select: { id: true, name: true }
      });
      const listTypeIdByName = new Map(listTypes.map((lt) => [lt.name, lt.id]));

      await tx.thirdPartySubscription.createMany({
        data: entries
          .filter(([listTypeName]) => listTypeIdByName.has(listTypeName))
          .map(([listTypeName, sensitivity]) => ({
            thirdPartyUserId: userId,
            listTypeId: listTypeIdByName.get(listTypeName)!,
            sensitivity
          }))
      });
    }
  });
}

export async function updateThirdPartyUserStatus(id: string, status: ThirdPartyUserStatus) {
  return await prisma.thirdPartyUser.update({ where: { id }, data: { status } });
}

export async function deleteThirdPartyUser(id: string) {
  await prisma.thirdPartyUser.delete({ where: { id } });
}
