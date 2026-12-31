import path from "node:path";
import {
  type AdministrativeCourtHearingList,
  generateAdministrativeCourtDailyCauseListPdf,
  reformatAdministrativeCourtDailyCauseListExcel
} from "@hmcts/administrative-court-daily-cause-list";
import { type AstDailyHearingList, generateAstDailyHearingListPdf, reformatAstDailyHearingListExcel } from "@hmcts/ast-daily-hearing-list";
import { CONTAINER, deleteBlob, downloadBlob } from "@hmcts/azure-blob";
import {
  type BusinessAndPropertyRollsData,
  generateBusinessAndPropertyDivisionRollsBuildingDailyCauseListPdf,
  reformatBusinessAndPropertyDivisionRollsBuildingDailyCauseListExcel
} from "@hmcts/business-and-property-division-rolls-building-daily-cause-list";
import {
  type CareStandardsTribunalHearingList,
  generateCareStandardsTribunalWeeklyHearingListPdf,
  reformatCareStandardsTribunalWeeklyHearingListExcel
} from "@hmcts/care-standards-tribunal-weekly-hearing-list";
import { type CicWeeklyHearingList, generateCicWeeklyHearingListPdf, reformatCicWeeklyHearingListExcel } from "@hmcts/cic-weekly-hearing-list";
import { type CauseListData, generateCauseListPdf, generateCivilAndFamilyDailyCauseListExcel } from "@hmcts/civil-and-family-daily-cause-list";
import { type CauseListData as CivilCauseListData, generateCivilDailyCauseListExcel, generateCivilDailyCauseListPdf } from "@hmcts/civil-daily-cause-list";
import { type CauseListData as CopCauseListData, generateCopDailyCauseListPdf } from "@hmcts/cop-daily-cause-list";
import {
  type CourtOfAppealCivilData,
  generateCourtOfAppealCivilDailyCauseListPdf,
  reformatCourtOfAppealCivilDailyCauseListExcel
} from "@hmcts/court-of-appeal-civil-daily-cause-list";
import { type CrownAdvanceListData, generateCrownAdvanceListExcel, generateCrownAdvanceListPdf } from "@hmcts/crown-advanced-pdda-list";
import { type CrownDailyListData, generateCrownDailyListExcel, generateCrownDailyListPdf } from "@hmcts/crown-daily-list";
import { type CrownFirmListData, generateCrownFirmListExcel, generateCrownFirmListPdf } from "@hmcts/crown-firm-list";
import { type CauseListData as EtDailyCauseListData, generateEtDailyListPdf } from "@hmcts/et-daily-list";
import { type CauseListData as EtFortnightlyCauseListData, generateEtFortnightlyPressListPdf } from "@hmcts/et-fortnightly-list";
import { generateSjpPressListExcel, generateSjpPublicListExcel, saveExcelFile } from "@hmcts/excel-generation";
import { type CauseListData as FamilyCauseListData, generateFamilyDailyCauseListExcel, generateFamilyDailyCauseListPdf } from "@hmcts/family-daily-cause-list";
import {
  type FttLrtHearingList,
  generateFttLrtWeeklyHearingListPdf,
  reformatFttLrtWeeklyHearingListExcel
} from "@hmcts/ftt-lands-registration-tribunal-weekly-hearing-list";
import { type FttRptHearingList, generateFttRptWeeklyHearingListPdf, reformatFttRptWeeklyHearingListExcel } from "@hmcts/ftt-rpt-weekly-hearing-list";
import {
  type FttTaxChamberHearingList,
  generateFttTaxChamberWeeklyHearingListPdf,
  reformatFttTaxChamberWeeklyHearingListExcel
} from "@hmcts/ftt-tax-chamber-weekly-hearing-list";
import { type GrcWeeklyHearingList, generateGrcWeeklyHearingListPdf, reformatGrcWeeklyHearingListExcel } from "@hmcts/grc-weekly-hearing-list";
import { generateIacDailyListPdf, type IacDailyList } from "@hmcts/iac-daily-list";
import {
  generateInterimApplicationsDailyCauseListPdf,
  type InterimApplicationsData,
  reformatInterimApplicationsDailyCauseListExcel
} from "@hmcts/interim-applications-daily-cause-list";
import { type PushFiles, sendThirdPartyPublications, type ThirdPartyPushOutcome, type ThirdPartyPushParams } from "@hmcts/legacy-third-party-fulfilment";
import { type SjpJson, saveExcelToStorage } from "@hmcts/list-types-common";
import { getLocationById } from "@hmcts/location";
import {
  generateLondonAdministrativeCourtDailyCauseListPdf,
  type LondonAdminCourtData,
  reformatLondonAdministrativeCourtDailyCauseListExcel
} from "@hmcts/london-administrative-court-daily-cause-list";
import {
  generateMagistratesAdultCourtListExcel,
  generateMagistratesAdultCourtListPdf,
  type MagistratesAdultCourtListData
} from "@hmcts/magistrates-adult-court-list";
import {
  generateMagistratesPublicAdultCourtListExcel,
  generateMagistratesPublicAdultCourtListPdf,
  type MagistratesPublicAdultCourtListData
} from "@hmcts/magistrates-public-adult-court-list";
import { generateMagistratesPublicListExcel, generateMagistratesPublicListPdf, type MagistratesPublicListData } from "@hmcts/magistrates-public-list";
import { generateMagistratesStandardListExcel, generateMagistratesStandardListPdf, type MagistratesStandardList } from "@hmcts/magistrates-standard-list";
import { type FlatFileAttachment, sendListTypePublicationNotifications, sendLocationAndCaseSubscriptionNotifications } from "@hmcts/notifications";
import { generatePhtWeeklyHearingListPdf, type PhtHearingList, reformatPhtWeeklyHearingListExcel } from "@hmcts/pht-weekly-hearing-list";
import { prisma } from "@hmcts/postgres-prisma";
import { generateRcjStandardDailyCauseListPdf, reformatRcjStandardDailyCauseListExcel, type StandardHearingList } from "@hmcts/rcj-standard-daily-cause-list";
import { generateSendDailyHearingListPdf, reformatSendDailyHearingListExcel, type SendDailyHearingList } from "@hmcts/send-daily-hearing-list";
import {
  generateSiacPoacPaacWeeklyHearingListPdf,
  reformatSiacPoacPaacWeeklyHearingListExcel,
  type SiacPoacPaacHearingList
} from "@hmcts/siac-poac-paac-weekly-hearing-list";
import { generateSjpPressListPdf } from "@hmcts/sjp-press-list";
import { generateSjpPublicListPdf } from "@hmcts/sjp-public-list";
import {
  generateSscsDailyHearingListExcel,
  generateSscsDailyHearingListPdf,
  importantInformationByListType,
  reformatSscsDailyHearingListExcel,
  type SscsDailyHearingList
} from "@hmcts/sscs-daily-hearing-list";
import { sendPublicationToThirdParties } from "@hmcts/third-party-subscription-fulfilment";
import {
  generateUtaacDailyHearingListExcel,
  generateUtaacDailyHearingListPdf,
  type UtaacHearingList
} from "@hmcts/upper-tribunal-administrative-appeals-chamber-daily-hearing-list";
import {
  generateUtlcDailyHearingListExcel,
  generateUtlcDailyHearingListPdf,
  type UtlcHearingList
} from "@hmcts/upper-tribunal-lands-chamber-daily-hearing-list";
import {
  generateUtccDailyHearingListExcel,
  generateUtccDailyHearingListPdf,
  type UtccHearingList
} from "@hmcts/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list";
import {
  createUtiacJrDailyHearingListPdfGenerator,
  generateUtiacJrDailyHearingListExcel,
  generateUtiacJrLeedsDailyHearingListPdf,
  generateUtiacJrLondonDailyHearingListExcel,
  generateUtiacJrLondonDailyHearingListPdf,
  type UtiacJrHearingList,
  type UtiacJrLeedsHearingList,
  type UtiacJrLondonHearingList
} from "@hmcts/utiac-jr-daily-hearing-list";
import {
  generateUtiacStatutoryAppealDailyHearingListExcel,
  generateUtiacStatutoryAppealDailyHearingListPdf,
  type UtiacStatutoryAppealHearingList
} from "@hmcts/utiac-statutory-appeal-daily-hearing-list";
import { trackBackgroundTask } from "@hmcts/web-core";
import { generateWpafccWeeklyHearingListPdf, reformatWpafccWeeklyHearingListExcel, type WpafccWeeklyHearingList } from "@hmcts/wpafcc-weekly-hearing-list";
import { extractAndStoreArtefactSearch } from "../artefact-search-extractor.js";
import { getFileBuffer } from "../file-storage/file-retrieval.js";
import { findArtefactPushFields, isListTypeHidden } from "../repository/queries.js";
import { getUploadSubscriptionDecision, type UploadSubscriptionDecision } from "../subscription-schedule/upload-decision.js";
import { MAX_EXCEL_PAYLOAD_BYTES, MAX_PDF_PAYLOAD_BYTES, payloadSizeBytes } from "./payload-limits.js";

const LOCALE_TO_LANGUAGE: Record<string, string> = {
  en: "ENGLISH",
  cy: "WELSH"
};

interface GeneratePdfParams {
  artefactId: string;
  listTypeId: number;
  listTypeName?: string;
  contentDate: Date;
  locale: string;
  locationId: string;
  jsonData: unknown;
  provenance?: string;
  displayFrom?: Date | null;
  displayTo?: Date | null;
  logPrefix?: string;
}

interface GeneratePdfResult {
  pdfPath?: string;
  sizeBytes?: number;
  listTypeName?: string;
}

interface PdfResult {
  success: boolean;
  pdfPath?: string;
  sizeBytes?: number;
  error?: string;
}

type PdfGenerator = (params: GeneratePdfParams) => Promise<PdfResult>;

const rcjStandardGenerator: PdfGenerator = (p) =>
  generateRcjStandardDailyCauseListPdf({ ...p, jsonData: p.jsonData as StandardHearingList, listTypeName: p.listTypeName ?? "" });

const adminCourtGenerator: PdfGenerator = (p) =>
  generateAdministrativeCourtDailyCauseListPdf({ ...p, jsonData: p.jsonData as AdministrativeCourtHearingList, listTypeName: p.listTypeName ?? "" });

const iacDailyListGenerator: PdfGenerator = (p) => generateIacDailyListPdf({ ...p, jsonData: p.jsonData as IacDailyList, listTypeName: p.listTypeName ?? "" });

const sjpPublicGenerator: PdfGenerator = (p) => generateSjpPublicListPdf({ ...p, listTypeName: p.listTypeName ?? "", jsonData: p.jsonData as SjpJson });

const sjpPressGenerator: PdfGenerator = (p) => generateSjpPressListPdf({ ...p, listTypeName: p.listTypeName ?? "", jsonData: p.jsonData as SjpJson });

const siacPoacPaacGenerator: PdfGenerator = (p) =>
  generateSiacPoacPaacWeeklyHearingListPdf({ ...p, jsonData: p.jsonData as SiacPoacPaacHearingList, listTypeName: p.listTypeName ?? "" });

const SSCS_FRIENDLY_NAMES: Record<string, { en: string; cy: string }> = {
  SSCS_MIDLANDS_DAILY_HEARING_LIST: {
    en: "Midlands Social Security and Child Support Tribunal Daily Hearing List",
    cy: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Canolbarth Lloegr"
  },
  SSCS_SOUTH_EAST_DAILY_HEARING_LIST: {
    en: "South East Social Security and Child Support Tribunal Daily Hearing List",
    cy: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant De Ddwyrain"
  },
  SSCS_WALES_AND_SOUTH_WEST_DAILY_HEARING_LIST: {
    en: "Wales and South West Social Security and Child Support Tribunal Daily Hearing List",
    cy: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Cymru a De Orllewin Lloegr"
  },
  SSCS_SCOTLAND_DAILY_HEARING_LIST: {
    en: "Scotland Social Security and Child Support Tribunal Daily Hearing List",
    cy: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Yr Alban"
  },
  SSCS_NORTH_EAST_DAILY_HEARING_LIST: {
    en: "North East Social Security and Child Support Tribunal Daily Hearing List",
    cy: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Gogledd Ddwyrain Lloegr"
  },
  SSCS_NORTH_WEST_DAILY_HEARING_LIST: {
    en: "North West Social Security and Child Support Tribunal Daily Hearing List",
    cy: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Gogledd Orllewin Lloegr"
  },
  SSCS_LONDON_DAILY_HEARING_LIST: {
    en: "London Social Security and Child Support Tribunal Daily Hearing List",
    cy: "Rhestr Gwrandawiadau Dyddiol Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Llundain"
  }
};

const sscsGeneratorForListType =
  (listTypeName: string): PdfGenerator =>
  (p) => {
    const names = SSCS_FRIENDLY_NAMES[listTypeName];
    const localisedName = p.locale === "cy" ? names?.cy : names?.en;
    const friendlyName = localisedName ?? listTypeName;
    return generateSscsDailyHearingListPdf({
      ...p,
      jsonData: p.jsonData as SscsDailyHearingList,
      listTitle: friendlyName,
      courtName: friendlyName,
      importantInformationText: importantInformationByListType[listTypeName] ?? ""
    });
  };

const PDF_GENERATOR_REGISTRY: Partial<Record<string, PdfGenerator>> = {
  CIVIL_DAILY_CAUSE_LIST: (p) => generateCivilDailyCauseListPdf({ ...p, jsonData: p.jsonData as CivilCauseListData }),
  CIVIL_AND_FAMILY_DAILY_CAUSE_LIST: (p) => generateCauseListPdf({ ...p, jsonData: p.jsonData as CauseListData }),
  COP_DAILY_CAUSE_LIST: (p) => generateCopDailyCauseListPdf({ ...p, jsonData: p.jsonData as CopCauseListData }),
  FAMILY_DAILY_CAUSE_LIST: (p) => generateFamilyDailyCauseListPdf({ ...p, jsonData: p.jsonData as FamilyCauseListData }),
  ET_DAILY_LIST: (p) => generateEtDailyListPdf({ ...p, jsonData: p.jsonData as EtDailyCauseListData }),
  ET_FORTNIGHTLY_PRESS_LIST: (p) => generateEtFortnightlyPressListPdf({ ...p, jsonData: p.jsonData as EtFortnightlyCauseListData }),
  CST_WEEKLY_HEARING_LIST: (p) =>
    generateCareStandardsTribunalWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as CareStandardsTribunalHearingList
    }),
  SEND_DAILY_HEARING_LIST: (p) =>
    generateSendDailyHearingListPdf({
      ...p,
      jsonData: p.jsonData as SendDailyHearingList
    }),
  CIC_WEEKLY_HEARING_LIST: (p) =>
    generateCicWeeklyHearingListPdf({
      ...p,
      contentDate: p.contentDate,
      jsonData: p.jsonData as CicWeeklyHearingList
    }),
  AST_DAILY_HEARING_LIST: (p) =>
    generateAstDailyHearingListPdf({
      ...p,
      contentDate: p.contentDate,
      jsonData: p.jsonData as AstDailyHearingList
    }),
  CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST: rcjStandardGenerator,
  COUNTY_COURT_LONDON_CIVIL_DAILY_CAUSE_LIST: rcjStandardGenerator,
  COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST: rcjStandardGenerator,
  FAMILY_DIVISION_HIGH_COURT_DAILY_CAUSE_LIST: rcjStandardGenerator,
  KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST: rcjStandardGenerator,
  KINGS_BENCH_MASTERS_DAILY_CAUSE_LIST: rcjStandardGenerator,
  MAYOR_AND_CITY_CIVIL_DAILY_CAUSE_LIST: rcjStandardGenerator,
  SENIOR_COURTS_COSTS_OFFICE_DAILY_CAUSE_LIST: rcjStandardGenerator,
  LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: (p) =>
    generateLondonAdministrativeCourtDailyCauseListPdf({ ...p, jsonData: p.jsonData as LondonAdminCourtData }),
  BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST: (p) =>
    generateBusinessAndPropertyDivisionRollsBuildingDailyCauseListPdf({ ...p, jsonData: p.jsonData as BusinessAndPropertyRollsData }),
  INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST: (p) => generateInterimApplicationsDailyCauseListPdf({ ...p, jsonData: p.jsonData as InterimApplicationsData }),
  COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST: (p) => generateCourtOfAppealCivilDailyCauseListPdf({ ...p, jsonData: p.jsonData as CourtOfAppealCivilData }),
  IAC_DAILY_LIST: iacDailyListGenerator,
  IAC_DAILY_LIST_ADDITIONAL_CASES: iacDailyListGenerator,
  BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtGenerator,
  LEEDS_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtGenerator,
  BRISTOL_AND_CARDIFF_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtGenerator,
  MANCHESTER_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtGenerator,
  SJP_PUBLIC_LIST: sjpPublicGenerator,
  SJP_DELTA_PUBLIC_LIST: sjpPublicGenerator,
  SJP_PRESS_LIST: sjpPressGenerator,
  SJP_DELTA_PRESS_LIST: sjpPressGenerator,
  CROWN_DAILY_PDDA_LIST: (p) => generateCrownDailyListPdf({ ...p, jsonData: p.jsonData as CrownDailyListData }),
  CROWN_FIRM_PDDA_LIST: (p) => generateCrownFirmListPdf({ ...p, jsonData: p.jsonData as CrownFirmListData }),
  CROWN_ADVANCE_PDDA_LIST: (p) => generateCrownAdvanceListPdf({ ...p, jsonData: p.jsonData as CrownAdvanceListData }),
  SSCS_MIDLANDS_DAILY_HEARING_LIST: sscsGeneratorForListType("SSCS_MIDLANDS_DAILY_HEARING_LIST"),
  SSCS_SOUTH_EAST_DAILY_HEARING_LIST: sscsGeneratorForListType("SSCS_SOUTH_EAST_DAILY_HEARING_LIST"),
  SSCS_WALES_AND_SOUTH_WEST_DAILY_HEARING_LIST: sscsGeneratorForListType("SSCS_WALES_AND_SOUTH_WEST_DAILY_HEARING_LIST"),
  SSCS_SCOTLAND_DAILY_HEARING_LIST: sscsGeneratorForListType("SSCS_SCOTLAND_DAILY_HEARING_LIST"),
  SSCS_NORTH_EAST_DAILY_HEARING_LIST: sscsGeneratorForListType("SSCS_NORTH_EAST_DAILY_HEARING_LIST"),
  SSCS_NORTH_WEST_DAILY_HEARING_LIST: sscsGeneratorForListType("SSCS_NORTH_WEST_DAILY_HEARING_LIST"),
  SSCS_LONDON_DAILY_HEARING_LIST: sscsGeneratorForListType("SSCS_LONDON_DAILY_HEARING_LIST"),
  SIAC_WEEKLY_HEARING_LIST: siacPoacPaacGenerator,
  POAC_WEEKLY_HEARING_LIST: siacPoacPaacGenerator,
  PAAC_WEEKLY_HEARING_LIST: siacPoacPaacGenerator,
  FTT_TAX_WEEKLY_HEARING_LIST: (p) => generateFttTaxChamberWeeklyHearingListPdf({ ...p, jsonData: p.jsonData as FttTaxChamberHearingList }),
  FTT_LR_WEEKLY_HEARING_LIST: (p) => generateFttLrtWeeklyHearingListPdf({ ...p, jsonData: p.jsonData as FttLrtHearingList }),
  RPT_EASTERN_WEEKLY_HEARING_LIST: (p) =>
    generateFttRptWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as FttRptHearingList,
      courtName: "First-tier Tribunal (Residential Property Tribunal)",
      listTitle: "First-tier Tribunal (Residential Property Tribunal): Eastern region Weekly Hearing List"
    }),
  RPT_LONDON_WEEKLY_HEARING_LIST: (p) =>
    generateFttRptWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as FttRptHearingList,
      courtName: "First-tier Tribunal (Residential Property Tribunal)",
      listTitle: "First-tier Tribunal (Residential Property Tribunal): London region Weekly Hearing List"
    }),
  RPT_MIDLANDS_WEEKLY_HEARING_LIST: (p) =>
    generateFttRptWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as FttRptHearingList,
      courtName: "First-tier Tribunal (Residential Property Tribunal)",
      listTitle: "First-tier Tribunal (Residential Property Tribunal): Midlands region Weekly Hearing List"
    }),
  RPT_NORTHERN_WEEKLY_HEARING_LIST: (p) =>
    generateFttRptWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as FttRptHearingList,
      courtName: "First-tier Tribunal (Residential Property Tribunal)",
      listTitle: "First-tier Tribunal (Residential Property Tribunal): Northern region Weekly Hearing List"
    }),
  RPT_SOUTHERN_WEEKLY_HEARING_LIST: (p) =>
    generateFttRptWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as FttRptHearingList,
      courtName: "First-tier Tribunal (Residential Property Tribunal)",
      listTitle: "First-tier Tribunal (Residential Property Tribunal): Southern region Weekly Hearing List"
    }),
  FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST: (p) =>
    generateFttRptWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as FttRptHearingList,
      courtName: "First-tier Tribunal (Residential Property Tribunal)",
      listTitle: "First-tier Tribunal (Residential Property Tribunal): Market Rents Weekly Hearing List"
    }),
  GRC_WEEKLY_HEARING_LIST: (p) => generateGrcWeeklyHearingListPdf({ ...p, jsonData: p.jsonData as GrcWeeklyHearingList }),
  WPAFCC_WEEKLY_HEARING_LIST: (p) => generateWpafccWeeklyHearingListPdf({ ...p, jsonData: p.jsonData as WpafccWeeklyHearingList }),
  UT_IAC_STATUTORY_APPEALS_DAILY_HEARING_LIST: (p) =>
    generateUtiacStatutoryAppealDailyHearingListPdf({
      ...p,
      jsonData: p.jsonData as UtiacStatutoryAppealHearingList,
      contentDate: p.contentDate
    }),
  UT_IAC_JR_LONDON_DAILY_HEARING_LIST: (p) =>
    generateUtiacJrLondonDailyHearingListPdf({
      ...p,
      jsonData: p.jsonData as UtiacJrLondonHearingList,
      contentDate: p.contentDate
    }),
  UT_IAC_JR_LEEDS_DAILY_HEARING_LIST: (p) =>
    generateUtiacJrLeedsDailyHearingListPdf({
      ...p,
      jsonData: p.jsonData as UtiacJrLeedsHearingList,
      contentDate: p.contentDate
    }),
  UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST: (p) =>
    createUtiacJrDailyHearingListPdfGenerator("Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Manchester Daily Hearing List")({
      ...p,
      jsonData: p.jsonData as UtiacJrHearingList,
      contentDate: p.contentDate
    }),
  UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST: (p) =>
    createUtiacJrDailyHearingListPdfGenerator("Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Birmingham Daily Hearing List")({
      ...p,
      jsonData: p.jsonData as UtiacJrHearingList,
      contentDate: p.contentDate
    }),
  UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST: (p) =>
    createUtiacJrDailyHearingListPdfGenerator("Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Bristol and Cardiff Daily Hearing List")({
      ...p,
      jsonData: p.jsonData as UtiacJrHearingList,
      contentDate: p.contentDate
    }),
  UT_T_AND_CC_DAILY_HEARING_LIST: (p) => generateUtccDailyHearingListPdf({ ...p, jsonData: p.jsonData as UtccHearingList }),
  UT_LC_DAILY_HEARING_LIST: (p) => generateUtlcDailyHearingListPdf({ ...p, jsonData: p.jsonData as UtlcHearingList }),
  UT_AAC_DAILY_HEARING_LIST: (p) => generateUtaacDailyHearingListPdf({ ...p, jsonData: p.jsonData as UtaacHearingList }),
  MAGISTRATES_STANDARD_LIST: (p) => generateMagistratesStandardListPdf({ ...p, jsonData: p.jsonData as MagistratesStandardList }),
  MAGISTRATES_PUBLIC_LIST: (p) => generateMagistratesPublicListPdf({ ...p, jsonData: p.jsonData as MagistratesPublicListData }),
  PHT_WEEKLY_HEARING_LIST: (p) =>
    generatePhtWeeklyHearingListPdf({
      ...p,
      jsonData: p.jsonData as PhtHearingList
    }),
  MAGISTRATES_ADULT_COURT_LIST_DAILY: (p) => generateMagistratesAdultCourtListPdf({ ...p, jsonData: p.jsonData as MagistratesAdultCourtListData }),
  MAGISTRATES_ADULT_COURT_LIST_FUTURE: (p) => generateMagistratesAdultCourtListPdf({ ...p, jsonData: p.jsonData as MagistratesAdultCourtListData }),
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY: (p) =>
    generateMagistratesPublicAdultCourtListPdf({
      ...p,
      jsonData: p.jsonData as MagistratesPublicAdultCourtListData,
      listTitle: "Magistrates Public Adult Court List - Daily"
    }),
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE: (p) =>
    generateMagistratesPublicAdultCourtListPdf({
      ...p,
      jsonData: p.jsonData as MagistratesPublicAdultCourtListData,
      listTitle: "Magistrates Public Adult Court List - Future"
    })
};

interface GenerateExcelParams {
  artefactId: string;
  listTypeName: string;
  contentDate: Date;
  locale: string;
  locationId: string;
  jsonData: unknown;
  uploadedExcel?: Buffer;
  logPrefix?: string;
}

interface ExcelGenerationResult {
  hasExcel?: boolean;
  error?: string;
}

interface ExcelGeneratorResult {
  success: boolean;
  excelPath?: string;
  error?: string;
}

type ExcelGenerator = (params: GenerateExcelParams) => Promise<ExcelGeneratorResult>;

/**
 * Reuses the uploaded workbook when there is one. Otherwise the optional JSON generator builds the Excel;
 * without one the list has no Excel.
 */
function createUploadedExcelGenerator(reformat: (buffer: Buffer, locale: string) => Promise<Buffer>, generateFromJson?: ExcelGenerator): ExcelGenerator {
  const generate: ExcelGenerator = async (params) => {
    if (params.uploadedExcel) {
      const { excelPath } = await saveExcelToStorage(params.artefactId, await reformat(params.uploadedExcel, params.locale));
      return { success: true, excelPath };
    }

    return generateFromJson ? generateFromJson(params) : { success: false };
  };

  return async (params) => {
    const result = await generate(params).catch((error: unknown) => ({
      success: false,
      error: toErrorMessage(error)
    }));

    // The artefactId is reused when the same list is republished, so an earlier Excel must not outlive a publication that has none
    if (!result.success) {
      await deleteBlob(`${params.artefactId}.xlsx`, CONTAINER.PUBLICATIONS);
    }

    return result;
  };
}

const rcjStandardUploadedExcelGenerator = createUploadedExcelGenerator(reformatRcjStandardDailyCauseListExcel);
const adminCourtUploadedExcelGenerator = createUploadedExcelGenerator(reformatAdministrativeCourtDailyCauseListExcel);
const siacPoacPaacUploadedExcelGenerator = createUploadedExcelGenerator(reformatSiacPoacPaacWeeklyHearingListExcel);
const fttRptUploadedExcelGenerator = createUploadedExcelGenerator(reformatFttRptWeeklyHearingListExcel);
const sscsExcelGenerator = createUploadedExcelGenerator(reformatSscsDailyHearingListExcel, (p) =>
  generateSscsDailyHearingListExcel({ ...p, jsonData: p.jsonData as SscsDailyHearingList })
);

const EXCEL_GENERATOR_REGISTRY: Partial<Record<string, ExcelGenerator>> = {
  MAGISTRATES_PUBLIC_LIST: (p) => generateMagistratesPublicListExcel({ ...p, jsonData: p.jsonData as MagistratesPublicListData }),
  MAGISTRATES_STANDARD_LIST: (p) => generateMagistratesStandardListExcel({ ...p, jsonData: p.jsonData as MagistratesStandardList }),
  CROWN_DAILY_PDDA_LIST: (p) => generateCrownDailyListExcel({ ...p, jsonData: p.jsonData as CrownDailyListData }),
  CROWN_FIRM_PDDA_LIST: (p) => generateCrownFirmListExcel({ ...p, jsonData: p.jsonData as CrownFirmListData }),
  CROWN_ADVANCE_PDDA_LIST: (p) => generateCrownAdvanceListExcel({ ...p, jsonData: p.jsonData as CrownAdvanceListData }),
  MAGISTRATES_ADULT_COURT_LIST_DAILY: (p) => generateMagistratesAdultCourtListExcel({ ...p, jsonData: p.jsonData as MagistratesAdultCourtListData }),
  MAGISTRATES_ADULT_COURT_LIST_FUTURE: (p) => generateMagistratesAdultCourtListExcel({ ...p, jsonData: p.jsonData as MagistratesAdultCourtListData }),
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY: (p) =>
    generateMagistratesPublicAdultCourtListExcel({ ...p, jsonData: p.jsonData as MagistratesPublicAdultCourtListData }),
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE: (p) =>
    generateMagistratesPublicAdultCourtListExcel({ ...p, jsonData: p.jsonData as MagistratesPublicAdultCourtListData }),
  CIVIL_DAILY_CAUSE_LIST: (p) => generateCivilDailyCauseListExcel({ ...p, jsonData: p.jsonData as CivilCauseListData }),
  FAMILY_DAILY_CAUSE_LIST: (p) => generateFamilyDailyCauseListExcel({ ...p, jsonData: p.jsonData as FamilyCauseListData }),
  CIVIL_AND_FAMILY_DAILY_CAUSE_LIST: (p) => generateCivilAndFamilyDailyCauseListExcel({ ...p, jsonData: p.jsonData as CauseListData }),
  UT_T_AND_CC_DAILY_HEARING_LIST: (p) => generateUtccDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtccHearingList }),
  UT_LC_DAILY_HEARING_LIST: (p) => generateUtlcDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtlcHearingList }),
  UT_AAC_DAILY_HEARING_LIST: (p) => generateUtaacDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtaacHearingList }),
  UT_IAC_STATUTORY_APPEALS_DAILY_HEARING_LIST: (p) =>
    generateUtiacStatutoryAppealDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtiacStatutoryAppealHearingList }),
  UT_IAC_JR_LONDON_DAILY_HEARING_LIST: (p) => generateUtiacJrLondonDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtiacJrLondonHearingList }),
  UT_IAC_JR_LEEDS_DAILY_HEARING_LIST: (p) => generateUtiacJrDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtiacJrHearingList }),
  UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST: (p) => generateUtiacJrDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtiacJrHearingList }),
  UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST: (p) => generateUtiacJrDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtiacJrHearingList }),
  UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST: (p) => generateUtiacJrDailyHearingListExcel({ ...p, jsonData: p.jsonData as UtiacJrHearingList }),
  SJP_PUBLIC_LIST: async (p) => {
    const buffer = await generateSjpPublicListExcel(p.jsonData as SjpJson, p.locale === "cy" ? "cy" : "en");
    await saveExcelFile(p.artefactId, buffer);
    return { success: true, excelPath: `${p.artefactId}.xlsx` };
  },
  SJP_DELTA_PUBLIC_LIST: async (p) => {
    const buffer = await generateSjpPublicListExcel(p.jsonData as SjpJson, p.locale === "cy" ? "cy" : "en");
    await saveExcelFile(p.artefactId, buffer);
    return { success: true, excelPath: `${p.artefactId}.xlsx` };
  },
  SJP_PRESS_LIST: async (p) => {
    const buffer = await generateSjpPressListExcel(p.jsonData as SjpJson, p.locale === "cy" ? "cy" : "en");
    await saveExcelFile(p.artefactId, buffer);
    return { success: true, excelPath: `${p.artefactId}.xlsx` };
  },
  SJP_DELTA_PRESS_LIST: async (p) => {
    const buffer = await generateSjpPressListExcel(p.jsonData as SjpJson, p.locale === "cy" ? "cy" : "en");
    await saveExcelFile(p.artefactId, buffer);
    return { success: true, excelPath: `${p.artefactId}.xlsx` };
  },
  CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  COUNTY_COURT_LONDON_CIVIL_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  FAMILY_DIVISION_HIGH_COURT_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  KINGS_BENCH_MASTERS_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  MAYOR_AND_CITY_CIVIL_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  SENIOR_COURTS_COSTS_OFFICE_DAILY_CAUSE_LIST: rcjStandardUploadedExcelGenerator,
  LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: createUploadedExcelGenerator(reformatLondonAdministrativeCourtDailyCauseListExcel),
  BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtUploadedExcelGenerator,
  LEEDS_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtUploadedExcelGenerator,
  BRISTOL_AND_CARDIFF_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtUploadedExcelGenerator,
  MANCHESTER_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtUploadedExcelGenerator,
  COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST: createUploadedExcelGenerator(reformatCourtOfAppealCivilDailyCauseListExcel),
  BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST: createUploadedExcelGenerator(
    reformatBusinessAndPropertyDivisionRollsBuildingDailyCauseListExcel
  ),
  INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST: createUploadedExcelGenerator(reformatInterimApplicationsDailyCauseListExcel),
  SSCS_MIDLANDS_DAILY_HEARING_LIST: sscsExcelGenerator,
  SSCS_SOUTH_EAST_DAILY_HEARING_LIST: sscsExcelGenerator,
  SSCS_WALES_AND_SOUTH_WEST_DAILY_HEARING_LIST: sscsExcelGenerator,
  SSCS_SCOTLAND_DAILY_HEARING_LIST: sscsExcelGenerator,
  SSCS_NORTH_EAST_DAILY_HEARING_LIST: sscsExcelGenerator,
  SSCS_NORTH_WEST_DAILY_HEARING_LIST: sscsExcelGenerator,
  SSCS_LONDON_DAILY_HEARING_LIST: sscsExcelGenerator,
  PHT_WEEKLY_HEARING_LIST: createUploadedExcelGenerator(reformatPhtWeeklyHearingListExcel),
  CST_WEEKLY_HEARING_LIST: createUploadedExcelGenerator(reformatCareStandardsTribunalWeeklyHearingListExcel),
  SIAC_WEEKLY_HEARING_LIST: siacPoacPaacUploadedExcelGenerator,
  POAC_WEEKLY_HEARING_LIST: siacPoacPaacUploadedExcelGenerator,
  PAAC_WEEKLY_HEARING_LIST: siacPoacPaacUploadedExcelGenerator,
  GRC_WEEKLY_HEARING_LIST: createUploadedExcelGenerator(reformatGrcWeeklyHearingListExcel),
  CIC_WEEKLY_HEARING_LIST: createUploadedExcelGenerator(reformatCicWeeklyHearingListExcel),
  AST_DAILY_HEARING_LIST: createUploadedExcelGenerator(reformatAstDailyHearingListExcel),
  WPAFCC_WEEKLY_HEARING_LIST: createUploadedExcelGenerator(reformatWpafccWeeklyHearingListExcel),
  FTT_TAX_WEEKLY_HEARING_LIST: createUploadedExcelGenerator(reformatFttTaxChamberWeeklyHearingListExcel),
  FTT_LR_WEEKLY_HEARING_LIST: createUploadedExcelGenerator(reformatFttLrtWeeklyHearingListExcel),
  SEND_DAILY_HEARING_LIST: createUploadedExcelGenerator(reformatSendDailyHearingListExcel),
  RPT_EASTERN_WEEKLY_HEARING_LIST: fttRptUploadedExcelGenerator,
  RPT_LONDON_WEEKLY_HEARING_LIST: fttRptUploadedExcelGenerator,
  RPT_MIDLANDS_WEEKLY_HEARING_LIST: fttRptUploadedExcelGenerator,
  RPT_NORTHERN_WEEKLY_HEARING_LIST: fttRptUploadedExcelGenerator,
  RPT_SOUTHERN_WEEKLY_HEARING_LIST: fttRptUploadedExcelGenerator,
  FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST: fttRptUploadedExcelGenerator
};

export function listTypeHasExcel(listTypeName: string | undefined): boolean {
  return !!listTypeName && listTypeName in EXCEL_GENERATOR_REGISTRY;
}

export async function generatePublicationExcel(params: GenerateExcelParams): Promise<ExcelGenerationResult> {
  const { listTypeName, artefactId, logPrefix = "[Publication]" } = params;

  try {
    const generator = listTypeName ? EXCEL_GENERATOR_REGISTRY[listTypeName] : undefined;
    if (!generator) {
      return {};
    }

    const result = await generator(params);

    if (result.success && result.excelPath) {
      return { hasExcel: true };
    }

    if (result.error) {
      console.warn(`${logPrefix} Excel generation failed:`, { artefactId, error: result.error });
    }

    return {};
  } catch (error) {
    console.error(`${logPrefix} Excel generation error:`, { artefactId, error: toErrorMessage(error) });
    return {};
  }
}

export async function generatePublicationPdf(params: GeneratePdfParams): Promise<GeneratePdfResult> {
  const { listTypeId, artefactId, logPrefix = "[Publication]" } = params;

  try {
    const listType = await prisma.listType.findUnique({ where: { id: listTypeId }, select: { name: true } });
    const listTypeName = listType?.name ?? "";
    const generator = listTypeName ? PDF_GENERATOR_REGISTRY[listTypeName] : undefined;
    if (!generator) {
      return { listTypeName };
    }

    const pdfResult = await generator({ ...params, listTypeName });

    if (pdfResult.success && pdfResult.pdfPath) {
      return {
        pdfPath: pdfResult.pdfPath,
        sizeBytes: pdfResult.sizeBytes,
        listTypeName
      };
    }

    console.warn(`${logPrefix} PDF generation failed:`, { artefactId, error: pdfResult.error });
    return { listTypeName };
  } catch (error) {
    console.error(`${logPrefix} PDF generation error:`, { artefactId, error: toErrorMessage(error) });
    return {};
  }
}

interface SendNotificationsParams {
  artefactId: string;
  locationId: string;
  listTypeId: number;
  contentDate: Date;
  jsonData?: unknown;
  payloadSizeBytes?: number;
  pdfFilePath?: string;
  excelPath?: string;
  locale?: string;
  logPrefix?: string;
}

interface SendNotificationsResult {
  success: boolean;
  totalSubscriptions?: number;
  sent?: number;
  failed?: number;
  skipped?: number;
}

export async function sendPublicationNotificationsForArtefact(params: SendNotificationsParams): Promise<SendNotificationsResult> {
  const { artefactId, locationId, listTypeId, contentDate, jsonData, pdfFilePath, excelPath, locale, logPrefix = "[Publication]" } = params;

  try {
    const locationIdNum = Number.parseInt(locationId, 10);
    if (Number.isNaN(locationIdNum)) {
      console.error(`${logPrefix} Invalid location ID for notifications:`, locationId);
      return { success: false };
    }

    const location = await getLocationById(locationIdNum);
    if (!location) {
      console.warn(`${logPrefix} Location not found for notifications:`, { locationId });
      return { success: false };
    }

    const flatFileResult = await loadFlatFileAttachment(artefactId, logPrefix);
    if (flatFileResult.status === "missing") {
      console.error(`${logPrefix} Flat file not found in blob storage, no subscription emails sent:`, { artefactId });
      return { success: false };
    }
    const flatFile = flatFileResult.status === "found" ? flatFileResult.flatFile : undefined;

    const listTypeFriendlyName = await findListTypeFriendlyName(listTypeId, logPrefix);
    const event = {
      publicationId: artefactId,
      locationId,
      locationName: location.name,
      hearingListName: listTypeFriendlyName,
      publicationDate: contentDate,
      listTypeId,
      jsonData,
      payloadSizeBytes: params.payloadSizeBytes,
      pdfFilePath
    };

    const result = await sendLocationAndCaseSubscriptionNotifications(artefactId, { ...event, excelPath, flatFile });
    logNotificationErrors(`${logPrefix} Notification errors:`, result.errors);

    const totals = { totalSubscriptions: result.totalSubscriptions, sent: result.sent, failed: result.failed, skipped: result.skipped };
    const listTypeTotals = locale
      ? await sendListTypeNotifications({ ...event, language: LOCALE_TO_LANGUAGE[locale] ?? "ENGLISH", flatFile }, result.notifiedUserIds, logPrefix)
      : undefined;

    if (listTypeTotals) {
      totals.totalSubscriptions += listTypeTotals.totalSubscriptions;
      totals.sent += listTypeTotals.sent;
      totals.failed += listTypeTotals.failed;
      totals.skipped += listTypeTotals.skipped;
    }

    return { success: true, ...totals };
  } catch (error) {
    console.error(`${logPrefix} Failed to send notifications:`, { artefactId, error: toErrorMessage(error) });
    return { success: false };
  }
}

async function findListTypeFriendlyName(listTypeId: number, logPrefix: string): Promise<string> {
  const fallbackName = `LIST_TYPE_${listTypeId}`;
  try {
    const listType = await prisma.listType.findUnique({ where: { id: listTypeId }, select: { friendlyName: true } });
    return listType?.friendlyName || fallbackName;
  } catch (error) {
    console.warn(`${logPrefix} List type lookup failed, using fallback name:`, { listTypeId, error: toErrorMessage(error) });
    return fallbackName;
  }
}

function logNotificationErrors(message: string, errors: unknown[]) {
  if (errors.length === 0) {
    return;
  }
  const sanitizedErrors = errors.map((error) => {
    const errorStr = typeof error === "string" ? error : JSON.stringify(error);
    return errorStr.replace(/\b[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]");
  });
  console.error(message, { count: errors.length, errors: sanitizedErrors });
}

async function sendListTypeNotifications(
  event: Parameters<typeof sendListTypePublicationNotifications>[0],
  notifiedUserIds: string[],
  logPrefix: string
): Promise<NotificationTotals | undefined> {
  try {
    const listTypeResult = await sendListTypePublicationNotifications(event, notifiedUserIds);
    logNotificationErrors(`${logPrefix} List type notification errors:`, listTypeResult.errors);
    return listTypeResult;
  } catch (error) {
    console.error(`${logPrefix} Failed to send list type notifications:`, { artefactId: event.publicationId, error: toErrorMessage(error) });
    return undefined;
  }
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Flat files are emailed as the uploaded document, so it is loaded once here and
// shared across every subscriber. @hmcts/notifications cannot load it itself
// because it must not depend on @hmcts/publication.
async function loadFlatFileAttachment(artefactId: string, logPrefix: string): Promise<FlatFileLoadResult> {
  const artefact = await findFlatFileArtefact(artefactId, logPrefix);
  if (!artefact?.isFlatFile) {
    return { status: "not-flat-file" };
  }

  const buffer = await getFileBuffer(artefactId);
  if (!buffer) {
    return { status: "missing" };
  }

  return { status: "found", flatFile: { buffer, fileName: getNotifyFileName(artefact.sourceArtefactId) } };
}

async function findFlatFileArtefact(artefactId: string, logPrefix: string) {
  try {
    return await prisma.artefact.findUnique({ where: { artefactId }, select: { isFlatFile: true, sourceArtefactId: true } });
  } catch (error) {
    console.error(`${logPrefix} Artefact lookup failed, treating publication as not a flat file:`, {
      artefactId,
      error: toErrorMessage(error)
    });
    return null;
  }
}

// source_artefact_id is optional for API ingestion and may lack an extension, which Notify
// needs to serve the download. Without one the filename is omitted and Notify infers the type
// from the file contents, as legacy PIP always did.
function getNotifyFileName(sourceArtefactId: string | null): string | undefined {
  return sourceArtefactId && path.extname(sourceArtefactId) ? sourceArtefactId : undefined;
}

interface NotificationTotals {
  totalSubscriptions: number;
  sent: number;
  failed: number;
  skipped: number;
}

type FlatFileLoadResult = { status: "not-flat-file" } | { status: "missing" } | { status: "found"; flatFile: FlatFileAttachment };

interface ProcessPublicationParams {
  artefactId: string;
  locationId: string;
  listTypeId: number;
  contentDate: Date;
  locale: string;
  jsonData?: unknown;
  /** Size of the payload as received (raw bytes, including whitespace). Falls back to the re-serialised jsonData size. */
  payloadSizeBytes?: number;
  provenance?: string;
  displayFrom?: Date | null;
  displayTo?: Date | null;
  sensitivity?: string;
  language?: string;
  isUpdate?: boolean;
  uploadedExcel?: Buffer;
  skipNotifications?: boolean;
  skipThirdPartyPush?: boolean;
  logPrefix?: string;
}

// type and sourceArtefactId are read from the artefact row only when a push happens, so no caller has to pass them.
export interface ThirdPartyPublicationParams extends Omit<ThirdPartyPushParams, "loadFiles" | "loadArtefactFields"> {
  /** Blob name of the generated PDF in the publications container, if one was generated. */
  pdfBlobName?: string;
}

interface GeneratedFiles {
  pdfPath?: string;
  pdfSizeBytes?: number;
  excelPath?: string;
  listTypeName?: string;
}

interface ProcessPublicationResult {
  pdfPath?: string;
  pdfSizeBytes?: number;
  excelPath?: string;
  notificationsSent?: number;
  notificationsFailed?: number;
}

export async function processPublication(params: ProcessPublicationParams): Promise<ProcessPublicationResult> {
  const {
    artefactId,
    locationId,
    listTypeId,
    contentDate,
    locale,
    jsonData,
    payloadSizeBytes: receivedPayloadBytes,
    provenance,
    displayFrom,
    displayTo,
    sensitivity = "",
    language = "",
    isUpdate = false,
    skipNotifications = false,
    skipThirdPartyPush = false,
    logPrefix = "[Publication]"
  } = params;

  // Taken before file generation, which can run past London midnight, so the decision matches the lastReceivedDate just written.
  const decisionTime = new Date();
  const result: ProcessPublicationResult = {};
  let knownListTypeName: string | undefined;

  if (isUpdate) {
    await deletePreviousPublicationFiles(artefactId, logPrefix);
  }

  if (jsonData) {
    const { listTypeName, ...outputs } = await generatePublicationFiles({ ...params, jsonData, logPrefix });
    Object.assign(result, outputs);
    knownListTypeName = listTypeName;
  }

  // Hidden list types must not leak by email or to third parties; the publication is still stored
  // and its files generated so it is complete when the list type is shown again.
  const isHidden = await isListTypeHidden(listTypeId);
  if (isHidden) {
    console.log(`${logPrefix} List type hidden; notifications and third-party push skipped`, { artefactId, listTypeId });
  }

  const resolvedListTypeName = await resolveListTypeName(artefactId, listTypeId, knownListTypeName, logPrefix);
  const decision = getUploadSubscriptionDecision({ displayFrom, displayTo, listTypeName: resolvedListTypeName }, decisionTime);

  logDeferredSubscriptions(decision, artefactId, resolvedListTypeName, logPrefix);

  if (!skipNotifications && !isHidden && decision.notifyEmail) {
    const notificationResult = await sendPublicationNotificationsForArtefact({
      artefactId,
      locationId,
      listTypeId,
      contentDate,
      jsonData,
      payloadSizeBytes: receivedPayloadBytes,
      pdfFilePath: result.pdfPath,
      excelPath: result.excelPath,
      locale,
      logPrefix
    });

    result.notificationsSent = notificationResult.sent;
    result.notificationsFailed = notificationResult.failed;
  }

  if (!skipThirdPartyPush && !isHidden) {
    startThirdPartyDelivery(
      {
        artefactId,
        locationId,
        listTypeId,
        contentDate,
        sensitivity,
        language,
        displayFrom,
        displayTo,
        provenance: provenance ?? "",
        isUpdate,
        jsonData,
        pdfBlobName: result.pdfPath,
        logPrefix
      },
      decision.pushThirdParty
    );
  }

  return result;
}

async function generatePublicationFiles(params: ProcessPublicationParams & { jsonData: unknown; logPrefix: string }): Promise<GeneratedFiles> {
  const { artefactId, locationId, listTypeId, contentDate, locale, jsonData, provenance, displayFrom, displayTo, uploadedExcel, logPrefix } = params;

  try {
    await extractAndStoreArtefactSearch(artefactId, listTypeId, jsonData);
  } catch (error) {
    console.error(`${logPrefix} Failed to extract artefact search data:`, { artefactId, error: toErrorMessage(error) });
  }

  const payloadBytes = params.payloadSizeBytes ?? payloadSizeBytes(jsonData);
  const files: GeneratedFiles = {};
  let listTypeName = "";

  if (payloadBytes < MAX_PDF_PAYLOAD_BYTES) {
    const pdfResult = await generatePublicationPdf({
      artefactId,
      listTypeId,
      contentDate,
      locale,
      locationId,
      jsonData,
      provenance,
      displayFrom,
      displayTo,
      logPrefix
    });
    files.pdfPath = pdfResult.pdfPath;
    files.pdfSizeBytes = pdfResult.sizeBytes;
    listTypeName = pdfResult.listTypeName ?? "";
  } else {
    console.log(`${logPrefix} PDF skipped generation: source payload ${payloadBytes} bytes exceeds limit ${MAX_PDF_PAYLOAD_BYTES}`, { artefactId });
    listTypeName = (await resolveListTypeName(artefactId, listTypeId, undefined, logPrefix)) ?? "";
  }
  files.listTypeName = listTypeName || undefined;

  if (payloadBytes >= MAX_EXCEL_PAYLOAD_BYTES) {
    console.log(`${logPrefix} Excel skipped generation: source payload ${payloadBytes} bytes exceeds limit ${MAX_EXCEL_PAYLOAD_BYTES}`, { artefactId });
    return files;
  }

  const excelResult = await generatePublicationExcel({ artefactId, listTypeName, contentDate, locale, locationId, jsonData, uploadedExcel, logPrefix });
  if (excelResult.hasExcel) {
    files.excelPath = `${artefactId}.xlsx`;
  }
  return files;
}

function logDeferredSubscriptions(decision: UploadSubscriptionDecision, artefactId: string, listTypeName: string | undefined, logPrefix: string) {
  if (decision.notifyEmail && decision.pushThirdParty) {
    return;
  }
  console.info(`${logPrefix} Subscription notifications not sent at upload:`, {
    artefactId,
    listTypeName,
    reason: decision.reason,
    email: decision.notifyEmail,
    thirdParty: decision.pushThirdParty
  });
}

function startThirdPartyDelivery(params: ThirdPartyPublicationParams & { logPrefix: string }, shouldPushLegacy: boolean) {
  const { artefactId, isUpdate, jsonData, logPrefix } = params;

  if (shouldPushLegacy) {
    const thirdPartyPush = pushPublicationToThirdParties(params).catch((error) => {
      console.error(`${logPrefix} Third-party push failed:`, error);
    });
    trackBackgroundTask(thirdPartyPush, `thirdPartyPush artefactId=${artefactId}`);
  }

  const thirdPartyFulfilment = sendPublicationToThirdParties({ artefactId, isUpdate, jsonData, logPrefix }).catch((error) => {
    console.error(`${logPrefix} Third-party OAuth fulfilment failed:`, { artefactId, error: toErrorMessage(error) });
  });
  trackBackgroundTask(thirdPartyFulfilment, `thirdPartyOAuthFulfilment artefactId=${artefactId}`);
}

async function resolveListTypeName(artefactId: string, listTypeId: number, known: string | undefined, logPrefix: string): Promise<string | undefined> {
  if (known) {
    return known;
  }

  try {
    const listType = await prisma.listType.findUnique({ where: { id: listTypeId }, select: { name: true } });
    if (!listType) {
      console.error(`${logPrefix} List type not found, no subscription emails sent at upload:`, { artefactId, listTypeId });
    }
    return listType?.name;
  } catch (error) {
    console.error(`${logPrefix} List type lookup failed, no subscription emails sent at upload:`, {
      artefactId,
      listTypeId,
      error: toErrorMessage(error)
    });
    return undefined;
  }
}

// The files are downloaded here because @hmcts/legacy-third-party-fulfilment must not depend on @hmcts/publication.
export function pushPublicationToThirdParties(params: ThirdPartyPublicationParams): Promise<ThirdPartyPushOutcome> {
  const { pdfBlobName, ...pushParams } = params;
  const logPrefix = params.logPrefix ?? "[ThirdParty]";

  return sendThirdPartyPublications({
    ...pushParams,
    loadArtefactFields: () => findArtefactPushFields(params.artefactId),
    loadFiles: () => loadThirdPartyFiles(params.artefactId, pdfBlobName, logPrefix)
  });
}

async function loadThirdPartyFiles(artefactId: string, pdfBlobName: string | undefined, logPrefix: string): Promise<PushFiles | null> {
  const flatFileResult = await loadFlatFileAttachment(artefactId, logPrefix);
  if (flatFileResult.status === "missing") {
    return null;
  }
  if (flatFileResult.status === "found") {
    return { flatFile: flatFileResult.flatFile.buffer };
  }

  // A JSON publication with no PDF (generation skipped or failed) is still pushed as JSON.
  const pdf = pdfBlobName ? await downloadBlob(pdfBlobName, CONTAINER.PUBLICATIONS) : null;
  return pdf ? { pdf } : {};
}

// An update reuses the artefactId, so files from the previous version would otherwise still be served and
// attached to emails when the new version skips them. Mirrors legacy deleteFiles on update.
async function deletePreviousPublicationFiles(artefactId: string, logPrefix: string) {
  await Promise.all(
    [`${artefactId}.pdf`, `${artefactId}.xlsx`].map(async (blobName) => {
      try {
        await deleteBlob(blobName, CONTAINER.PUBLICATIONS);
      } catch (error) {
        console.error(`${logPrefix} Failed to delete previous publication file:`, {
          artefactId,
          blobName,
          error: toErrorMessage(error)
        });
      }
    })
  );
}
