import { courtMaintenanceEn } from "@hmcts/system-admin-pages";
import type { CourtCheckPageContent } from "../court-maintenance/check-handlers.js";

export const en: CourtCheckPageContent = {
  ...courtMaintenanceEn,
  pageTitle: "Check location details",
  submitButton: "Save changes"
};
