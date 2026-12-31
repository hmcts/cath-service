import { prisma } from "@hmcts/postgres-prisma";
import type { Request, Response } from "express";

export const GET = async (req: Request, res: Response) => {
  try {
    const { id, name, first } = req.query;

    if (id) {
      const listType = await prisma.listType.findUnique({
        where: { id: Number(id) }
      });
      if (!listType) {
        return res.status(404).json({ error: "List type not found" });
      }
      return res.json(listType);
    }

    if (name || first === "true") {
      // Exact match: a partial match would return the run-prefixed copy (or another run's) instead of the real list type
      const where = name ? { name: name as string } : {};
      const listType = await prisma.listType.findFirst({ where });
      if (!listType) {
        return res.status(404).json({ error: "List type not found" });
      }
      return res.json(listType);
    }

    const listTypes = await prisma.listType.findMany();
    return res.json(listTypes);
  } catch (error) {
    console.error("Error fetching list types:", error);
    return res.status(500).json({ error: "Failed to fetch list types" });
  }
};

export const POST = async (req: Request, res: Response) => {
  try {
    const { listTypes, linkAllSubJurisdictions } = req.body;

    if (!Array.isArray(listTypes) || listTypes.length === 0) {
      return res.status(400).json({ error: "listTypes array is required" });
    }

    const allSubJurisdictions: SubJurisdictionLink[] = linkAllSubJurisdictions ? await prisma.subJurisdiction.findMany() : [];
    if (linkAllSubJurisdictions && allSubJurisdictions.length === 0) {
      return res.status(400).json({ error: "No sub-jurisdictions found. Please seed sub-jurisdictions first." });
    }

    // Sequential on purpose: a list type missing its name stops the seed with the earlier ones already written
    const results = [];
    for (const listType of listTypes as ListTypeSeedInput[]) {
      if (!listType.name) {
        return res.status(400).json({ error: "Each listType must have a name" });
      }
      results.push(await upsertListType(listType, allSubJurisdictions));
    }

    return res.status(201).json({ seeded: results.length, listTypes: results });
  } catch (error) {
    console.error("Error seeding list types:", error);
    return res.status(500).json({ error: "Failed to seed list types" });
  }
};

async function upsertListType(listType: ListTypeSeedInput, subJurisdictions: SubJurisdictionLink[]) {
  const existing = await findExistingListType(listType);
  const data = toListTypeData(listType);

  if (existing) {
    return prisma.listType.update({ where: { id: existing.id }, data });
  }

  const createData = {
    ...data,
    ...(listType.id ? { id: listType.id } : {}),
    ...(subJurisdictions.length > 0 ? { subJurisdictions: { create: subJurisdictions.map((sj) => ({ subJurisdictionId: sj.subJurisdictionId })) } } : {})
  };
  return prisma.listType.create({ data: createData });
}

async function findExistingListType(listType: ListTypeSeedInput) {
  const byId = listType.id ? await prisma.listType.findUnique({ where: { id: listType.id } }) : null;
  return byId ?? (await prisma.listType.findUnique({ where: { name: listType.name } }));
}

function toListTypeData(listType: ListTypeSeedInput) {
  return {
    name: listType.name,
    friendlyName: listType.friendlyName || listType.name,
    welshFriendlyName: listType.welshFriendlyName || listType.friendlyName || listType.name,
    shortenedFriendlyName: listType.shortenedFriendlyName || listType.friendlyName || listType.name,
    url: listType.url || "",
    defaultSensitivity: listType.defaultSensitivity || "Public",
    allowedProvenance: toAllowedProvenance(listType.provenance),
    isNonStrategic: listType.isNonStrategic ?? false
  };
}

function toAllowedProvenance(provenance: unknown) {
  if (Array.isArray(provenance)) {
    return provenance;
  }
  return provenance ? [provenance] : ["CFT_IDAM"];
}

interface ListTypeSeedInput {
  id?: number;
  name: string;
  friendlyName?: string;
  welshFriendlyName?: string;
  shortenedFriendlyName?: string;
  url?: string;
  defaultSensitivity?: string;
  provenance?: unknown;
  isNonStrategic?: boolean;
}

interface SubJurisdictionLink {
  subJurisdictionId: number;
}
