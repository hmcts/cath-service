import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountRows,
  buildCriteriaRows,
  formatDateTime,
  requireTestDataCleanupEnabled,
  type TestDataCleanupSession,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import { DATA_TYPES, previewCleanup, totalCount } from "@hmcts/test-data-cleanup";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const criteria = (req.session as TestDataCleanupSession).testDataCleanup?.criteria;

  if (!criteria) {
    return res.redirect("/test-data-cleanup");
  }

  const preview = await previewCleanup(criteria);

  res.render("test-data-cleanup-preview/index", {
    ...en,
    back: testDataCleanupEn.back,
    total: totalCount(preview.counts),
    criteriaRows: buildCriteriaRows(criteria, testDataCleanupEn),
    countRows: buildCountRows(preview.counts, testDataCleanupEn),
    excludedByDateFilter: preview.excludedByDateFilter.map((type) => testDataCleanupEn.dataTypes[type]).join(", "),
    sampleRows: DATA_TYPES.flatMap((type) =>
      preview.samples[type].map((sample) => [
        { text: testDataCleanupEn.dataTypes[type] },
        { text: sample.id },
        { text: sample.label },
        { text: sample.date ? formatDateTime(sample.date.toISOString()) : testDataCleanupEn.noValue }
      ])
    )
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
