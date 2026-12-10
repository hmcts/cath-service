export const COMMUNICATION_TYPES = {
  ALL_USERS: "ALL_USERS",
  USER_ROLE: "USER_ROLE",
  USER_PROVENANCE: "USER_PROVENANCE",
  VENUE: "VENUE",
  JURISDICTION: "JURISDICTION"
} as const;

export const COMMUNICATION_PROVENANCES = ["CFT_IDAM", "CRIME_IDAM", "PI_AAD", "SSO"] as const;

export const MAX_MESSAGE_LENGTH = 1_000;

export type CommunicationType = (typeof COMMUNICATION_TYPES)[keyof typeof COMMUNICATION_TYPES];

export type CommunicationProvenance = (typeof COMMUNICATION_PROVENANCES)[number];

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

export interface UserCommunicationInput {
  communicationType: CommunicationType;
  message: string;
  welshMessage: string | null;
  userRoles: string[];
  userProvenances: string[];
  locationIds: number[];
  subJurisdictionIds: number[];
}

export interface UserCommunicationRecord extends UserCommunicationInput {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserCommunicationSession {
  userCommunication?: {
    operation: "created" | "updated" | "deleted";
  };
}

export interface SelectOption {
  value: string;
  text: string;
}
