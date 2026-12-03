import { refreshSdpViews } from "@hmcts/publication";
import { closeConnections } from "./close-connections.js";

const LOG_PREFIX = "[RefreshViews]";

export default async function refreshViews() {
  try {
    const results = await refreshSdpViews();

    for (const { view, error } of results) {
      if (error === undefined) {
        console.info(`${LOG_PREFIX} Refreshed ${view}`);
      } else {
        console.error(`${LOG_PREFIX} Failed to refresh ${view}: ${error}`);
      }
    }

    const failedCount = results.filter((result) => result.error !== undefined).length;
    if (failedCount > 0) {
      throw new Error(`${failedCount} view(s) failed to refresh`);
    }
  } finally {
    await closeConnections(LOG_PREFIX);
  }
}
