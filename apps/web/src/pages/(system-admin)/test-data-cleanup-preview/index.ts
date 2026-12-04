import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountRows,
  buildCriteriaRows,
  formatDateTime,
  requireTestDataCleanupEnabled,
  type TestDataCleanupSession,
  testDataCleanupCy,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import { DATA_TYPES, previewCleanup, totalCount } from "@hmcts/test-data-cleanup";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale === "cy" ? "cy" : "en";
  const t = locale === "cy" ? cy : en;
  const shared = locale === "cy" ? testDataCleanupCy : testDataCleanupEn;
  const lngParam = locale === "cy" ? "?lng=cy" : "";
  const criteria = (req.session as TestDataCleanupSession).testDataCleanup?.criteria;

  if (!criteria) {
    return res.redirect(`/test-data-cleanup${lngParam}`);
  }

  const preview = await previewCleanup(criteria);

  res.render("test-data-cleanup-preview/index", {
    ...t,
    en,
    cy,
    back: shared.back,
    lngParam,
    total: totalCount(preview.counts),
    criteriaRows: buildCriteriaRows(criteria, shared, locale),
    countRows: buildCountRows(preview.counts, shared),
    excludedByDateFilter: preview.excludedByDateFilter.map((type) => shared.dataTypes[type]).join(", "),
    sampleRows: DATA_TYPES.flatMap((type) =>
      preview.samples[type].map((sample) => [
        { text: shared.dataTypes[type] },
        { text: sample.id },
        { text: sample.label },
        { text: sample.date ? formatDateTime(sample.date.toISOString()) : shared.noValue }
      ])
    )
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
