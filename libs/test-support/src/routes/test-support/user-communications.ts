import { prisma } from "@hmcts/postgres-prisma";
import { COMMUNICATION_TYPES } from "@hmcts/user-communication";
import type { Request, Response } from "express";

const VALID_TYPES: readonly string[] = Object.values(COMMUNICATION_TYPES);
const MAX_MESSAGE_LENGTH = 1_000;

export const POST = async (req: Request, res: Response) => {
  const { communicationType, message, welshMessage, userRoles, userProvenances, locationIds, subJurisdictionIds } = req.body ?? {};

  if (!VALID_TYPES.includes(communicationType)) {
    return res.status(400).json({ error: `communicationType must be one of ${VALID_TYPES.join(", ")}` });
  }

  if (typeof message !== "string" || message.trim() === "") {
    return res.status(400).json({ error: "message must be a non-empty string" });
  }

  if (welshMessage !== undefined && welshMessage !== null && typeof welshMessage !== "string") {
    return res.status(400).json({ error: "welshMessage must be a string" });
  }

  if (message.length > MAX_MESSAGE_LENGTH || (welshMessage?.length ?? 0) > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `message and welshMessage must be ${MAX_MESSAGE_LENGTH} characters or fewer` });
  }

  if (!isOptionalArrayOf(userRoles, isString) || !isOptionalArrayOf(userProvenances, isString)) {
    return res.status(400).json({ error: "userRoles and userProvenances must be arrays of strings" });
  }

  if (!isOptionalArrayOf(locationIds, Number.isInteger) || !isOptionalArrayOf(subJurisdictionIds, Number.isInteger)) {
    return res.status(400).json({ error: "locationIds and subJurisdictionIds must be arrays of integers" });
  }

  try {
    const created = await prisma.userCommunication.create({
      data: {
        communicationType,
        message,
        welshMessage: welshMessage ?? null,
        userRoles: userRoles ?? [],
        userProvenances: userProvenances ?? [],
        locationIds: locationIds ?? [],
        subJurisdictionIds: subJurisdictionIds ?? []
      },
      select: { id: true }
    });

    return res.status(201).json({ id: created.id });
  } catch (error) {
    console.error("Error creating user communication:", error);
    return res.status(500).json({ error: "Failed to create user communication" });
  }
};

function isOptionalArrayOf(value: unknown, isItem: (item: unknown) => boolean): boolean {
  return value === undefined || (Array.isArray(value) && value.every(isItem));
}

function isString(value: unknown): boolean {
  return typeof value === "string";
}
