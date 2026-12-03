import { runMediaApplicationReport } from "@hmcts/media-reporting";
import { closeConnections } from "./close-connections.js";

export default async function mediaReporting() {
  try {
    await runMediaApplicationReport();
  } finally {
    await closeConnections("[media-reporting]");
  }
}
