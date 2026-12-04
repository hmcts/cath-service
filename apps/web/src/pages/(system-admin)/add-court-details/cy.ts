import { courtMaintenanceCy } from "@hmcts/system-admin-pages";
import type { CourtDetailsPageContent } from "../court-maintenance/details-handlers.js";

export const cy: CourtDetailsPageContent = {
  ...courtMaintenanceCy,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Add a court or tribunal']",
  caption: "[WELSH TRANSLATION REQUIRED: 'Add a court or tribunal']",
  heading: (_courtName: string) => "[WELSH TRANSLATION REQUIRED: 'Add a court or tribunal']"
};
