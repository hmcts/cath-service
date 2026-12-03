import { prisma } from "@hmcts/postgres-prisma";
import type { Request, Response } from "express";
import type { CreateUserInput } from "../../types.js";

// Looks a user up by email, e.g. to find the CaTH user a test account's sign-in created, or by its
// provenance id, which, unlike email, is unique
export const GET = async (req: Request, res: Response) => {
  try {
    const { email, userProvenanceId } = req.query;

    if (typeof userProvenanceId === "string" && userProvenanceId) {
      const user = await prisma.user.findUnique({ where: { userProvenanceId } });
      if (!user) return res.status(404).json({ error: "User not found" });
      return res.json({ userId: user.userId, email: user.email, role: user.role, userProvenance: user.userProvenance });
    }

    if (typeof email !== "string" || !email) {
      return res.status(400).json({ error: "email or userProvenanceId is required" });
    }

    // Email is not unique (an account can have rows from more than one sign-in provider), so the
    // user that signed in most recently is the one a sign-in has just created or updated
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      orderBy: [{ lastSignedInDate: { sort: "desc", nulls: "last" } }, { createdDate: "desc" }]
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.json({ userId: user.userId, email: user.email, role: user.role, userProvenance: user.userProvenance });
  } catch (error) {
    console.error("Error finding test user:", error);
    return res.status(500).json({ error: "Failed to find test user" });
  }
};

export const POST = async (req: Request, res: Response) => {
  try {
    const input = req.body as CreateUserInput;

    if (!input.email || !input.firstName || !input.surname) {
      return res.status(400).json({
        error: "email, firstName, and surname are required"
      });
    }

    const createdDate = toOptionalDate(input.createdDate);
    const lastSignedInDate = toOptionalDate(input.lastSignedInDate);
    const lastVerifiedDate = toOptionalDate(input.lastVerifiedDate);
    if (createdDate === null || lastSignedInDate === null || lastVerifiedDate === null) {
      return res.status(400).json({ error: "createdDate, lastSignedInDate and lastVerifiedDate must be ISO dates" });
    }

    const listTypeIds = await findListTypeIds(input.listTypeNames);
    if (!listTypeIds) {
      return res.status(400).json({ error: "listTypeNames must be existing list type names" });
    }
    const hasListTypes = listTypeIds.length > 0 || (input.listLanguage?.length ?? 0) > 0;

    const user = await prisma.user.create({
      data: {
        email: input.email,
        firstName: input.firstName,
        surname: input.surname,
        userProvenance: input.userProvenance || "PI_AAD",
        userProvenanceId: input.userProvenanceId || `test-${Date.now()}`,
        role: input.role || "VERIFIED",
        ...(createdDate ? { createdDate } : {}),
        ...(lastSignedInDate ? { lastSignedInDate } : {}),
        ...(lastVerifiedDate ? { lastVerifiedDate } : {}),
        ...(hasListTypes ? { subscriptionListTypes: { create: { listTypeIds, listLanguage: input.listLanguage ?? [] } } } : {})
      }
    });

    return res.status(201).json({
      userId: user.userId,
      email: user.email,
      firstName: user.firstName,
      surname: user.surname
    });
  } catch (error) {
    console.error("Error creating test user:", error);
    return res.status(500).json({ error: "Failed to create test user" });
  }
};

export const DELETE = async (req: Request, res: Response) => {
  try {
    const { userIds } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ error: "userIds array is required" });
    }

    const result = await prisma.user.deleteMany({
      where: { userId: { in: userIds } }
    });

    return res.json({ deleted: result.count });
  } catch (error) {
    console.error("Error deleting test users:", error);
    return res.status(500).json({ error: "Failed to delete test users" });
  }
};

// undefined when not given, null when given but not a date
function toOptionalDate(value: unknown): Date | undefined | null {
  if (value === undefined) return undefined;
  const date = typeof value === "string" ? new Date(value) : new Date(Number.NaN);
  return Number.isNaN(date.getTime()) ? null : date;
}

// undefined when a name has no list type
async function findListTypeIds(names: string[] | undefined): Promise<number[] | undefined> {
  if (!names || names.length === 0) return [];
  const listTypes = await prisma.listType.findMany({ where: { name: { in: names } }, select: { id: true, name: true } });
  return names.every((name) => listTypes.some((listType) => listType.name === name)) ? listTypes.map(({ id }) => id) : undefined;
}
