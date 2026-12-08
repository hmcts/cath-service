import {
  buildImportantInformationText,
  fttRptWeeklyHearingListCy as cy,
  fttRptWeeklyHearingListEn as en,
  type FttRptHearingList,
  renderFttRptData
} from "@hmcts/ftt-rpt-weekly-hearing-list";
import { schemaPath } from "@hmcts/ftt-rpt-weekly-hearing-list/config";
import { createJsonValidator } from "@hmcts/list-types-common";
import type { Artefact } from "@hmcts/publication";
import type { Response } from "express";
import { createSimpleListTypeHandler, resolveDataSource } from "../list-type-handler.js";

export const ROUTES = [
  "/rpt-eastern-weekly-hearing-list",
  "/rpt-london-weekly-hearing-list",
  "/ftt-rpt-market-rents-weekly-hearing-list",
  "/rpt-midlands-weekly-hearing-list",
  "/rpt-northern-weekly-hearing-list",
  "/rpt-southern-weekly-hearing-list"
];

const validate = createJsonValidator(schemaPath);

const LIST_TYPE_CONFIG: Record<string, { enCourtName: string; cyCourtName: string; enTitle: string; cyTitle: string }> = {
  RPT_EASTERN_WEEKLY_HEARING_LIST: {
    enCourtName: en.rptEasternCourtName,
    cyCourtName: cy.rptEasternCourtName,
    enTitle: en.rptEasternPageTitle,
    cyTitle: cy.rptEasternPageTitle
  },
  RPT_LONDON_WEEKLY_HEARING_LIST: {
    enCourtName: en.rptLondonCourtName,
    cyCourtName: cy.rptLondonCourtName,
    enTitle: en.rptLondonPageTitle,
    cyTitle: cy.rptLondonPageTitle
  },
  RPT_MIDLANDS_WEEKLY_HEARING_LIST: {
    enCourtName: en.rptMidlandsCourtName,
    cyCourtName: cy.rptMidlandsCourtName,
    enTitle: en.rptMidlandsPageTitle,
    cyTitle: cy.rptMidlandsPageTitle
  },
  RPT_NORTHERN_WEEKLY_HEARING_LIST: {
    enCourtName: en.rptNorthernCourtName,
    cyCourtName: cy.rptNorthernCourtName,
    enTitle: en.rptNorthernPageTitle,
    cyTitle: cy.rptNorthernPageTitle
  },
  RPT_SOUTHERN_WEEKLY_HEARING_LIST: {
    enCourtName: en.rptSouthernCourtName,
    cyCourtName: cy.rptSouthernCourtName,
    enTitle: en.rptSouthernPageTitle,
    cyTitle: cy.rptSouthernPageTitle
  },
  FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST: {
    enCourtName: en.rptMarketRentsCourtName,
    cyCourtName: cy.rptMarketRentsCourtName,
    enTitle: en.rptMarketRentsPageTitle,
    cyTitle: cy.rptMarketRentsPageTitle
  }
};

const MARKET_RENTS_LIST_TYPE = "FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST";

function guardArtefact(artefact: Artefact, res: Response): boolean {
  if (!artefact.listTypeName || !LIST_TYPE_CONFIG[artefact.listTypeName]) {
    res.status(400).render("errors/common", {
      en,
      cy,
      errorTitle: "Invalid List Type",
      errorMessage: "This list type is not supported by this module"
    });
    return true;
  }
  return false;
}

export const GET = createSimpleListTypeHandler<FttRptHearingList>({
  en,
  cy,
  validate,
  logPrefix: "ftt-rpt-weekly-hearing-list",
  serverError: { errorTitle: "Server Error", errorMessage: "An error occurred while loading the list" },
  guardArtefact,
  render: ({ artefact, jsonData, locale, res }) => {
    const t = locale === "cy" ? cy : en;
    const listTypeName = artefact.listTypeName ?? "";
    const listTypeConfig = LIST_TYPE_CONFIG[listTypeName];
    const courtName = locale === "cy" ? listTypeConfig.cyCourtName : listTypeConfig.enCourtName;
    const listTitle = locale === "cy" ? listTypeConfig.cyTitle : listTypeConfig.enTitle;

    const { header, hearings } = renderFttRptData(jsonData, {
      locale,
      courtName,
      contentDate: artefact.contentDate,
      lastReceivedDate: artefact.lastReceivedDate.toISOString(),
      listTitle
    });

    const dataSource = resolveDataSource(artefact.provenance, t as { provenanceLabels?: Record<string, string> });
    const regionalEmail = t.rptRegionalEmail[listTypeName as keyof typeof t.rptRegionalEmail];
    if (!regionalEmail) {
      throw new Error(`No regional email configured for list type: ${listTypeName}`);
    }
    const importantInformationText = buildImportantInformationText(t.importantInformationTextTemplate, regionalEmail);
    const extraInformationText = listTypeName === MARKET_RENTS_LIST_TYPE ? t.marketRentsExtraInformation : "";

    res.render("ftt-rpt-weekly-hearing-list", {
      en,
      cy,
      t,
      title: header.listTitle,
      header,
      hearings,
      dataSource,
      importantInformationText,
      extraInformationText
    });
  }
});
