// OG CaTH's ArtefactType (pip-data-models). AI CaTH treats every type but LCSU as a publication of its list type;
// the types differ only in their display date rules (see parsePublicationHeaders).
export enum ArtefactType {
  LIST = "LIST",
  JUDGEMENTS_AND_OUTCOMES = "JUDGEMENTS_AND_OUTCOMES",
  GENERAL_PUBLICATION = "GENERAL_PUBLICATION",
  LCSU = "LCSU"
}
