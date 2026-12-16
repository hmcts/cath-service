import { deleteExpiredCommunications } from "@hmcts/user-communication/retention";
import { closeConnections } from "./close-connections.js";

const LOG_PREFIX = "[ExpiredUserCommunications]";

export default async function expiredUserCommunications() {
  try {
    const { cutoff, deleted } = await deleteExpiredCommunications();
    console.info(`${LOG_PREFIX} Deleted ${deleted} user_communication rows last updated before ${cutoff.toISOString()}`);
  } finally {
    await closeConnections(LOG_PREFIX);
  }
}
