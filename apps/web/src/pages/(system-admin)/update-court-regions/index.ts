import { createCourtRegionsHandlers } from "../court-maintenance/regions-handlers.js";
import { en } from "./en.js";

export const { GET, POST } = createCourtRegionsHandlers("update", en);
