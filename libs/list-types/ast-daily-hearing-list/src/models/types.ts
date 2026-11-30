export interface AstDailyHearing {
  appellant: string;
  appealReferenceNumber: string;
  caseType: string;
  hearingType: string;
  hearingTime: string;
  tribunal?: string;
  additionalInformation: string;
}

export type AstDailyHearingList = AstDailyHearing[];
