import {
  magistratesStandardListCy as cy,
  magistratesStandardListEn as en,
  type MagistratesStandardList,
  renderMagistratesStandardListData,
  validateMagistratesStandardList
} from "@hmcts/magistrates-standard-list";
import { getProvenanceLabel } from "@hmcts/publication";
import { createListTypeHandler } from "../list-type-handler.js";

export const GET = createListTypeHandler<MagistratesStandardList>({
  en,
  cy,
  validate: validateMagistratesStandardList,
  logPrefix: "magistrates-standard-list",
  checkAccess: true,
  render: async ({ artefact, jsonData, locale, res }) => {
    const t = locale === "cy" ? cy : en;
    const { header, listData } = await renderMagistratesStandardListData(jsonData, {
      locale,
      locationId: artefact.locationId,
      contentDate: artefact.contentDate
    });
    const dataSource = getProvenanceLabel(artefact.provenance, locale);
    res.render("magistrates-standard-list", { en, cy, t, pageTitle: t.title, header, listData, dataSource });
  }
});
