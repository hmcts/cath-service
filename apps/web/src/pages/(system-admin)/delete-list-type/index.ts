import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findListTypeById, hasArtefactsForListType, softDeleteListType } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const id = Number.parseInt(req.query.id as string, 10);

  if (!id || Number.isNaN(id)) {
    return res.status(400).render("delete-list-type/index", {
      ...en,
      errors: [{ text: en.errorListTypeNotFound, href: "#confirmDelete" }],
      data: {}
    });
  }

  const listType = await findListTypeById(id);

  if (!listType) {
    return res.status(404).render("delete-list-type/index", {
      ...en,
      errors: [{ text: en.errorListTypeNotFound, href: "#confirmDelete" }],
      data: {}
    });
  }

  res.render("delete-list-type/index", {
    ...en,
    id,
    listTypeName: listType.friendlyName || listType.name,
    data: {}
  });
};

const postHandler = async (req: Request, res: Response) => {
  const id = Number.parseInt(req.query.id as string, 10);
  const confirmDelete = req.body.confirmDelete;

  if (!id || Number.isNaN(id)) {
    return res.status(400).render("delete-list-type/index", {
      ...en,
      errors: [{ text: en.errorListTypeNotFound, href: "#confirmDelete" }],
      data: { confirmDelete }
    });
  }

  const listType = await findListTypeById(id);

  if (!listType) {
    return res.status(404).render("delete-list-type/index", {
      ...en,
      errors: [{ text: en.errorListTypeNotFound, href: "#confirmDelete" }],
      data: { confirmDelete }
    });
  }

  if (!confirmDelete) {
    return res.render("delete-list-type/index", {
      ...en,
      id,
      listTypeName: listType.friendlyName || listType.name,
      errors: [{ text: en.errorConfirmationRequired, href: "#confirmDelete" }],
      data: { confirmDelete }
    });
  }

  if (confirmDelete === "no") {
    return res.redirect(`/manage-list-type?id=${id}`);
  }

  const hasArtefacts = await hasArtefactsForListType(id);

  if (hasArtefacts) {
    return res.render("delete-list-type/index", {
      ...en,
      id,
      listTypeName: listType.friendlyName || listType.name,
      hasArtefacts: true,
      errors: [{ text: en.errorCannotDelete, href: "#confirmDelete" }],
      data: { confirmDelete }
    });
  }

  await softDeleteListType(id);

  res.redirect("/delete-list-type-success");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
