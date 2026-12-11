export const COMMUNICATION_TYPES = {
  ALL_USERS: "ALL_USERS",
  USER_ROLE: "USER_ROLE",
  USER_PROVENANCE: "USER_PROVENANCE",
  VENUE: "VENUE",
  JURISDICTION: "JURISDICTION"
} as const;

export type CommunicationType = (typeof COMMUNICATION_TYPES)[keyof typeof COMMUNICATION_TYPES];

export interface CommunicationMessage {
  message: string;
  welshMessage: string | null;
}

export interface CommunicationUser {
  role?: string;
  provenance?: string;
}

export interface CommunicationLocation {
  locationId: number;
  subJurisdictions: number[];
}
