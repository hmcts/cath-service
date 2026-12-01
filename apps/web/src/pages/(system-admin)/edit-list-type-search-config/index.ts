import { requireRole, USER_ROLES } from "@hmcts/auth";
import * as service from "@hmcts/list-search-config";
import { findListTypeByName } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? cy : en;
  const listTypeId = await listTypeIdFor(req.query.listType);

  if (listTypeId === undefined) {
    return res.status(400).send("Invalid list type");
  }

  const existingConfig = await service.getConfigForListType(listTypeId);

  res.render("edit-list-type-search-config/index", {
    pageTitle: lang.pageTitle,
    heading: lang.heading,
    body: lang.body,
    caseNumberFieldLabel: lang.caseNumberFieldLabel,
    caseNameFieldLabel: lang.caseNameFieldLabel,
    saveButton: lang.saveButton,
    errorSummaryTitle: lang.errorSummaryTitle,
    data: {
      caseNumberFieldName: existingConfig?.caseNumberFieldName || "",
      caseNameFieldName: existingConfig?.caseNameFieldName || ""
    },
    listTypeId
  });
};

const postHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? cy : en;
  const listTypeId = await listTypeIdFor(req.query.listType);

  if (listTypeId === undefined) {
    return res.status(400).send("Invalid list type");
  }

  const { caseNumberFieldName, caseNameFieldName } = req.body;

  const result = await service.saveConfig(listTypeId, caseNumberFieldName, caseNameFieldName);

  if (!result.success && result.errors) {
    const errors = result.errors.map((error) => ({
      text: error.message,
      href: error.field ? `#${error.field.toLowerCase().replace(/\s+/g, "-")}` : undefined
    }));

    const fieldErrors: Record<string, { text: string }> = {};
    for (const error of result.errors) {
      if (error.field === "Case number field name") {
        fieldErrors.caseNumberFieldName = { text: error.message };
      } else if (error.field === "Case name field name") {
        fieldErrors.caseNameFieldName = { text: error.message };
      }
    }

    return res.render("edit-list-type-search-config/index", {
      pageTitle: lang.pageTitle,
      heading: lang.heading,
      body: lang.body,
      caseNumberFieldLabel: lang.caseNumberFieldLabel,
      caseNameFieldLabel: lang.caseNameFieldLabel,
      saveButton: lang.saveButton,
      errorSummaryTitle: lang.errorSummaryTitle,
      data: {
        caseNumberFieldName: caseNumberFieldName || "",
        caseNameFieldName: caseNameFieldName || ""
      },
      errors,
      fieldErrors,
      listTypeId
    });
  }

  const lng = req.query.lng === "cy" ? "?lng=cy" : "";
  res.redirect(`/edit-list-type-search-config-success${lng}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function listTypeIdFor(name: unknown): Promise<number | undefined> {
  if (typeof name !== "string" || !name) return undefined;
  return (await findListTypeByName(name))?.id;
}
