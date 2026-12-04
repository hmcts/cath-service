import type { LocationReferenceProvenance, LocationReferenceType } from "@hmcts/location";
import type { CourtErrorKey } from "../validation.js";
import type { CourtErrorMessage, en } from "./en.js";

const provenanceNames: Record<LocationReferenceProvenance, string> = {
  SNL: "[WELSH TRANSLATION REQUIRED: 'SNL']",
  COMMON_PLATFORM: "[WELSH TRANSLATION REQUIRED: 'Common Platform']",
  CP_CATH: "[WELSH TRANSLATION REQUIRED: 'CP-CaTH']",
  PDDA: "[WELSH TRANSLATION REQUIRED: 'PDDA']"
};

const locationTypeNames: Record<LocationReferenceType, string> = {
  VENUE: "[WELSH TRANSLATION REQUIRED: 'Venue']",
  REGION: "[WELSH TRANSLATION REQUIRED: 'Region']",
  OWNING_HEARING_LOCATION: "[WELSH TRANSLATION REQUIRED: 'Owning hearing location']",
  NATIONAL: "[WELSH TRANSLATION REQUIRED: 'National']"
};

const errorMessages: Record<CourtErrorKey, CourtErrorMessage> = {
  locationIdRequired: "[WELSH TRANSLATION REQUIRED: 'Enter a location ID']",
  locationIdNotWholeNumber: "[WELSH TRANSLATION REQUIRED: 'Location ID must be a whole number, like 390']",
  locationIdOutOfRange: "[WELSH TRANSLATION REQUIRED: 'Location ID must be between 1 and 2147483647']",
  locationIdInUse: (params) =>
    params.locationId !== undefined && params.courtName !== undefined
      ? `[WELSH TRANSLATION REQUIRED: 'Location ID ${params.locationId} is already used by ${params.courtName}']`
      : "[WELSH TRANSLATION REQUIRED: 'This location ID is already used by another court or tribunal']",
  nameRequired: "[WELSH TRANSLATION REQUIRED: 'Enter the court or tribunal name']",
  nameHtml: "[WELSH TRANSLATION REQUIRED: 'Court or tribunal name must not contain HTML']",
  nameInUse: "[WELSH TRANSLATION REQUIRED: 'Another court or tribunal already has this name']",
  welshNameRequired: "[WELSH TRANSLATION REQUIRED: 'Enter the Welsh court or tribunal name']",
  welshNameHtml: "[WELSH TRANSLATION REQUIRED: 'Welsh court or tribunal name must not contain HTML']",
  welshNameInUse: "[WELSH TRANSLATION REQUIRED: 'Another court or tribunal already has this Welsh name']",
  emailHtml: "[WELSH TRANSLATION REQUIRED: 'Email address must not contain HTML']",
  emailInvalid: "[WELSH TRANSLATION REQUIRED: 'Enter an email address in the correct format, like name@example.com']",
  contactNoHtml: "[WELSH TRANSLATION REQUIRED: 'Contact number must not contain HTML']",
  regionsRequired: "[WELSH TRANSLATION REQUIRED: 'Select at least one region']",
  regionUnknown: "[WELSH TRANSLATION REQUIRED: 'Select regions from the list']",
  subJurisdictionsRequired: "[WELSH TRANSLATION REQUIRED: 'Select at least one sub-jurisdiction']",
  subJurisdictionUnknown: "[WELSH TRANSLATION REQUIRED: 'Select sub-jurisdictions from the list']",
  addReferenceRequired: "[WELSH TRANSLATION REQUIRED: 'Select yes if you want to add a provenance reference']",
  addReferenceInvalid: "[WELSH TRANSLATION REQUIRED: 'Select yes or no']",
  provenanceRequired: "[WELSH TRANSLATION REQUIRED: 'Select a provenance']",
  provenanceInvalid: "[WELSH TRANSLATION REQUIRED: 'Select a provenance from the list']",
  provenanceLocationIdRequired: "[WELSH TRANSLATION REQUIRED: 'Enter the provenance location ID']",
  provenanceLocationIdHtml: "[WELSH TRANSLATION REQUIRED: 'Provenance location ID must not contain HTML']",
  provenanceLocationIdTooLong: "[WELSH TRANSLATION REQUIRED: 'Provenance location ID must be 255 characters or fewer']",
  provenanceLocationTypeRequired: "[WELSH TRANSLATION REQUIRED: 'Select a location type']",
  provenanceLocationTypeInvalid: "[WELSH TRANSLATION REQUIRED: 'Select a location type from the list']",
  referenceInUse: (params) =>
    params.courtName !== undefined
      ? `[WELSH TRANSLATION REQUIRED: 'This provenance reference is already used by ${params.courtName}']`
      : "[WELSH TRANSLATION REQUIRED: 'This provenance reference is already used by another court or tribunal']",
  referenceAlreadyOnCourt: "[WELSH TRANSLATION REQUIRED: 'This court already has this provenance reference']",
  courtNotFound: "[WELSH TRANSLATION REQUIRED: 'Court not found']",
  saveFailed: "[WELSH TRANSLATION REQUIRED: 'The court could not be saved. Try again.']"
};

export const cy: typeof en = {
  back: "[WELSH TRANSLATION REQUIRED: 'Back']",
  continueButton: "[WELSH TRANSLATION REQUIRED: 'Continue']",
  errorSummaryTitle: "[WELSH TRANSLATION REQUIRED: 'There is a problem']",
  details: {
    locationIdLabel: "[WELSH TRANSLATION REQUIRED: 'Location ID']",
    locationIdHint: (highestLocationId: number) => `[WELSH TRANSLATION REQUIRED: 'The highest location ID in use is ${highestLocationId}']`,
    locationIdHintNone: "[WELSH TRANSLATION REQUIRED: 'No location IDs are in use yet']",
    nameLabel: "[WELSH TRANSLATION REQUIRED: 'Court or tribunal name']",
    welshNameLabel: "[WELSH TRANSLATION REQUIRED: 'Welsh court or tribunal name']",
    emailLabel: "[WELSH TRANSLATION REQUIRED: 'Email address (optional)']",
    contactNoLabel: "[WELSH TRANSLATION REQUIRED: 'Contact number (optional)']"
  },
  regions: {
    heading: "[WELSH TRANSLATION REQUIRED: 'Regions']",
    hint: "[WELSH TRANSLATION REQUIRED: 'Select all that apply']"
  },
  subJurisdictions: {
    heading: "[WELSH TRANSLATION REQUIRED: 'Sub-jurisdictions']",
    hint: "[WELSH TRANSLATION REQUIRED: 'Select all that apply']"
  },
  provenance: {
    addReferenceQuestion: "[WELSH TRANSLATION REQUIRED: 'Do you want to add a provenance reference?']",
    addNewReferenceQuestion: "[WELSH TRANSLATION REQUIRED: 'Do you want to add a new provenance reference?']",
    addReferenceHint: "[WELSH TRANSLATION REQUIRED: 'Lists from upstream systems can only be matched to a court that has a provenance reference']",
    yes: "[WELSH TRANSLATION REQUIRED: 'Yes']",
    no: "[WELSH TRANSLATION REQUIRED: 'No']",
    provenanceLabel: "[WELSH TRANSLATION REQUIRED: 'Provenance']",
    provenanceLocationIdLabel: "[WELSH TRANSLATION REQUIRED: 'Provenance location ID']",
    provenanceLocationIdHint: "[WELSH TRANSLATION REQUIRED: 'The ID the upstream system uses for this court or tribunal']",
    provenanceLocationTypeLabel: "[WELSH TRANSLATION REQUIRED: 'Location type']",
    provenanceNames,
    locationTypeNames,
    existingReferencesCaption: "[WELSH TRANSLATION REQUIRED: 'Current provenance references']",
    noExistingReferences: "[WELSH TRANSLATION REQUIRED: 'This court or tribunal has no provenance references.']",
    provenanceColumn: "[WELSH TRANSLATION REQUIRED: 'Provenance']",
    provenanceLocationIdColumn: "[WELSH TRANSLATION REQUIRED: 'Provenance location ID']",
    provenanceLocationTypeColumn: "[WELSH TRANSLATION REQUIRED: 'Location type']",
    removeColumn: "[WELSH TRANSLATION REQUIRED: 'Remove']",
    removeLabel: (provenance: string, provenanceLocationId: string) => `[WELSH TRANSLATION REQUIRED: 'Remove ${provenance} reference ${provenanceLocationId}']`
  },
  check: {
    heading: "[WELSH TRANSLATION REQUIRED: 'Check your answers']",
    locationId: "[WELSH TRANSLATION REQUIRED: 'Location ID']",
    name: "[WELSH TRANSLATION REQUIRED: 'Court or tribunal name']",
    welshName: "[WELSH TRANSLATION REQUIRED: 'Welsh court or tribunal name']",
    email: "[WELSH TRANSLATION REQUIRED: 'Email address']",
    contactNo: "[WELSH TRANSLATION REQUIRED: 'Contact number']",
    regions: "[WELSH TRANSLATION REQUIRED: 'Regions']",
    subJurisdictions: "[WELSH TRANSLATION REQUIRED: 'Sub-jurisdictions']",
    reference: "[WELSH TRANSLATION REQUIRED: 'Provenance reference']",
    newReference: "[WELSH TRANSLATION REQUIRED: 'New provenance reference']",
    referencesToRemove: "[WELSH TRANSLATION REQUIRED: 'Provenance references to remove']",
    none: "[WELSH TRANSLATION REQUIRED: 'None']",
    change: "[WELSH TRANSLATION REQUIRED: 'Change']"
  },
  courtNotFound: {
    pageTitle: "[WELSH TRANSLATION REQUIRED: 'Court not found']",
    heading: "[WELSH TRANSLATION REQUIRED: 'Court not found']",
    body: "[WELSH TRANSLATION REQUIRED: 'The court or tribunal could not be found. It may have been deleted.']",
    linkText: "[WELSH TRANSLATION REQUIRED: 'Search for a court or tribunal']"
  },
  errorMessages
};
