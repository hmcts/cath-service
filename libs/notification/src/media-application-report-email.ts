import { extractNotifyError, GOVUK_NOTIFY_TEMPLATE_ID_MEDIA_APPLICATION_REPORT, prepareNotifyFileUpload, sendNotifyEmail } from "@hmcts/govuk-notify";
import { getEnvDisplayName, getPiTeamRecipient, getRequiredEnv } from "./report-email-config.js";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const RETENTION_PERIOD = "78 weeks";

export async function sendMediaApplicationReportEmail({ csvBuffer, reportDate, applicationCount }: MediaApplicationReportEmailData): Promise<void> {
  const apiKey = getRequiredEnv("GOVUK_NOTIFY_API_KEY");
  const recipient = getPiTeamRecipient();

  if (csvBuffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("Media application report CSV exceeds the 2MB GOV.UK Notify limit");
  }

  const isoDate = reportDate.toISOString();

  try {
    const linkToFile = prepareNotifyFileUpload(apiKey, csvBuffer, {
      filename: `media-applications-${isoDate.slice(0, 10)}.csv`,
      confirmEmailBeforeDownload: false,
      retentionPeriod: RETENTION_PERIOD
    });

    await sendNotifyEmail({
      apiKey,
      templateId: GOVUK_NOTIFY_TEMPLATE_ID_MEDIA_APPLICATION_REPORT,
      emailAddress: recipient,
      personalisation: {
        link_to_file: linkToFile,
        env_name: getEnvDisplayName()
      },
      reference: `media-application-report-${reportDate.getTime()}`
    });
  } catch (error) {
    const { message } = extractNotifyError(error);
    throw new Error(`GOV.UK Notify error: ${message}`);
  }

  console.log(`[media-reporting] Report email for ${applicationCount} applications sent via GOV.UK Notify (${isoDate}).`);
}

interface MediaApplicationReportEmailData {
  csvBuffer: Buffer;
  reportDate: Date;
  applicationCount: number;
}
