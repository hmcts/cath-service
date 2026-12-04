import { LOCATION_REFERENCE_PROVENANCES, LOCATION_REFERENCE_TYPES, type LocationReferenceProvenance, type LocationReferenceType } from "@hmcts/location";
import type { CourtJourneyMode, CourtJourneyState, CourtQuestionStep, CourtReferenceInput } from "./journey.js";
import { buildChangeHref } from "./journey.js";
import type { en } from "./locales/en.js";
import type { CourtExistingReference } from "./service.js";
import type { CourtField, CourtFieldError } from "./validation.js";

const FIELD_HREF: Partial<Record<CourtField, string>> = {
  locationId: "#locationId",
  name: "#name",
  welshName: "#welshName",
  email: "#email",
  contactNo: "#contactNo",
  regionIds: "#regionIds",
  subJurisdictionIds: "#subJurisdictionIds",
  addReference: "#addReference",
  provenance: "#provenance",
  provenanceLocationId: "#provenanceLocationId",
  provenanceLocationType: "#provenanceLocationType"
};

export function buildCourtRegionItems(regions: NamedRegion[], selectedIds: number[], locale: string): CheckboxItem[] {
  return regions.map((region) => ({
    value: String(region.regionId),
    text: locale === "cy" ? region.welshName : region.name,
    checked: selectedIds.includes(region.regionId)
  }));
}

// Each group gets its own idPrefix so checkbox ids stay unique across the jurisdiction groups
export function buildCourtSubJurisdictionGroups(jurisdictions: NamedJurisdiction[], selectedIds: number[], locale: string): SubJurisdictionGroup[] {
  return jurisdictions
    .filter((jurisdiction) => jurisdiction.subJurisdictions.length > 0)
    .map((jurisdiction) => ({
      jurisdictionId: jurisdiction.jurisdictionId,
      legend: locale === "cy" ? jurisdiction.welshName : jurisdiction.name,
      idPrefix: `subJurisdictionIds-${jurisdiction.jurisdictionId}`,
      items: jurisdiction.subJurisdictions.map((subJurisdiction) => ({
        value: String(subJurisdiction.subJurisdictionId),
        text: locale === "cy" ? subJurisdiction.welshName : subJurisdiction.name,
        checked: selectedIds.includes(subJurisdiction.subJurisdictionId)
      }))
    }));
}

export function buildProvenanceRadios(selected: string, t: CourtMaintenanceContent): RadioItem[] {
  return LOCATION_REFERENCE_PROVENANCES.map((value) => buildCodeRadio(value, t.provenance.provenanceNames[value], selected));
}

export function buildLocationTypeRadios(selected: string, t: CourtMaintenanceContent): RadioItem[] {
  return LOCATION_REFERENCE_TYPES.map((value) => buildCodeRadio(value, t.provenance.locationTypeNames[value], selected));
}

// Stored references can hold a code from before the closed lists, so an unknown code is shown as it is
export function getProvenanceName(code: string, t: CourtMaintenanceContent): string {
  return t.provenance.provenanceNames[code as LocationReferenceProvenance] ?? code;
}

export function getLocationTypeName(code: string, t: CourtMaintenanceContent): string {
  return t.provenance.locationTypeNames[code as LocationReferenceType] ?? code;
}

export function buildCheckAnswerRows(state: CourtJourneyState, mode: CourtJourneyMode, lookups: CheckAnswerLookups, t: CourtMaintenanceContent): SummaryRow[] {
  const { check } = t;
  const row = (label: string, value: string, step?: CourtQuestionStep): SummaryRow => ({
    key: { text: label },
    value: { text: value || check.none },
    ...(step ? { actions: { items: [{ href: buildChangeHref(mode, step), text: check.change, visuallyHiddenText: label }] } } : {})
  });

  const regionNames = lookups.regions.filter((region) => state.regionIds?.includes(region.regionId)).map((region) => pickName(region, lookups.locale));
  const subJurisdictionNames = lookups.jurisdictions
    .flatMap((jurisdiction) => jurisdiction.subJurisdictions)
    .filter((subJurisdiction) => state.subJurisdictionIds?.includes(subJurisdiction.subJurisdictionId))
    .map((subJurisdiction) => pickName(subJurisdiction, lookups.locale));
  const newReference = state.addReference && state.newReference ? formatReference(state.newReference, t) : "";

  const rows = [
    row(check.locationId, String(state.locationId ?? ""), mode === "add" ? "details" : undefined),
    row(check.name, state.name ?? "", "details"),
    row(check.welshName, state.welshName ?? "", "details"),
    row(check.email, state.email ?? "", "details"),
    row(check.contactNo, state.contactNo ?? "", "details"),
    row(check.regions, regionNames.join(", "), "regions"),
    row(check.subJurisdictions, subJurisdictionNames.join(", "), "subJurisdictions"),
    row(mode === "add" ? check.reference : check.newReference, newReference, "provenance")
  ];

  if (mode === "add") {
    return rows;
  }

  const removed = lookups.existingReferences
    .filter((reference) => state.removeReferenceIds?.includes(reference.locationReferenceId))
    .map((reference) => formatReference(reference, t));
  return [...rows, row(check.referencesToRemove, removed.join("; "), "provenance")];
}

export function buildErrorSummary(errors: CourtFieldError[], t: CourtMaintenanceContent, firstSubJurisdictionGroupId?: number): ErrorSummary {
  const items = errors.map((error) => {
    const message = t.errorMessages[error.key];
    const text = typeof message === "function" ? message(error.params ?? {}) : message;
    return { field: error.field, text, href: resolveHref(error.field, firstSubJurisdictionGroupId) };
  });

  const fieldErrors: Partial<Record<CourtField, { text: string }>> = {};
  for (const item of items) {
    fieldErrors[item.field] ??= { text: item.text };
  }

  return {
    errorList: items.map(({ text, href }) => (href ? { text, href } : { text })),
    fieldErrors
  };
}

function pickName(item: { name: string; welshName: string }, locale: string): string {
  return locale === "cy" ? item.welshName : item.name;
}

// The code is the hint so admins can still match an option against the codes in the reference data CSV
function buildCodeRadio(value: string, name: string, selected: string): RadioItem {
  return { value, text: name, ...(name === value ? {} : { hint: { text: value } }), checked: value === selected };
}

function formatReference(reference: CourtReferenceInput, t: CourtMaintenanceContent): string {
  return `${getProvenanceName(reference.provenance, t)}, ${reference.provenanceLocationId}, ${getLocationTypeName(reference.provenanceLocationType, t)}`;
}

function resolveHref(field: CourtField, firstSubJurisdictionGroupId?: number): string | undefined {
  if (field === "subJurisdictionIds" && firstSubJurisdictionGroupId !== undefined) {
    return `#subJurisdictionIds-${firstSubJurisdictionGroupId}`;
  }
  return FIELD_HREF[field];
}

export type CourtMaintenanceContent = typeof en;

export interface NamedRegion {
  regionId: number;
  name: string;
  welshName: string;
}

export interface NamedJurisdiction {
  jurisdictionId: number;
  name: string;
  welshName: string;
  subJurisdictions: { subJurisdictionId: number; name: string; welshName: string }[];
}

export interface CheckAnswerLookups {
  regions: NamedRegion[];
  jurisdictions: NamedJurisdiction[];
  existingReferences: CourtExistingReference[];
  locale: string;
}

export interface CheckboxItem {
  value: string;
  text: string;
  checked: boolean;
}

export interface RadioItem extends CheckboxItem {
  hint?: { text: string };
}

export interface SubJurisdictionGroup {
  jurisdictionId: number;
  legend: string;
  idPrefix: string;
  items: CheckboxItem[];
}

export interface SummaryRow {
  key: { text: string };
  value: { text: string };
  actions?: { items: { href: string; text: string; visuallyHiddenText: string }[] };
}

export interface ErrorSummary {
  errorList: { text: string; href?: string }[];
  fieldErrors: Partial<Record<CourtField, { text: string }>>;
}
