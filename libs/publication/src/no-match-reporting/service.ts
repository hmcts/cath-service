import { createUnidentifiedBlobEmailSender } from "@hmcts/notification";
import { getLocationIdForNoMatch } from "../no-match-location.js";
import { findNoMatchArtefacts, type NoMatchArtefact } from "./queries.js";

export async function reportNoMatchArtefacts(): Promise<NoMatchReport> {
  const sendEmail = createUnidentifiedBlobEmailSender();
  const artefacts = await findNoMatchArtefacts();

  if (artefacts.length === 0) {
    return { found: 0, emailSent: false };
  }

  // A failed email must not fail the job (legacy parity); the error log is the only trace.
  try {
    await sendEmail(artefacts.map(formatArtefact));
  } catch (error) {
    console.error(`[NoMatchArtefacts] Unidentified blob email failed to send: ${error instanceof Error ? error.message : String(error)}`);
    return { found: artefacts.length, emailSent: false };
  }

  return { found: artefacts.length, emailSent: true };
}

function formatArtefact({ artefactId, provenance, locationId }: NoMatchArtefact): string {
  return `${getLocationIdForNoMatch(locationId)} - ${provenance} (${artefactId})`;
}

export interface NoMatchReport {
  found: number;
  emailSent: boolean;
}
