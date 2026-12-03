export interface SscsDailyHearing {
  venue: string;
  appealReferenceNumber: string;
  hearingType: string;
  appellant: string;
  courtroom: string;
  hearingTime: string;
  tribunal: string;
  "fta/respondent": string;
  additionalInformation: string;
}

export type SscsDailyHearingList = SscsDailyHearing[];

export type RenderedSscsDailyHearing = Omit<SscsDailyHearing, "fta/respondent"> & { respondent: string };
