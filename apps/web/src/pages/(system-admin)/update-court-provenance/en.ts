import { courtMaintenanceEn } from "@hmcts/system-admin-pages";
import type { CourtStepPageContent } from "../court-maintenance/details-handlers.js";

export const en: CourtStepPageContent = {
  ...courtMaintenanceEn,
  pageTitle: "Provenance reference",
  caption: "Update a court or tribunal"
};
