import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Points at templates/, not src/: configureGovuk registers <moduleRoot>/locales as global translations, which would
// put the shared migration labels into every page's locals. templates/ holds only views/.
export const moduleRoot = path.join(__dirname, "templates");
// Mounted by the web app inside its test-support guard, because the fixture target's state lives in the web process
export const testSupportRoutes = { path: path.join(__dirname, "test-support-routes") };
