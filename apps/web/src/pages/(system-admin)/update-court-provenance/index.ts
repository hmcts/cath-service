import { createCourtProvenanceListHandlers } from "../court-maintenance/provenance-handlers.js";
import { en } from "./en.js";

export const { GET, POST } = createCourtProvenanceListHandlers(en);
