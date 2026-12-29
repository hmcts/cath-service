import { reportNoMatchArtefacts } from "@hmcts/publication";
import { closeConnections } from "./close-connections.js";

const LOG_PREFIX = "[NoMatchArtefacts]";

export default async function noMatchArtefacts() {
  try {
    const report = await reportNoMatchArtefacts();

    if (report.found === 0) {
      console.info(`${LOG_PREFIX} No NoMatch artefacts found`);
    } else if (report.emailSent) {
      console.info(`${LOG_PREFIX} Found ${report.found} NoMatch artefact(s); unidentified blob email sent`);
    } else {
      console.info(`${LOG_PREFIX} Found ${report.found} NoMatch artefact(s); unidentified blob email not sent`);
    }
  } catch (error) {
    console.error(`${LOG_PREFIX} Failed: ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  } finally {
    await closeConnections(LOG_PREFIX);
  }
}
