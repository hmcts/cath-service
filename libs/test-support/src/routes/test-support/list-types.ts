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
      const listType = await (prisma as any).listType.findFirst({ where });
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

    let allSubJurisdictions: any[] = [];
    if (linkAllSubJurisdictions) {
      allSubJurisdictions = await (prisma as any).subJurisdiction.findMany();
      if (allSubJurisdictions.length === 0) {
        return res.status(400).json({ error: "No sub-jurisdictions found. Please seed sub-jurisdictions first." });
      }
    }

    const results = [];
    for (const listType of listTypes) {
      if (!listType.name) {
        return res.status(400).json({ error: "Each listType must have a name" });
      }

      let existing = null;

      if (listType.id) {
        existing = await (prisma as any).listType.findUnique({
          where: { id: listType.id }
        });
      }

      if (!existing) {
        existing = await (prisma as any).listType.findUnique({
          where: { name: listType.name }
        });
      }

      const updateData = {
        name: listType.name,
        friendlyName: listType.friendlyName || listType.name,
        welshFriendlyName: listType.welshFriendlyName || listType.friendlyName || listType.name,
        // Keep an existing shortened name unless one is supplied. The deploy seed writes the canonical
        // shortened name for real list types; overwriting it here made the upload pages' label flip
        // mid-run depending on which writer ran last, which broke E2E label assertions.
        shortenedFriendlyName: listType.shortenedFriendlyName || existing?.shortenedFriendlyName || listType.friendlyName || listType.name,
        url: listType.url || "",
        defaultSensitivity: listType.defaultSensitivity || "Public",
        allowedProvenance: Array.isArray(listType.provenance) ? listType.provenance : listType.provenance ? [listType.provenance] : ["CFT_IDAM"],
        isNonStrategic: listType.isNonStrategic ?? false
      };

      if (existing) {
        const updated = await (prisma as any).listType.update({
          where: { id: existing.id },
          data: updateData
        });
        results.push(updated);
      } else {
        const createData: any = {
          ...updateData
        };

        if (listType.id) {
          createData.id = listType.id;
        }

        if (linkAllSubJurisdictions && allSubJurisdictions.length > 0) {
          createData.subJurisdictions = {
            create: allSubJurisdictions.map((sj: any) => ({
              subJurisdictionId: sj.subJurisdictionId
            }))
          };
        }

        const created = await (prisma as any).listType.create({ data: createData });
        results.push(created);
      }
    }

    return res.status(201).json({ seeded: results.length, listTypes: results });
  } catch (error) {
    console.error("Error seeding list types:", error);
    return res.status(500).json({ error: "Failed to seed list types" });
  }
};
