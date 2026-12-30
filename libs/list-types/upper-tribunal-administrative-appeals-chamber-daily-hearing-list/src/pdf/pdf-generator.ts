import path from "node:path";
import { fileURLToPath } from "node:url";
import { generatePdfFromHtml } from "@hmcts/pdf-generation";
import { getProvenanceLabel } from "@hmcts/publication";
import { createUtDailyHearingListPdfGenerator } from "@hmcts/upper-tribunal-common";
import type { UtaacHearingList } from "../models/types.js";
import { renderUtaacDailyHearingListData } from "../rendering/renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function generateUtaacDailyHearingListPdf(options: Parameters<ReturnType<typeof createUtDailyHearingListPdfGenerator<UtaacHearingList>>>[0]) {
  return createUtDailyHearingListPdfGenerator<UtaacHearingList>(
    renderUtaacDailyHearingListData,
    () => import("../locales/en.js"),
    () => import("../locales/cy.js"),
    __dirname,
    getProvenanceLabel,
    generatePdfFromHtml
  )(options);
}
