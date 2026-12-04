import { createCourtSubJurisdictionsHandlers } from "../court-maintenance/sub-jurisdictions-handlers.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

export const { GET, POST } = createCourtSubJurisdictionsHandlers("update", { en, cy });
