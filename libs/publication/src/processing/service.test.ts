import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generatePublicationExcel,
  generatePublicationPdf,
  listTypeHasExcel,
  processPublication,
  pushPublicationToThirdParties,
  sendPublicationNotificationsForArtefact
} from "./service.js";

const mockSendThirdPartyPublications = vi.hoisted(() => vi.fn());
const mockSendPublicationToThirdParties = vi.hoisted(() => vi.fn());
const mockFindArtefactPushFields = vi.hoisted(() => vi.fn());
const mockTrackBackgroundTask = vi.hoisted(() => vi.fn());

vi.mock("@hmcts/care-standards-tribunal-weekly-hearing-list", () => ({
  generateCareStandardsTribunalWeeklyHearingListPdf: vi.fn(),
  reformatCareStandardsTribunalWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/pht-weekly-hearing-list", () => ({
  generatePhtWeeklyHearingListPdf: vi.fn(),
  reformatPhtWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/sscs-daily-hearing-list", () => ({
  generateSscsDailyHearingListPdf: vi.fn(),
  generateSscsDailyHearingListExcel: vi.fn(),
  reformatSscsDailyHearingListExcel: vi.fn(),
  importantInformationByListType: {
    SSCS_NORTH_EAST_DAILY_HEARING_LIST: "Important information for North East"
  }
}));

vi.mock("@hmcts/send-daily-hearing-list", () => ({
  generateSendDailyHearingListPdf: vi.fn(),
  reformatSendDailyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/cic-weekly-hearing-list", () => ({
  generateCicWeeklyHearingListPdf: vi.fn(),
  reformatCicWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/ast-daily-hearing-list", () => ({
  generateAstDailyHearingListPdf: vi.fn(),
  reformatAstDailyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/upper-tribunal-administrative-appeals-chamber-daily-hearing-list", () => ({
  generateUtaacDailyHearingListPdf: vi.fn(),
  generateUtaacDailyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/upper-tribunal-lands-chamber-daily-hearing-list", () => ({
  generateUtlcDailyHearingListPdf: vi.fn(),
  generateUtlcDailyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list", () => ({
  generateUtccDailyHearingListPdf: vi.fn(),
  generateUtccDailyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/civil-and-family-daily-cause-list", () => ({
  generateCauseListPdf: vi.fn(),
  generateCivilAndFamilyDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/court-of-appeal-civil-daily-cause-list", () => ({
  generateCourtOfAppealCivilDailyCauseListPdf: vi.fn(),
  reformatCourtOfAppealCivilDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/business-and-property-division-rolls-building-daily-cause-list", () => ({
  generateBusinessAndPropertyDivisionRollsBuildingDailyCauseListPdf: vi.fn(),
  reformatBusinessAndPropertyDivisionRollsBuildingDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/interim-applications-daily-cause-list", () => ({
  generateInterimApplicationsDailyCauseListPdf: vi.fn(),
  reformatInterimApplicationsDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/excel-generation", () => ({
  generateSjpPublicListExcel: vi.fn().mockResolvedValue(Buffer.from("public-excel")),
  generateSjpPressListExcel: vi.fn().mockResolvedValue(Buffer.from("press-excel")),
  saveExcelFile: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@hmcts/london-administrative-court-daily-cause-list", () => ({
  generateLondonAdministrativeCourtDailyCauseListPdf: vi.fn(),
  reformatLondonAdministrativeCourtDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/sjp-public-list", () => ({
  generateSjpPublicListPdf: vi.fn()
}));

vi.mock("@hmcts/sjp-press-list", () => ({
  generateSjpPressListPdf: vi.fn()
}));

vi.mock("@hmcts/grc-weekly-hearing-list", () => ({
  generateGrcWeeklyHearingListPdf: vi.fn(),
  reformatGrcWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/wpafcc-weekly-hearing-list", () => ({
  generateWpafccWeeklyHearingListPdf: vi.fn(),
  reformatWpafccWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/utiac-statutory-appeal-daily-hearing-list", () => ({
  generateUtiacStatutoryAppealDailyHearingListPdf: vi.fn(),
  generateUtiacStatutoryAppealDailyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/rcj-standard-daily-cause-list", () => ({
  generateRcjStandardDailyCauseListPdf: vi.fn(),
  reformatRcjStandardDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/azure-blob", () => ({
  CONTAINER: { ARTEFACT: "artefact", FILES: "files", PUBLICATIONS: "publications" },
  deleteBlob: vi.fn(),
  downloadBlob: vi.fn()
}));

vi.mock("@hmcts/list-types-common", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/list-types-common")>()),
  saveExcelToStorage: vi.fn()
}));

vi.mock("@hmcts/administrative-court-daily-cause-list", () => ({
  generateAdministrativeCourtDailyCauseListPdf: vi.fn(),
  reformatAdministrativeCourtDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/utiac-jr-daily-hearing-list", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/utiac-jr-daily-hearing-list")>();
  return {
    ...actual,
    generateUtiacJrLeedsDailyHearingListPdf: vi.fn(),
    generateUtiacJrLondonDailyHearingListPdf: vi.fn(),
    createUtiacJrDailyHearingListPdfGenerator: vi.fn(),
    generateUtiacJrDailyHearingListExcel: vi.fn(),
    generateUtiacJrLondonDailyHearingListExcel: vi.fn()
  };
});
vi.mock("@hmcts/location", () => ({
  getLocationById: vi.fn()
}));

vi.mock("@hmcts/notifications", () => ({
  sendLocationAndCaseSubscriptionNotifications: vi.fn(),
  sendListTypePublicationNotifications: vi.fn()
}));

vi.mock("@hmcts/crown-daily-list", () => ({
  generateCrownDailyListPdf: vi.fn(),
  generateCrownDailyListExcel: vi.fn()
}));

vi.mock("@hmcts/crown-firm-list", () => ({
  generateCrownFirmListPdf: vi.fn(),
  generateCrownFirmListExcel: vi.fn()
}));

vi.mock("@hmcts/crown-advanced-pdda-list", () => ({
  generateCrownAdvanceListPdf: vi.fn(),
  generateCrownAdvanceListExcel: vi.fn()
}));

vi.mock("@hmcts/civil-daily-cause-list", () => ({
  generateCivilDailyCauseListPdf: vi.fn(),
  generateCivilDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/family-daily-cause-list", () => ({
  generateFamilyDailyCauseListPdf: vi.fn(),
  generateFamilyDailyCauseListExcel: vi.fn()
}));

vi.mock("@hmcts/siac-poac-paac-weekly-hearing-list", () => ({
  generateSiacPoacPaacWeeklyHearingListPdf: vi.fn(),
  reformatSiacPoacPaacWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/ftt-tax-chamber-weekly-hearing-list", () => ({
  generateFttTaxChamberWeeklyHearingListPdf: vi.fn(),
  reformatFttTaxChamberWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/ftt-lands-registration-tribunal-weekly-hearing-list", () => ({
  generateFttLrtWeeklyHearingListPdf: vi.fn(),
  reformatFttLrtWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/ftt-rpt-weekly-hearing-list", () => ({
  generateFttRptWeeklyHearingListPdf: vi.fn(),
  reformatFttRptWeeklyHearingListExcel: vi.fn()
}));

vi.mock("@hmcts/magistrates-public-list", () => ({
  generateMagistratesPublicListPdf: vi.fn(),
  generateMagistratesPublicListExcel: vi.fn()
}));

vi.mock("@hmcts/magistrates-standard-list", () => ({
  generateMagistratesStandardListPdf: vi.fn(),
  generateMagistratesStandardListExcel: vi.fn()
}));

vi.mock("@hmcts/magistrates-public-adult-court-list", () => ({
  generateMagistratesPublicAdultCourtListPdf: vi.fn()
}));

vi.mock("@hmcts/legacy-third-party-fulfilment", () => ({
  sendThirdPartyPublications: mockSendThirdPartyPublications
}));

vi.mock("@hmcts/third-party-subscription-fulfilment", () => ({
  sendPublicationToThirdParties: mockSendPublicationToThirdParties
}));

vi.mock("@hmcts/web-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/web-core")>()),
  trackBackgroundTask: mockTrackBackgroundTask
}));

vi.mock("../repository/queries.js", () => ({
  findArtefactPushFields: mockFindArtefactPushFields,
  isListTypeHidden: vi.fn()
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    listType: {
      findUnique: vi.fn()
    },
    artefact: {
      findUnique: vi.fn()
    }
  }
}));

vi.mock("../file-storage/file-retrieval.js", () => ({
  getFileBuffer: vi.fn()
}));

vi.mock("../artefact-search-extractor.js", () => ({
  extractAndStoreArtefactSearch: vi.fn()
}));

describe("publication-processor", async () => {
  const { generateMagistratesPublicListPdf, generateMagistratesPublicListExcel } = await import("@hmcts/magistrates-public-list");
  const { generateMagistratesStandardListPdf, generateMagistratesStandardListExcel } = await import("@hmcts/magistrates-standard-list");
  const { generateCareStandardsTribunalWeeklyHearingListPdf, reformatCareStandardsTribunalWeeklyHearingListExcel } = await import(
    "@hmcts/care-standards-tribunal-weekly-hearing-list"
  );
  const { generateSscsDailyHearingListPdf, generateSscsDailyHearingListExcel, reformatSscsDailyHearingListExcel } = await import(
    "@hmcts/sscs-daily-hearing-list"
  );
  const { generateUtaacDailyHearingListPdf, generateUtaacDailyHearingListExcel } = await import(
    "@hmcts/upper-tribunal-administrative-appeals-chamber-daily-hearing-list"
  );
  const { generateUtlcDailyHearingListPdf, generateUtlcDailyHearingListExcel } = await import("@hmcts/upper-tribunal-lands-chamber-daily-hearing-list");
  const { generateUtccDailyHearingListPdf, generateUtccDailyHearingListExcel } = await import(
    "@hmcts/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list"
  );
  const { generateCauseListPdf } = await import("@hmcts/civil-and-family-daily-cause-list");
  const { generateCourtOfAppealCivilDailyCauseListPdf, reformatCourtOfAppealCivilDailyCauseListExcel } = await import(
    "@hmcts/court-of-appeal-civil-daily-cause-list"
  );
  const { generateBusinessAndPropertyDivisionRollsBuildingDailyCauseListPdf, reformatBusinessAndPropertyDivisionRollsBuildingDailyCauseListExcel } =
    await import("@hmcts/business-and-property-division-rolls-building-daily-cause-list");
  const { generateInterimApplicationsDailyCauseListPdf, reformatInterimApplicationsDailyCauseListExcel } = await import(
    "@hmcts/interim-applications-daily-cause-list"
  );
  const { generateSjpPublicListExcel, generateSjpPressListExcel, saveExcelFile } = await import("@hmcts/excel-generation");
  const { generateLondonAdministrativeCourtDailyCauseListPdf, reformatLondonAdministrativeCourtDailyCauseListExcel } = await import(
    "@hmcts/london-administrative-court-daily-cause-list"
  );
  const { generateSjpPublicListPdf } = await import("@hmcts/sjp-public-list");
  const { generateSjpPressListPdf } = await import("@hmcts/sjp-press-list");
  const { generateCrownDailyListPdf, generateCrownDailyListExcel } = await import("@hmcts/crown-daily-list");
  const { generateCrownFirmListPdf, generateCrownFirmListExcel } = await import("@hmcts/crown-firm-list");
  const { generateCrownAdvanceListPdf, generateCrownAdvanceListExcel } = await import("@hmcts/crown-advanced-pdda-list");
  const { generateSendDailyHearingListPdf, reformatSendDailyHearingListExcel } = await import("@hmcts/send-daily-hearing-list");
  const { generateCicWeeklyHearingListPdf, reformatCicWeeklyHearingListExcel } = await import("@hmcts/cic-weekly-hearing-list");
  const { generateAstDailyHearingListPdf, reformatAstDailyHearingListExcel } = await import("@hmcts/ast-daily-hearing-list");
  const { generateGrcWeeklyHearingListPdf, reformatGrcWeeklyHearingListExcel } = await import("@hmcts/grc-weekly-hearing-list");
  const { generateWpafccWeeklyHearingListPdf, reformatWpafccWeeklyHearingListExcel } = await import("@hmcts/wpafcc-weekly-hearing-list");
  const { generateUtiacStatutoryAppealDailyHearingListPdf, generateUtiacStatutoryAppealDailyHearingListExcel } = await import(
    "@hmcts/utiac-statutory-appeal-daily-hearing-list"
  );
  const { generateUtiacJrLondonDailyHearingListPdf, generateUtiacJrLeedsDailyHearingListPdf, createUtiacJrDailyHearingListPdfGenerator } = await import(
    "@hmcts/utiac-jr-daily-hearing-list"
  );
  const { generateUtiacJrDailyHearingListExcel, generateUtiacJrLondonDailyHearingListExcel } = await import("@hmcts/utiac-jr-daily-hearing-list");
  const { generateRcjStandardDailyCauseListPdf, reformatRcjStandardDailyCauseListExcel } = await import("@hmcts/rcj-standard-daily-cause-list");
  const { deleteBlob, downloadBlob } = await import("@hmcts/azure-blob");
  const { listTypeData, saveExcelToStorage } = await import("@hmcts/list-types-common");
  const { generateAdministrativeCourtDailyCauseListPdf, reformatAdministrativeCourtDailyCauseListExcel } = await import(
    "@hmcts/administrative-court-daily-cause-list"
  );
  const { generatePhtWeeklyHearingListPdf, reformatPhtWeeklyHearingListExcel } = await import("@hmcts/pht-weekly-hearing-list");
  const { generateCivilDailyCauseListPdf } = await import("@hmcts/civil-daily-cause-list");
  const { generateFamilyDailyCauseListPdf } = await import("@hmcts/family-daily-cause-list");
  const { generateSiacPoacPaacWeeklyHearingListPdf, reformatSiacPoacPaacWeeklyHearingListExcel } = await import("@hmcts/siac-poac-paac-weekly-hearing-list");
  const { generateFttTaxChamberWeeklyHearingListPdf, reformatFttTaxChamberWeeklyHearingListExcel } = await import("@hmcts/ftt-tax-chamber-weekly-hearing-list");
  const { generateFttLrtWeeklyHearingListPdf, reformatFttLrtWeeklyHearingListExcel } = await import(
    "@hmcts/ftt-lands-registration-tribunal-weekly-hearing-list"
  );
  const { generateFttRptWeeklyHearingListPdf, reformatFttRptWeeklyHearingListExcel } = await import("@hmcts/ftt-rpt-weekly-hearing-list");
  const { generateMagistratesPublicAdultCourtListPdf } = await import("@hmcts/magistrates-public-adult-court-list");
  const { getLocationById } = await import("@hmcts/location");
  const { sendLocationAndCaseSubscriptionNotifications, sendListTypePublicationNotifications } = await import("@hmcts/notifications");
  const { prisma } = await import("@hmcts/postgres-prisma");
  const { extractAndStoreArtefactSearch } = await import("../artefact-search-extractor.js");
  const { getFileBuffer } = await import("../file-storage/file-retrieval.js");
  const { isListTypeHidden } = await import("../repository/queries.js");

  beforeEach(() => {
    vi.clearAllMocks();
    mockSendThirdPartyPublications.mockResolvedValue("sent");
    mockSendPublicationToThirdParties.mockResolvedValue(undefined);
    mockFindArtefactPushFields.mockResolvedValue({ type: "LIST", sourceArtefactId: "source-artefact-id" });
    vi.mocked(isListTypeHidden).mockResolvedValue(false);
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: false } as any);
    vi.mocked(prisma.listType.findUnique).mockResolvedValue({
      name: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
      friendlyName: "Civil And Family Daily Cause List"
    } as any);
    vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
      totalSubscriptions: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      errors: [],
      notifiedUserIds: []
    });
    vi.mocked(sendListTypePublicationNotifications).mockResolvedValue({
      totalSubscriptions: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      errors: []
    });
  });

  describe("generatePublicationPdf", () => {
    const baseParams = {
      artefactId: "test-artefact-id",
      listTypeId: 8,
      contentDate: new Date("2025-01-25"),
      locale: "en",
      locationId: "123",
      jsonData: { courtLists: [] } as any,
      provenance: "MANUAL_UPLOAD"
    };

    it("should return empty result for unsupported list types", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "CIVIL_DAILY_CAUSE_LIST", friendlyName: "Civil Daily Cause List" } as any);

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 1 });

      expect(result).not.toHaveProperty("pdfPath");
      expect(generateCauseListPdf).not.toHaveBeenCalled();
    });

    it("should generate PDF for Civil and Family Daily Cause List", async () => {
      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf(baseParams);

      expect(generateCauseListPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          artefactId: "test-artefact-id",
          contentDate: baseParams.contentDate,
          locale: "en",
          locationId: "123",
          jsonData: baseParams.jsonData,
          provenance: "MANUAL_UPLOAD"
        })
      );
      expect(result).toEqual(
        expect.objectContaining({
          pdfPath: "/path/to/pdf",
          sizeBytes: 1024
        })
      );
    });

    it("should return empty result when PDF generation fails", async () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: false,
        error: "Generation failed"
      });

      const result = await generatePublicationPdf(baseParams);

      expect(result).not.toHaveProperty("pdfPath");
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] PDF generation failed:", {
        artefactId: "test-artefact-id",
        error: "Generation failed"
      });

      consoleWarnSpy.mockRestore();
    });

    it("should handle exceptions during PDF generation", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      vi.mocked(generateCauseListPdf).mockRejectedValue(new Error("Unexpected error"));

      const result = await generatePublicationPdf(baseParams);

      expect(result).not.toHaveProperty("pdfPath");
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] PDF generation error:", {
        artefactId: "test-artefact-id",
        error: "Unexpected error"
      });

      consoleErrorSpy.mockRestore();
    });

    it("should use custom log prefix", async () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: false,
        error: "Failed"
      });

      await generatePublicationPdf({ ...baseParams, logPrefix: "[Custom]" });

      expect(consoleWarnSpy).toHaveBeenCalledWith("[Custom] PDF generation failed:", expect.any(Object));

      consoleWarnSpy.mockRestore();
    });

    it("should generate PDF for London Administrative Court Daily Cause List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
        friendlyName: "London Administrative Court Daily Cause List"
      } as any);
      vi.mocked(generateLondonAdministrativeCourtDailyCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/london-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 10 });

      expect(generateLondonAdministrativeCourtDailyCauseListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/london-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for Court of Appeal Civil Daily Cause List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST",
        friendlyName: "Court of Appeal Civil Daily Cause List"
      } as any);
      vi.mocked(generateCourtOfAppealCivilDailyCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/coa-pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 11 });

      expect(generateCourtOfAppealCivilDailyCauseListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/coa-pdf", sizeBytes: 2048 }));
    });

    it("should generate PDF for Care Standards Tribunal Weekly Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "CST_WEEKLY_HEARING_LIST",
        friendlyName: "Care Standards Tribunal Weekly Hearing List"
      } as any);

      const careStandardsParams = {
        ...baseParams,
        listTypeId: 9,
        jsonData: [{ date: "10/12/2024", caseName: "Test Case" }],
        displayFrom: new Date("2025-01-20"),
        displayTo: new Date("2025-01-30")
      };

      vi.mocked(generateCareStandardsTribunalWeeklyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/cst-pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf(careStandardsParams);

      expect(generateCareStandardsTribunalWeeklyHearingListPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          artefactId: "test-artefact-id",
          locale: "en",
          locationId: "123",
          jsonData: careStandardsParams.jsonData,
          provenance: "MANUAL_UPLOAD",
          displayFrom: new Date("2025-01-20"),
          displayTo: new Date("2025-01-30")
        })
      );
      expect(result).toEqual(
        expect.objectContaining({
          pdfPath: "/path/to/cst-pdf",
          sizeBytes: 2048
        })
      );
    });

    it("should generate PDF for SJP Public List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "SJP_PUBLIC_LIST",
        friendlyName: "SJP Public List"
      } as any);
      vi.mocked(generateSjpPublicListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/sjp-public-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 25 });

      expect(generateSjpPublicListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/sjp-public-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for SJP Delta Public List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "SJP_DELTA_PUBLIC_LIST",
        friendlyName: "SJP Delta Public List"
      } as any);
      vi.mocked(generateSjpPublicListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/sjp-delta-public-pdf",
        sizeBytes: 512
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 27 });

      expect(generateSjpPublicListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/sjp-delta-public-pdf", sizeBytes: 512 }));
    });

    it("should generate PDF for SJP Press List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "SJP_PRESS_LIST",
        friendlyName: "SJP Press List"
      } as any);
      vi.mocked(generateSjpPressListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/sjp-press-pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 24 });

      expect(generateSjpPressListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/sjp-press-pdf", sizeBytes: 2048 }));
    });

    it("should generate PDF for SJP Delta Press List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "SJP_DELTA_PRESS_LIST",
        friendlyName: "SJP Delta Press List"
      } as any);
      vi.mocked(generateSjpPressListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/sjp-delta-press-pdf",
        sizeBytes: 1536
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 26 });

      expect(generateSjpPressListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/sjp-delta-press-pdf", sizeBytes: 1536 }));
    });

    it("should generate PDF for Crown Daily List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "CROWN_DAILY_PDDA_LIST",
        friendlyName: "Crown Daily List"
      } as any);
      vi.mocked(generateCrownDailyListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/crown-daily.pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 20 });

      expect(generateCrownDailyListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/crown-daily.pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for Crown Firm List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "CROWN_FIRM_PDDA_LIST",
        friendlyName: "Crown Firm List"
      } as any);
      vi.mocked(generateCrownFirmListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/crown-firm.pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 21 });

      expect(generateCrownFirmListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/crown-firm.pdf", sizeBytes: 2048 }));
    });

    it("should generate PDF for Crown Advance List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "CROWN_ADVANCE_PDDA_LIST",
        friendlyName: "Crown Advance List"
      } as any);
      vi.mocked(generateCrownAdvanceListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/crown-advance.pdf",
        sizeBytes: 3072
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 22 });

      expect(generateCrownAdvanceListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/crown-advance.pdf", sizeBytes: 3072 }));
    });

    it("should generate PDF for SSCS North East Daily Hearing List with English friendly name", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "SSCS_NORTH_EAST_DAILY_HEARING_LIST",
        friendlyName: "North East Social Security and Child Support Tribunal Daily Hearing List"
      } as any);
      vi.mocked(generateSscsDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/sscs-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 53, locale: "en" });

      expect(generateSscsDailyHearingListPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          listTitle: "North East Social Security and Child Support Tribunal Daily Hearing List",
          courtName: "North East Social Security and Child Support Tribunal Daily Hearing List",
          importantInformationText: "Important information for North East"
        })
      );
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/sscs-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for SSCS Daily Hearing List with Welsh friendly name", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "SSCS_NORTH_EAST_DAILY_HEARING_LIST",
        friendlyName: "North East Social Security and Child Support Tribunal Daily Hearing List"
      } as any);
      vi.mocked(generateSscsDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/sscs-pdf-cy",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 53, locale: "cy" });

      expect(generateSscsDailyHearingListPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          listTitle: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Gogledd Ddwyrain Lloegr",
          courtName: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Gogledd Ddwyrain Lloegr"
        })
      );
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/sscs-pdf-cy", sizeBytes: 1024 }));
    });

    it("should generate PDF for SEND Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "SEND_DAILY_HEARING_LIST",
        friendlyName: "SEND Daily Hearing List"
      } as any);
      vi.mocked(generateSendDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/send-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 13 });

      expect(generateSendDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/send-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for CIC Weekly Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "CIC_WEEKLY_HEARING_LIST",
        friendlyName: "CIC Weekly Hearing List"
      } as any);
      vi.mocked(generateCicWeeklyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/cic-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 14 });

      expect(generateCicWeeklyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/cic-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for AST Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "AST_DAILY_HEARING_LIST",
        friendlyName: "AST Daily Hearing List"
      } as any);
      vi.mocked(generateAstDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/ast-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 15 });

      expect(generateAstDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/ast-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for GRC Weekly Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "GRC_WEEKLY_HEARING_LIST",
        friendlyName: "GRC Weekly Hearing List"
      } as any);
      vi.mocked(generateGrcWeeklyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/grc-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 41 });

      expect(generateGrcWeeklyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/grc-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for WPAFCC Weekly Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "WPAFCC_WEEKLY_HEARING_LIST",
        friendlyName: "WPAFCC Weekly Hearing List"
      } as any);
      vi.mocked(generateWpafccWeeklyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/wpafcc-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 42 });

      expect(generateWpafccWeeklyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/wpafcc-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for UTIAC Statutory Appeal Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "UT_IAC_STATUTORY_APPEALS_DAILY_HEARING_LIST",
        friendlyName: "UTIAC Statutory Appeal Daily Hearing List"
      } as any);
      vi.mocked(generateUtiacStatutoryAppealDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/utiac-statutory-pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 43 });

      expect(generateUtiacStatutoryAppealDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/utiac-statutory-pdf", sizeBytes: 2048 }));
    });

    it("should generate PDF for UTIAC JR London Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "UT_IAC_JR_LONDON_DAILY_HEARING_LIST",
        friendlyName: "UTIAC JR London Daily Hearing List"
      } as any);
      vi.mocked(generateUtiacJrLondonDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/utiac-london-pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 44 });

      expect(generateUtiacJrLondonDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/utiac-london-pdf", sizeBytes: 2048 }));
    });

    it("should generate PDF for UTIAC JR Leeds Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "UT_IAC_JR_LEEDS_DAILY_HEARING_LIST",
        friendlyName: "UTIAC JR Leeds Daily Hearing List"
      } as any);
      vi.mocked(generateUtiacJrLeedsDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/utiac-leeds-pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 45 });

      expect(generateUtiacJrLeedsDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/utiac-leeds-pdf", sizeBytes: 2048 }));
    });

    it("should generate PDF for UT Tax and Chancery Chamber Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "UT_T_AND_CC_DAILY_HEARING_LIST",
        friendlyName: "Upper Tribunal Tax and Chancery Chamber Daily Hearing List"
      } as any);
      vi.mocked(generateUtccDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "test.pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 12 });

      expect(generateUtccDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "test.pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for UT Lands Chamber Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "UT_LC_DAILY_HEARING_LIST",
        friendlyName: "Upper Tribunal Lands Chamber Daily Hearing List"
      } as any);
      vi.mocked(generateUtlcDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "test.pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 13 });

      expect(generateUtlcDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "test.pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for UT Administrative Appeals Chamber Daily Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "UT_AAC_DAILY_HEARING_LIST",
        friendlyName: "Upper Tribunal Administrative Appeals Chamber Daily Hearing List"
      } as any);
      vi.mocked(generateUtaacDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "test.pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 14 });

      expect(generateUtaacDailyHearingListPdf).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "test.pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for RCJ Standard Daily Cause List via rcjStandardGenerator", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST",
        friendlyName: "Civil Courts RCJ Daily Cause List"
      } as any);
      vi.mocked(generateRcjStandardDailyCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/rcj-pdf",
        sizeBytes: 1024
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 50 });

      expect(generateRcjStandardDailyCauseListPdf).toHaveBeenCalledWith(expect.objectContaining({ listTypeName: "CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST" }));
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/rcj-pdf", sizeBytes: 1024 }));
    });

    it("should generate PDF for Birmingham Administrative Court via adminCourtGenerator", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({
        name: "BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
        friendlyName: "Birmingham Administrative Court Daily Cause List"
      } as any);
      vi.mocked(generateAdministrativeCourtDailyCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/admin-court-pdf",
        sizeBytes: 2048
      });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 60 });

      expect(generateAdministrativeCourtDailyCauseListPdf).toHaveBeenCalledWith(
        expect.objectContaining({ listTypeName: "BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST" })
      );
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/to/admin-court-pdf", sizeBytes: 2048 }));
    });

    it.each([
      ["CIVIL_DAILY_CAUSE_LIST", "Civil Daily Cause List"],
      ["FAMILY_DAILY_CAUSE_LIST", "Family Daily Cause List"],
      ["FTT_TAX_WEEKLY_HEARING_LIST", "FTT Tax Chamber Weekly Hearing List"],
      ["FTT_LR_WEEKLY_HEARING_LIST", "FTT LRT Weekly Hearing List"],
      ["MAGISTRATES_STANDARD_LIST", "Magistrates Standard List"],
      ["MAGISTRATES_PUBLIC_LIST", "Magistrates Public List"]
    ])("should route %s to the correct generator", async (listTypeName, friendlyName) => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName, friendlyName } as any);
      const genMockMap: Record<string, ReturnType<typeof vi.fn>> = {
        CIVIL_DAILY_CAUSE_LIST: vi.mocked(generateCivilDailyCauseListPdf),
        FAMILY_DAILY_CAUSE_LIST: vi.mocked(generateFamilyDailyCauseListPdf),
        FTT_TAX_WEEKLY_HEARING_LIST: vi.mocked(generateFttTaxChamberWeeklyHearingListPdf),
        FTT_LR_WEEKLY_HEARING_LIST: vi.mocked(generateFttLrtWeeklyHearingListPdf),
        MAGISTRATES_STANDARD_LIST: vi.mocked(generateMagistratesStandardListPdf),
        MAGISTRATES_PUBLIC_LIST: vi.mocked(generateMagistratesPublicListPdf)
      };
      genMockMap[listTypeName].mockResolvedValue({ success: true, pdfPath: "/test.pdf", sizeBytes: 1024 });

      const result = await generatePublicationPdf({ ...baseParams });

      expect(genMockMap[listTypeName]).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/test.pdf", sizeBytes: 1024 }));
    });

    it.each(["SIAC_WEEKLY_HEARING_LIST", "POAC_WEEKLY_HEARING_LIST", "PAAC_WEEKLY_HEARING_LIST"])(
      "should generate PDF for %s with its listTypeName so the title comes from the locale",
      async (listTypeName) => {
        vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName, friendlyName: listTypeName } as any);
        vi.mocked(generateSiacPoacPaacWeeklyHearingListPdf).mockResolvedValue({ success: true, pdfPath: "/test.pdf", sizeBytes: 1024 });

        await generatePublicationPdf({ ...baseParams });

        expect(generateSiacPoacPaacWeeklyHearingListPdf).toHaveBeenCalledWith(expect.objectContaining({ listTypeName }));
        expect(generateSiacPoacPaacWeeklyHearingListPdf).toHaveBeenCalledWith(expect.not.objectContaining({ courtName: expect.anything() }));
      }
    );

    it.each([
      ["RPT_EASTERN_WEEKLY_HEARING_LIST", "First-tier Tribunal (Residential Property Tribunal): Eastern region Weekly Hearing List"],
      ["RPT_LONDON_WEEKLY_HEARING_LIST", "First-tier Tribunal (Residential Property Tribunal): London region Weekly Hearing List"],
      ["RPT_MIDLANDS_WEEKLY_HEARING_LIST", "First-tier Tribunal (Residential Property Tribunal): Midlands region Weekly Hearing List"],
      ["RPT_NORTHERN_WEEKLY_HEARING_LIST", "First-tier Tribunal (Residential Property Tribunal): Northern region Weekly Hearing List"],
      ["RPT_SOUTHERN_WEEKLY_HEARING_LIST", "First-tier Tribunal (Residential Property Tribunal): Southern region Weekly Hearing List"]
    ])("should generate PDF for %s with correct listTitle", async (listTypeName, expectedListTitle) => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName, friendlyName: listTypeName } as any);
      vi.mocked(generateFttRptWeeklyHearingListPdf).mockResolvedValue({ success: true, pdfPath: "/test.pdf", sizeBytes: 1024 });

      await generatePublicationPdf({ ...baseParams });

      expect(generateFttRptWeeklyHearingListPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          courtName: "First-tier Tribunal (Residential Property Tribunal)",
          listTitle: expectedListTitle
        })
      );
    });

    it.each([
      ["MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY", "Magistrates Public Adult Court List - Daily"],
      ["MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE", "Magistrates Public Adult Court List - Future"]
    ])("should generate PDF for %s with correct listTitle", async (listTypeName, expectedListTitle) => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName, friendlyName: listTypeName } as any);
      vi.mocked(generateMagistratesPublicAdultCourtListPdf).mockResolvedValue({ success: true, pdfPath: "/test.pdf", sizeBytes: 1024 });

      await generatePublicationPdf({ ...baseParams });

      expect(generateMagistratesPublicAdultCourtListPdf).toHaveBeenCalledWith(expect.objectContaining({ listTitle: expectedListTitle }));
    });

    it.each([
      ["UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST", "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Manchester Daily Hearing List"],
      ["UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST", "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Birmingham Daily Hearing List"],
      ["UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST", "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Bristol and Cardiff Daily Hearing List"]
    ])("should generate PDF for %s via createUtiacJrDailyHearingListPdfGenerator", async (listTypeName, expectedTitle) => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName, friendlyName: listTypeName } as any);
      const innerGenerator = vi.fn().mockResolvedValue({ success: true, pdfPath: "/test.pdf", sizeBytes: 1024 });
      vi.mocked(createUtiacJrDailyHearingListPdfGenerator).mockReturnValue(innerGenerator);

      const result = await generatePublicationPdf({ ...baseParams });

      expect(createUtiacJrDailyHearingListPdfGenerator).toHaveBeenCalledWith(expectedTitle);
      expect(innerGenerator).toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/test.pdf", sizeBytes: 1024 }));
    });

    it("should return empty result when list type DB lookup returns null", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue(null);

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 9999 });

      expect(result).not.toHaveProperty("pdfPath");
    });

    it("should generate PDF for PHT Weekly Hearing List", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "PHT_WEEKLY_HEARING_LIST", friendlyName: "PHT Weekly Hearing List" } as any);
      vi.mocked(generatePhtWeeklyHearingListPdf).mockResolvedValue({ success: true, pdfPath: "/path/pht.pdf", sizeBytes: 1024 });

      const result = await generatePublicationPdf({ ...baseParams, listTypeId: 60 });

      expect(generatePhtWeeklyHearingListPdf).toHaveBeenCalledWith(expect.objectContaining({ artefactId: "test-artefact-id" }));
      expect(result).toEqual(expect.objectContaining({ pdfPath: "/path/pht.pdf", sizeBytes: 1024 }));
    });
  });

  describe("sendPublicationNotificationsForArtefact", () => {
    const baseParams = {
      artefactId: "test-artefact-id",
      locationId: "123",
      listTypeId: 8,
      contentDate: new Date("2025-01-25"),
      jsonData: { courtLists: [] },
      pdfFilePath: "/path/to/pdf"
    };

    it("should return failure for invalid location ID", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await sendPublicationNotificationsForArtefact({
        ...baseParams,
        locationId: "invalid"
      });

      expect(result).toEqual({ success: false });
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Invalid location ID for notifications:", "invalid");
      expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });

    it("should return failure when location not found", async () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      vi.mocked(getLocationById).mockResolvedValue(null);

      const result = await sendPublicationNotificationsForArtefact(baseParams);

      expect(result).toEqual({ success: false });
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Location not found for notifications:", {
        locationId: "123"
      });
      expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();

      consoleWarnSpy.mockRestore();
    });

    it("should send notifications successfully", async () => {
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 10,
        sent: 8,
        failed: 2,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await sendPublicationNotificationsForArtefact(baseParams);

      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith("test-artefact-id", {
        publicationId: "test-artefact-id",
        locationId: "123",
        locationName: "Test Court",
        hearingListName: "Civil And Family Daily Cause List",
        publicationDate: baseParams.contentDate,
        listTypeId: 8,
        jsonData: baseParams.jsonData,
        pdfFilePath: "/path/to/pdf"
      });
      expect(result).toEqual({
        success: true,
        totalSubscriptions: 10,
        sent: 8,
        failed: 2,
        skipped: 0
      });
    });

    it("should use fallback list type name when list type DB lookup throws", async () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      vi.mocked(prisma.listType.findUnique).mockRejectedValue(new Error("DB timeout"));
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      await sendPublicationNotificationsForArtefact({ ...baseParams, listTypeId: 8 });

      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "test-artefact-id",
        expect.objectContaining({ hearingListName: "LIST_TYPE_8" })
      );
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        "[Publication] List type lookup failed, using fallback name:",
        expect.objectContaining({ listTypeId: 8, error: "DB timeout" })
      );

      consoleWarnSpy.mockRestore();
    });

    it("should use fallback list type name when not found", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue(null);
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      await sendPublicationNotificationsForArtefact({ ...baseParams, listTypeId: 999 });

      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "test-artefact-id",
        expect.objectContaining({
          hearingListName: "LIST_TYPE_999"
        })
      );
    });

    it("should log notification errors with redacted emails", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 2,
        sent: 0,
        failed: 2,
        skipped: 0,
        errors: [{ email: "user@example.com", error: "Invalid email" }, "Failed for test@domain.org"],
        notifiedUserIds: []
      });

      const result = await sendPublicationNotificationsForArtefact(baseParams);

      expect(result.success).toBe(true);
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Notification errors:", {
        count: 2,
        errors: ['{"email":"[REDACTED_EMAIL]","error":"Invalid email"}', "Failed for [REDACTED_EMAIL]"]
      });

      consoleErrorSpy.mockRestore();
    });

    it("should handle notification service errors gracefully", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockRejectedValue(new Error("Service unavailable"));

      const result = await sendPublicationNotificationsForArtefact(baseParams);

      expect(result).toEqual({ success: false });
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Failed to send notifications:", {
        artefactId: "test-artefact-id",
        error: "Service unavailable"
      });

      consoleErrorSpy.mockRestore();
    });

    it("should dispatch list type notifications when locale is provided", async () => {
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: ["user-1", "user-2"]
      });

      await sendPublicationNotificationsForArtefact({ ...baseParams, locale: "en" });

      expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(
        expect.objectContaining({
          publicationId: "test-artefact-id",
          locationId: "123",
          locationName: "Test Court",
          listTypeId: 8,
          language: "ENGLISH"
        }),
        ["user-1", "user-2"]
      );
    });

    it("should include list type results in the returned totals", async () => {
      // Arrange
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 2,
        sent: 1,
        failed: 1,
        skipped: 0,
        errors: [],
        notifiedUserIds: ["user-1"]
      });
      vi.mocked(sendListTypePublicationNotifications).mockResolvedValue({
        totalSubscriptions: 3,
        sent: 2,
        failed: 0,
        skipped: 1,
        errors: [],
        notifiedUserIds: []
      });

      // Act
      const result = await sendPublicationNotificationsForArtefact({ ...baseParams, locale: "en" });

      // Assert
      expect(result).toEqual({ success: true, totalSubscriptions: 5, sent: 3, failed: 1, skipped: 1 });
    });

    it("should return only location and case totals when list type notifications throw", async () => {
      // Arrange
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 2,
        sent: 2,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });
      vi.mocked(sendListTypePublicationNotifications).mockRejectedValue(new Error("down"));

      // Act
      const result = await sendPublicationNotificationsForArtefact({ ...baseParams, locale: "en" });

      // Assert
      expect(result).toEqual({ success: true, totalSubscriptions: 2, sent: 2, failed: 0, skipped: 0 });
    });

    it("should map cy locale to WELSH for list type query", async () => {
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      await sendPublicationNotificationsForArtefact({ ...baseParams, locale: "cy" });

      expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(expect.objectContaining({ language: "WELSH" }), []);
    });

    it("should not dispatch list type notifications when locale is not provided", async () => {
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      await sendPublicationNotificationsForArtefact(baseParams);

      expect(sendListTypePublicationNotifications).not.toHaveBeenCalled();
    });

    it("should log list type notification errors without failing the overall result", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });
      vi.mocked(sendListTypePublicationNotifications).mockRejectedValue(new Error("List type service down"));

      const result = await sendPublicationNotificationsForArtefact({ ...baseParams, locale: "en" });

      expect(result.success).toBe(true);
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Failed to send list type notifications:", {
        artefactId: "test-artefact-id",
        error: "List type service down"
      });

      consoleErrorSpy.mockRestore();
    });

    it("should log list type notification errors with redacted emails when they contain errors", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });
      vi.mocked(sendListTypePublicationNotifications).mockResolvedValue({
        totalSubscriptions: 1,
        sent: 0,
        failed: 1,
        skipped: 0,
        errors: ["Failed for user@example.com"]
      });

      const result = await sendPublicationNotificationsForArtefact({ ...baseParams, locale: "en" });

      expect(result.success).toBe(true);
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] List type notification errors:", {
        count: 1,
        errors: ["Failed for [REDACTED_EMAIL]"]
      });

      consoleErrorSpy.mockRestore();
    });

    describe("flat-file publications", () => {
      const flatFileParams = {
        artefactId: "test-artefact-id",
        locationId: "123",
        listTypeId: 999,
        contentDate: new Date("2025-01-25"),
        locale: "en"
      };

      beforeEach(() => {
        vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      });

      it("should pass the flat file buffer and source file name to both notification functions", async () => {
        // Arrange
        const flatFileBuffer = Buffer.from("uploaded document");
        vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: true, sourceArtefactId: "hearing-list.pdf" } as any);
        vi.mocked(getFileBuffer).mockResolvedValue(flatFileBuffer);

        // Act
        const result = await sendPublicationNotificationsForArtefact(flatFileParams);

        // Assert
        const expectedFlatFile = { buffer: flatFileBuffer, fileName: "hearing-list.pdf" };
        expect(result.success).toBe(true);
        expect(prisma.artefact.findUnique).toHaveBeenCalledWith({
          where: { artefactId: "test-artefact-id" },
          select: { isFlatFile: true, sourceArtefactId: true }
        });
        expect(getFileBuffer).toHaveBeenCalledTimes(1);
        expect(getFileBuffer).toHaveBeenCalledWith("test-artefact-id");
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
          "test-artefact-id",
          expect.objectContaining({ flatFile: expectedFlatFile, jsonData: undefined })
        );
        expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(expect.objectContaining({ flatFile: expectedFlatFile }), []);
      });

      it("should not load a flat file for a JSON publication", async () => {
        // Arrange
        vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: false } as any);

        // Act
        await sendPublicationNotificationsForArtefact({ ...flatFileParams, jsonData: { courtLists: [] } });

        // Assert
        expect(getFileBuffer).not.toHaveBeenCalled();
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith("test-artefact-id", expect.objectContaining({ flatFile: undefined }));
        expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(expect.objectContaining({ flatFile: undefined }), []);
      });

      it.each([
        { description: "is null", sourceArtefactId: null },
        { description: "has no file extension", sourceArtefactId: "ABC123" }
      ])("should omit the file name when source_artefact_id $description", async ({ sourceArtefactId }) => {
        // Arrange
        const flatFileBuffer = Buffer.from("api ingested document");
        vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: true, sourceArtefactId } as any);
        vi.mocked(getFileBuffer).mockResolvedValue(flatFileBuffer);

        // Act
        await sendPublicationNotificationsForArtefact(flatFileParams);

        // Assert
        const { flatFile } = vi.mocked(sendLocationAndCaseSubscriptionNotifications).mock.calls[0][1];
        expect(flatFile).toEqual({ buffer: flatFileBuffer, fileName: undefined });
      });

      it("should send no subscription emails and log an error when the flat file blob is missing", async () => {
        // Arrange
        const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: true } as any);
        vi.mocked(getFileBuffer).mockResolvedValue(null);

        // Act
        const result = await sendPublicationNotificationsForArtefact(flatFileParams);

        // Assert
        expect(result).toEqual({ success: false });
        expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
        expect(sendListTypePublicationNotifications).not.toHaveBeenCalled();
        expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Flat file not found in blob storage, no subscription emails sent:", {
          artefactId: "test-artefact-id"
        });

        consoleErrorSpy.mockRestore();
      });

      it("should treat the publication as not a flat file when the artefact lookup fails", async () => {
        // Arrange
        const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(prisma.artefact.findUnique).mockRejectedValue(new Error("Database unavailable"));

        // Act
        const result = await sendPublicationNotificationsForArtefact(flatFileParams);

        // Assert
        expect(result.success).toBe(true);
        expect(getFileBuffer).not.toHaveBeenCalled();
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith("test-artefact-id", expect.objectContaining({ flatFile: undefined }));
        expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Artefact lookup failed, treating publication as not a flat file:", {
          artefactId: "test-artefact-id",
          error: "Database unavailable"
        });

        consoleErrorSpy.mockRestore();
      });

      it("should send flat-file notifications when processPublication is called without jsonData", async () => {
        // Arrange
        const flatFileBuffer = Buffer.from("api ingested document");
        vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: true, sourceArtefactId: "api-upload.docx" } as any);
        vi.mocked(getFileBuffer).mockResolvedValue(flatFileBuffer);

        // Act
        await processPublication({ ...flatFileParams, skipThirdPartyPush: true });

        // Assert
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
          "test-artefact-id",
          expect.objectContaining({ flatFile: { buffer: flatFileBuffer, fileName: "api-upload.docx" } })
        );
      });
    });
  });

  describe("processPublication", () => {
    const baseParams = {
      artefactId: "test-artefact-id",
      locationId: "123",
      listTypeId: 8,
      contentDate: new Date("2025-01-25"),
      locale: "en",
      jsonData: { courtLists: [] } as any,
      provenance: "MANUAL_UPLOAD"
    };

    it("should generate PDF and send notifications", async () => {
      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/pdf",
        sizeBytes: 2048
      });
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 5,
        sent: 5,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication(baseParams);

      expect(result).toEqual({
        pdfPath: "/path/to/pdf",
        pdfSizeBytes: 2048,
        notificationsSent: 5,
        notificationsFailed: 0
      });
    });

    it("should set excelPath for a Shape A list type when its Excel generator succeeds", async () => {
      const { generateCivilDailyCauseListPdf, generateCivilDailyCauseListExcel } = await import("@hmcts/civil-daily-cause-list");
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "CIVIL_DAILY_CAUSE_LIST" } as any);
      vi.mocked(generateCivilDailyCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/pdf", sizeBytes: 1024 });
      vi.mocked(generateCivilDailyCauseListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication(baseParams);

      expect(generateCivilDailyCauseListExcel).toHaveBeenCalled();
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
    });

    it("should not block PDF or notifications when the Excel generator throws", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { generateCivilDailyCauseListPdf, generateCivilDailyCauseListExcel } = await import("@hmcts/civil-daily-cause-list");
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "CIVIL_DAILY_CAUSE_LIST" } as any);
      vi.mocked(generateCivilDailyCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/pdf", sizeBytes: 1024 });
      vi.mocked(generateCivilDailyCauseListExcel).mockRejectedValue(new Error("Excel crash"));
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 3,
        sent: 3,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication(baseParams);

      expect(result.pdfPath).toBe("/path/to/pdf");
      expect(result.excelPath).toBeUndefined();
      expect(result.notificationsSent).toBe(3);

      consoleErrorSpy.mockRestore();
    });

    it("should set excelPath for an Upper Tribunal list type and pass it to notifications", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "UT_T_AND_CC_DAILY_HEARING_LIST" } as any);
      vi.mocked(generateUtccDailyHearingListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/utcc.pdf", sizeBytes: 1024 });
      vi.mocked(generateUtccDailyHearingListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 1,
        sent: 1,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      // Act
      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      // Assert
      expect(generateUtccDailyHearingListExcel).toHaveBeenCalledWith(
        expect.objectContaining({ artefactId: "test-artefact-id", locale: "en", listTypeName: "UT_T_AND_CC_DAILY_HEARING_LIST" })
      );
      expect(result.pdfPath).toBe("/path/to/utcc.pdf");
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "test-artefact-id",
        expect.objectContaining({ publicationId: "test-artefact-id", pdfFilePath: "/path/to/utcc.pdf", excelPath: "test-artefact-id.xlsx" })
      );
    });

    it("should still return pdfPath and send notifications when an Upper Tribunal Excel generator rejects", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "UT_IAC_JR_LONDON_DAILY_HEARING_LIST" } as any);
      vi.mocked(generateUtiacJrLondonDailyHearingListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/utiac-london.pdf",
        sizeBytes: 1024
      });
      vi.mocked(generateUtiacJrLondonDailyHearingListExcel).mockRejectedValue(new Error("Excel crash"));
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 2,
        sent: 2,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      // Act
      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      // Assert
      expect(result.pdfPath).toBe("/path/to/utiac-london.pdf");
      expect(result.excelPath).toBeUndefined();
      expect(result.notificationsSent).toBe(2);

      consoleErrorSpy.mockRestore();
    });

    it("should call extractAndStoreArtefactSearch when jsonData is provided", async () => {
      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/pdf",
        sizeBytes: 1024
      });
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });

      await processPublication(baseParams);

      expect(extractAndStoreArtefactSearch).toHaveBeenCalledWith("test-artefact-id", 8, baseParams.jsonData);
    });

    it("should not call extractAndStoreArtefactSearch when jsonData is not provided", async () => {
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });

      await processPublication({ ...baseParams, jsonData: undefined });

      expect(extractAndStoreArtefactSearch).not.toHaveBeenCalled();
    });

    it("should continue with PDF generation and notifications when extractAndStoreArtefactSearch fails", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      vi.mocked(extractAndStoreArtefactSearch).mockRejectedValue(new Error("Extraction failed"));
      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/pdf",
        sizeBytes: 1024
      });
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });

      const result = await processPublication(baseParams);

      expect(result.pdfPath).toBe("/path/to/pdf");
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Failed to extract artefact search data:", {
        artefactId: "test-artefact-id",
        error: "Extraction failed"
      });

      consoleErrorSpy.mockRestore();
    });

    it("should skip PDF generation when jsonData is not provided", async () => {
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({
        ...baseParams,
        jsonData: undefined
      });

      expect(generateCauseListPdf).not.toHaveBeenCalled();
      expect(result.pdfPath).toBeUndefined();
    });

    it("should skip notifications when skipNotifications is true", async () => {
      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/path/to/pdf",
        sizeBytes: 1024
      });

      const result = await processPublication({
        ...baseParams,
        skipNotifications: true
      });

      expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
      expect(result.notificationsSent).toBeUndefined();
      expect(result.pdfPath).toBe("/path/to/pdf");
    });

    it("should pass PDF path to notifications", async () => {
      vi.mocked(generateCauseListPdf).mockResolvedValue({
        success: true,
        pdfPath: "/generated/pdf/path",
        sizeBytes: 1024
      });
      vi.mocked(getLocationById).mockResolvedValue({
        id: 123,
        name: "Test Court",
        welshName: "Llys Prawf"
      });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 1,
        sent: 1,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      await processPublication(baseParams);

      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "test-artefact-id",
        expect.objectContaining({
          pdfFilePath: "/generated/pdf/path"
        })
      );
    });

    it("should call Excel generation for SJP public list types", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "SJP_PUBLIC_LIST", friendlyName: "SJP Public List" } as any);
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });

      await processPublication({ ...baseParams, listTypeId: 25 });

      expect(generateSjpPublicListExcel).toHaveBeenCalledWith(baseParams.jsonData, "en");
      expect(saveExcelFile).toHaveBeenCalledWith("test-artefact-id", expect.any(Buffer));
    });

    it("should call Excel generation for SJP press list types", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "SJP_PRESS_LIST", friendlyName: "SJP Press List" } as any);
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });

      await processPublication({ ...baseParams, listTypeId: 24 });

      expect(generateSjpPressListExcel).toHaveBeenCalledWith(baseParams.jsonData, "en");
      expect(saveExcelFile).toHaveBeenCalledWith("test-artefact-id", expect.any(Buffer));
    });

    it("should not call Excel generation for non-SJP list types", async () => {
      vi.mocked(generateCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/pdf", sizeBytes: 1024 });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });

      await processPublication(baseParams);

      expect(generateSjpPublicListExcel).not.toHaveBeenCalled();
      expect(generateSjpPressListExcel).not.toHaveBeenCalled();
    });

    it("passes isUpdate: false by default", async () => {
      await processPublication({ ...baseParams, skipNotifications: true });

      expect(mockSendThirdPartyPublications).toHaveBeenCalledWith(expect.objectContaining({ isUpdate: false }));
    });

    it("passes isUpdate: true when isUpdate is true in params", async () => {
      await processPublication({ ...baseParams, skipNotifications: true, isUpdate: true });

      expect(mockSendThirdPartyPublications).toHaveBeenCalledWith(expect.objectContaining({ isUpdate: true }));
    });

    it("skips notifications and third-party push but still generates the PDF when the list type is hidden", async () => {
      // Arrange
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      vi.mocked(isListTypeHidden).mockResolvedValue(true);
      vi.mocked(generateCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/hidden/publication.pdf", sizeBytes: 512 });

      // Act
      const result = await processPublication(baseParams);

      // Assert
      expect(isListTypeHidden).toHaveBeenCalledWith(8);
      expect(generateCauseListPdf).toHaveBeenCalled();
      expect(result.pdfPath).toBe("/hidden/publication.pdf");
      expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
      expect(sendListTypePublicationNotifications).not.toHaveBeenCalled();
      expect(mockSendThirdPartyPublications).not.toHaveBeenCalled();
      expect(mockSendPublicationToThirdParties).not.toHaveBeenCalled();
      expect(result.notificationsSent).toBeUndefined();
      expect(consoleLogSpy).toHaveBeenCalledWith(
        "[Publication] List type hidden; notifications and third-party push skipped",
        expect.objectContaining({ artefactId: "test-artefact-id", listTypeId: 8 })
      );
      consoleLogSpy.mockRestore();
    });

    it("sends notifications and third-party push when the list type is visible", async () => {
      // Arrange
      vi.mocked(isListTypeHidden).mockResolvedValue(false);
      vi.mocked(generateCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/visible/publication.pdf", sizeBytes: 512 });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });

      // Act
      await processPublication(baseParams);

      // Assert
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalled();
      expect(mockSendThirdPartyPublications).toHaveBeenCalled();
    });

    it("tracks both third-party pushes so shutdown waits for them", async () => {
      // Act
      await processPublication({ ...baseParams, skipNotifications: true });

      // Assert
      expect(mockTrackBackgroundTask).toHaveBeenCalledWith(expect.any(Promise), "thirdPartyPush artefactId=test-artefact-id");
      expect(mockTrackBackgroundTask).toHaveBeenCalledWith(expect.any(Promise), "thirdPartyOAuthFulfilment artefactId=test-artefact-id");
    });

    it("tracks the error-handled OAuth fulfilment so a failed push cannot reject the shutdown drain", async () => {
      // Arrange
      mockSendPublicationToThirdParties.mockRejectedValueOnce(new Error("OAuth token request failed"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      // Act
      await processPublication({ ...baseParams, skipNotifications: true });
      const trackedFulfilment = mockTrackBackgroundTask.mock.calls.find(([, description]) => description.startsWith("thirdPartyOAuthFulfilment"))?.[0];

      // Assert
      await expect(trackedFulfilment).resolves.toBeUndefined();
    });

    it("does not call sendThirdPartyPublications when skipThirdPartyPush is true", async () => {
      await processPublication({ ...baseParams, skipThirdPartyPush: true });

      expect(mockSendThirdPartyPublications).not.toHaveBeenCalled();
      expect(mockTrackBackgroundTask).not.toHaveBeenCalled();
    });

    describe("third-party file loading", () => {
      async function loadFilesFromPush(overrides: Partial<typeof baseParams> = {}) {
        await processPublication({ ...baseParams, skipNotifications: true, ...overrides });
        const [{ loadFiles }] = mockSendThirdPartyPublications.mock.calls[0];
        return loadFiles();
      }

      it("downloads the generated PDF from the publications container", async () => {
        const pdfBuffer = Buffer.from("%PDF-1.4");
        vi.mocked(generateCauseListPdf).mockResolvedValue({ success: true, pdfPath: "test-artefact-id.pdf", sizeBytes: 1024 });
        vi.mocked(downloadBlob).mockResolvedValue(pdfBuffer);

        const files = await loadFilesFromPush();

        expect(downloadBlob).toHaveBeenCalledWith("test-artefact-id.pdf", "publications");
        expect(files).toEqual({ pdf: pdfBuffer });
      });

      it("does not pass the PDF blob name through to the push", async () => {
        vi.mocked(generateCauseListPdf).mockResolvedValue({ success: true, pdfPath: "test-artefact-id.pdf", sizeBytes: 1024 });

        await processPublication({ ...baseParams, skipNotifications: true });

        expect(mockSendThirdPartyPublications.mock.calls[0][0]).not.toHaveProperty("pdfBlobName");
      });

      it("loads no files when no PDF was generated", async () => {
        const files = await loadFilesFromPush({ jsonData: undefined });

        expect(downloadBlob).not.toHaveBeenCalled();
        expect(files).toEqual({});
      });

      it("loads no files when the generated PDF is missing from blob storage", async () => {
        vi.mocked(generateCauseListPdf).mockResolvedValue({ success: true, pdfPath: "test-artefact-id.pdf", sizeBytes: 1024 });
        vi.mocked(downloadBlob).mockResolvedValue(null);

        const files = await loadFilesFromPush();

        expect(files).toEqual({});
      });

      it.each([{ sourceArtefactId: "hearing-list.xlsx" }, { sourceArtefactId: "hearing-list" }, { sourceArtefactId: null }])(
        "loads the flat file buffer alone when sourceArtefactId is $sourceArtefactId",
        async ({ sourceArtefactId }) => {
          // Arrange
          const fileBuffer = Buffer.from("xlsx bytes");
          vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: true, sourceArtefactId } as any);
          vi.mocked(getFileBuffer).mockResolvedValue(fileBuffer);

          // Act
          const files = await loadFilesFromPush();

          // Assert
          expect(files).toEqual({ flatFile: fileBuffer });
          expect(downloadBlob).not.toHaveBeenCalled();
        }
      );

      it("resolves null when a flat file is missing from blob storage", async () => {
        vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ isFlatFile: true, sourceArtefactId: "hearing-list.xlsx" } as any);
        vi.mocked(getFileBuffer).mockResolvedValue(null);

        const files = await loadFilesFromPush();

        expect(files).toBeNull();
      });
    });

    describe("pushPublicationToThirdParties", () => {
      const pushParams = {
        artefactId: "test-artefact-id",
        locationId: "123",
        listTypeId: 8,
        contentDate: new Date("2025-01-25"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        provenance: "MANUAL_UPLOAD",
        isUpdate: false,
        jsonData: { courtLists: [] },
        pdfBlobName: "test-artefact-id.pdf"
      };

      it("does not read the artefact row itself, so a skipped push costs no query", async () => {
        // Act
        const outcome = await pushPublicationToThirdParties(pushParams);

        // Assert
        expect(outcome).toBe("sent");
        expect(mockFindArtefactPushFields).not.toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).toHaveBeenCalledWith(
          expect.objectContaining({ artefactId: "test-artefact-id", loadArtefactFields: expect.any(Function) })
        );
      });

      it("gives the push a loader that reads the artefact's type and sourceArtefactId", async () => {
        // Arrange
        mockFindArtefactPushFields.mockResolvedValue({ type: "GENERAL_PUBLICATION", sourceArtefactId: "upload-1" });
        await pushPublicationToThirdParties(pushParams);
        const [{ loadArtefactFields }] = mockSendThirdPartyPublications.mock.calls[0];

        // Act
        const fields = await loadArtefactFields();

        // Assert
        expect(mockFindArtefactPushFields).toHaveBeenCalledWith("test-artefact-id");
        expect(fields).toEqual({ type: "GENERAL_PUBLICATION", sourceArtefactId: "upload-1" });
      });

      it("gives the push a loader that resolves null when the artefact row is missing", async () => {
        // Arrange
        mockFindArtefactPushFields.mockResolvedValue(null);
        await pushPublicationToThirdParties(pushParams);
        const [{ loadArtefactFields }] = mockSendThirdPartyPublications.mock.calls[0];

        // Act
        const fields = await loadArtefactFields();

        // Assert
        expect(fields).toBeNull();
      });
    });

    it("logs error when sendThirdPartyPublications rejects", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockSendThirdPartyPublications.mockRejectedValue(new Error("Third-party service down"));

      await processPublication({ ...baseParams, skipNotifications: true, jsonData: undefined });
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Third-party push failed:", expect.any(Error));
      consoleErrorSpy.mockRestore();
    });

    it("should call sendPublicationToThirdParties with the artefact, update flag, payload and log prefix", async () => {
      // Act
      await processPublication({ ...baseParams, skipNotifications: true, isUpdate: true, logPrefix: "[Test]" });

      // Assert
      expect(mockSendPublicationToThirdParties).toHaveBeenCalledWith({
        artefactId: baseParams.artefactId,
        isUpdate: true,
        jsonData: baseParams.jsonData,
        logPrefix: "[Test]"
      });
    });

    it("should not call sendPublicationToThirdParties when skipThirdPartyPush is true", async () => {
      // Act
      await processPublication({ ...baseParams, skipThirdPartyPush: true });

      // Assert
      expect(mockSendPublicationToThirdParties).not.toHaveBeenCalled();
    });

    it("should log and still resolve when sendPublicationToThirdParties rejects", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockSendPublicationToThirdParties.mockRejectedValue(new Error("OAuth fulfilment down"));

      // Act
      const result = processPublication({ ...baseParams, skipNotifications: true, jsonData: undefined });

      // Assert
      await expect(result).resolves.toBeDefined();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Third-party OAuth fulfilment failed:", {
        artefactId: baseParams.artefactId,
        error: "OAuth fulfilment down"
      });
      consoleErrorSpy.mockRestore();
    });

    describe("upload subscription triggers", () => {
      const NOW = new Date("2026-01-15T10:00:00.000Z");

      beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(NOW);
        vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
        vi.mocked(generateCauseListPdf).mockResolvedValue({ success: true, pdfPath: "test-artefact-id.pdf", sizeBytes: 1024 });
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it("should send email and push to third parties when the publication is displayable today", async () => {
        // Arrange
        const params = { ...baseParams, displayFrom: new Date("2026-01-15T00:00:00.000Z"), displayTo: new Date("2026-01-15T00:00:00.000Z") };

        // Act
        await processPublication(params);

        // Assert
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).toHaveBeenCalled();
        expect(vi.mocked(prisma.listType.findUnique).mock.calls.filter(([args]) => args.select?.name)).toHaveLength(1);
      });

      it("should generate the PDF but notify nobody when displayFrom is tomorrow", async () => {
        // Arrange
        const consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
        const params = { ...baseParams, displayFrom: new Date("2026-01-16T00:00:00.000Z") };

        // Act
        const result = await processPublication(params);

        // Assert
        expect(result.pdfPath).toBe("test-artefact-id.pdf");
        expect(result.notificationsSent).toBeUndefined();
        expect(getLocationById).not.toHaveBeenCalled();
        expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).not.toHaveBeenCalled();
        expect(consoleInfoSpy).toHaveBeenCalledWith("[Publication] Subscription notifications not sent at upload:", {
          artefactId: "test-artefact-id",
          listTypeName: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
          reason: "FUTURE_DISPLAY_FROM",
          email: false,
          thirdParty: false
        });
        consoleInfoSpy.mockRestore();
      });

      it("should notify nobody when displayTo is before today", async () => {
        // Arrange
        const consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
        const params = { ...baseParams, displayFrom: new Date("2026-01-10T00:00:00.000Z"), displayTo: new Date("2026-01-14T00:00:00.000Z") };

        // Act
        const result = await processPublication(params);

        // Assert
        expect(result.pdfPath).toBe("test-artefact-id.pdf");
        expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).not.toHaveBeenCalled();
        expect(consoleInfoSpy).toHaveBeenCalledWith(
          "[Publication] Subscription notifications not sent at upload:",
          expect.objectContaining({ reason: "EXPIRED", email: false, thirdParty: false })
        );
        consoleInfoSpy.mockRestore();
      });

      it("should skip email but push to third parties for a scheduled list type flat file, resolving the name by lookup", async () => {
        // Arrange
        const consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
        vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY" } as any);
        const params = { ...baseParams, listTypeId: 999, jsonData: undefined, displayFrom: new Date("2026-01-15T00:00:00.000Z") };

        // Act
        const result = await processPublication(params);

        // Assert
        expect(prisma.listType.findUnique).toHaveBeenCalledWith({ where: { id: 999 }, select: { name: true } });
        expect(result.notificationsSent).toBeUndefined();
        expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
        expect(sendListTypePublicationNotifications).not.toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).toHaveBeenCalledWith(expect.objectContaining({ artefactId: "test-artefact-id" }));
        expect(consoleInfoSpy).toHaveBeenCalledWith(
          "[Publication] Subscription notifications not sent at upload:",
          expect.objectContaining({ listTypeName: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY", reason: "SCHEDULED_LIST_TYPE", email: false, thirdParty: true })
        );
        consoleInfoSpy.mockRestore();
      });

      it("should skip email but still push to third parties when the list type lookup fails", async () => {
        // Arrange
        const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "info").mockImplementation(() => {});
        vi.mocked(prisma.listType.findUnique).mockRejectedValue(new Error("DB down"));
        const params = { ...baseParams, jsonData: undefined };

        // Act
        await processPublication(params);

        // Assert
        expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).toHaveBeenCalled();
        expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] List type lookup failed, no subscription emails sent at upload:", {
          artefactId: "test-artefact-id",
          listTypeId: 8,
          error: "DB down"
        });
        consoleErrorSpy.mockRestore();
      });

      it("should skip email when the list type does not exist", async () => {
        // Arrange
        const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "info").mockImplementation(() => {});
        vi.mocked(prisma.listType.findUnique).mockResolvedValue(null);
        const params = { ...baseParams, jsonData: undefined };

        // Act
        await processPublication(params);

        // Assert
        expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).toHaveBeenCalled();
        expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] List type not found, no subscription emails sent at upload:", {
          artefactId: "test-artefact-id",
          listTypeId: 8
        });
        consoleErrorSpy.mockRestore();
      });

      it("should not push to third parties when the list type lookup fails for an expired publication", async () => {
        // Arrange
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "info").mockImplementation(() => {});
        vi.mocked(prisma.listType.findUnique).mockRejectedValue(new Error("DB down"));
        const params = { ...baseParams, jsonData: undefined, displayTo: new Date("2026-01-14T00:00:00.000Z") };

        // Act
        await processPublication(params);

        // Assert
        expect(sendLocationAndCaseSubscriptionNotifications).not.toHaveBeenCalled();
        expect(mockSendThirdPartyPublications).not.toHaveBeenCalled();
      });
    });

    it("should call Excel generator for MAGISTRATES_PUBLIC_LIST and derive excelPath", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(generateMagistratesPublicListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/mpl.pdf", sizeBytes: 1024 });
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      expect(generateMagistratesPublicListExcel).toHaveBeenCalledWith(
        expect.objectContaining({ artefactId: "test-artefact-id", listTypeName: "MAGISTRATES_PUBLIC_LIST" })
      );
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
      expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ publicationId: "test-artefact-id", pdfFilePath: "/path/to/mpl.pdf" }),
        expect.anything()
      );
    });

    it("should call Excel generator for MAGISTRATES_STANDARD_LIST and derive excelPath", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_STANDARD_LIST", friendlyName: "Magistrates Standard List" } as any);
      vi.mocked(generateMagistratesStandardListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/msl.pdf", sizeBytes: 1024 });
      vi.mocked(generateMagistratesStandardListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      expect(generateMagistratesStandardListExcel).toHaveBeenCalledWith(
        expect.objectContaining({ artefactId: "test-artefact-id", listTypeName: "MAGISTRATES_STANDARD_LIST" })
      );
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
      expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ publicationId: "test-artefact-id", pdfFilePath: "/path/to/msl.pdf" }),
        expect.anything()
      );
    });

    it("should skip PDF generation but still generate Excel when source payload exceeds the PDF limit only", async () => {
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      // ~3MB source: over the 2MB PDF gate, under the 10MB Excel gate
      const oversizedForPdf = { big: "x".repeat(3 * 1024 * 1024) };

      const result = await processPublication({ ...baseParams, listTypeId: 999, jsonData: oversizedForPdf });

      expect(generateMagistratesPublicListPdf).not.toHaveBeenCalled();
      expect(result.pdfPath).toBeUndefined();
      expect(generateMagistratesPublicListExcel).toHaveBeenCalled();
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
      expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining("PDF skipped generation: source payload"), { artefactId: "test-artefact-id" });
      consoleLogSpy.mockRestore();
    });

    it("should skip PDF generation when the received payload size exceeds the PDF limit even if the minified jsonData is small", async () => {
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999, payloadSizeBytes: 300 * 1024 });

      expect(generateMagistratesPublicListPdf).not.toHaveBeenCalled();
      expect(result.pdfPath).toBeUndefined();
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith("test-artefact-id", expect.objectContaining({ payloadSizeBytes: 300 * 1024 }));
      consoleLogSpy.mockRestore();
    });

    it("should delete the previous PDF and Excel before regenerating on an update", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(generateMagistratesPublicListPdf).mockResolvedValue({ success: true, pdfPath: "test-artefact-id.pdf", sizeBytes: 1024 });
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999, isUpdate: true });

      expect(deleteBlob).toHaveBeenCalledWith("test-artefact-id.pdf", "publications");
      expect(deleteBlob).toHaveBeenCalledWith("test-artefact-id.xlsx", "publications");
      const lastDeleteOrder = Math.max(...vi.mocked(deleteBlob).mock.invocationCallOrder);
      expect(lastDeleteOrder).toBeLessThan(vi.mocked(generateMagistratesPublicListPdf).mock.invocationCallOrder[0]);
      expect(lastDeleteOrder).toBeLessThan(vi.mocked(generateMagistratesPublicListExcel).mock.invocationCallOrder[0]);
      expect(result.pdfPath).toBe("test-artefact-id.pdf");
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
    });

    it("should delete the previous PDF and Excel on an update that skips PDF generation", async () => {
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      await processPublication({ ...baseParams, listTypeId: 999, payloadSizeBytes: 300 * 1024, isUpdate: true });

      expect(generateMagistratesPublicListPdf).not.toHaveBeenCalled();
      expect(deleteBlob).toHaveBeenCalledWith("test-artefact-id.pdf", "publications");
      expect(deleteBlob).toHaveBeenCalledWith("test-artefact-id.xlsx", "publications");
      consoleLogSpy.mockRestore();
    });

    it("should not delete any files when the publication is not an update", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(generateMagistratesPublicListPdf).mockResolvedValue({ success: true, pdfPath: "test-artefact-id.pdf", sizeBytes: 1024 });
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      await processPublication({ ...baseParams, listTypeId: 999, isUpdate: false });

      expect(deleteBlob).not.toHaveBeenCalled();
    });

    it("should log and continue processing when deleting a previous file fails", async () => {
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(deleteBlob).mockRejectedValueOnce(new Error("Blob service unavailable"));
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 1,
        sent: 1,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999, payloadSizeBytes: 300 * 1024, isUpdate: true });

      expect(result.notificationsSent).toBe(1);
      expect(deleteBlob).toHaveBeenCalledTimes(2);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Failed to delete previous publication file"),
        expect.objectContaining({ artefactId: "test-artefact-id", blobName: "test-artefact-id.pdf" })
      );
      consoleLogSpy.mockRestore();
      consoleErrorSpy.mockRestore();
    });

    it("should skip both PDF and Excel generation when source payload exceeds the Excel limit and still send notifications", async () => {
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 3,
        sent: 3,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      // ~11MB source: over both the PDF and Excel gates
      const oversizedForExcel = { big: "x".repeat(11 * 1024 * 1024) };

      const result = await processPublication({ ...baseParams, listTypeId: 999, jsonData: oversizedForExcel });

      expect(generateMagistratesPublicListPdf).not.toHaveBeenCalled();
      expect(generateMagistratesPublicListExcel).not.toHaveBeenCalled();
      expect(result.pdfPath).toBeUndefined();
      expect(result.excelPath).toBeUndefined();
      expect(result.notificationsSent).toBe(3);
      expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining("Excel skipped generation: source payload"), { artefactId: "test-artefact-id" });
      consoleLogSpy.mockRestore();
    });

    it("should generate both PDF and Excel when source payload is within both limits", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(generateMagistratesPublicListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/mpl.pdf", sizeBytes: 1024 });
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      expect(generateMagistratesPublicListPdf).toHaveBeenCalled();
      expect(generateMagistratesPublicListExcel).toHaveBeenCalled();
      expect(result.pdfPath).toBe("/path/to/mpl.pdf");
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
    });

    it("should not fail when Excel generation returns an error", async () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MAGISTRATES_PUBLIC_LIST", friendlyName: "Magistrates Public List" } as any);
      vi.mocked(generateMagistratesPublicListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/mpl.pdf", sizeBytes: 1024 });
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: false, error: "Excel generation failed" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      expect(result.pdfPath).toBe("/path/to/mpl.pdf");
      expect(result.excelPath).toBeUndefined();
      consoleWarnSpy.mockRestore();
    });

    it("should call Excel generator for CROWN_DAILY_PDDA_LIST and derive excelPath", async () => {
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "CROWN_DAILY_PDDA_LIST", friendlyName: "Crown Daily List" } as any);
      vi.mocked(generateCrownDailyListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/crown-daily.pdf", sizeBytes: 1024 });
      vi.mocked(generateCrownDailyListExcel).mockResolvedValue({ success: true, excelPath: "test-artefact-id.xlsx" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      expect(generateCrownDailyListExcel).toHaveBeenCalledWith(
        expect.objectContaining({ artefactId: "test-artefact-id", listTypeName: "CROWN_DAILY_PDDA_LIST" })
      );
      expect(result.excelPath).toBe("test-artefact-id.xlsx");
    });

    it("should still complete with the PDF path when a Crown Excel generator reports failure", async () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "CROWN_FIRM_PDDA_LIST", friendlyName: "Crown Firm List" } as any);
      vi.mocked(generateCrownFirmListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/crown-firm.pdf", sizeBytes: 1024 });
      vi.mocked(generateCrownFirmListExcel).mockResolvedValue({ success: false, error: "Excel generation failed" });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValue({
        totalSubscriptions: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        notifiedUserIds: []
      });

      const result = await processPublication({ ...baseParams, listTypeId: 999 });

      expect(result.pdfPath).toBe("/path/to/crown-firm.pdf");
      expect(result.excelPath).toBeUndefined();
      consoleWarnSpy.mockRestore();
    });
  });

  describe("listTypeHasExcel", () => {
    it.each([
      "CROWN_DAILY_PDDA_LIST",
      "CROWN_FIRM_PDDA_LIST",
      "CROWN_ADVANCE_PDDA_LIST",
      "CIVIL_DAILY_CAUSE_LIST",
      "FAMILY_DAILY_CAUSE_LIST",
      "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST"
    ])("should return true for %s", (listTypeName) => {
      expect(listTypeHasExcel(listTypeName)).toBe(true);
    });

    it("should return false for a list type without an Excel generator", () => {
      expect(listTypeHasExcel("COP_DAILY_CAUSE_LIST")).toBe(false);
    });

    it.each([
      "UT_T_AND_CC_DAILY_HEARING_LIST",
      "UT_LC_DAILY_HEARING_LIST",
      "UT_AAC_DAILY_HEARING_LIST",
      "UT_IAC_STATUTORY_APPEALS_DAILY_HEARING_LIST",
      "UT_IAC_JR_LONDON_DAILY_HEARING_LIST",
      "UT_IAC_JR_LEEDS_DAILY_HEARING_LIST",
      "UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST",
      "UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST",
      "UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST"
    ])("should return true for the Upper Tribunal list type %s", (listTypeName) => {
      // Act
      const result = listTypeHasExcel(listTypeName);

      // Assert
      expect(result).toBe(true);
    });

    it("should return false when listTypeName is undefined", () => {
      expect(listTypeHasExcel(undefined)).toBe(false);
    });
  });

  describe("generatePublicationExcel", () => {
    it("should return empty result for unsupported list type name", async () => {
      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "UNSUPPORTED_LIST_TYPE",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(result).toEqual({});
    });

    it("should return hasExcel for MAGISTRATES_PUBLIC_LIST when generator succeeds", async () => {
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: true, excelPath: "abc.xlsx" });

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "MAGISTRATES_PUBLIC_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(result).toEqual({ hasExcel: true });
    });

    it("should return hasExcel for MAGISTRATES_STANDARD_LIST when generator succeeds", async () => {
      vi.mocked(generateMagistratesStandardListExcel).mockResolvedValue({ success: true, excelPath: "def.xlsx" });

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "MAGISTRATES_STANDARD_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(result).toEqual({ hasExcel: true });
    });

    it("should return hasExcel for CROWN_DAILY_PDDA_LIST when generator succeeds", async () => {
      vi.mocked(generateCrownDailyListExcel).mockResolvedValue({ success: true, excelPath: "crown-daily.xlsx" });

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "CROWN_DAILY_PDDA_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(generateCrownDailyListExcel).toHaveBeenCalledWith(expect.objectContaining({ artefactId: "test-id", listTypeName: "CROWN_DAILY_PDDA_LIST" }));
      expect(result).toEqual({ hasExcel: true });
    });

    it("should return hasExcel for CROWN_FIRM_PDDA_LIST when generator succeeds", async () => {
      vi.mocked(generateCrownFirmListExcel).mockResolvedValue({ success: true, excelPath: "crown-firm.xlsx" });

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "CROWN_FIRM_PDDA_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(generateCrownFirmListExcel).toHaveBeenCalledWith(expect.objectContaining({ artefactId: "test-id", listTypeName: "CROWN_FIRM_PDDA_LIST" }));
      expect(result).toEqual({ hasExcel: true });
    });

    it("should return hasExcel for CROWN_ADVANCE_PDDA_LIST when generator succeeds", async () => {
      vi.mocked(generateCrownAdvanceListExcel).mockResolvedValue({ success: true, excelPath: "crown-advance.xlsx" });

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "CROWN_ADVANCE_PDDA_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(generateCrownAdvanceListExcel).toHaveBeenCalledWith(expect.objectContaining({ artefactId: "test-id", listTypeName: "CROWN_ADVANCE_PDDA_LIST" }));
      expect(result).toEqual({ hasExcel: true });
    });

    it.each([
      ["UT_T_AND_CC_DAILY_HEARING_LIST", generateUtccDailyHearingListExcel],
      ["UT_LC_DAILY_HEARING_LIST", generateUtlcDailyHearingListExcel],
      ["UT_AAC_DAILY_HEARING_LIST", generateUtaacDailyHearingListExcel],
      ["UT_IAC_STATUTORY_APPEALS_DAILY_HEARING_LIST", generateUtiacStatutoryAppealDailyHearingListExcel],
      ["UT_IAC_JR_LONDON_DAILY_HEARING_LIST", generateUtiacJrLondonDailyHearingListExcel],
      ["UT_IAC_JR_LEEDS_DAILY_HEARING_LIST", generateUtiacJrDailyHearingListExcel],
      ["UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST", generateUtiacJrDailyHearingListExcel],
      ["UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST", generateUtiacJrDailyHearingListExcel],
      ["UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST", generateUtiacJrDailyHearingListExcel]
    ])("should return hasExcel for %s using its Upper Tribunal Excel generator", async (listTypeName, generator) => {
      vi.mocked(generator).mockResolvedValue({ success: true, excelPath: "test-id.xlsx" });

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName,
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(generator).toHaveBeenCalledWith(expect.objectContaining({ artefactId: "test-id", listTypeName }));
      expect(result).toEqual({ hasExcel: true });
    });

    it("should return empty result and log warning when generator reports failure", async () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(generateMagistratesPublicListExcel).mockResolvedValue({ success: false, error: "Something went wrong" });

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "MAGISTRATES_PUBLIC_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(result).toEqual({});
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", { artefactId: "test-id", error: "Something went wrong" });
      consoleWarnSpy.mockRestore();
    });

    it("should return empty result and log error when generator throws", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(generateMagistratesPublicListExcel).mockRejectedValue(new Error("Crash"));

      const result = await generatePublicationExcel({
        artefactId: "test-id",
        listTypeName: "MAGISTRATES_PUBLIC_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(result).toEqual({});
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Excel generation error:", { artefactId: "test-id", error: "Crash" });
      consoleErrorSpy.mockRestore();
    });

    it("should return hasExcel for SJP_PUBLIC_LIST when generator succeeds", async () => {
      const { generateSjpPublicListExcel, saveExcelFile } = await import("@hmcts/excel-generation");
      vi.mocked(generateSjpPublicListExcel).mockResolvedValue(Buffer.from("xlsx"));
      vi.mocked(saveExcelFile).mockResolvedValue(undefined);

      const result = await generatePublicationExcel({
        artefactId: "sjp-id",
        listTypeName: "SJP_PUBLIC_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(result).toEqual({ hasExcel: true });
    });

    it("should return empty result when SJP_PUBLIC_LIST adapter throws", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { generateSjpPublicListExcel } = await import("@hmcts/excel-generation");
      vi.mocked(generateSjpPublicListExcel).mockRejectedValue(new Error("SJP crash"));

      const result = await generatePublicationExcel({
        artefactId: "sjp-id",
        listTypeName: "SJP_PUBLIC_LIST",
        contentDate: new Date(),
        locale: "en",
        locationId: "123",
        jsonData: {}
      });

      expect(result).toEqual({});
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Excel generation error:", { artefactId: "sjp-id", error: "SJP crash" });
      consoleErrorSpy.mockRestore();
    });
  });

  describe("generatePublicationExcel", () => {
    beforeEach(() => {
      vi.mocked(generateSjpPublicListExcel).mockResolvedValue(Buffer.from("public-excel"));
      vi.mocked(generateSjpPressListExcel).mockResolvedValue(Buffer.from("press-excel"));
      vi.mocked(saveExcelFile).mockResolvedValue(undefined);
    });

    it("should generate and save Excel for SJP_PUBLIC_LIST", async () => {
      await generatePublicationExcel({ artefactId: "artefact-1", listTypeName: "SJP_PUBLIC_LIST", jsonData: { courtLists: [] } });

      expect(generateSjpPublicListExcel).toHaveBeenCalledWith({ courtLists: [] }, "en");
      expect(saveExcelFile).toHaveBeenCalledWith("artefact-1", expect.any(Buffer));
    });

    it("should generate and save Excel for SJP_DELTA_PUBLIC_LIST", async () => {
      await generatePublicationExcel({ artefactId: "artefact-2", listTypeName: "SJP_DELTA_PUBLIC_LIST", jsonData: { courtLists: [] } });

      expect(generateSjpPublicListExcel).toHaveBeenCalledWith({ courtLists: [] }, "en");
      expect(saveExcelFile).toHaveBeenCalledWith("artefact-2", expect.any(Buffer));
    });

    it("should generate Welsh Excel when locale is cy", async () => {
      await generatePublicationExcel({ artefactId: "artefact-cy", listTypeName: "SJP_PUBLIC_LIST", jsonData: { courtLists: [] }, locale: "cy" });

      expect(generateSjpPublicListExcel).toHaveBeenCalledWith({ courtLists: [] }, "cy");
    });

    it("should generate and save Excel for SJP_PRESS_LIST", async () => {
      await generatePublicationExcel({ artefactId: "artefact-3", listTypeName: "SJP_PRESS_LIST", jsonData: { courtLists: [] } });

      expect(generateSjpPressListExcel).toHaveBeenCalledWith({ courtLists: [] }, "en");
      expect(saveExcelFile).toHaveBeenCalledWith("artefact-3", expect.any(Buffer));
    });

    it("should generate and save Excel for SJP_DELTA_PRESS_LIST", async () => {
      await generatePublicationExcel({ artefactId: "artefact-4", listTypeName: "SJP_DELTA_PRESS_LIST", jsonData: { courtLists: [] } });

      expect(generateSjpPressListExcel).toHaveBeenCalledWith({ courtLists: [] }, "en");
      expect(saveExcelFile).toHaveBeenCalledWith("artefact-4", expect.any(Buffer));
    });

    it("should not generate Excel for non-SJP list types", async () => {
      await generatePublicationExcel({ artefactId: "artefact-5", listTypeName: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST", jsonData: { courtLists: [] } });

      expect(generateSjpPublicListExcel).not.toHaveBeenCalled();
      expect(generateSjpPressListExcel).not.toHaveBeenCalled();
      expect(saveExcelFile).not.toHaveBeenCalled();
    });

    it("should log error but not throw when Excel generation fails", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(generateSjpPublicListExcel).mockRejectedValue(new Error("Excel generation failed"));

      await generatePublicationExcel({ artefactId: "artefact-6", listTypeName: "SJP_PUBLIC_LIST", jsonData: { courtLists: [] } });

      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Excel generation error:", {
        artefactId: "artefact-6",
        error: "Excel generation failed"
      });
      consoleErrorSpy.mockRestore();
    });

    it("should not generate Excel for unknown list type", async () => {
      await generatePublicationExcel({ artefactId: "artefact-7", listTypeName: "UNKNOWN_LIST_TYPE", jsonData: { courtLists: [] } });

      expect(generateSjpPublicListExcel).not.toHaveBeenCalled();
      expect(generateSjpPressListExcel).not.toHaveBeenCalled();
      expect(saveExcelFile).not.toHaveBeenCalled();
    });
  });

  describe("uploaded Excel for RCJ lists", () => {
    const RCJ_STANDARD_LIST_TYPES = [
      "CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST",
      "COUNTY_COURT_LONDON_CIVIL_DAILY_CAUSE_LIST",
      "COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST",
      "FAMILY_DIVISION_HIGH_COURT_DAILY_CAUSE_LIST",
      "KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST",
      "KINGS_BENCH_MASTERS_DAILY_CAUSE_LIST",
      "MAYOR_AND_CITY_CIVIL_DAILY_CAUSE_LIST",
      "SENIOR_COURTS_COSTS_OFFICE_DAILY_CAUSE_LIST"
    ];
    const RCJ_LIST_TYPES: [string, (buffer: Buffer, locale: string) => Promise<Buffer>][] = [
      ...RCJ_STANDARD_LIST_TYPES.map((name): [string, typeof reformatRcjStandardDailyCauseListExcel] => [name, reformatRcjStandardDailyCauseListExcel]),
      ["LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", reformatLondonAdministrativeCourtDailyCauseListExcel],
      ["COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", reformatCourtOfAppealCivilDailyCauseListExcel]
    ];
    const uploadedExcel = Buffer.from("uploaded-excel");
    const reformattedExcel = Buffer.from("reformatted-excel");
    const excelParams = {
      artefactId: "rcj-artefact",
      contentDate: new Date("2025-01-25"),
      locale: "cy",
      locationId: "123",
      jsonData: [{ venue: "Court 1" }]
    };

    beforeEach(() => {
      vi.mocked(reformatRcjStandardDailyCauseListExcel).mockResolvedValue(reformattedExcel);
      vi.mocked(reformatLondonAdministrativeCourtDailyCauseListExcel).mockResolvedValue(reformattedExcel);
      vi.mocked(reformatCourtOfAppealCivilDailyCauseListExcel).mockResolvedValue(reformattedExcel);
      vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: "rcj-artefact.xlsx" });
      vi.mocked(deleteBlob).mockResolvedValue(undefined);
    });

    it("should register all 10 RCJ list types", () => {
      // Assert
      expect(RCJ_LIST_TYPES).toHaveLength(10);
      for (const [listTypeName] of RCJ_LIST_TYPES) {
        expect(listTypeHasExcel(listTypeName)).toBe(true);
      }
    });

    it.each(RCJ_LIST_TYPES)("should reformat and save the uploaded Excel for %s", async (listTypeName, reformatter) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName, uploadedExcel });

      // Assert
      expect(reformatter).toHaveBeenCalledWith(uploadedExcel, "cy");
      expect(saveExcelToStorage).toHaveBeenCalledWith("rcj-artefact", reformattedExcel);
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({ hasExcel: true });
    });

    it.each(RCJ_LIST_TYPES)("should delete any stale Excel and store none when %s has no uploaded Excel", async (listTypeName, reformatter) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("rcj-artefact.xlsx", "publications");
      expect(reformatter).not.toHaveBeenCalled();
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(result).toEqual({});
    });

    it("should delete the stale Excel and log a warning when reformatting fails", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(reformatRcjStandardDailyCauseListExcel).mockRejectedValue(new Error("Corrupt workbook"));

      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName: "KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST", uploadedExcel });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("rcj-artefact.xlsx", "publications");
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", { artefactId: "rcj-artefact", error: "Corrupt workbook" });
      expect(result).toEqual({});
      consoleWarnSpy.mockRestore();
    });

    it("should delete the stale Excel when saving fails", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(saveExcelToStorage).mockRejectedValue("Upload failed");

      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName: "LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", uploadedExcel });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("rcj-artefact.xlsx", "publications");
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", { artefactId: "rcj-artefact", error: "Upload failed" });
      expect(result).toEqual({});
      consoleWarnSpy.mockRestore();
    });

    it("should log an error and return no Excel when deleting the stale Excel fails", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(deleteBlob).mockRejectedValue(new Error("Storage unavailable"));

      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName: "COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST" });

      // Assert
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Excel generation error:", { artefactId: "rcj-artefact", error: "Storage unavailable" });
      expect(result).toEqual({});
      consoleErrorSpy.mockRestore();
    });

    it("should not store an Excel for a list without an Excel generator given an uploaded Excel", async () => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName: "UNKNOWN_LIST_TYPE", uploadedExcel });

      // Assert
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({});
    });

    it("should pass the uploaded Excel through processPublication and set excelPath", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST" } as any);
      vi.mocked(generateRcjStandardDailyCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/kb.pdf", sizeBytes: 1024 });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

      // Assert
      expect(reformatRcjStandardDailyCauseListExcel).toHaveBeenCalledWith(uploadedExcel, "en");
      expect(result.pdfPath).toBe("/path/to/kb.pdf");
      expect(result.excelPath).toBe("rcj-artefact.xlsx");
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "rcj-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/kb.pdf", excelPath: "rcj-artefact.xlsx" })
      );
    });

    it("should delete the stale Excel and notify with the PDF only when an RCJ list is published without an upload", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST" } as any);
      vi.mocked(generateRcjStandardDailyCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/kb.pdf", sizeBytes: 1024 });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en" });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("rcj-artefact.xlsx", "publications");
      expect(reformatRcjStandardDailyCauseListExcel).not.toHaveBeenCalled();
      expect(generateSscsDailyHearingListExcel).not.toHaveBeenCalled();
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(result.excelPath).toBeUndefined();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "rcj-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/kb.pdf", excelPath: undefined })
      );
    });

    it("should still generate the PDF and notify without an Excel when reformatting fails in processPublication", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST" } as any);
      vi.mocked(generateRcjStandardDailyCauseListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/kb.pdf", sizeBytes: 1024 });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" });
      vi.mocked(reformatRcjStandardDailyCauseListExcel).mockRejectedValue(new Error("Corrupt workbook"));

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

      // Assert
      expect(result.pdfPath).toBe("/path/to/kb.pdf");
      expect(result.excelPath).toBeUndefined();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalled();
      consoleWarnSpy.mockRestore();
    });
  });

  describe("Excel for SSCS lists", () => {
    const SSCS_LIST_TYPES = listTypeData.filter((listType) => /^sscs-.+-daily-hearing-list$/.test(listType.urlPath ?? "")).map((listType) => listType.name);
    const uploadedExcel = Buffer.from("uploaded-sscs-excel");
    const reformattedExcel = Buffer.from("reformatted-sscs-excel");
    const excelParams = {
      artefactId: "sscs-artefact",
      contentDate: new Date("2025-01-25"),
      locale: "cy",
      locationId: "123",
      jsonData: [{ venue: "Liverpool Tribunal" }]
    };

    beforeEach(() => {
      vi.mocked(reformatSscsDailyHearingListExcel).mockResolvedValue(reformattedExcel);
      vi.mocked(generateSscsDailyHearingListExcel).mockResolvedValue({ success: true, excelPath: "sscs-artefact.xlsx" });
      vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: "sscs-artefact.xlsx" });
      vi.mocked(deleteBlob).mockResolvedValue(undefined);
      vi.mocked(generateSscsDailyHearingListPdf).mockResolvedValue({ success: true, pdfPath: "/path/to/sscs.pdf", sizeBytes: 1024 });
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Tribunal", welshName: "Tribiwnlys Prawf" });
    });

    it.each(SSCS_LIST_TYPES)("should register an Excel generator for %s", (listTypeName) => {
      // Act
      const result = listTypeHasExcel(listTypeName);

      // Assert
      expect(result).toBe(true);
    });

    it.each(SSCS_LIST_TYPES)("should reformat and save the uploaded Excel for %s", async (listTypeName) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName, uploadedExcel });

      // Assert
      expect(reformatSscsDailyHearingListExcel).toHaveBeenCalledWith(uploadedExcel, "cy");
      expect(saveExcelToStorage).toHaveBeenCalledWith("sscs-artefact", reformattedExcel);
      expect(generateSscsDailyHearingListExcel).not.toHaveBeenCalled();
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({ hasExcel: true });
    });

    it.each(SSCS_LIST_TYPES)("should generate the Excel from the JSON when %s has no uploaded Excel", async (listTypeName) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName });

      // Assert
      expect(generateSscsDailyHearingListExcel).toHaveBeenCalledWith(
        expect.objectContaining({ artefactId: "sscs-artefact", locale: "cy", jsonData: excelParams.jsonData })
      );
      expect(reformatSscsDailyHearingListExcel).not.toHaveBeenCalled();
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({ hasExcel: true });
    });

    it("should pass the uploaded Excel through processPublication and notify with both files", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "SSCS_LONDON_DAILY_HEARING_LIST" } as any);

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

      // Assert
      expect(reformatSscsDailyHearingListExcel).toHaveBeenCalledWith(uploadedExcel, "en");
      expect(result.pdfPath).toBe("/path/to/sscs.pdf");
      expect(result.excelPath).toBe("sscs-artefact.xlsx");
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "sscs-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/sscs.pdf", excelPath: "sscs-artefact.xlsx" })
      );
    });

    it("should generate the Excel from the JSON and notify with both files when no Excel was uploaded", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "SSCS_NORTH_WEST_DAILY_HEARING_LIST" } as any);

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en" });

      // Assert
      expect(generateSscsDailyHearingListExcel).toHaveBeenCalledWith(
        expect.objectContaining({ artefactId: "sscs-artefact", locale: "en", jsonData: excelParams.jsonData })
      );
      expect(reformatSscsDailyHearingListExcel).not.toHaveBeenCalled();
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result.pdfPath).toBe("/path/to/sscs.pdf");
      expect(result.excelPath).toBe("sscs-artefact.xlsx");
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "sscs-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/sscs.pdf", excelPath: "sscs-artefact.xlsx" })
      );
    });

    it("should delete the stale Excel and notify with the PDF only when generating the Excel from the JSON fails", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "SSCS_MIDLANDS_DAILY_HEARING_LIST" } as any);
      vi.mocked(generateSscsDailyHearingListExcel).mockResolvedValue({ success: false, error: "Failed to generate SSCS Excel: Storage unavailable" });

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en" });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("sscs-artefact.xlsx", "publications");
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", {
        artefactId: "sscs-artefact",
        error: "Failed to generate SSCS Excel: Storage unavailable"
      });
      expect(result.pdfPath).toBe("/path/to/sscs.pdf");
      expect(result.excelPath).toBeUndefined();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "sscs-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/sscs.pdf", excelPath: undefined })
      );
      consoleWarnSpy.mockRestore();
    });

    it("should delete the stale Excel without throwing when the JSON Excel generator rejects", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(generateSscsDailyHearingListExcel).mockRejectedValue(new Error("Unexpected failure"));

      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName: "SSCS_LONDON_DAILY_HEARING_LIST" });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("sscs-artefact.xlsx", "publications");
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", { artefactId: "sscs-artefact", error: "Unexpected failure" });
      expect(result).toEqual({});
      consoleWarnSpy.mockRestore();
    });

    it("should delete the stale Excel and still send the PDF and notifications when reformatting fails", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "SSCS_SCOTLAND_DAILY_HEARING_LIST" } as any);
      vi.mocked(reformatSscsDailyHearingListExcel).mockRejectedValue(new Error("No recognised worksheet to reformat"));

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("sscs-artefact.xlsx", "publications");
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(result.pdfPath).toBe("/path/to/sscs.pdf");
      expect(result.excelPath).toBeUndefined();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "sscs-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/sscs.pdf", excelPath: undefined })
      );
      consoleWarnSpy.mockRestore();
    });
  });

  describe("uploaded Excel for Rolls Building lists", () => {
    const ROLLS_BUILDING_URL_PATHS = ["business-and-property-division-rolls-building-daily-cause-list", "interim-applications-chd-daily-cause-list"];
    const ROLLS_BUILDING_LIST_TYPES = listTypeData
      .filter((listType) => ROLLS_BUILDING_URL_PATHS.includes(listType.urlPath ?? ""))
      .map((listType) => listType.name);
    const ROLLS_BUILDING_CASES: [string, (buffer: Buffer, locale: string) => Promise<Buffer>, ReturnType<typeof vi.fn>][] = [
      [
        "BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST",
        reformatBusinessAndPropertyDivisionRollsBuildingDailyCauseListExcel,
        vi.mocked(generateBusinessAndPropertyDivisionRollsBuildingDailyCauseListPdf)
      ],
      ["INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST", reformatInterimApplicationsDailyCauseListExcel, vi.mocked(generateInterimApplicationsDailyCauseListPdf)]
    ];
    const uploadedExcel = Buffer.from("uploaded-rolls-excel");
    const reformattedExcel = Buffer.from("reformatted-rolls-excel");
    const excelParams = {
      artefactId: "rolls-artefact",
      contentDate: new Date("2025-01-25"),
      locale: "cy",
      locationId: "123",
      jsonData: { hearingList: [{ venue: "Court 1" }] }
    };
    const pdfResult = { success: true, pdfPath: "/path/to/rolls.pdf", sizeBytes: 1024 };

    beforeEach(() => {
      vi.mocked(reformatBusinessAndPropertyDivisionRollsBuildingDailyCauseListExcel).mockResolvedValue(reformattedExcel);
      vi.mocked(reformatInterimApplicationsDailyCauseListExcel).mockResolvedValue(reformattedExcel);
      vi.mocked(generateBusinessAndPropertyDivisionRollsBuildingDailyCauseListPdf).mockResolvedValue(pdfResult);
      vi.mocked(generateInterimApplicationsDailyCauseListPdf).mockResolvedValue(pdfResult);
      vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: "rolls-artefact.xlsx" });
      vi.mocked(deleteBlob).mockResolvedValue(undefined);
      vi.mocked(getLocationById).mockResolvedValue({ locationId: 123, name: "Rolls Building", welshName: "Adeilad Rolls", regions: [], subJurisdictions: [] });
    });

    it("should find both Rolls Building list types in the list type data", () => {
      // Assert
      expect(ROLLS_BUILDING_LIST_TYPES.sort()).toEqual(ROLLS_BUILDING_CASES.map(([name]) => name).sort());
    });

    it.each(ROLLS_BUILDING_LIST_TYPES)("should register an Excel generator for %s", (listTypeName) => {
      // Act
      const result = listTypeHasExcel(listTypeName);

      // Assert
      expect(result).toBe(true);
    });

    it.each(ROLLS_BUILDING_CASES)("should reformat and save the uploaded Excel for %s", async (listTypeName, reformatter) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName, uploadedExcel });

      // Assert
      expect(reformatter).toHaveBeenCalledWith(uploadedExcel, "cy");
      expect(saveExcelToStorage).toHaveBeenCalledWith("rolls-artefact", reformattedExcel);
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({ hasExcel: true });
    });

    it.each(ROLLS_BUILDING_CASES)(
      "should pass the uploaded Excel through processPublication and notify with both files for %s",
      async (listTypeName, reformatter) => {
        // Arrange
        vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName } as any);

        // Act
        const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

        // Assert
        expect(reformatter).toHaveBeenCalledWith(uploadedExcel, "en");
        expect(result.pdfPath).toBe("/path/to/rolls.pdf");
        expect(result.excelPath).toBe("rolls-artefact.xlsx");
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
          "rolls-artefact",
          expect.objectContaining({ pdfFilePath: "/path/to/rolls.pdf", excelPath: "rolls-artefact.xlsx" })
        );
      }
    );

    it.each(ROLLS_BUILDING_CASES)("should delete the stale Excel and notify with the PDF only when %s has no upload", async (listTypeName, reformatter) => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName } as any);

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en" });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("rolls-artefact.xlsx", "publications");
      expect(reformatter).not.toHaveBeenCalled();
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(result.pdfPath).toBe("/path/to/rolls.pdf");
      expect(result.excelPath).toBeUndefined();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "rolls-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/rolls.pdf", excelPath: undefined })
      );
    });

    it.each(ROLLS_BUILDING_CASES)(
      "should delete the stale Excel and still send the PDF and notifications when reformatting fails for %s",
      async (listTypeName, reformatter, pdfGenerator) => {
        // Arrange
        const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName } as any);
        vi.mocked(reformatter).mockRejectedValue(new Error("No recognised worksheet to reformat"));

        // Act
        const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

        // Assert
        expect(deleteBlob).toHaveBeenCalledWith("rolls-artefact.xlsx", "publications");
        expect(saveExcelToStorage).not.toHaveBeenCalled();
        expect(pdfGenerator).toHaveBeenCalled();
        expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", {
          artefactId: "rolls-artefact",
          error: "No recognised worksheet to reformat"
        });
        expect(result.pdfPath).toBe("/path/to/rolls.pdf");
        expect(result.excelPath).toBeUndefined();
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
          "rolls-artefact",
          expect.objectContaining({ pdfFilePath: "/path/to/rolls.pdf", excelPath: undefined })
        );
        consoleWarnSpy.mockRestore();
      }
    );
  });

  describe("uploaded Excel for Tribunal lists", () => {
    const TRIBUNAL_URL_PATHS = [
      "pht-weekly-hearing-list",
      "cst-weekly-hearing-list",
      "siac-weekly-hearing-list",
      "poac-weekly-hearing-list",
      "paac-weekly-hearing-list",
      "grc-weekly-hearing-list",
      "cic-weekly-hearing-list",
      "ast-daily-hearing-list"
    ];
    const TRIBUNAL_LIST_TYPES = listTypeData.filter((listType) => TRIBUNAL_URL_PATHS.includes(listType.urlPath ?? "")).map((listType) => listType.name);
    const TRIBUNAL_CASES: [string, (buffer: Buffer, locale: string) => Promise<Buffer>, ReturnType<typeof vi.fn>][] = [
      ["PHT_WEEKLY_HEARING_LIST", reformatPhtWeeklyHearingListExcel, vi.mocked(generatePhtWeeklyHearingListPdf)],
      ["CST_WEEKLY_HEARING_LIST", reformatCareStandardsTribunalWeeklyHearingListExcel, vi.mocked(generateCareStandardsTribunalWeeklyHearingListPdf)],
      ["SIAC_WEEKLY_HEARING_LIST", reformatSiacPoacPaacWeeklyHearingListExcel, vi.mocked(generateSiacPoacPaacWeeklyHearingListPdf)],
      ["POAC_WEEKLY_HEARING_LIST", reformatSiacPoacPaacWeeklyHearingListExcel, vi.mocked(generateSiacPoacPaacWeeklyHearingListPdf)],
      ["PAAC_WEEKLY_HEARING_LIST", reformatSiacPoacPaacWeeklyHearingListExcel, vi.mocked(generateSiacPoacPaacWeeklyHearingListPdf)],
      ["GRC_WEEKLY_HEARING_LIST", reformatGrcWeeklyHearingListExcel, vi.mocked(generateGrcWeeklyHearingListPdf)],
      ["CIC_WEEKLY_HEARING_LIST", reformatCicWeeklyHearingListExcel, vi.mocked(generateCicWeeklyHearingListPdf)],
      ["AST_DAILY_HEARING_LIST", reformatAstDailyHearingListExcel, vi.mocked(generateAstDailyHearingListPdf)]
    ];
    const uploadedExcel = Buffer.from("uploaded-tribunal-excel");
    const reformattedExcel = Buffer.from("reformatted-tribunal-excel");
    const excelParams = {
      artefactId: "tribunal-artefact",
      contentDate: new Date("2025-01-25"),
      locale: "cy",
      locationId: "123",
      jsonData: [{ date: "02/01/2025", caseName: "A v B" }]
    };
    const pdfResult = { success: true, pdfPath: "/path/to/tribunal.pdf", sizeBytes: 1024 };

    beforeEach(() => {
      for (const [, reformatter, pdfGenerator] of TRIBUNAL_CASES) {
        vi.mocked(reformatter).mockResolvedValue(reformattedExcel);
        pdfGenerator.mockResolvedValue(pdfResult);
      }
      vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: "tribunal-artefact.xlsx" });
      vi.mocked(deleteBlob).mockResolvedValue(undefined);
      vi.mocked(getLocationById).mockResolvedValue({ locationId: 123, name: "Field House", welshName: "Field House", regions: [], subJurisdictions: [] });
    });

    it("should find exactly the eight Tribunal list types in the list type data", () => {
      // Assert
      expect([...TRIBUNAL_LIST_TYPES].sort()).toEqual(TRIBUNAL_CASES.map(([name]) => name).sort());
    });

    it.each(TRIBUNAL_LIST_TYPES)("should register an Excel generator for %s", (listTypeName) => {
      // Act
      const result = listTypeHasExcel(listTypeName);

      // Assert
      expect(result).toBe(true);
    });

    it.each(TRIBUNAL_CASES)("should reformat and save the uploaded Excel for %s", async (listTypeName, reformatter) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName, uploadedExcel });

      // Assert
      expect(reformatter).toHaveBeenCalledWith(uploadedExcel, "cy");
      expect(saveExcelToStorage).toHaveBeenCalledWith("tribunal-artefact", reformattedExcel);
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({ hasExcel: true });
    });

    it.each(TRIBUNAL_CASES)(
      "should pass the uploaded Excel through processPublication and notify with both files for %s",
      async (listTypeName, reformatter) => {
        // Arrange
        vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName } as any);

        // Act
        const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

        // Assert
        expect(reformatter).toHaveBeenCalledWith(uploadedExcel, "en");
        expect(result.pdfPath).toBe("/path/to/tribunal.pdf");
        expect(result.excelPath).toBe("tribunal-artefact.xlsx");
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
          "tribunal-artefact",
          expect.objectContaining({ pdfFilePath: "/path/to/tribunal.pdf", excelPath: "tribunal-artefact.xlsx" })
        );
      }
    );

    it.each(TRIBUNAL_CASES)("should delete the stale Excel and notify with the PDF only when %s has no upload", async (listTypeName, reformatter) => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName } as any);

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en" });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("tribunal-artefact.xlsx", "publications");
      expect(reformatter).not.toHaveBeenCalled();
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(result.pdfPath).toBe("/path/to/tribunal.pdf");
      expect(result.excelPath).toBeUndefined();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "tribunal-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/tribunal.pdf", excelPath: undefined })
      );
    });

    it.each(TRIBUNAL_CASES)(
      "should delete the stale Excel and still send the PDF and notifications when reformatting fails for %s",
      async (listTypeName, reformatter, pdfGenerator) => {
        // Arrange
        const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: listTypeName } as any);
        vi.mocked(reformatter).mockRejectedValue(new Error("No recognised worksheet to reformat"));

        // Act
        const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

        // Assert
        expect(deleteBlob).toHaveBeenCalledWith("tribunal-artefact.xlsx", "publications");
        expect(saveExcelToStorage).not.toHaveBeenCalled();
        expect(pdfGenerator).toHaveBeenCalled();
        expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", {
          artefactId: "tribunal-artefact",
          error: "No recognised worksheet to reformat"
        });
        expect(result.pdfPath).toBe("/path/to/tribunal.pdf");
        expect(result.excelPath).toBeUndefined();
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
          "tribunal-artefact",
          expect.objectContaining({ pdfFilePath: "/path/to/tribunal.pdf", excelPath: undefined })
        );
        consoleWarnSpy.mockRestore();
      }
    );
  });

  describe("uploaded Excel for First-tier Tribunal lists", () => {
    const FTT_URL_PATHS = [
      "wpafcc-weekly-hearing-list",
      "ftt-tax-weekly-hearing-list",
      "ftt-lr-weekly-hearing-list",
      "send-daily-hearing-list",
      "rpt-eastern-weekly-hearing-list",
      "rpt-london-weekly-hearing-list",
      "ftt-rpt-market-rents-weekly-hearing-list",
      "rpt-midlands-weekly-hearing-list",
      "rpt-northern-weekly-hearing-list",
      "rpt-southern-weekly-hearing-list"
    ];
    const FTT_LIST_TYPES = listTypeData.filter((listType) => FTT_URL_PATHS.includes(listType.urlPath ?? "")).map((listType) => listType.name);
    const FTT_CASES: [string, (buffer: Buffer, locale: string) => Promise<Buffer>, ReturnType<typeof vi.fn>][] = [
      ["WPAFCC_WEEKLY_HEARING_LIST", reformatWpafccWeeklyHearingListExcel, vi.mocked(generateWpafccWeeklyHearingListPdf)],
      ["FTT_TAX_WEEKLY_HEARING_LIST", reformatFttTaxChamberWeeklyHearingListExcel, vi.mocked(generateFttTaxChamberWeeklyHearingListPdf)],
      ["FTT_LR_WEEKLY_HEARING_LIST", reformatFttLrtWeeklyHearingListExcel, vi.mocked(generateFttLrtWeeklyHearingListPdf)],
      ["SEND_DAILY_HEARING_LIST", reformatSendDailyHearingListExcel, vi.mocked(generateSendDailyHearingListPdf)],
      ["RPT_EASTERN_WEEKLY_HEARING_LIST", reformatFttRptWeeklyHearingListExcel, vi.mocked(generateFttRptWeeklyHearingListPdf)],
      ["RPT_LONDON_WEEKLY_HEARING_LIST", reformatFttRptWeeklyHearingListExcel, vi.mocked(generateFttRptWeeklyHearingListPdf)],
      ["RPT_MIDLANDS_WEEKLY_HEARING_LIST", reformatFttRptWeeklyHearingListExcel, vi.mocked(generateFttRptWeeklyHearingListPdf)],
      ["RPT_NORTHERN_WEEKLY_HEARING_LIST", reformatFttRptWeeklyHearingListExcel, vi.mocked(generateFttRptWeeklyHearingListPdf)],
      ["RPT_SOUTHERN_WEEKLY_HEARING_LIST", reformatFttRptWeeklyHearingListExcel, vi.mocked(generateFttRptWeeklyHearingListPdf)],
      ["FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST", reformatFttRptWeeklyHearingListExcel, vi.mocked(generateFttRptWeeklyHearingListPdf)]
    ];
    const FTT_REFORMATTERS = [
      reformatWpafccWeeklyHearingListExcel,
      reformatFttTaxChamberWeeklyHearingListExcel,
      reformatFttLrtWeeklyHearingListExcel,
      reformatSendDailyHearingListExcel,
      reformatFttRptWeeklyHearingListExcel
    ];
    const FTT_PDF_GENERATORS = [
      generateWpafccWeeklyHearingListPdf,
      generateFttTaxChamberWeeklyHearingListPdf,
      generateFttLrtWeeklyHearingListPdf,
      generateSendDailyHearingListPdf,
      generateFttRptWeeklyHearingListPdf
    ];
    const uploadedExcel = Buffer.from("uploaded-ftt-excel");
    const reformattedExcel = Buffer.from("reformatted-ftt-excel");
    const excelParams = {
      artefactId: "ftt-artefact",
      contentDate: new Date("2026-01-12"),
      locale: "cy",
      locationId: "123",
      jsonData: [{ date: "15/01/2026", venue: "Court 1" }]
    };
    const pdfResult = { success: true, pdfPath: "/path/to/ftt.pdf", sizeBytes: 1024, exceedsMaxSize: false };

    function listTypeRecord(name: string): NonNullable<Awaited<ReturnType<typeof prisma.listType.findUnique>>> {
      return {
        id: 999,
        name,
        friendlyName: null,
        welshFriendlyName: null,
        shortenedFriendlyName: null,
        url: null,
        defaultSensitivity: "Public",
        allowedProvenance: [],
        isNonStrategic: true,
        locationType: null,
        caseNumberJsonFieldName: null,
        caseNameJsonFieldName: null,
        createdAt: new Date("2026-01-01"),
        updatedAt: new Date("2026-01-01"),
        deletedAt: null
      };
    }

    beforeEach(() => {
      for (const reformatter of FTT_REFORMATTERS) {
        vi.mocked(reformatter).mockResolvedValue(reformattedExcel);
      }
      for (const pdfGenerator of FTT_PDF_GENERATORS) {
        vi.mocked(pdfGenerator).mockResolvedValue(pdfResult);
      }
      vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: "ftt-artefact.xlsx" });
      vi.mocked(deleteBlob).mockResolvedValue(undefined);
      vi.mocked(getLocationById).mockResolvedValue({
        locationId: 123,
        name: "Tribunal Centre",
        welshName: "Canolfan Tribiwnlys",
        regions: [],
        subJurisdictions: []
      });
    });

    it("should find every First-tier Tribunal list type in the list type data", () => {
      // Assert
      expect([...FTT_LIST_TYPES].sort()).toEqual(FTT_CASES.map(([name]) => name).sort());
    });

    it.each(FTT_LIST_TYPES)("should register an Excel generator for %s", (listTypeName) => {
      // Act
      const result = listTypeHasExcel(listTypeName);

      // Assert
      expect(result).toBe(true);
    });

    it.each(FTT_CASES)("should reformat and save the uploaded Excel for %s", async (listTypeName, reformatter) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName, uploadedExcel });

      // Assert
      expect(reformatter).toHaveBeenCalledWith(uploadedExcel, "cy");
      expect(saveExcelToStorage).toHaveBeenCalledWith("ftt-artefact", reformattedExcel);
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({ hasExcel: true });
    });

    it.each(FTT_CASES)("should delete the stale Excel without reformatting when %s has no upload", async (listTypeName) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("ftt-artefact.xlsx", "publications");
      for (const reformatter of FTT_REFORMATTERS) {
        expect(reformatter).not.toHaveBeenCalled();
      }
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(result).toEqual({});
    });

    it.each(FTT_CASES)("should pass the uploaded Excel through processPublication and notify with both files for %s", async (listTypeName, reformatter) => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue(listTypeRecord(listTypeName));

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

      // Assert
      expect(reformatter).toHaveBeenCalledWith(uploadedExcel, "en");
      expect(result.pdfPath).toBe("/path/to/ftt.pdf");
      expect(result.excelPath).toBe("ftt-artefact.xlsx");
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "ftt-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/ftt.pdf", excelPath: "ftt-artefact.xlsx" })
      );
    });

    it.each(FTT_CASES)(
      "should delete the stale Excel and still send the PDF and notifications when reformatting fails for %s",
      async (listTypeName, reformatter, pdfGenerator) => {
        // Arrange
        const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.mocked(prisma.listType.findUnique).mockResolvedValue(listTypeRecord(listTypeName));
        vi.mocked(reformatter).mockRejectedValue(new Error("No recognised worksheet to reformat"));

        // Act
        const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

        // Assert
        expect(deleteBlob).toHaveBeenCalledWith("ftt-artefact.xlsx", "publications");
        expect(saveExcelToStorage).not.toHaveBeenCalled();
        expect(pdfGenerator).toHaveBeenCalled();
        expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", {
          artefactId: "ftt-artefact",
          error: "No recognised worksheet to reformat"
        });
        expect(result.pdfPath).toBe("/path/to/ftt.pdf");
        expect(result.excelPath).toBeUndefined();
        expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
          "ftt-artefact",
          expect.objectContaining({ pdfFilePath: "/path/to/ftt.pdf", excelPath: undefined })
        );
        consoleWarnSpy.mockRestore();
      }
    );
  });

  describe("uploaded Excel for Administrative Court lists", () => {
    const ADMIN_COURT_URL_PATHS = [
      "birmingham-administrative-court-daily-cause-list",
      "leeds-administrative-court-daily-cause-list",
      "bristol-and-cardiff-administrative-court-daily-cause-list",
      "manchester-administrative-court-daily-cause-list"
    ];
    const ADMIN_COURT_LIST_TYPES = listTypeData.filter((listType) => ADMIN_COURT_URL_PATHS.includes(listType.urlPath ?? "")).map((listType) => listType.name);
    const EXPECTED_ADMIN_COURT_LIST_TYPES = [
      "BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
      "BRISTOL_AND_CARDIFF_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
      "LEEDS_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
      "MANCHESTER_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST"
    ];
    const uploadedExcel = Buffer.from("uploaded-admin-court-excel");
    const reformattedExcel = Buffer.from("reformatted-admin-court-excel");
    const excelParams = {
      artefactId: "admin-court-artefact",
      contentDate: new Date("2025-01-25"),
      locale: "cy",
      locationId: "123",
      jsonData: [{ venue: "Court 1", time: "10:30am" }]
    };
    const pdfResult = { success: true, pdfPath: "/path/to/admin-court.pdf", sizeBytes: 1024 };

    beforeEach(() => {
      vi.mocked(reformatAdministrativeCourtDailyCauseListExcel).mockResolvedValue(reformattedExcel);
      vi.mocked(generateAdministrativeCourtDailyCauseListPdf).mockResolvedValue(pdfResult);
      vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: "admin-court-artefact.xlsx" });
      vi.mocked(deleteBlob).mockResolvedValue(undefined);
      vi.mocked(getLocationById).mockResolvedValue({
        locationId: 123,
        name: "Birmingham Civil and Family Justice Centre",
        welshName: "Canolfan Gyfiawnder Sifil a Theulu Birmingham",
        regions: [],
        subJurisdictions: []
      });
    });

    it("should find exactly the four Administrative Court list types in the list type data", () => {
      // Assert
      expect([...ADMIN_COURT_LIST_TYPES].sort()).toEqual(EXPECTED_ADMIN_COURT_LIST_TYPES);
    });

    it.each(EXPECTED_ADMIN_COURT_LIST_TYPES)("should register an Excel generator for %s", (listTypeName) => {
      // Act
      const result = listTypeHasExcel(listTypeName);

      // Assert
      expect(result).toBe(true);
    });

    it.each(EXPECTED_ADMIN_COURT_LIST_TYPES)("should reformat and save the uploaded Excel for %s", async (listTypeName) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName, uploadedExcel });

      // Assert
      expect(reformatAdministrativeCourtDailyCauseListExcel).toHaveBeenCalledWith(uploadedExcel, "cy");
      expect(saveExcelToStorage).toHaveBeenCalledWith("admin-court-artefact", reformattedExcel);
      expect(deleteBlob).not.toHaveBeenCalled();
      expect(result).toEqual({ hasExcel: true });
    });

    it.each(EXPECTED_ADMIN_COURT_LIST_TYPES)("should delete the stale Excel without reformatting when %s has no upload", async (listTypeName) => {
      // Act
      const result = await generatePublicationExcel({ ...excelParams, listTypeName });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("admin-court-artefact.xlsx", "publications");
      expect(reformatAdministrativeCourtDailyCauseListExcel).not.toHaveBeenCalled();
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(result).toEqual({});
    });

    it("should pass the uploaded Excel through processPublication and notify with both files", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST" } as any);

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

      // Assert
      expect(reformatAdministrativeCourtDailyCauseListExcel).toHaveBeenCalledWith(uploadedExcel, "en");
      expect(result.pdfPath).toBe("/path/to/admin-court.pdf");
      expect(result.excelPath).toBe("admin-court-artefact.xlsx");
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "admin-court-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/admin-court.pdf", excelPath: "admin-court-artefact.xlsx" })
      );
    });

    it("should notify with the PDF only when the list was not uploaded as Excel", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "LEEDS_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST" } as any);

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en" });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("admin-court-artefact.xlsx", "publications");
      expect(reformatAdministrativeCourtDailyCauseListExcel).not.toHaveBeenCalled();
      expect(result.excelPath).toBeUndefined();
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "admin-court-artefact",
        expect.objectContaining({ pdfFilePath: "/path/to/admin-court.pdf", excelPath: undefined })
      );
    });

    it("should delete the stale Excel and log only the artefact id and message when reformatting fails", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ name: "MANCHESTER_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST" } as any);
      vi.mocked(reformatAdministrativeCourtDailyCauseListExcel).mockRejectedValue(new Error("No recognised worksheet to reformat"));

      // Act
      const result = await processPublication({ ...excelParams, listTypeId: 999, locale: "en", uploadedExcel });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("admin-court-artefact.xlsx", "publications");
      expect(saveExcelToStorage).not.toHaveBeenCalled();
      expect(generateAdministrativeCourtDailyCauseListPdf).toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] Excel generation failed:", {
        artefactId: "admin-court-artefact",
        error: "No recognised worksheet to reformat"
      });
      expect(result.pdfPath).toBe("/path/to/admin-court.pdf");
      expect(result.excelPath).toBeUndefined();
      consoleWarnSpy.mockRestore();
    });
  });

  describe("stale Excel on a flat-file republish", () => {
    const flatFileParams = {
      artefactId: "flat-file-artefact",
      locationId: "123",
      listTypeId: 999,
      contentDate: new Date("2025-01-25"),
      locale: "en",
      skipNotifications: true,
      skipThirdPartyPush: true
    };

    it("should delete the previous PDF and Excel when a flat file republishes an artefact", async () => {
      // Arrange
      vi.mocked(deleteBlob).mockResolvedValue(undefined);

      // Act
      const result = await processPublication({ ...flatFileParams, isUpdate: true });

      // Assert
      expect(deleteBlob).toHaveBeenCalledWith("flat-file-artefact.pdf", "publications");
      expect(deleteBlob).toHaveBeenCalledWith("flat-file-artefact.xlsx", "publications");
      expect(result.excelPath).toBeUndefined();
    });

    it("should not delete any Excel for a first flat-file publication", async () => {
      // Act
      await processPublication({ ...flatFileParams, isUpdate: false });

      // Assert
      expect(deleteBlob).not.toHaveBeenCalled();
    });
  });

  describe("characterisation", () => {
    const notificationParams = {
      artefactId: "test-artefact-id",
      locationId: "123",
      listTypeId: 8,
      contentDate: new Date("2025-01-25"),
      jsonData: { courtLists: [] }
    };
    const emptyResult = { totalSubscriptions: 0, sent: 0, failed: 0, skipped: 0, errors: [] };

    beforeEach(() => {
      vi.mocked(getLocationById).mockResolvedValue({ id: 123, name: "Test Court", welshName: "Llys Prawf" } as never);
    });

    it("should use the fallback list type name and log a non-Error lookup failure as a string", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(prisma.listType.findUnique).mockRejectedValueOnce("lookup down");

      // Act
      await sendPublicationNotificationsForArtefact(notificationParams);

      // Assert
      expect(consoleWarnSpy).toHaveBeenCalledWith("[Publication] List type lookup failed, using fallback name:", { listTypeId: 8, error: "lookup down" });
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "test-artefact-id",
        expect.objectContaining({ hearingListName: "LIST_TYPE_8" })
      );
      consoleWarnSpy.mockRestore();
    });

    it("should use the fallback list type name when the list type has no friendly name", async () => {
      // Arrange
      vi.mocked(prisma.listType.findUnique).mockResolvedValueOnce({ friendlyName: null } as never);

      // Act
      await sendPublicationNotificationsForArtefact(notificationParams);

      // Assert
      expect(sendLocationAndCaseSubscriptionNotifications).toHaveBeenCalledWith(
        "test-artefact-id",
        expect.objectContaining({ hearingListName: "LIST_TYPE_8" })
      );
    });

    it("should redact emails from both error lists, default an unknown locale to English and sum the totals", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValueOnce({
        totalSubscriptions: 3,
        sent: 1,
        failed: 1,
        skipped: 1,
        errors: ["User u1: failed for jane@example.com", { reason: "bounce", email: "bob@example.com" }],
        notifiedUserIds: ["u1", "u2"]
      } as never);
      vi.mocked(sendListTypePublicationNotifications).mockResolvedValueOnce({
        totalSubscriptions: 2,
        sent: 2,
        failed: 0,
        skipped: 0,
        errors: [{ to: "amy@example.com" }, "Failed for first_name.last%tag+alias@sub-domain.example.com"]
      } as never);

      // Act
      const result = await sendPublicationNotificationsForArtefact({ ...notificationParams, locale: "fr", payloadSizeBytes: 77, logPrefix: "[Test]" });

      // Assert
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Test] Notification errors:", {
        count: 2,
        errors: ["User u1: failed for [REDACTED_EMAIL]", '{"reason":"bounce","email":"[REDACTED_EMAIL]"}']
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Test] List type notification errors:", {
        count: 2,
        errors: ['{"to":"[REDACTED_EMAIL]"}', "Failed for [REDACTED_EMAIL]"]
      });
      expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ language: "ENGLISH", payloadSizeBytes: 77, hearingListName: "Civil And Family Daily Cause List" }),
        ["u1", "u2"]
      );
      expect(result).toEqual({ success: true, totalSubscriptions: 5, sent: 3, failed: 1, skipped: 1 });
      consoleErrorSpy.mockRestore();
    });

    it("should not send list type notifications when no locale is given", async () => {
      // Act
      const result = await sendPublicationNotificationsForArtefact(notificationParams);

      // Assert
      expect(sendListTypePublicationNotifications).not.toHaveBeenCalled();
      expect(result).toEqual({ success: true, ...{ totalSubscriptions: 0, sent: 0, failed: 0, skipped: 0 } });
    });

    it("should keep the location totals when list type notifications fail with a non-Error", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockResolvedValueOnce({
        ...emptyResult,
        totalSubscriptions: 1,
        sent: 1,
        notifiedUserIds: []
      } as never);
      vi.mocked(sendListTypePublicationNotifications).mockRejectedValueOnce("list type down");

      // Act
      const result = await sendPublicationNotificationsForArtefact({ ...notificationParams, locale: "cy" });

      // Assert
      expect(sendListTypePublicationNotifications).toHaveBeenCalledWith(expect.objectContaining({ language: "WELSH" }), []);
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Failed to send list type notifications:", {
        artefactId: "test-artefact-id",
        error: "list type down"
      });
      expect(result).toEqual({ success: true, totalSubscriptions: 1, sent: 1, failed: 0, skipped: 0 });
      consoleErrorSpy.mockRestore();
    });

    it("should return failure and log a non-Error when location notifications throw", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(sendLocationAndCaseSubscriptionNotifications).mockRejectedValueOnce("notify down");

      // Act
      const result = await sendPublicationNotificationsForArtefact(notificationParams);

      // Assert
      expect(result).toEqual({ success: false });
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Failed to send notifications:", { artefactId: "test-artefact-id", error: "notify down" });
      consoleErrorSpy.mockRestore();
    });

    it("should look the list type up again and log a non-Error search extraction failure when the PDF is skipped and the list type is unknown", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      vi.mocked(extractAndStoreArtefactSearch).mockRejectedValueOnce("search down");
      vi.mocked(prisma.listType.findUnique).mockResolvedValue(null);

      // Act
      await processPublication({
        artefactId: "test-artefact-id",
        locationId: "123",
        listTypeId: 8,
        contentDate: new Date("2025-01-25"),
        locale: "en",
        jsonData: { courtLists: [] },
        payloadSizeBytes: 300 * 1024 * 1024,
        skipThirdPartyPush: true
      });

      // Assert
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Failed to extract artefact search data:", {
        artefactId: "test-artefact-id",
        error: "search down"
      });
      expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining("PDF skipped generation"), { artefactId: "test-artefact-id" });
      expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining("Excel skipped generation"), { artefactId: "test-artefact-id" });
      expect(vi.mocked(prisma.listType.findUnique).mock.calls.filter(([args]) => "name" in (args as { select: object }).select)).toHaveLength(2);
      expect(
        consoleErrorSpy.mock.calls.filter(([message]) => message === "[Publication] List type not found, no subscription emails sent at upload:")
      ).toHaveLength(2);
      consoleErrorSpy.mockRestore();
      consoleLogSpy.mockRestore();
    });

    it("should log a non-Error third-party OAuth fulfilment failure as a string", async () => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockSendPublicationToThirdParties.mockRejectedValueOnce("oauth down");

      // Act
      await processPublication({
        artefactId: "test-artefact-id",
        locationId: "123",
        listTypeId: 8,
        contentDate: new Date("2025-01-25"),
        locale: "en",
        skipNotifications: true
      });
      const fulfilment = mockTrackBackgroundTask.mock.calls.find(([, label]) => label === "thirdPartyOAuthFulfilment artefactId=test-artefact-id");
      await fulfilment?.[0];

      // Assert
      expect(fulfilment).toBeDefined();
      expect(consoleErrorSpy).toHaveBeenCalledWith("[Publication] Third-party OAuth fulfilment failed:", {
        artefactId: "test-artefact-id",
        error: "oauth down"
      });
      consoleErrorSpy.mockRestore();
    });
  });
});
