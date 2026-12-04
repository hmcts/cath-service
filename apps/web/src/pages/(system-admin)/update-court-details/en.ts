import { courtMaintenanceEn } from "@hmcts/system-admin-pages";
import type { CourtDetailsPageContent } from "../court-maintenance/details-handlers.js";

export const en: CourtDetailsPageContent = {
  ...courtMaintenanceEn,
  pageTitle: "Update a court or tribunal",
  caption: "Update a court or tribunal",
  heading: (courtName: string) => `Update ${courtName}`
};
