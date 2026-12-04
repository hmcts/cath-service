import { extractNotifyError, GOVUK_NOTIFY_TEMPLATE_ID_UNIDENTIFIED_BLOB, sendNotifyEmail } from "@hmcts/govuk-notify";
import { getEnvDisplayName, getPiTeamRecipient, getRequiredEnv } from "./report-email-config.js";

// Reads and validates config when created, so a misconfigured job fails before doing any work.
export function createUnidentifiedBlobEmailSender(): UnidentifiedBlobEmailSender {
  const apiKey = getRequiredEnv("GOVUK_NOTIFY_API_KEY");
  const emailAddress = getPiTeamRecipient();

  return async (arrayOfIds) => {
    try {
      await sendNotifyEmail({
        apiKey,
        templateId: GOVUK_NOTIFY_TEMPLATE_ID_UNIDENTIFIED_BLOB,
        emailAddress,
        personalisation: {
          array_of_ids: arrayOfIds,
          env_name: getEnvDisplayName()
        }
      });
    } catch (error) {
      const { message } = extractNotifyError(error);
      throw new Error(`GOV.UK Notify error: ${message}`);
    }
  };
}

export type UnidentifiedBlobEmailSender = (arrayOfIds: string[]) => Promise<void>;
