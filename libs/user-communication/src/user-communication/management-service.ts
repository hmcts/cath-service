import { USER_ROLES } from "@hmcts/account";
import { getAllSubJurisdictions, getLocationsByIds } from "@hmcts/location";
import { createCommunication, deleteCommunication, findAllCommunications, findCommunicationById, updateCommunication } from "./management-queries.js";
import {
  COMMUNICATION_PROVENANCES,
  COMMUNICATION_TYPES,
  type CommunicationType,
  type SelectOption,
  type UserCommunicationInput,
  type UserCommunicationRecord
} from "./model.js";
import { type CommunicationForm, type FormError, isCommunicationType, parseCommunicationForm, toDatabaseId, validateCommunication } from "./validation.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLE_VALUES: readonly string[] = Object.values(USER_ROLES);
const PROVENANCE_VALUES: readonly string[] = COMMUNICATION_PROVENANCES;

export async function listCommunications(): Promise<UserCommunicationSummary[]> {
  return withTargets(await findAllCommunications());
}

export async function getCommunication(id: string): Promise<UserCommunicationSummary | null> {
  // The id column is a Postgres uuid, so Prisma throws rather than returning null for any other string
  if (!isUuid(id)) {
    return null;
  }

  const row = await findCommunicationById(id);
  if (!row) {
    return null;
  }

  const [summary] = await withTargets([row]);
  return summary;
}

export async function saveCommunication(body: Record<string, unknown> | undefined, id?: string): Promise<SaveCommunicationResult> {
  if (id !== undefined && !isUuid(id)) {
    return { status: "notFound" };
  }

  const form = parseCommunicationForm(body);
  const errors = await validateCommunication(form);

  if (errors.length > 0 || !isCommunicationType(form.communicationType)) {
    return { status: "invalid", errors, values: toFormValues(form) };
  }

  const input = toCommunicationInput(form, form.communicationType);
  const saved = id === undefined ? await createCommunication(input) : await updateCommunication(id, input);

  return saved ? { status: "saved", id: saved.id, communicationType: input.communicationType } : { status: "notFound" };
}

export async function removeCommunication(id: string): Promise<boolean> {
  if (!isUuid(id)) {
    return false;
  }

  return (await deleteCommunication(id)) !== null;
}

export function communicationFormValues(record: UserCommunicationRecord): CommunicationFormValues {
  return {
    communicationType: record.communicationType,
    message: record.message,
    welshMessage: record.welshMessage ?? "",
    userRoles: record.userRoles,
    userProvenances: record.userProvenances,
    locationIds: record.locationIds.join(", "),
    subJurisdictionIds: record.subJurisdictionIds.map(String)
  };
}

export async function getSubJurisdictionOptions(locale: string): Promise<SelectOption[]> {
  const isWelsh = locale === "cy";
  const subJurisdictions = await getAllSubJurisdictions();

  return subJurisdictions
    .map((subJurisdiction) => ({
      value: String(subJurisdiction.subJurisdictionId),
      text: isWelsh && subJurisdiction.welshName ? subJurisdiction.welshName : subJurisdiction.name
    }))
    .sort((a, b) => a.text.localeCompare(b.text, isWelsh ? "cy" : "en"));
}

function isUuid(id: string): boolean {
  return UUID_PATTERN.test(id);
}

async function withTargets(rows: UserCommunicationRecord[]): Promise<UserCommunicationSummary[]> {
  const locationIds = unique(rows.filter((row) => row.communicationType === COMMUNICATION_TYPES.VENUE).flatMap((row) => row.locationIds));
  const hasJurisdictionTargets = rows.some((row) => row.communicationType === COMMUNICATION_TYPES.JURISDICTION && row.subJurisdictionIds.length > 0);

  const [locations, subJurisdictions] = await Promise.all([
    locationIds.length > 0 ? getLocationsByIds(locationIds) : [],
    hasJurisdictionTargets ? getAllSubJurisdictions() : []
  ]);

  const locationsById = new Map(locations.map((location) => [location.locationId, location]));
  const subJurisdictionsById = new Map(subJurisdictions.map((subJurisdiction) => [subJurisdiction.subJurisdictionId, subJurisdiction]));

  return rows.map((row) => ({ ...row, targets: buildTargets(row, locationsById, subJurisdictionsById) }));
}

function buildTargets(
  row: UserCommunicationRecord,
  locationsById: Map<number, NamedEntity>,
  subJurisdictionsById: Map<number, NamedEntity>
): CommunicationTarget[] {
  switch (row.communicationType) {
    case COMMUNICATION_TYPES.USER_ROLE:
      return row.userRoles.map((value) => ({ kind: "role", value, isFound: ROLE_VALUES.includes(value) }));
    case COMMUNICATION_TYPES.USER_PROVENANCE:
      return row.userProvenances.map((value) => ({ kind: "provenance", value, isFound: PROVENANCE_VALUES.includes(value) }));
    case COMMUNICATION_TYPES.VENUE:
      return row.locationIds.map((id) => namedTarget("location", id, locationsById.get(id)));
    case COMMUNICATION_TYPES.JURISDICTION:
      return row.subJurisdictionIds.map((id) => namedTarget("subJurisdiction", id, subJurisdictionsById.get(id)));
    default:
      return [];
  }
}

function namedTarget(kind: CommunicationTarget["kind"], id: number, entity: NamedEntity | undefined): CommunicationTarget {
  if (!entity) {
    return { kind, value: String(id), isFound: false };
  }

  return { kind, value: String(id), name: entity.name, welshName: entity.welshName, isFound: true };
}

function toFormValues(form: CommunicationForm): CommunicationFormValues {
  return { ...form, welshMessage: form.welshMessage ?? "", locationIds: form.locationIds.join(", ") };
}

// Only the chosen type's targets are kept, so a row that changes type does not carry stale targets
function toCommunicationInput(form: CommunicationForm, communicationType: CommunicationType): UserCommunicationInput {
  return {
    communicationType,
    message: form.message,
    welshMessage: form.welshMessage,
    userRoles: communicationType === COMMUNICATION_TYPES.USER_ROLE ? unique(form.userRoles) : [],
    userProvenances: communicationType === COMMUNICATION_TYPES.USER_PROVENANCE ? unique(form.userProvenances) : [],
    locationIds: communicationType === COMMUNICATION_TYPES.VENUE ? toIds(form.locationIds) : [],
    subJurisdictionIds: communicationType === COMMUNICATION_TYPES.JURISDICTION ? toIds(form.subJurisdictionIds) : []
  };
}

function toIds(values: string[]): number[] {
  return unique(values.map(toDatabaseId).filter((id): id is number => id !== null));
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

interface NamedEntity {
  name: string;
  welshName: string;
}

export interface CommunicationTarget {
  kind: "role" | "provenance" | "location" | "subJurisdiction";
  value: string;
  name?: string;
  welshName?: string;
  isFound: boolean;
}

export interface UserCommunicationSummary extends UserCommunicationRecord {
  targets: CommunicationTarget[];
}

export interface CommunicationFormValues {
  communicationType: string;
  message: string;
  welshMessage: string;
  userRoles: string[];
  userProvenances: string[];
  locationIds: string;
  subJurisdictionIds: string[];
}

export type SaveCommunicationResult =
  | { status: "saved"; id: string; communicationType: CommunicationType }
  | { status: "invalid"; errors: FormError[]; values: CommunicationFormValues }
  | { status: "notFound" };
