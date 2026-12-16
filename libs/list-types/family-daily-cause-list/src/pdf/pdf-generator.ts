import path from "node:path";
import { fileURLToPath } from "node:url";
import { type DailyCauseListPdfOptions, generateDailyCauseListPdf, type PdfGenerationResult } from "@hmcts/daily-cause-list-common";
import { getProvenanceLabel } from "@hmcts/publication";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function generateFamilyDailyCauseListPdf(options: Omit<DailyCauseListPdfOptions, "provenanceLabel">): Promise<PdfGenerationResult> {
  const provenanceLabel = getProvenanceLabel(options.provenance, options.locale);
  return generateDailyCauseListPdf(
    { ...options, provenanceLabel },
    __dirname,
    () => import("../locales/en.js"),
    () => import("../locales/cy.js")
  );
}
