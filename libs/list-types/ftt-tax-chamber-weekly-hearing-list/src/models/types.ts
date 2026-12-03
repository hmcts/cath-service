export interface FttTaxChamberHearing {
  date: string;
  hearingTime: string;
  caseName: string;
  caseReferenceNumber: string;
  judges: string;
  members: string;
  "venue/platform": string;
}

export type FttTaxChamberHearingList = FttTaxChamberHearing[];

export type RenderedFttTaxChamberHearing = Omit<FttTaxChamberHearing, "venue/platform"> & { venuePlatform: string };
