import { courtMaintenanceEn } from "@hmcts/system-admin-pages";
import type { CourtStepPageContent } from "../court-maintenance/details-handlers.js";

export const en: CourtStepPageContent = {
  ...courtMaintenanceEn,
  pageTitle: "Do you want to add a provenance reference?",
  caption: "Add a court or tribunal"
};
