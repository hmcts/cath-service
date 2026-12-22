import { requireRole, USER_ROLES } from "@hmcts/auth";
import { listTypeData } from "@hmcts/list-types-common/list-type-data";
import type { ListTypeFormData, ListTypeSession } from "@hmcts/system-admin-pages";
import { findAllSubJurisdictions, findListTypeById, validateSubJurisdictions } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import * as en from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as ListTypeSession;

  if (!session.configureListType) {
    return res.redirect("/manage-list-types");
  }

  const subJurisdictions = await findAllSubJurisdictions();
  const selectedIds = session.configureListType.subJurisdictionIds || [];

  const items = subJurisdictions.map((subJurisdiction) => ({
    value: String(subJurisdiction.subJurisdictionId),
    text: subJurisdiction.name,
    checked: selectedIds.includes(subJurisdiction.subJurisdictionId)
  }));

  res.render("configure-list-type-select-sub-jurisdictions/index", {
    t: en,
    items,
    isCodeManaged: await isCodeManagedListType(session.configureListType)
  });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as ListTypeSession;

  if (!session.configureListType) {
    return res.redirect("/manage-list-types");
  }

  let subJurisdictionIds: number[] = [];
  if (Array.isArray(req.body.subJurisdictions)) {
    subJurisdictionIds = req.body.subJurisdictions.map((id: string) => Number.parseInt(id, 10));
  } else if (req.body.subJurisdictions) {
    subJurisdictionIds = [Number.parseInt(req.body.subJurisdictions, 10)];
  }

  const errors = validateSubJurisdictions(subJurisdictionIds);

  if (errors.length > 0) {
    const subJurisdictions = await findAllSubJurisdictions();

    const items = subJurisdictions.map((subJurisdiction) => ({
      value: String(subJurisdiction.subJurisdictionId),
      text: subJurisdiction.name,
      checked: subJurisdictionIds.includes(subJurisdiction.subJurisdictionId)
    }));

    return res.render("configure-list-type-select-sub-jurisdictions/index", {
      t: en,
      items,
      isCodeManaged: await isCodeManagedListType(session.configureListType),
      errors: {
        subJurisdictions: { text: errors[0].message }
      },
      errorList: errors.map((error) => ({
        text: error.message,
        href: error.href
      }))
    });
  }

  session.configureListType.subJurisdictionIds = subJurisdictionIds;

  res.redirect("/configure-list-type-preview");
};

// The deploy seed resets a seeded list type's mappings to seeded sub-jurisdictions on every deploy,
// so admins need to know their changes to those will not stick. When editing, the stored name is
// checked as well as the one in the form, so renaming a seeded list type does not hide the warning.
async function isCodeManagedListType(listType: Partial<ListTypeFormData>): Promise<boolean> {
  const storedName = listType.editId === undefined ? undefined : (await findListTypeById(listType.editId))?.name;
  return listTypeData.some((seeded) => seeded.name === listType.name || seeded.name === storedName);
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
