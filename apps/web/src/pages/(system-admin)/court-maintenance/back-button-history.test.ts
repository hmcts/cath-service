import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NO_STORE_CACHE_CONTROL } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { describe, expect, it, vi } from "vitest";

vi.mock("@hmcts/auth", () => ({
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PAGES_DIRECTORY = path.join(__dirname, "..");

const addCourtDetails = await import("../add-court-details/index.js");
const addCourtRegions = await import("../add-court-regions/index.js");
const addCourtSubJurisdictions = await import("../add-court-sub-jurisdictions/index.js");
const addCourtProvenance = await import("../add-court-provenance/index.js");
const addCourtCheck = await import("../add-court-check/index.js");
const updateCourtSearch = await import("../update-court-search/index.js");
const updateCourtDetails = await import("../update-court-details/index.js");
const updateCourtRegions = await import("../update-court-regions/index.js");
const updateCourtSubJurisdictions = await import("../update-court-sub-jurisdictions/index.js");
const updateCourtProvenance = await import("../update-court-provenance/index.js");
const updateCourtAddProvenance = await import("../update-court-add-provenance/index.js");
const updateCourtCheck = await import("../update-court-check/index.js");

// The court journeys are built from shared handler factories, so the page-level guard in back-button-history.guard.test.ts
// cannot see them. A fixed error must not come back when the admin goes Back to a step (accessibility audit item 2.6)
const FORM_PAGES: [string, FormPage][] = [
  ["add-court-details", addCourtDetails],
  ["add-court-regions", addCourtRegions],
  ["add-court-sub-jurisdictions", addCourtSubJurisdictions],
  ["add-court-provenance", addCourtProvenance],
  ["add-court-check", addCourtCheck],
  ["update-court-search", updateCourtSearch],
  ["update-court-details", updateCourtDetails],
  ["update-court-regions", updateCourtRegions],
  ["update-court-sub-jurisdictions", updateCourtSubJurisdictions],
  ["update-court-provenance", updateCourtProvenance],
  ["update-court-add-provenance", updateCourtAddProvenance],
  ["update-court-check", updateCourtCheck]
];

const TEMPLATES = [
  "add-court-details",
  "add-court-regions",
  "add-court-sub-jurisdictions",
  "add-court-provenance",
  "add-court-check",
  "update-court-search",
  "update-court-provenance"
];

describe("court journey pages clear fixed errors when the admin goes Back", () => {
  it.each(FORM_PAGES)("%s should send a no-store Cache-Control header on GET and POST", async (_, { GET, POST }) => {
    for (const handlers of [GET, POST]) {
      const res = { setHeader: vi.fn() } as unknown as Response;
      const next = vi.fn();

      // Act
      for (const middleware of handlers.slice(0, -1)) {
        await middleware({} as Request, res, next);
      }

      // Assert
      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", NO_STORE_CACHE_CONTROL);
    }
  });

  it.each(TEMPLATES)("%s template should replace its history entry with backButtonHistory", (page) => {
    // Act
    const template = readFileSync(path.join(PAGES_DIRECTORY, page, "index.njk"), "utf8");

    // Assert
    expect(template).toContain("backButtonHistory(cspNonce)");
  });
});

interface FormPage {
  GET: RequestHandler[];
  POST: RequestHandler[];
}
