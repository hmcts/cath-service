export interface FttLrtHearing {
  date: string;
  hearingTime: string;
  caseName: string;
  caseReferenceNumber: string;
  judge: string;
  "venue/platform": string;
}

export type FttLrtHearingList = FttLrtHearing[];

export type RenderedFttLrtHearing = Omit<FttLrtHearing, "venue/platform"> & { venuePlatform: string };
