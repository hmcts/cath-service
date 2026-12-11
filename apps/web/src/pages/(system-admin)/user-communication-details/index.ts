import { requireRole, USER_ROLES } from "@hmcts/auth";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import {
  type CommunicationFormValues,
  communicationFormValues,
  type FormError,
  getCommunication,
  getSubJurisdictionOptions,
  MAX_MESSAGE_LENGTH,
  provenanceOptions,
  roleOptions,
  saveCommunication,
  typeOptions,
  type UserCommunicationSession
} from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const EMPTY_VALUES: CommunicationFormValues = {
  communicationType: "",
  message: "",
  welshMessage: "",
  userRoles: [],
  userProvenances: [],
  locationIds: "",
  subJurisdictionIds: []
};

const getHandler = async (req: Request, res: Response) => {
  const id = queryId(req);

  if (id === undefined) {
    return renderForm(res, { values: EMPTY_VALUES, isChange: false, errors: [] });
  }

  const communication = await getCommunication(id);
  if (!communication) {
    return res.status(404).render("errors/404");
  }

  return renderForm(res, { values: communicationFormValues(communication), isChange: true, errors: [] });
};

const postHandler = async (req: Request, res: Response) => {
  const id = queryId(req);
  const result = await saveCommunication(req.body, id);

  if (result.status === "notFound") {
    return res.status(404).render("errors/404");
  }

  if (result.status === "invalid") {
    return renderForm(res, { values: result.values, isChange: id !== undefined, errors: result.errors });
  }

  const isChange = id !== undefined;
  (req.session as UserCommunicationSession).userCommunication = { operation: isChange ? "updated" : "created" };
  req.auditMetadata = {
    shouldLog: true,
    action: isChange ? AuditLogAction.UPDATE_USER_COMMUNICATION : AuditLogAction.CREATE_USER_COMMUNICATION,
    entityInfo: `ID: ${result.id}, Type: ${result.communicationType}`
  };

  const lngParam = res.locals.locale === "cy" ? "?lng=cy" : "";
  res.redirect(`/user-communication-success${lngParam}`);
};

function queryId(req: Request): string | undefined {
  return typeof req.query.id === "string" ? req.query.id : undefined;
}

async function renderForm(res: Response, form: FormState) {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;
  const messages = form.errors.map((error) => ({ field: error.field, text: errorText(t, error) }));

  res.render("user-communication-details/index", {
    en,
    cy,
    t,
    title: form.isChange ? t.changeTitle : t.addTitle,
    isChange: form.isChange,
    values: form.values,
    typeItems: typeOptions(locale),
    roleItems: roleOptions(locale),
    provenanceItems: provenanceOptions(locale),
    subJurisdictionItems: await getSubJurisdictionOptions(locale),
    maxMessageLength: MAX_MESSAGE_LENGTH,
    // errors must be undefined, not [], when valid: the layout and the audit middleware treat any errors value as a failure
    errors: messages.length > 0 ? messages.map((message) => ({ text: message.text, href: `#${message.field}` })) : undefined,
    fieldErrors: Object.fromEntries(messages.map((message) => [message.field, { text: message.text }]))
  });
}

function errorText(t: typeof en | typeof cy, error: FormError): string {
  return t.errorMessages[error.code].replace("{ids}", (error.values ?? []).join(", "));
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

interface FormState {
  values: CommunicationFormValues;
  isChange: boolean;
  errors: FormError[];
}
