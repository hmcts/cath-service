import type {} from "@hmcts/auth";
import type { NextFunction, Request, Response } from "express";
import type {} from "multer";
import { type AuditLogAction, logAction } from "./logger.js";

const OUTCOME_STATUS: Record<"success" | "validation_error" | "cancelled" | "other", string | undefined> = {
  success: "Status: Completed successfully",
  validation_error: "Status: Validation failed",
  cancelled: "Status: Action cancelled by user",
  other: undefined
};

const AUDIT_CONTROL_FIELDS = ["shouldLog", "action", "entityInfo"];

const BODY_TEXT_FIELDS: [string, string][] = [
  ["name", "Name"],
  ["welshName", "Welsh Name"],
  ["title", "Title"]
];

const BODY_ID_FIELDS = ["id", "locationId", "jurisdictionId", "regionId", "userId", "caseId", "artefactId", "subscriptionId"];

const SESSION_SKIPPED_KEYS = ["cookie", "passport"];

declare module "express-serve-static-core" {
  interface Request {
    auditMetadata?: {
      shouldLog?: boolean;
      action?: AuditLogAction;
      entityInfo?: string;
      [key: string]: string | number | boolean | undefined;
    };
  }
}

export function auditLogMiddleware() {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Only log POST, PUT, PATCH, DELETE requests (not GET requests for viewing)
    const methodsToLog = ["POST", "PUT", "PATCH", "DELETE"];

    if (!methodsToLog.includes(req.method)) {
      return next();
    }

    // Only log if user is authenticated and has system admin role
    const user = req.user;
    if (user?.role !== "SYSTEM_ADMIN") {
      return next();
    }

    // Skip audit log routes themselves to avoid infinite loops
    if (req.path.startsWith("/audit-log")) {
      return next();
    }

    // Capture the original response methods
    const originalRedirect = res.redirect.bind(res);
    const originalRender = res.render.bind(res);
    const originalJson = res.json.bind(res);
    const originalSend = res.send.bind(res);

    // Flag to ensure we only log completion once per request
    let completionLogged = false;

    const logCompletionEntry = async (outcome: "success" | "validation_error" | "cancelled" | "other", context?: unknown) => {
      if (completionLogged) return;
      completionLogged = true;

      // Handlers that write their own audit entry opt out, because res.render ends in res.send and would otherwise add a generic duplicate
      if (req.auditMetadata?.shouldLog === false) return;

      try {
        const action = generateActionName(req);
        const details = generateDetails(req, outcome, context);

        await logAction({
          userId: user.id || "unknown",
          userEmail: user.email || "unknown",
          userRole: user.role || "SYSTEM_ADMIN",
          userProvenance: user.provenance || "azure-ad",
          action,
          details
        });
      } catch (error) {
        console.error("Failed to create completion audit log entry:", error);
      }
    };

    // Override response methods to log completion with outcome
    res.redirect = ((urlOrStatus: string | number, url?: string) => {
      const redirectUrl = typeof urlOrStatus === "number" ? url : urlOrStatus;

      // Check if controller explicitly requested logging
      const explicitlyRequested = req.auditMetadata?.shouldLog === true;

      // Auto-detect validation errors and cancellations
      const outcome = determineRedirectOutcome(redirectUrl || "", req.path, req.session);
      const shouldLog = explicitlyRequested || outcome === "validation_error" || outcome === "cancelled";

      if (shouldLog) {
        logCompletionEntry(outcome === "validation_error" || outcome === "cancelled" ? outcome : "success", redirectUrl);
      }

      if (typeof urlOrStatus === "number") {
        return originalRedirect(urlOrStatus, url!);
      }
      return originalRedirect(urlOrStatus);
    }) as typeof res.redirect;

    res.render = ((view: string, options?: object, callback?: (err: Error, html: string) => void) => {
      // Only log validation errors (render with errors), not successful renders
      const hasErrors = options && typeof options === "object" && "errors" in options && options.errors;
      if (hasErrors) {
        logCompletionEntry("validation_error", options);
      }

      if (callback) {
        return originalRender(view, options, callback);
      }
      if (options) {
        return originalRender(view, options);
      }
      return originalRender(view);
    }) as typeof res.render;

    res.json = ((body?: unknown) => {
      logCompletionEntry("success", body);
      return originalJson(body);
    }) as typeof res.json;

    res.send = ((body?: unknown) => {
      logCompletionEntry("success", body);
      return originalSend(body);
    }) as typeof res.send;

    next();
  };
}

function determineRedirectOutcome(redirectUrl: string, requestPath: string, session?: any): "success" | "validation_error" | "cancelled" | "other" {
  const url = redirectUrl.toLowerCase();
  const cleanUrl = url.split("?")[0]; // Remove query parameters for comparison

  // Check session for validation errors (indicates validation failure, not cancellation)
  // Convention-based detection: any field ending with 'Errors' or 'errors' containing an array
  if (session && typeof session === "object") {
    const sessionKeys = Object.keys(session);
    const errorField = sessionKeys.find((key) => (key.endsWith("Errors") || key.endsWith("errors")) && Array.isArray(session[key]) && session[key].length > 0);

    if (errorField) {
      return "validation_error";
    }
  }

  // Intermediate pages (should not be logged as cancelled)
  if (url.includes("-confirm") || url.includes("-summary") || url.includes("-check")) {
    return "other";
  }

  // Cancellation indicators: redirect to dashboard
  if (url.includes("dashboard")) {
    return "cancelled";
  }

  // If redirecting back to the same page without errors in session, it's likely a cancellation
  const requestPathClean = requestPath.toLowerCase().split("?")[0];
  if (cleanUrl === requestPathClean) {
    return "cancelled";
  }

  return "other";
}

function generateActionName(req: Request): string {
  // Use custom action name if provided
  if (req.auditMetadata?.action && typeof req.auditMetadata.action === "string") {
    return req.auditMetadata.action.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  }

  // Fall back to path-based generation
  const path = req.path;
  const method = req.method;

  // Convert path to action name
  // e.g., POST /reference-data-upload -> REFERENCE_DATA_UPLOAD
  // e.g., POST /delete-court-reference-data -> DELETE_COURT_REFERENCE_DATA
  // e.g., POST /add-jurisdiction -> ADD_JURISDICTION
  const pathPart = path
    .replace(/^\//, "") // Remove leading slash
    .replace(/\//g, "_") // Replace slashes with underscores
    .replace(/-/g, "_") // Replace hyphens with underscores
    .toUpperCase();

  // For POST requests, use the path directly
  // For other methods, prefix with the method
  if (method === "POST") {
    return pathPart;
  }

  return `${method}_${pathPart}`;
}

function generateDetails(req: Request, outcome: "success" | "validation_error" | "cancelled" | "other", context?: unknown): string | undefined {
  const details = [
    extractEntityInfo(req),
    OUTCOME_STATUS[outcome],
    req.file ? `File uploaded: ${req.file.originalname} (${req.file.size} bytes)` : undefined,
    req.files && Array.isArray(req.files) ? `Files uploaded: ${req.files.map((f) => f.originalname).join(", ")}` : undefined,
    ...(outcome === "validation_error" ? [formatContextErrors(context), formatSessionErrors(req.session)] : [])
  ].filter((part): part is string => Boolean(part));

  return details.length > 0 ? details.join("; ") : undefined;
}

// Validation error messages passed to res.render
function formatContextErrors(context: unknown): string | undefined {
  if (!context || typeof context !== "object" || !("errors" in context)) return undefined;

  const errors = context.errors as Array<{ text: string }> | { [key: string]: { text: string } };
  if (!Array.isArray(errors) || errors.length === 0) return undefined;

  return `Errors: ${errors.map((e) => e.text).join("; ")}`;
}

// Validation error messages stored in the session, for the redirect pattern
function formatSessionErrors(session: Request["session"] | undefined): string | undefined {
  if (!session || typeof session !== "object") return undefined;

  const errorField = Object.keys(session).find(
    (key) => (key.endsWith("Errors") || key.endsWith("errors")) && Array.isArray(session[key]) && session[key].length > 0
  );
  if (!errorField) return undefined;

  const errorMessages = session[errorField].map((e: any) => (typeof e === "object" && e.text ? e.text : String(e))).join("; ");
  return `Errors: ${errorMessages}`;
}

// Each layer writes into one Map keyed by a normalised name. Insertion order decides the
// order of the details string, and later layers deliberately overwrite earlier values.
function extractEntityInfo(req: Request): string | undefined {
  if (req.auditMetadata?.entityInfo && typeof req.auditMetadata.entityInfo === "string") {
    return req.auditMetadata.entityInfo;
  }

  const entityMap = new Map<string, string>();
  addAuditMetadataEntities(entityMap, req.auditMetadata);
  addBodyEntities(entityMap, req.body);
  addParamEntities(entityMap, req.params);
  addSessionEntities(entityMap, req.session);

  const entityParts = Array.from(entityMap.values());
  return entityParts.length > 0 ? entityParts.join(", ") : undefined;
}

function addAuditMetadataEntities(entityMap: Map<string, string>, auditMetadata: Request["auditMetadata"]): void {
  if (!auditMetadata || typeof auditMetadata !== "object") return;

  for (const [key, value] of Object.entries(auditMetadata)) {
    if (AUDIT_CONTROL_FIELDS.includes(key)) continue;
    if (value !== null && value !== undefined && value !== "") {
      entityMap.set(key.toLowerCase(), `${key}: ${value}`);
    }
  }
}

function addBodyEntities(entityMap: Map<string, string>, body: Request["body"]): void {
  if (!body || typeof body !== "object") return;

  for (const [field, label] of BODY_TEXT_FIELDS) {
    const value = trimmedString(body[field]);
    if (value) entityMap.set(field.toLowerCase(), `${label}: ${value}`);
  }

  for (const field of BODY_ID_FIELDS) {
    if (body[field] && (typeof body[field] === "string" || typeof body[field] === "number")) {
      entityMap.set(field.toLowerCase(), `${toLabel(field)}: ${body[field]}`);
    }
  }

  const email = trimmedString(body.email);
  if (email) entityMap.set("email", `Email: ${email}`);
}

function addParamEntities(entityMap: Map<string, string>, params: Request["params"]): void {
  if (!params || typeof params !== "object") return;

  for (const [key, value] of Object.entries(params)) {
    if (value && typeof value === "string") {
      entityMap.set(key.toLowerCase(), `${toLabel(key)}: ${value}`);
    }
  }
}

function addSessionEntities(entityMap: Map<string, string>, session: Request["session"] | undefined): void {
  if (!session || typeof session !== "object") return;

  for (const key of Object.keys(session)) {
    const value = session[key];
    if (!value || typeof value !== "object") continue;
    if (SESSION_SKIPPED_KEYS.includes(key)) continue;

    const name = trimmedString(value.name);
    if ("name" in value && name) {
      entityMap.set(`${key}_name`.toLowerCase(), `${toLabel(key)}: ${name}`);
    }
    if ("id" in value && isStringOrNumber(value.id)) {
      entityMap.set(`${key}_id`.toLowerCase(), `${toLabel(key)} ID: ${value.id}`);
    }
    if ("locationId" in value && isStringOrNumber(value.locationId)) {
      entityMap.set("locationid", `Location ID: ${value.locationId}`);
    }
    if ("fileName" in value && typeof value.fileName === "string") {
      entityMap.set(`${key}_filename`.toLowerCase(), `File: ${value.fileName}`);
    }
  }
}

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isStringOrNumber(value: unknown): value is string | number {
  return typeof value === "string" || typeof value === "number";
}

function toLabel(key: string): string {
  return key.replace(/([A-Z])/g, " $1").replace(/^./, (str) => str.toUpperCase());
}
