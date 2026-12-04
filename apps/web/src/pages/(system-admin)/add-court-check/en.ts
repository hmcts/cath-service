import { courtMaintenanceEn } from "@hmcts/system-admin-pages";
import type { CourtCheckPageContent } from "../court-maintenance/check-handlers.js";

export const en: CourtCheckPageContent = {
  ...courtMaintenanceEn,
  pageTitle: "Check your answers",
  caption: "Add a court or tribunal",
  submitButton: "Add court"
};
