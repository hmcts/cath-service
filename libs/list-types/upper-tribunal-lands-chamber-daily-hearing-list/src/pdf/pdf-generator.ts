import path from "node:path";
import { fileURLToPath } from "node:url";
import { generatePdfFromHtml } from "@hmcts/pdf-generation";
import { getProvenanceLabel } from "@hmcts/publication";
import { createUtDailyHearingListPdfGenerator } from "@hmcts/upper-tribunal-common";
import type { UtlcHearingList } from "../models/types.js";
import { renderUtlcDailyHearingListData } from "../rendering/renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function generateUtlcDailyHearingListPdf(options: Parameters<ReturnType<typeof createUtDailyHearingListPdfGenerator<UtlcHearingList>>>[0]) {
  return createUtDailyHearingListPdfGenerator<UtlcHearingList>(
    renderUtlcDailyHearingListData,
    () => import("../locales/en.js"),
    () => import("../locales/cy.js"),
    __dirname,
    getProvenanceLabel,
    generatePdfFromHtml
  )(options);
}
