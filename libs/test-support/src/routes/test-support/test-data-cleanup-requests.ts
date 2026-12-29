import { randomUUID } from "node:crypto";
import { prisma } from "@hmcts/postgres-prisma";
import { countCleanupMatches, DATA_TYPES, MIN_PREFIX_LENGTH } from "@hmcts/test-data-cleanup";
import type { Request, Response } from "express";

// E2E has a single SSO System Admin, and the approver must not be the requester, so the request is raised by a synthetic admin
export const POST = async (req: Request, res: Response) => {
  const { prefix, requestedByEmail } = req.body ?? {};

  if (typeof prefix !== "string" || prefix.length < MIN_PREFIX_LENGTH) {
    return res.status(400).json({ error: `prefix must be a string of at least ${MIN_PREFIX_LENGTH} characters` });
  }
  if (typeof requestedByEmail !== "string" || requestedByEmail === "") {
    return res.status(400).json({ error: "requestedByEmail is required" });
  }

  try {
    const criteria = { prefix, dataTypes: [...DATA_TYPES], sourceSystems: [] };
    const previewCounts = await countCleanupMatches(criteria);
    const request = await prisma.testDataCleanupRequest.create({
      data: {
        prefix,
        dataTypes: criteria.dataTypes,
        sourceSystems: [],
        previewCounts,
        requestedById: `e2e-synthetic-admin-${randomUUID()}`,
        requestedByEmail
      }
    });
    return res.status(201).json({ id: request.id, previewCounts });
  } catch (error) {
    console.error("Error creating test data clean-up request:", error);
    return res.status(500).json({ error: "Failed to create test data clean-up request" });
  }
};
