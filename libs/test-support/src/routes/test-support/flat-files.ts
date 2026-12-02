import { CONTAINER, deleteBlob, downloadBlob, uploadBlob } from "@hmcts/azure-blob";
import { updateSourceArtefactId } from "@hmcts/publication";
import type { Request, Response } from "express";

export const GET = async (req: Request, res: Response) => {
  try {
    const { artefactId, extension, container } = req.query as { artefactId: string; extension?: string; container?: string };

    if (!artefactId) {
      return res.status(400).json({ error: "artefactId query parameter is required" });
    }

    const fileExtension = extension || ".pdf";
    const blobName = `${artefactId}${fileExtension}`;
    // Generated files are checked by default; uploaded flat files live in the artefact container
    const buffer = await downloadBlob(blobName, container === CONTAINER.ARTEFACT ? CONTAINER.ARTEFACT : CONTAINER.PUBLICATIONS);

    if (buffer) {
      return res.json({ exists: true, artefactId, filename: blobName, sizeBytes: buffer.length });
    }

    return res.json({ exists: false, artefactId });
  } catch (error) {
    console.error("Error checking flat file:", error);
    return res.status(500).json({ error: "Failed to check flat file" });
  }
};

export const POST = async (req: Request, res: Response) => {
  try {
    const { artefactId, content, extension, sourceArtefactId } = req.body as {
      artefactId: string;
      content: string;
      extension: string;
      sourceArtefactId?: string;
    };

    if (!artefactId || !content) {
      return res.status(400).json({ error: "artefactId and content are required" });
    }

    const fileExtension = extension || ".pdf";
    const blobName = `${artefactId}${fileExtension}`;
    const buffer = Buffer.from(content, "base64");

    await uploadBlob(blobName, buffer, "application/pdf", CONTAINER.ARTEFACT);

    if (sourceArtefactId) {
      await updateSourceArtefactId(artefactId, sourceArtefactId);
    }

    console.log(`[test-support] Uploaded flat file to blob storage: ${blobName} (${buffer.length} bytes)`);

    return res.status(201).json({ artefactId, filename: blobName, size: buffer.length });
  } catch (error) {
    console.error("Error creating flat file:", error);
    return res.status(500).json({ error: "Failed to create flat file" });
  }
};

export const DELETE = async (req: Request, res: Response) => {
  try {
    const { artefactId, extension } = req.body as { artefactId: string; extension?: string };

    if (!artefactId) {
      return res.status(400).json({ error: "artefactId is required" });
    }

    const fileExtension = extension || ".pdf";
    const blobName = `${artefactId}${fileExtension}`;

    await deleteBlob(blobName, CONTAINER.ARTEFACT);
    console.log(`[test-support] Deleted flat file from blob storage: ${blobName}`);

    return res.json({ deleted: true });
  } catch (error) {
    console.error("Error deleting flat file:", error);
    return res.status(500).json({ error: "Failed to delete flat file" });
  }
};
