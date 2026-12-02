import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  getSourceSystemOptions,
  requireTestDataCleanupEnabled,
  type TestDataCleanupSession,
  testDataCleanupCy,
  testDataCleanupEn,
  validateCleanupRequestCriteria
} from "@hmcts/system-admin-pages";
import { type CleanupCriteria, type CriteriaError, type CriteriaField, DATA_TYPES } from "@hmcts/test-data-cleanup";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "test-data-cleanup/index";

const FIELD_ANCHORS: Record<CriteriaField, string> = {
  prefix: "#prefix",
  dataTypes: "#dataTypes",
  createdFrom: "#createdFrom-day",
  createdTo: "#createdTo-day",
  sourceSystems: "#sourceSystems"
};

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as TestDataCleanupSession;
  await renderPage(res, toFormData(session.testDataCleanup?.criteria));
};

const postHandler = async (req: Request, res: Response) => {
  const formData = readForm(req.body ?? {});
  const result = await validateCleanupRequestCriteria({
    prefix: formData.prefix,
    dataTypes: formData.dataTypes,
    createdFrom: formData.createdFrom,
    createdTo: formData.createdTo,
    sourceSystems: formData.sourceSystems
  });

  if (!result.isValid) {
    return renderPage(res, formData, result.errors);
  }

  const session = req.session as TestDataCleanupSession;
  session.testDataCleanup = { criteria: result.criteria };
  res.redirect(`/test-data-cleanup-preview${lngParamFor(res)}`);
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, formData: FormData, criteriaErrors: CriteriaError[] = []) {
  const isWelsh = res.locals.locale === "cy";
  const t = isWelsh ? cy : en;
  const shared = isWelsh ? testDataCleanupCy : testDataCleanupEn;
  const sourceSystemOptions = await getSourceSystemOptions();
  const errors = criteriaErrors.map((error) => ({ text: t.errorMessages[error.code], href: FIELD_ANCHORS[error.field] }));
  const fieldErrors = Object.fromEntries(criteriaErrors.map((error) => [error.field, { text: t.errorMessages[error.code] }]));

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    back: shared.back,
    errorSummaryTitle: shared.errorSummaryTitle,
    lngParam: lngParamFor(res),
    data: formData,
    errors: errors.length > 0 ? errors : undefined,
    fieldErrors,
    dataTypeItems: DATA_TYPES.map((type) => ({ value: type, text: shared.dataTypes[type], checked: formData.dataTypes.includes(type) })),
    sourceSystemItems: sourceSystemOptions.map((option) => ({ ...option, checked: formData.sourceSystems.includes(option.value) }))
  });
}

function readForm(body: Record<string, unknown>): FormData {
  return {
    prefix: typeof body.prefix === "string" ? body.prefix : "",
    dataTypes: toStringArray(body.dataTypes),
    createdFrom: readDate(body, "createdFrom"),
    createdTo: readDate(body, "createdTo"),
    sourceSystems: toStringArray(body.sourceSystems)
  };
}

function readDate(body: Record<string, unknown>, name: string): DateFields {
  const part = (key: string) => (typeof body[`${name}-${key}`] === "string" ? (body[`${name}-${key}`] as string) : "");
  return { day: part("day"), month: part("month"), year: part("year") };
}

function toStringArray(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.filter((item): item is string => typeof item === "string" && item !== "");
}

// Coming back from the preview keeps the criteria the admin already entered
function toFormData(criteria: CleanupCriteria | undefined): FormData {
  const isAllDataTypes = !criteria || DATA_TYPES.every((type) => criteria.dataTypes.includes(type));
  return {
    prefix: criteria?.prefix ?? "",
    dataTypes: isAllDataTypes ? [] : criteria.dataTypes,
    createdFrom: toDateFields(criteria?.createdFrom),
    createdTo: toDateFields(criteria?.createdTo),
    sourceSystems: criteria?.sourceSystems ?? []
  };
}

function toDateFields(value: string | undefined): DateFields {
  if (!value) return { day: "", month: "", year: "" };
  const [year, month, day] = value.split("-");
  return { day: String(Number(day)), month: String(Number(month)), year };
}

function lngParamFor(res: Response): string {
  return res.locals.locale === "cy" ? "?lng=cy" : "";
}

interface DateFields {
  day: string;
  month: string;
  year: string;
}

interface FormData {
  prefix: string;
  dataTypes: string[];
  createdFrom: DateFields;
  createdTo: DateFields;
  sourceSystems: string[];
}
