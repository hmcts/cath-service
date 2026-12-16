import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type BasePdfGenerationOptions,
  configureNunjucks,
  createPdfErrorResult,
  loadTranslations,
  PDF_BASE_STYLES,
  type PdfGenerationResult,
  provenanceLabelsCy,
  provenanceLabelsEn,
  savePdfToStorage
} from "@hmcts/list-types-common";
import { generatePdfFromHtml } from "@hmcts/pdf-generation";
import type { WpafccWeeklyHearingList } from "../models/types.js";
import { renderWpafccWeeklyHearingListData } from "../rendering/renderer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PdfGenerationOptions extends BasePdfGenerationOptions<WpafccWeeklyHearingList> {
  contentDate: Date;
}

export async function generateWpafccWeeklyHearingListPdf(options: PdfGenerationOptions): Promise<PdfGenerationResult> {
  try {
    const renderedData = renderWpafccWeeklyHearingListData(options.jsonData, {
      locale: options.locale,
      courtName: "First-tier Tribunal (War Pensions and Armed Forces Compensation)",
      contentDate: options.contentDate,
      lastReceivedDate: new Date().toISOString(),
      listTitle: "First-tier Tribunal (War Pensions and Armed Forces Compensation) Weekly Hearing List"
    });

    const translations = await loadTranslations(
      options.locale,
      () => import("../locales/en.js"),
      () => import("../locales/cy.js")
    );

    const provenanceLabels: Record<string, string> = options.locale === "cy" ? provenanceLabelsCy : provenanceLabelsEn;
    const provenanceLabel = options.provenance ? provenanceLabels[options.provenance] || options.provenance : "";

    const env = configureNunjucks(__dirname);
    const html = env.render("pdf-template.njk", {
      header: renderedData.header,
      hearings: renderedData.hearings,
      dataSource: provenanceLabel,
      t: translations,
      pdfStyles: PDF_BASE_STYLES
    });

    const pdfResult = await generatePdfFromHtml(html);

    if (!pdfResult.success || !pdfResult.pdfBuffer) {
      return {
        success: false,
        error: pdfResult.error || "PDF generation failed"
      };
    }

    return await savePdfToStorage(options.artefactId, pdfResult.pdfBuffer, pdfResult.sizeBytes!);
  } catch (error) {
    return createPdfErrorResult(error);
  }
}
