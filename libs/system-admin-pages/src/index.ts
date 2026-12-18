// Business logic exports

export * from "./audit-log/blob-explorer-download.js";
export { recordBlobExplorerResend } from "./audit-log/blob-explorer-resend.js";
export * from "./audit-log/logger.js";
export * from "./audit-log/middleware.js";
export * from "./audit-log/repository.js";
export * from "./audit-log/service.js";
export {
  buildPublicationPageUrl,
  buildResendButtons,
  buildResendConfirmUrl,
  buildResendSuccessUrl,
  type ResendButton
} from "./blob-explorer/resend-urls.js";
export {
  type CourtDetailsInput,
  type ProvenanceFormInput,
  parseCourtDetailsForm,
  parseProvenanceForm,
  selectOwnReferenceIds,
  toIdArray
} from "./court-maintenance/form-input.js";
export {
  buildChangeHref,
  COURT_JOURNEY_PATHS,
  type CourtJourneyMode,
  type CourtJourneyState,
  type CourtJourneyStep,
  type CourtQuestionStep,
  type CourtReferenceInput,
  type CourtSaveResult,
  getBackLinkPath,
  getFirstErrorStep,
  getJourneyGuardRedirect,
  getNextStepPath,
  getStepErrors,
  REFERENCE_DATA_PATH,
  saveStepAnswers,
  UPDATE_COURT_ADD_PROVENANCE_PATH
} from "./court-maintenance/journey.js";
export { en as courtMaintenanceEn } from "./court-maintenance/locales/en.js";
export {
  type CourtExistingReference,
  type CourtSaveOutcome,
  createCourt,
  getCourtReferences,
  getHighestLocationId,
  loadCourtForUpdate,
  updateCourt,
  validateCourt,
  validateCourtDetailsStep,
  validateProvenanceStep,
  validateRegionsStep,
  validateSubJurisdictionsStep
} from "./court-maintenance/service.js";
export type { CourtErrorKey, CourtField, CourtFieldError } from "./court-maintenance/validation.js";
export { parseLocationId } from "./court-maintenance/validation.js";
export {
  buildCheckAnswerRows,
  buildCourtRegionItems,
  buildCourtSubJurisdictionGroups,
  buildErrorSummary,
  buildLocationTypeRadios,
  buildProvenanceRadios,
  type CourtMaintenanceContent,
  getLocationTypeName,
  getProvenanceName,
  type SubJurisdictionGroup
} from "./court-maintenance/view-models.js";
export * from "./delete-court/service.js";
export {
  type ErrorItem as DeleteCourtErrorItem,
  validateLocationSelected,
  validateRadioSelection as validateDeleteCourtRadioSelection
} from "./delete-court/validation.js";
export * from "./jurisdiction-management/queries.js";
export * from "./jurisdiction-management/service.js";
export * from "./list-type/queries.js";
export * from "./list-type/service.js";
export * from "./list-type/types.js";
// Explicit exports to avoid naming conflicts
export {
  type ListTypeDetailsInput,
  type VisibilityConfirmation,
  validateListTypeDetails,
  validateSubJurisdictions,
  validateVisibilityConfirmation
} from "./list-type/validation.js";
export { buildMiReport, type MiReport } from "./mi-report/service.js";
export {
  MI_REPORT_PERIODS,
  MI_REPORT_TYPES,
  type MiReportPeriod,
  type MiReportSelectionError,
  type MiReportType,
  type MiReportValidationMessages,
  type MiReportValidationResult,
  validateMiReportSelection
} from "./mi-report/validation.js";

export type {
  CsvRow,
  EnrichedLocationData,
  ParsedLocationData,
  UploadSessionData,
  ValidationError as ReferenceDataValidationError
} from "./reference-data-upload/model.js";
export * from "./reference-data-upload/parsers/csv-parser.js";
export * from "./reference-data-upload/repository/jurisdiction-repository.js";
export * from "./reference-data-upload/repository/region-repository.js";
export * from "./reference-data-upload/repository/sub-jurisdiction-repository.js";
export * from "./reference-data-upload/repository/upload-repository.js";
export * from "./reference-data-upload/services/download-service.js";
export { generateReferenceDataCsv } from "./reference-data-upload/services/download-service.js";
export * from "./reference-data-upload/services/enrichment-service.js";
export * from "./reference-data-upload/services/upload-outcome-service.js";
export * from "./reference-data-upload/validation/jurisdiction-validation.js";
export * from "./reference-data-upload/validation/region-validation.js";
export * from "./reference-data-upload/validation/sub-jurisdiction-validation.js";
export { validateLocationData } from "./reference-data-upload/validation/validation.js";

export * from "./services/formatting.js";
export type { JurisdictionDataSession, LocationMetadataSession, TestDataCleanupRefusal, TestDataCleanupSession } from "./session-types.js";
export { en as testDataCleanupEn } from "./test-data-cleanup/locales/en.js";
export {
  buildCountComparisonRows,
  buildCountRows,
  buildCriteriaRows,
  buildStatusTag,
  type CleanupContent,
  formatCalendarDate,
  type SummaryRow,
  type TableCell
} from "./test-data-cleanup/presentation.js";
export {
  isTestDataCleanupEnabled,
  renderNotFound as renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled
} from "./test-data-cleanup/require-test-data-cleanup-enabled-middleware.js";
export {
  type ApproveResult,
  approveAndRun as approveAndRunTestDataCleanup,
  CLEANUP_STATUS,
  type CleanupActor,
  type CleanupRequestView,
  getRequest as getTestDataCleanupRequest,
  getRequestWithLiveCounts as getTestDataCleanupRequestWithLiveCounts,
  getSourceSystemOptions,
  listHistory as listTestDataCleanupHistory,
  listPending as listPendingTestDataCleanupRequests,
  type RejectResult,
  raiseRequest as raiseTestDataCleanupRequest,
  rejectRequest as rejectTestDataCleanupRequest,
  type SourceSystemOption,
  validateCleanupRequestCriteria
} from "./test-data-cleanup/service.js";
export * from "./third-party-user/queries.js";

export {
  type ErrorItem as ThirdPartyUserErrorItem,
  validateRadioSelection as validateThirdPartyUserRadioSelection,
  validateThirdPartyUserName
} from "./third-party-user/validation.js";

export * from "./user-management/queries.js";
export {
  type ValidationError as UserManagementValidationError,
  validateDeleteConfirmation,
  validateEmail as validateUserManagementEmail,
  validateProvenances,
  validateRoles,
  validateSearchFilters,
  validateUserId as validateUserManagementUserId,
  validateUserProvenanceId
} from "./user-management/validation.js";
