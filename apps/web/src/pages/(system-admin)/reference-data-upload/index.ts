import { requireRole, USER_ROLES } from "@hmcts/auth";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface ValidationError {
  text: string;
  href: string;
}

function saveSession(session: any): Promise<void> {
  return new Promise((resolve, reject) => {
    session.save((err: any) => (err ? reject(err) : resolve()));
  });
}

const getHandler = async (req: Request, res: Response) => {
  const errors = req.session.uploadErrors || [];
  delete req.session.uploadErrors;
  delete req.session.uploadData;

  res.render("reference-data-upload/index", {
    ...en,
    errors: errors.length > 0 ? errors : undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const errors: ValidationError[] = [];

  // Check for multer errors (e.g., file too large, invalid file type)
  const fileUploadError = req.fileUploadError;

  if (fileUploadError) {
    // Handle any multer error
    if (fileUploadError.code === "LIMIT_FILE_SIZE") {
      errors.push({ text: en.errorMessages.fileSize, href: "#file" });
    } else {
      // Generic error for other multer errors (invalid file type, missing field, etc.)
      errors.push({ text: en.errorMessages.fileRequired, href: "#file" });
    }
  } else if (!req.file) {
    errors.push({ text: en.errorMessages.fileRequired, href: "#file" });
  } else {
    // Validate file type - req.file is guaranteed to exist here
    if (req.file.originalname && !req.file.originalname.toLowerCase().endsWith(".csv")) {
      errors.push({ text: en.errorMessages.fileType, href: "#file" });
    }
  }

  if (errors.length > 0) {
    req.session.uploadErrors = errors;
    try {
      await saveSession(req.session);
      return res.redirect("/reference-data-upload");
    } catch (error) {
      console.error("Error saving session:", error);
      return res.status(500).render("reference-data-upload/index", {
        ...en,
        errors: [{ text: en.errorMessages.sessionError, href: "#" }]
      });
    }
  }

  // Store file in session
  req.session.uploadData = {
    fileBuffer: req.file!.buffer,
    fileName: req.file!.originalname,
    mimeType: req.file!.mimetype
  };

  try {
    await saveSession(req.session);
    return res.redirect("/reference-data-upload-summary");
  } catch (error) {
    console.error("Error saving session:", error);
    req.session.uploadErrors = [{ text: en.errorMessages.sessionError, href: "#" }];
    return res.redirect("/reference-data-upload");
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
