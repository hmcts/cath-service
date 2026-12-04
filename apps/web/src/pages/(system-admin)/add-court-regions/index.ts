import { createCourtRegionsHandlers } from "../court-maintenance/regions-handlers.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

export const { GET, POST } = createCourtRegionsHandlers("add", { en, cy });
