import path from "node:path";
import { getApplicationById } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import { CONTAINER, downloadBlob, getContentType } from "@hmcts/azure-blob";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.applicantId === "string" ? req.query.applicantId : undefined;

  if (!id) {
    return res.status(400).render("errors/400");
  }

  try {
    const application = await getApplicationById(id);

    if (!application) {
      return res.status(404).send("Application not found");
    }

    if (!application.proofOfIdPath) {
      return res.status(404).send("File not found");
    }

    const blobKey = path.basename(application.proofOfIdPath);
    const fileBuffer = await downloadBlob(blobKey, CONTAINER.FILES);

    if (fileBuffer === null) {
      return res.status(404).send("File not found");
    }

    const extension = path.extname(blobKey).toLowerCase();
    const contentType = getContentType(extension);

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `inline; filename="${blobKey}"`);
    res.setHeader("Content-Length", fileBuffer.length);
    res.send(fileBuffer);
  } catch (error) {
    console.error("Failed to load media application proof of ID:", error instanceof Error ? error.message : "unknown error");
    res.status(500).send("Error loading file");
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
