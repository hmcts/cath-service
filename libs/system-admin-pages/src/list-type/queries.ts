import { prisma } from "@hmcts/postgres-prisma";

export async function findAllListTypes() {
  return await prisma.listType.findMany({
    where: { deletedAt: null },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      friendlyName: true,
      welshFriendlyName: true,
      shortenedFriendlyName: true,
      url: true,
      defaultSensitivity: true,
      allowedProvenance: true,
      isNonStrategic: true,
      locationType: true,
      isHidden: true,
      deletedAt: true,
      subJurisdictions: {
        select: {
          subJurisdiction: {
            select: {
              subJurisdictionId: true,
              name: true,
              welshName: true,
              jurisdictionId: true
            }
          }
        }
      }
    }
  });
}

export async function findListTypeById(id: number) {
  return await prisma.listType.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      friendlyName: true,
      welshFriendlyName: true,
      shortenedFriendlyName: true,
      url: true,
      caseNumberJsonFieldName: true,
      caseNameJsonFieldName: true,
      defaultSensitivity: true,
      allowedProvenance: true,
      isNonStrategic: true,
      isHidden: true,
      deletedAt: true,
      subJurisdictions: {
        select: {
          subJurisdiction: {
            select: {
              subJurisdictionId: true,
              name: true,
              welshName: true,
              jurisdictionId: true
            }
          }
        }
      }
    }
  });
}

export async function findListTypeByName(name: string) {
  return await prisma.listType.findFirst({
    where: { name, deletedAt: null },
    select: {
      id: true,
      name: true
    }
  });
}

export async function findAllSubJurisdictions() {
  return await prisma.subJurisdiction.findMany({
    orderBy: { name: "asc" },
    select: {
      subJurisdictionId: true,
      name: true,
      welshName: true
    }
  });
}

export async function findSubJurisdictionsByIds(ids: number[]) {
  return await prisma.subJurisdiction.findMany({
    where: {
      subJurisdictionId: { in: ids }
    },
    orderBy: { name: "asc" },
    select: {
      subJurisdictionId: true,
      name: true,
      welshName: true
    }
  });
}

export async function createListType(data: CreateListTypeData) {
  const deleted = await prisma.listType.findFirst({
    where: { name: data.name, deletedAt: { not: null } },
    select: { id: true }
  });

  if (deleted) {
    return prisma.listType.update({
      where: { id: deleted.id },
      data: {
        friendlyName: data.friendlyName,
        welshFriendlyName: data.welshFriendlyName,
        shortenedFriendlyName: data.shortenedFriendlyName,
        url: data.url,
        caseNumberJsonFieldName: data.caseNumberJsonFieldName ?? null,
        caseNameJsonFieldName: data.caseNameJsonFieldName ?? null,
        defaultSensitivity: data.defaultSensitivity,
        allowedProvenance: data.allowedProvenance,
        isNonStrategic: data.isNonStrategic,
        isHidden: false,
        deletedAt: null,
        subJurisdictions: {
          deleteMany: {},
          create: data.subJurisdictionIds.map((subJurisdictionId) => ({
            subJurisdictionId
          }))
        }
      }
    });
  }

  return prisma.listType.create({
    data: {
      name: data.name,
      friendlyName: data.friendlyName,
      welshFriendlyName: data.welshFriendlyName,
      shortenedFriendlyName: data.shortenedFriendlyName,
      url: data.url,
      caseNumberJsonFieldName: data.caseNumberJsonFieldName ?? null,
      caseNameJsonFieldName: data.caseNameJsonFieldName ?? null,
      defaultSensitivity: data.defaultSensitivity,
      allowedProvenance: data.allowedProvenance,
      isNonStrategic: data.isNonStrategic,
      subJurisdictions: {
        create: data.subJurisdictionIds.map((subJurisdictionId) => ({
          subJurisdictionId
        }))
      }
    }
  });
}

export async function updateListType(id: number, data: UpdateListTypeData) {
  return await prisma.$transaction(async (tx) => {
    await tx.listTypeSubJurisdiction.deleteMany({
      where: { listTypeId: id }
    });

    return tx.listType.update({
      where: { id },
      data: {
        name: data.name,
        friendlyName: data.friendlyName,
        welshFriendlyName: data.welshFriendlyName,
        shortenedFriendlyName: data.shortenedFriendlyName,
        url: data.url,
        caseNumberJsonFieldName: data.caseNumberJsonFieldName ?? null,
        caseNameJsonFieldName: data.caseNameJsonFieldName ?? null,
        defaultSensitivity: data.defaultSensitivity,
        allowedProvenance: data.allowedProvenance,
        isNonStrategic: data.isNonStrategic,
        subJurisdictions: {
          create: data.subJurisdictionIds.map((subJurisdictionId) => ({
            subJurisdictionId
          }))
        }
      }
    });
  });
}

interface CreateListTypeData {
  name: string;
  friendlyName: string;
  welshFriendlyName: string;
  shortenedFriendlyName: string;
  url: string;
  caseNumberJsonFieldName?: string | null;
  caseNameJsonFieldName?: string | null;
  defaultSensitivity: string;
  allowedProvenance: string[];
  isNonStrategic: boolean;
  subJurisdictionIds: number[];
}

interface UpdateListTypeData {
  name: string;
  friendlyName: string;
  welshFriendlyName: string;
  shortenedFriendlyName: string;
  url: string;
  caseNumberJsonFieldName?: string | null;
  caseNameJsonFieldName?: string | null;
  defaultSensitivity: string;
  allowedProvenance: string[];
  isNonStrategic: boolean;
  subJurisdictionIds: number[];
}

export async function findListTypesBySubJurisdictionIds(subJurisdictionIds: number[]) {
  return await prisma.listType.findMany({
    where: {
      deletedAt: null,
      subJurisdictions: {
        some: { subJurisdictionId: { in: subJurisdictionIds } }
      }
    },
    select: {
      id: true,
      name: true,
      friendlyName: true,
      welshFriendlyName: true
    }
  });
}

export async function findNonStrategicListTypes() {
  return await prisma.listType.findMany({
    where: { isNonStrategic: true, deletedAt: null, isHidden: false },
    orderBy: { shortenedFriendlyName: "asc" },
    select: {
      id: true,
      name: true,
      friendlyName: true,
      shortenedFriendlyName: true,
      defaultSensitivity: true
    }
  });
}

export async function findStrategicListTypes() {
  return await prisma.listType.findMany({
    where: { isNonStrategic: false, deletedAt: null, isHidden: false },
    orderBy: { shortenedFriendlyName: "asc" },
    select: {
      id: true,
      name: true,
      friendlyName: true,
      shortenedFriendlyName: true,
      defaultSensitivity: true
    }
  });
}

export async function softDeleteListType(id: number) {
  return await prisma.listType.update({
    where: { id },
    data: { deletedAt: new Date() }
  });
}

export async function updateListTypeVisibility(id: number, isHidden: boolean): Promise<number> {
  const { count } = await prisma.listType.updateMany({
    where: { id, deletedAt: null, isHidden: !isHidden },
    data: { isHidden }
  });
  return count;
}

export async function hasArtefactsForListType(listTypeId: number): Promise<boolean> {
  const count = await prisma.artefact.count({
    where: { listTypeId }
  });
  return count > 0;
}
