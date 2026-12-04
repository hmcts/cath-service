import { courtMaintenanceCy } from "@hmcts/system-admin-pages";
import type { CourtCheckPageContent } from "../court-maintenance/check-handlers.js";

export const cy: CourtCheckPageContent = {
  ...courtMaintenanceCy,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Check your answers']",
  caption: "[WELSH TRANSLATION REQUIRED: 'Update a court or tribunal']",
  submitButton: "[WELSH TRANSLATION REQUIRED: 'Save changes']"
};
