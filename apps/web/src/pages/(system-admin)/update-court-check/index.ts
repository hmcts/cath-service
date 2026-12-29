import { createCourtCheckHandlers } from "../court-maintenance/check-handlers.js";
import { en } from "./en.js";

export const { GET, POST } = createCourtCheckHandlers("update", en);
