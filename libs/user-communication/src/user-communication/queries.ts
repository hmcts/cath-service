import { prisma } from "@hmcts/postgres-prisma";
import { COMMUNICATION_TYPES, type CommunicationLocation, type CommunicationMessage, type CommunicationUser } from "./model.js";

const MESSAGE_SELECT = { message: true, welshMessage: true } as const;
const ORDER_BY_CREATED = { createdAt: "asc" } as const;

export async function findAllUsersCommunications(): Promise<CommunicationMessage[]> {
  return prisma.userCommunication.findMany({
    where: { communicationType: COMMUNICATION_TYPES.ALL_USERS },
    select: MESSAGE_SELECT,
    orderBy: ORDER_BY_CREATED
  });
}

export async function findCommunicationsForUser(user: CommunicationUser): Promise<CommunicationMessage[]> {
  // Prisma treats `has: undefined` as no filter, so a branch for a missing value would match every row of that type
  const branches = [
    ...(user.role ? [{ communicationType: COMMUNICATION_TYPES.USER_ROLE, userRoles: { has: user.role } }] : []),
    ...(user.provenance ? [{ communicationType: COMMUNICATION_TYPES.USER_PROVENANCE, userProvenances: { has: user.provenance } }] : [])
  ];

  if (branches.length === 0) {
    return [];
  }

  return prisma.userCommunication.findMany({
    where: { OR: branches },
    select: MESSAGE_SELECT,
    orderBy: ORDER_BY_CREATED
  });
}

export async function findCommunicationsForLocation(location: CommunicationLocation): Promise<CommunicationMessage[]> {
  const branches = [
    { communicationType: COMMUNICATION_TYPES.VENUE, locationIds: { has: location.locationId } },
    ...(location.subJurisdictions.length > 0
      ? [{ communicationType: COMMUNICATION_TYPES.JURISDICTION, subJurisdictionIds: { hasSome: location.subJurisdictions } }]
      : [])
  ];

  return prisma.userCommunication.findMany({
    where: { OR: branches },
    select: MESSAGE_SELECT,
    orderBy: ORDER_BY_CREATED
  });
}
