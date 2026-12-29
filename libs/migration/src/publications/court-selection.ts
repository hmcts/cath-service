import { type Prisma, prisma } from "@hmcts/postgres-prisma";
import {
  type PublicationCourt,
  type PublicationOptionsMessages,
  type PublicationOptionsValidationResult,
  validatePublicationMigrationOptions
} from "./options-validation.js";

const COURT_FIELD = "court";
const DIGITS = /^\d+$/;

// The options, with the court chosen to narrow them, if any. With JavaScript, the court search posts the chosen
// court's ID as locationId and what was typed as court-display; without it, locationId is whatever was typed, so an
// exact court name is accepted too. A court typed but not chosen is an error, never a run of every court.
export async function validatePublicationMigrationRequest(body: unknown, messages: PublicationOptionsMessages): Promise<PublicationOptionsValidationResult> {
  const result = validatePublicationMigrationOptions(body, messages);
  if (result.kind === "valid" && result.options.scope === "INDIVIDUAL") return result;

  const input = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const court = await resolveCourt(readString(input.locationId).trim(), readString(input[`${COURT_FIELD}-display`]).trim());
  if (court === undefined) return result;

  if (court === "not-selected") {
    const error = { text: messages.courtNotSelected, href: `#${COURT_FIELD}` };
    return {
      kind: "invalid",
      errors: [...(result.kind === "invalid" ? result.errors : []), error],
      fieldErrors: { ...(result.kind === "invalid" ? result.fieldErrors : {}), [COURT_FIELD]: { text: error.text, highlight: [] } }
    };
  }
  if (result.kind === "invalid" || result.options.scope === "INDIVIDUAL") return result;
  return { kind: "valid", options: { ...result.options, ...court } };
}

async function resolveCourt(locationId: string, typed: string): Promise<PublicationCourt | "not-selected" | undefined> {
  if (DIGITS.test(locationId)) return (await findCourt({ locationId: Number(locationId) })) ?? "not-selected";
  const name = locationId || typed;
  if (!name) return undefined;
  return (await findCourt({ OR: [{ name: { equals: name, mode: "insensitive" } }, { welshName: { equals: name, mode: "insensitive" } }] })) ?? "not-selected";
}

async function findCourt(where: Prisma.LocationWhereInput): Promise<PublicationCourt | undefined> {
  const location = await prisma.location.findFirst({ where, select: { locationId: true, name: true, welshName: true } });
  return location ? { locationId: location.locationId, locationName: location.name, locationWelshName: location.welshName } : undefined;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
