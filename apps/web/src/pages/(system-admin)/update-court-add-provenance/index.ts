import { createCourtProvenanceFormHandlers } from "../court-maintenance/provenance-handlers.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

export const { GET, POST } = createCourtProvenanceFormHandlers("update", { en, cy });
