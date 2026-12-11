import { USER_ROLES } from "@hmcts/account";
import { getAllSubJurisdictions, getLocationsByIds } from "@hmcts/location";
import { COMMUNICATION_PROVENANCES, COMMUNICATION_TYPES, type CommunicationType, MAX_MESSAGE_LENGTH } from "./model.js";

const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/;
// Postgres int4 upper bound: larger values would make Prisma throw instead of failing validation
const MAX_DATABASE_INTEGER = 2_147_483_647;
const LOCATION_ID_SEPARATOR = /[\s,]+/;
const COMMUNICATION_TYPE_VALUES: readonly string[] = Object.values(COMMUNICATION_TYPES);
const ROLE_VALUES: readonly string[] = Object.values(USER_ROLES);
const PROVENANCE_VALUES: readonly string[] = COMMUNICATION_PROVENANCES;

export function parseCommunicationForm(body: Record<string, unknown> = {}): CommunicationForm {
  return {
    communicationType: toText(body.communicationType),
    message: toText(body.message),
    welshMessage: toText(body.welshMessage) || null,
    userRoles: toList(body.userRoles),
    userProvenances: toList(body.userProvenances),
    locationIds: toText(body.locationIds).split(LOCATION_ID_SEPARATOR).filter(Boolean),
    subJurisdictionIds: toList(body.subJurisdictionIds)
  };
}

export async function validateCommunication(form: CommunicationForm): Promise<FormError[]> {
  const typeErrors: FormError[] = isCommunicationType(form.communicationType) ? [] : [{ field: "communicationType", code: "typeRequired" }];
  const targetErrors = await validateTargets(form);

  return [...typeErrors, ...targetErrors, ...validateMessages(form)];
}

export function isCommunicationType(value: string): value is CommunicationType {
  return COMMUNICATION_TYPE_VALUES.includes(value);
}

export function toDatabaseId(value: string): number | null {
  if (!POSITIVE_INTEGER_PATTERN.test(value)) {
    return null;
  }

  const id = Number(value);
  return id <= MAX_DATABASE_INTEGER ? id : null;
}

function toText(value: unknown): string {
  // Browsers submit textarea line breaks as CRLF, which would count twice against the length limit
  return typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
}

function toList(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function validateTargets(form: CommunicationForm): Promise<FormError[]> {
  switch (form.communicationType) {
    case COMMUNICATION_TYPES.USER_ROLE:
      return validateChoices(form.userRoles, ROLE_VALUES, { field: "userRoles", code: "rolesRequired" });
    case COMMUNICATION_TYPES.USER_PROVENANCE:
      return validateChoices(form.userProvenances, PROVENANCE_VALUES, { field: "userProvenances", code: "provenancesRequired" });
    case COMMUNICATION_TYPES.VENUE:
      return validateLocations(form.locationIds);
    case COMMUNICATION_TYPES.JURISDICTION:
      return validateSubJurisdictions(form.subJurisdictionIds);
    default:
      return [];
  }
}

function validateChoices(values: string[], allowed: readonly string[], error: FormError): FormError[] {
  const isValid = values.length > 0 && values.every((value) => allowed.includes(value));
  return isValid ? [] : [error];
}

async function validateLocations(values: string[]): Promise<FormError[]> {
  if (values.length === 0) {
    return [{ field: "locationIds", code: "locationsRequired" }];
  }

  if (!values.every((value) => POSITIVE_INTEGER_PATTERN.test(value))) {
    return [{ field: "locationIds", code: "locationsInvalid" }];
  }

  const uniqueValues = [...new Set(values)];
  // Values above the int4 limit cannot exist in the table, so they are reported as not found without a query
  const queryIds = uniqueValues.map(toDatabaseId).filter((id): id is number => id !== null);
  const foundIds = new Set((await getLocationsByIds(queryIds)).map((location) => String(location.locationId)));
  const missingValues = uniqueValues.filter((value) => !foundIds.has(value));

  return missingValues.length > 0 ? [{ field: "locationIds", code: "locationsNotFound", values: missingValues }] : [];
}

async function validateSubJurisdictions(values: string[]): Promise<FormError[]> {
  if (values.length === 0) {
    return [{ field: "subJurisdictionIds", code: "subJurisdictionsRequired" }];
  }

  const knownIds = new Set((await getAllSubJurisdictions()).map((subJurisdiction) => subJurisdiction.subJurisdictionId));
  const isAllKnown = values.map(toDatabaseId).every((id) => id !== null && knownIds.has(id));

  return isAllKnown ? [] : [{ field: "subJurisdictionIds", code: "subJurisdictionsNotFound" }];
}

function validateMessages(form: CommunicationForm): FormError[] {
  const messageErrors: FormError[] = [];

  if (!form.message) {
    messageErrors.push({ field: "message", code: "messageRequired" });
  } else if (form.message.length > MAX_MESSAGE_LENGTH) {
    messageErrors.push({ field: "message", code: "messageTooLong" });
  }

  if (form.welshMessage && form.welshMessage.length > MAX_MESSAGE_LENGTH) {
    messageErrors.push({ field: "welshMessage", code: "welshMessageTooLong" });
  }

  return messageErrors;
}

export type FormErrorCode =
  | "typeRequired"
  | "rolesRequired"
  | "provenancesRequired"
  | "locationsRequired"
  | "locationsInvalid"
  | "locationsNotFound"
  | "subJurisdictionsRequired"
  | "subJurisdictionsNotFound"
  | "messageRequired"
  | "messageTooLong"
  | "welshMessageTooLong";

export interface FormError {
  field: string;
  code: FormErrorCode;
  values?: string[];
}

export interface CommunicationForm {
  communicationType: string;
  message: string;
  welshMessage: string | null;
  userRoles: string[];
  userProvenances: string[];
  locationIds: string[];
  subJurisdictionIds: string[];
}
