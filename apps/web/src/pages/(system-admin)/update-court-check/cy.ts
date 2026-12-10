import { courtMaintenanceCy } from "@hmcts/system-admin-pages";
import type { CourtCheckPageContent } from "../court-maintenance/check-handlers.js";

export const cy: CourtCheckPageContent = {
  ...courtMaintenanceCy,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Check location details']",
  submitButton: "[WELSH TRANSLATION REQUIRED: 'Save changes']"
};
