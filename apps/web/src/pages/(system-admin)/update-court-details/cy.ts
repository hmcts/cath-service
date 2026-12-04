import { courtMaintenanceCy } from "@hmcts/system-admin-pages";
import type { CourtDetailsPageContent } from "../court-maintenance/details-handlers.js";

export const cy: CourtDetailsPageContent = {
  ...courtMaintenanceCy,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Update a court or tribunal']",
  caption: "[WELSH TRANSLATION REQUIRED: 'Update a court or tribunal']",
  heading: (courtName: string) => `[WELSH TRANSLATION REQUIRED: 'Update ${courtName}']`
};
