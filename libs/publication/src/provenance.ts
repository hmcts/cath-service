import { provenanceLabelsEn } from "@hmcts/list-types-common/provenance-labels";

export const PROVENANCE_LABELS: Record<string, string> = provenanceLabelsEn;

export enum Provenance {
  MANUAL_UPLOAD = "MANUAL_UPLOAD",
  SNL = "SNL",
  COMMON_PLATFORM = "COMMON_PLATFORM",
  CP_CATH = "CP_CATH",
  PDDA = "PDDA"
}
