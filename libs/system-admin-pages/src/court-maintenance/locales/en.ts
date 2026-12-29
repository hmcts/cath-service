import type { LocationReferenceProvenance, LocationReferenceType } from "@hmcts/location";
import type { CourtErrorKey } from "../validation.js";

// Display names for the reference codes.
// Placeholders until content design confirms them (CP_CATH is "Libra" and SNL "ListAssist" on the public list pages)
const provenanceNames: Record<LocationReferenceProvenance, string> = {
  SNL: "SNL",
  COMMON_PLATFORM: "Common Platform",
  CP_CATH: "CP-CaTH",
  PDDA: "PDDA"
};

const locationTypeNames: Record<LocationReferenceType, string> = {
  VENUE: "Venue",
  REGION: "Region",
  OWNING_HEARING_LOCATION: "Owning hearing location",
  NATIONAL: "National"
};

const errorMessages: Record<CourtErrorKey, CourtErrorMessage> = {
  locationIdRequired: "Enter a location ID",
  locationIdNotWholeNumber: "Location ID must be a whole number, like 390",
  locationIdOutOfRange: "Location ID must be between 1 and 2147483647",
  locationIdInUse: (params) =>
    params.locationId !== undefined && params.courtName !== undefined
      ? `Location ID ${params.locationId} is already used by ${params.courtName}`
      : "This location ID is already used by another court or tribunal",
  nameRequired: "Enter the court or tribunal name",
  nameHtml: "Court or tribunal name must not contain HTML",
  nameInUse: "Another court or tribunal already has this name",
  welshNameRequired: "Enter the Welsh court or tribunal name",
  welshNameHtml: "Welsh court or tribunal name must not contain HTML",
  welshNameInUse: "Another court or tribunal already has this Welsh name",
  emailHtml: "Email address must not contain HTML",
  emailInvalid: "Enter an email address in the correct format, like name@example.com",
  contactNoHtml: "Contact number must not contain HTML",
  regionsRequired: "Select at least one region",
  regionUnknown: "Select regions from the list",
  subJurisdictionsRequired: "Select at least one sub-jurisdiction",
  subJurisdictionUnknown: "Select sub-jurisdictions from the list",
  provenanceRequired: "Select a provenance",
  provenanceInvalid: "Select a provenance from the list",
  provenanceLocationIdRequired: "Enter the provenance location ID",
  provenanceLocationIdHtml: "Provenance location ID must not contain HTML",
  provenanceLocationIdTooLong: "Provenance location ID must be 255 characters or fewer",
  provenanceLocationTypeRequired: "Select a location type",
  provenanceLocationTypeInvalid: "Select a location type from the list",
  referenceInUse: (params) =>
    params.courtName !== undefined
      ? `This provenance reference is already used by ${params.courtName}`
      : "This provenance reference is already used by another court or tribunal",
  referenceAlreadyOnCourt: "This court already has this provenance reference",
  referenceAlreadyAdded: "You have already added this provenance reference",
  courtNotFound: "Court not found",
  saveFailed: "The court could not be saved. Try again."
};

export const en = {
  back: "Back",
  continueButton: "Continue",
  errorSummaryTitle: "There is a problem",
  details: {
    locationIdLabel: "Location ID",
    locationIdHint: (highestLocationId: number) => `The highest location ID in use is ${highestLocationId}`,
    locationIdHintNone: "No location IDs are in use yet",
    nameLabel: "Court or tribunal name",
    welshNameLabel: "Welsh court or tribunal name",
    emailLabel: "Email address (optional)",
    contactNoLabel: "Contact number (optional)"
  },
  regions: {
    heading: "Regions",
    hint: "Select all that apply"
  },
  subJurisdictions: {
    heading: "Sub-jurisdictions",
    hint: "Select all that apply"
  },
  provenance: {
    addAnother: "Add another provenance",
    provenanceLabel: "Provenance",
    provenanceLocationIdLabel: "Provenance location ID",
    provenanceLocationTypeLabel: "Location type",
    provenanceNames,
    locationTypeNames,
    existingReferencesCaption: "Current provenance references",
    noExistingReferences: "This court or tribunal has no provenance references.",
    provenanceColumn: "Provenance",
    provenanceLocationIdColumn: "Provenance location ID",
    provenanceLocationTypeColumn: "Location type",
    actionsColumn: "Actions",
    remove: "Remove",
    removeHiddenText: (provenance: string, provenanceLocationId: string) => `${provenance} reference ${provenanceLocationId}`
  },
  check: {
    heading: "Check location details",
    locationId: "Location ID",
    name: "Court or tribunal name",
    welshName: "Welsh court or tribunal name",
    email: "Email address",
    contactNo: "Contact number",
    regions: "Regions",
    subJurisdictions: "Sub-jurisdictions",
    reference: "Provenance reference",
    newReferences: "New provenance references",
    referencesToRemove: "Provenance references to remove",
    none: "None",
    change: "Change"
  },
  courtNotFound: {
    pageTitle: "Court not found",
    heading: "Court not found",
    body: "The court or tribunal could not be found. It may have been deleted.",
    linkText: "Search for a court or tribunal"
  },
  errorMessages
};

export type CourtErrorMessage = string | ((params: Record<string, string | number>) => string);
