import { requireRole, USER_ROLES } from "@hmcts/auth";
import { listJurisdictionData } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  const data = await listJurisdictionData();
  const regions = data.filter((row) => row.type === "Region");

  const tableRows = regions.map((row) => [
    { text: row.name },
    {
      html: `<a href="/region-data-modify?id=${row.id}&type=Region" class="govuk-link">${en.modifyLinkText}</a>`
    }
  ]);

  res.render("region-data-list/index", { ...en, tableRows });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
