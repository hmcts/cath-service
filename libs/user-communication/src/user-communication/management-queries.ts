import { prisma } from "@hmcts/postgres-prisma";
import type { UserCommunicationInput, UserCommunicationRecord } from "./model.js";

const PRISMA_RECORD_NOT_FOUND = "P2025";

const COMMUNICATION_SELECT = {
  id: true,
  communicationType: true,
  message: true,
  welshMessage: true,
  userRoles: true,
  userProvenances: true,
  locationIds: true,
  subJurisdictionIds: true,
  createdAt: true,
  updatedAt: true
} as const;

const ID_SELECT = { id: true } as const;

// communication_type is a varchar validated against COMMUNICATION_TYPES on every write, so rows are narrowed here
export async function findAllCommunications(): Promise<UserCommunicationRecord[]> {
  const rows = await prisma.userCommunication.findMany({
    select: COMMUNICATION_SELECT,
    orderBy: { createdAt: "asc" }
  });

  return rows as UserCommunicationRecord[];
}

export async function findCommunicationById(id: string): Promise<UserCommunicationRecord | null> {
  const row = await prisma.userCommunication.findUnique({
    where: { id },
    select: COMMUNICATION_SELECT
  });

  return row as UserCommunicationRecord | null;
}

export async function createCommunication(input: UserCommunicationInput): Promise<{ id: string }> {
  return prisma.userCommunication.create({
    data: input,
    select: ID_SELECT
  });
}

export async function updateCommunication(id: string, input: UserCommunicationInput): Promise<{ id: string } | null> {
  return nullIfMissing(() =>
    prisma.userCommunication.update({
      where: { id },
      data: input,
      select: ID_SELECT
    })
  );
}

export async function deleteCommunication(id: string): Promise<{ id: string } | null> {
  return nullIfMissing(() =>
    prisma.userCommunication.delete({
      where: { id },
      select: ID_SELECT
    })
  );
}

export async function deleteCommunicationsUpdatedBefore(cutoff: Date): Promise<number> {
  const { count } = await prisma.userCommunication.deleteMany({
    where: { updatedAt: { lt: cutoff } }
  });

  return count;
}

async function nullIfMissing<T>(operation: () => Promise<T>): Promise<T | null> {
  try {
    return await operation();
  } catch (error) {
    if ((error as { code?: string }).code === PRISMA_RECORD_NOT_FOUND) {
      return null;
    }
    throw error;
  }
}
