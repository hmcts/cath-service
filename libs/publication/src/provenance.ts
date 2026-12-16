import { provenanceLabelsCy } from "@hmcts/list-types-common";

export enum Provenance {
  MANUAL_UPLOAD = "MANUAL_UPLOAD",
  SNL = "SNL",
  COMMON_PLATFORM = "COMMON_PLATFORM",
  CP_CATH = "CP_CATH",
  PDDA = "PDDA"
}

export const PROVENANCE_LABELS: Record<string, string> = {
  [Provenance.MANUAL_UPLOAD]: "Manual Upload",
  [Provenance.SNL]: "SNL",
  [Provenance.COMMON_PLATFORM]: "Common Platform",
  [Provenance.CP_CATH]: "CP-CaTH",
  [Provenance.PDDA]: "PDDA"
};

export function getProvenanceLabel(provenance: string | null | undefined, locale: string): string {
  if (!provenance) {
    return "";
  }

  // Read inside the function, not at module load: list-types-common imports @hmcts/publication,
  // so a top-level read of provenanceLabelsCy could hit an uninitialised binding.
  if (locale === "cy" && provenance === Provenance.MANUAL_UPLOAD) {
    return provenanceLabelsCy.MANUAL_UPLOAD;
  }

  return Object.hasOwn(PROVENANCE_LABELS, provenance) ? PROVENANCE_LABELS[provenance] : provenance;
}
