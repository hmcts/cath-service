import { createTtlCache, readCacheTtlMs } from "./message-cache.js";
import type { CommunicationLocation, CommunicationMessage, CommunicationUser } from "./model.js";
import { findAllUsersCommunications, findCommunicationsForLocation, findCommunicationsForUser } from "./queries.js";

const allUsersCache = createTtlCache<CommunicationMessage[]>(findAllUsersCommunications, readCacheTtlMs(), []);

export async function getAllUsersMessages(locale: string): Promise<string[]> {
  return loadMessages(() => allUsersCache.get(), locale);
}

export async function getUserMessages(user: CommunicationUser | undefined, locale: string): Promise<string[]> {
  if (!user) {
    return [];
  }

  return loadMessages(() => findCommunicationsForUser({ role: user.role, provenance: user.provenance }), locale);
}

export async function getLocationMessages(location: CommunicationLocation, locale: string): Promise<string[]> {
  return loadMessages(() => findCommunicationsForLocation(location), locale);
}

async function loadMessages(load: () => Promise<CommunicationMessage[]>, locale: string): Promise<string[]> {
  try {
    const rows = await load();
    return rows.map((row) => localise(row, locale)).filter((message) => message.length > 0);
  } catch (error) {
    // Banners are supplementary, so a failure must never stop the page rendering
    console.error("Failed to load communication banners", error instanceof Error ? error.message : error);
    return [];
  }
}

function localise(row: CommunicationMessage, locale: string): string {
  const welshMessage = row.welshMessage?.trim();
  if (locale === "cy" && welshMessage) {
    return welshMessage;
  }

  return row.message.trim();
}
