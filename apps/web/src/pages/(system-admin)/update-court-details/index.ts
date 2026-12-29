import { createCourtDetailsHandlers } from "../court-maintenance/details-handlers.js";
import { en } from "./en.js";

export const { GET, POST } = createCourtDetailsHandlers("update", en);
