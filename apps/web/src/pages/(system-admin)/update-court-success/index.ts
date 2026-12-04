import { createCourtSuccessHandlers } from "../court-maintenance/success-handlers.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

export const { GET } = createCourtSuccessHandlers("update", { en, cy });
