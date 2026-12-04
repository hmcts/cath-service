import { courtMaintenanceEn } from "@hmcts/system-admin-pages";
import type { CourtDetailsPageContent } from "../court-maintenance/details-handlers.js";

export const en: CourtDetailsPageContent = {
  ...courtMaintenanceEn,
  pageTitle: "Add a court or tribunal",
  caption: "Add a court or tribunal",
  heading: (_courtName: string) => "Add a court or tribunal"
};
