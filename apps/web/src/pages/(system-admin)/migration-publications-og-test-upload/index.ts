import { requireRole, USER_ROLES } from "@hmcts/auth";
import { isOgTestUploadEnabled, OG_TEST_UPLOAD_COURT_ID, publicationMigrationCy, publicationMigrationEn, uploadOgTestPublications } from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

// TEMPORARY: see og-test-upload.ts in @hmcts/migration
const TEMPLATE = "migration-publications-og-test-upload/index";
const OUTCOME_TAG_CLASSES: Record<string, string> = {
  UPLOADED: "govuk-tag--green",
  REJECTED: "govuk-tag--red",
  FETCH_FAILED: "govuk-tag--orange",
  UNAVAILABLE: "govuk-tag--orange"
};

// The latest upload's results, kept in the session by POST, so a reload never uploads again
const getHandler = async (req: Request, res: Response) => {
  const { t, p, lngParam } = getLocale(res);
  if (!isOgTestUploadEnabled()) return res.status(404).render("errors/404");
  const upload = req.session.migrationPublications?.ogTestUpload;
  if (!upload) return res.redirect(`/migration-publications${lngParam}`);

  const uploaded = upload.results.filter(({ outcome }) => outcome === "UPLOADED").length;
  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    introText: t.intro(`${t.courtName} (${OG_TEST_UPLOAD_COURT_ID})`, p.formatDateTime(new Date(upload.uploadedAt))),
    summaryText: t.summary(uploaded, upload.results.length),
    resultRows: upload.results.map((result) => [
      { text: result.listType },
      { text: result.file },
      { html: tagHtml(t.outcomes[result.outcome] ?? result.outcome, OUTCOME_TAG_CLASSES[result.outcome]) },
      { text: result.artefactId ?? "" },
      { text: result.outcome === "REJECTED" ? t.rejectedDetail(result.status ?? 0, result.detail ?? "") : (result.detail ?? "") }
    ])
  });
};

const postHandler = async (req: Request, res: Response) => {
  const { lngParam } = getLocale(res);
  if (!isOgTestUploadEnabled()) {
    req.auditMetadata = { shouldLog: false };
    return res.status(404).render("errors/404");
  }

  const results = await uploadOgTestPublications();
  req.session.migrationPublications = { ...req.session.migrationPublications, ogTestUpload: { uploadedAt: new Date().toISOString(), results } };
  const uploaded = results.filter(({ outcome }) => outcome === "UPLOADED").length;
  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_PUBLICATIONS_OG_TEST_UPLOAD,
    entityInfo: `Court: ${OG_TEST_UPLOAD_COURT_ID}; Uploaded: ${uploaded} of ${results.length}`
  };
  res.redirect(`/migration-publications-og-test-upload${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function getLocale(res: Response) {
  const isWelsh = res.locals.locale === "cy";
  return { t: isWelsh ? cy : en, p: isWelsh ? publicationMigrationCy : publicationMigrationEn, lngParam: isWelsh ? "?lng=cy" : "" };
}

// The outcome label comes from the locale files, never from OG CaTH, so it is safe to put in HTML
function tagHtml(text: string, classes = "govuk-tag--grey"): string {
  return `<strong class="govuk-tag ${classes}">${text}</strong>`;
}
