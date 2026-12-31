import {
  extractCaseSummary as extractAdminCourtSummary,
  formatCaseSummaryForEmail as formatAdminCourtSummaryForEmail
} from "@hmcts/administrative-court-daily-cause-list";
import { extractCaseSummary as extractAstSummary, formatCaseSummaryForEmail as formatAstSummaryForEmail } from "@hmcts/ast-daily-hearing-list";
import { CONTAINER, downloadBlob } from "@hmcts/azure-blob";
import {
  extractCaseSummary as extractBusinessAndPropertyRollsSummary,
  formatCaseSummaryForEmail as formatBusinessAndPropertyRollsSummaryForEmail
} from "@hmcts/business-and-property-division-rolls-building-daily-cause-list";
import {
  extractCaseSummary as extractCareStandardsSummary,
  formatCaseSummaryForEmail as formatCareStandardsSummaryForEmail
} from "@hmcts/care-standards-tribunal-weekly-hearing-list";
import { extractCaseSummary as extractCicSummary, formatCaseSummaryForEmail as formatCicSummaryForEmail } from "@hmcts/cic-weekly-hearing-list";
import {
  extractCaseSummary as extractCivilFamilySummary,
  formatCaseSummaryForEmail as formatCivilFamilySummaryForEmail
} from "@hmcts/civil-and-family-daily-cause-list";
import { extractCaseSummary as extractCivilSummary, formatCaseSummaryForEmail as formatCivilSummaryForEmail } from "@hmcts/civil-daily-cause-list";
import { extractCaseSummary as extractCopSummary, formatCaseSummaryForEmail as formatCopSummaryForEmail } from "@hmcts/cop-daily-cause-list";
import {
  extractCaseSummary as extractCourtOfAppealSummary,
  formatCaseSummaryForEmail as formatCourtOfAppealSummaryForEmail
} from "@hmcts/court-of-appeal-civil-daily-cause-list";
import {
  extractCaseSummary as extractCrownAdvanceSummary,
  formatCaseSummaryForEmail as formatCrownAdvanceSummaryForEmail
} from "@hmcts/crown-advanced-pdda-list";
import { extractCaseSummary as extractCrownDailySummary, formatCaseSummaryForEmail as formatCrownDailySummaryForEmail } from "@hmcts/crown-daily-list";
import { extractCaseSummary as extractCrownFirmSummary, formatCaseSummaryForEmail as formatCrownFirmSummaryForEmail } from "@hmcts/crown-firm-list";
import { extractCaseSummary as extractEtDailySummary, formatCaseSummaryForEmail as formatEtDailySummaryForEmail } from "@hmcts/et-daily-list";
import { extractCaseSummary as extractEtFortnightlySummary, formatCaseSummaryForEmail as formatEtFortnightlySummaryForEmail } from "@hmcts/et-fortnightly-list";
import { extractCaseSummary as extractFamilySummary, formatCaseSummaryForEmail as formatFamilySummaryForEmail } from "@hmcts/family-daily-cause-list";
import { canSendOnChannel, OUTBOUND_CHANNEL } from "@hmcts/feature-flags";
import {
  extractCaseSummary as extractFttLrtSummary,
  formatCaseSummaryForEmail as formatFttLrtSummaryForEmail
} from "@hmcts/ftt-lands-registration-tribunal-weekly-hearing-list";
import { extractCaseSummary as extractFttRptSummary, formatCaseSummaryForEmail as formatFttRptSummaryForEmail } from "@hmcts/ftt-rpt-weekly-hearing-list";
import {
  extractCaseSummary as extractFttTaxSummary,
  formatCaseSummaryForEmail as formatFttTaxSummaryForEmail
} from "@hmcts/ftt-tax-chamber-weekly-hearing-list";
import { extractCaseSummary as extractGrcSummary, formatCaseSummaryForEmail as formatGrcSummaryForEmail } from "@hmcts/grc-weekly-hearing-list";
import { extractCaseSummary as extractIacDailySummary, formatCaseSummaryForEmail as formatIacDailySummaryForEmail } from "@hmcts/iac-daily-list";
import {
  extractCaseSummary as extractInterimApplicationsSummary,
  formatCaseSummaryForEmail as formatInterimApplicationsSummaryForEmail
} from "@hmcts/interim-applications-daily-cause-list";
import type { CaseSummary } from "@hmcts/list-types-common";
import {
  extractCaseSummary as extractLondonAdminSummary,
  formatCaseSummaryForEmail as formatLondonAdminSummaryForEmail
} from "@hmcts/london-administrative-court-daily-cause-list";
import {
  extractMagistratesAdultCourtListCaseSummary as extractMagistratesAdultCourtListSummary,
  formatMagistratesAdultCourtListCaseSummaryForEmail as formatMagistratesAdultCourtListSummaryForEmail
} from "@hmcts/magistrates-adult-court-list";
import {
  extractMagistratesPublicAdultCourtListCaseSummary as extractMagistratesPublicAdultCourtSummary,
  formatMagistratesPublicAdultCourtListCaseSummaryForEmail as formatMagistratesPublicAdultCourtSummaryForEmail
} from "@hmcts/magistrates-public-adult-court-list";
import {
  extractMagistratesPublicListCaseSummary as extractMagistratesPublicSummary,
  formatMagistratesPublicListCaseSummaryForEmail as formatMagistratesPublicSummaryForEmail
} from "@hmcts/magistrates-public-list";
import {
  extractCaseSummary as extractMagistratesStandardSummary,
  formatCaseSummaryForEmail as formatMagistratesStandardSummaryForEmail
} from "@hmcts/magistrates-standard-list";
import { extractCaseSummary as extractPhtSummary, formatCaseSummaryForEmail as formatPhtSummaryForEmail } from "@hmcts/pht-weekly-hearing-list";
import { prisma } from "@hmcts/postgres-prisma";
import { extractCaseSummary as extractRcjSummary, formatCaseSummaryForEmail as formatRcjSummaryForEmail } from "@hmcts/rcj-standard-daily-cause-list";
import { extractCaseSummary as extractSendSummary, formatCaseSummaryForEmail as formatSendSummaryForEmail } from "@hmcts/send-daily-hearing-list";
import {
  extractCaseSummary as extractSiacPoacPaacSummary,
  formatCaseSummaryForEmail as formatSiacPoacPaacSummaryForEmail
} from "@hmcts/siac-poac-paac-weekly-hearing-list";
import { extractCaseSummary as extractSscsSummary, formatCaseSummaryForEmail as formatSscsSummaryForEmail } from "@hmcts/sscs-daily-hearing-list";
import {
  extractCaseSummary as extractUtaacSummary,
  formatCaseSummaryForEmail as formatUtaacSummaryForEmail
} from "@hmcts/upper-tribunal-administrative-appeals-chamber-daily-hearing-list";
import {
  extractCaseSummary as extractUtlcSummary,
  formatCaseSummaryForEmail as formatUtlcSummaryForEmail
} from "@hmcts/upper-tribunal-lands-chamber-daily-hearing-list";
import {
  extractCaseSummary as extractUtccSummary,
  formatCaseSummaryForEmail as formatUtccSummaryForEmail
} from "@hmcts/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list";
import {
  extractCaseSummary as extractUtiacJrLeedsSummary,
  extractLondonCaseSummary as extractUtiacJrLondonSummary,
  formatCaseSummaryForEmail as formatUtiacJrLeedsSummaryForEmail
} from "@hmcts/utiac-jr-daily-hearing-list";
import {
  extractCaseSummary as extractUtiacSaSummary,
  formatCaseSummaryForEmail as formatUtiacSaSummaryForEmail
} from "@hmcts/utiac-statutory-appeal-daily-hearing-list";
import { extractCaseSummary as extractWpafccSummary, formatCaseSummaryForEmail as formatWpafccSummaryForEmail } from "@hmcts/wpafcc-weekly-hearing-list";
import { type FlatFileAttachment, sendEmail } from "../notify-templates/send-email.js";
import {
  IS_MAGISTRATES_MEDIA_PROTOCOL,
  IS_NOT_MAGISTRATES_MEDIA_PROTOCOL,
  isMagistratesMediaProtocol,
  isNotMagistratesMediaProtocol
} from "../notify-templates/subscription-template-helper.js";
import {
  buildEnhancedTemplateParameters,
  buildTemplateParameters,
  getEnvName,
  getFlatFileSubscriptionTemplateId,
  getLocationSubscriptionDeletionTemplateId,
  getSubscriptionTemplateId,
  getSystemAdminTemplateId,
  isWithinNotifyAttachmentLimit,
  type TemplateParameters
} from "../notify-templates/template-config.js";
import { createNotificationAuditLog, updateNotificationStatus } from "./notification-queries.js";
import { MAX_SUMMARY_PAYLOAD_BYTES, payloadSizeBytes } from "./payload-limits.js";
import {
  type CaseSubscriberWithUser,
  findActiveSubscriptionsByCaseName,
  findActiveSubscriptionsByCaseNumber,
  findActiveSubscriptionsByLocation,
  findCaseSubscriptionsByUserIds,
  findListTypeSubscribersByListTypeAndLanguage,
  type ListTypeSubscriberWithUser,
  type SubscriptionWithUser
} from "./subscription-queries.js";
import { type PublicationEvent, validatePublicationEvent } from "./validation.js";

type SummaryExtractor = (jsonData: unknown) => CaseSummary[];
type SummaryFormatter = (items: CaseSummary[]) => string;

interface EmailBuilderConfig {
  extract: SummaryExtractor;
  format: SummaryFormatter;
}

const iacDailyConfig: EmailBuilderConfig = { extract: extractIacDailySummary as SummaryExtractor, format: formatIacDailySummaryForEmail };
const rcjStandardConfig: EmailBuilderConfig = { extract: extractRcjSummary as SummaryExtractor, format: formatRcjSummaryForEmail };
const adminCourtConfig: EmailBuilderConfig = { extract: extractAdminCourtSummary as SummaryExtractor, format: formatAdminCourtSummaryForEmail };
const sscsConfig: EmailBuilderConfig = { extract: extractSscsSummary as SummaryExtractor, format: formatSscsSummaryForEmail };

const EMAIL_BUILDER_REGISTRY: Partial<Record<string, EmailBuilderConfig>> = {
  CIVIL_AND_FAMILY_DAILY_CAUSE_LIST: {
    extract: extractCivilFamilySummary as SummaryExtractor,
    format: formatCivilFamilySummaryForEmail
  },
  ET_DAILY_LIST: {
    extract: extractEtDailySummary as SummaryExtractor,
    format: formatEtDailySummaryForEmail
  },
  ET_FORTNIGHTLY_PRESS_LIST: {
    extract: extractEtFortnightlySummary as SummaryExtractor,
    format: formatEtFortnightlySummaryForEmail
  },
  CIVIL_DAILY_CAUSE_LIST: {
    extract: extractCivilSummary as SummaryExtractor,
    format: formatCivilSummaryForEmail
  },
  COP_DAILY_CAUSE_LIST: {
    extract: extractCopSummary as SummaryExtractor,
    format: formatCopSummaryForEmail
  },
  FAMILY_DAILY_CAUSE_LIST: {
    extract: extractFamilySummary as SummaryExtractor,
    format: formatFamilySummaryForEmail
  },
  CST_WEEKLY_HEARING_LIST: {
    extract: extractCareStandardsSummary as SummaryExtractor,
    format: formatCareStandardsSummaryForEmail
  },
  SEND_DAILY_HEARING_LIST: {
    extract: extractSendSummary as SummaryExtractor,
    format: formatSendSummaryForEmail
  },
  CIC_WEEKLY_HEARING_LIST: {
    extract: extractCicSummary as SummaryExtractor,
    format: formatCicSummaryForEmail
  },
  AST_DAILY_HEARING_LIST: {
    extract: extractAstSummary as SummaryExtractor,
    format: formatAstSummaryForEmail
  },
  PHT_WEEKLY_HEARING_LIST: {
    extract: extractPhtSummary as SummaryExtractor,
    format: formatPhtSummaryForEmail
  },
  IAC_DAILY_LIST: iacDailyConfig,
  IAC_DAILY_LIST_ADDITIONAL_CASES: iacDailyConfig,
  CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST: rcjStandardConfig,
  COUNTY_COURT_LONDON_CIVIL_DAILY_CAUSE_LIST: rcjStandardConfig,
  COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST: rcjStandardConfig,
  FAMILY_DIVISION_HIGH_COURT_DAILY_CAUSE_LIST: rcjStandardConfig,
  KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST: rcjStandardConfig,
  KINGS_BENCH_MASTERS_DAILY_CAUSE_LIST: rcjStandardConfig,
  MAYOR_AND_CITY_CIVIL_DAILY_CAUSE_LIST: rcjStandardConfig,
  SENIOR_COURTS_COSTS_OFFICE_DAILY_CAUSE_LIST: rcjStandardConfig,
  LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: {
    extract: extractLondonAdminSummary as SummaryExtractor,
    format: formatLondonAdminSummaryForEmail
  },
  BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST: {
    extract: extractBusinessAndPropertyRollsSummary as SummaryExtractor,
    format: formatBusinessAndPropertyRollsSummaryForEmail
  },
  INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST: {
    extract: extractInterimApplicationsSummary as SummaryExtractor,
    format: formatInterimApplicationsSummaryForEmail
  },
  COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST: {
    extract: extractCourtOfAppealSummary as SummaryExtractor,
    format: formatCourtOfAppealSummaryForEmail
  },
  CROWN_DAILY_PDDA_LIST: {
    extract: extractCrownDailySummary as SummaryExtractor,
    format: formatCrownDailySummaryForEmail
  },
  CROWN_FIRM_PDDA_LIST: {
    extract: extractCrownFirmSummary as SummaryExtractor,
    format: formatCrownFirmSummaryForEmail
  },
  CROWN_ADVANCE_PDDA_LIST: {
    extract: extractCrownAdvanceSummary as SummaryExtractor,
    format: formatCrownAdvanceSummaryForEmail
  },
  BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtConfig,
  LEEDS_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtConfig,
  BRISTOL_AND_CARDIFF_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtConfig,
  MANCHESTER_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: adminCourtConfig,
  SSCS_LONDON_DAILY_HEARING_LIST: sscsConfig,
  SSCS_MIDLANDS_DAILY_HEARING_LIST: sscsConfig,
  SSCS_SOUTH_EAST_DAILY_HEARING_LIST: sscsConfig,
  SSCS_WALES_AND_SOUTH_WEST_DAILY_HEARING_LIST: sscsConfig,
  SSCS_SCOTLAND_DAILY_HEARING_LIST: sscsConfig,
  SSCS_NORTH_EAST_DAILY_HEARING_LIST: sscsConfig,
  SSCS_NORTH_WEST_DAILY_HEARING_LIST: sscsConfig,
  SIAC_WEEKLY_HEARING_LIST: {
    extract: extractSiacPoacPaacSummary as SummaryExtractor,
    format: formatSiacPoacPaacSummaryForEmail
  },
  POAC_WEEKLY_HEARING_LIST: {
    extract: extractSiacPoacPaacSummary as SummaryExtractor,
    format: formatSiacPoacPaacSummaryForEmail
  },
  PAAC_WEEKLY_HEARING_LIST: {
    extract: extractSiacPoacPaacSummary as SummaryExtractor,
    format: formatSiacPoacPaacSummaryForEmail
  },
  FTT_TAX_WEEKLY_HEARING_LIST: {
    extract: extractFttTaxSummary as SummaryExtractor,
    format: formatFttTaxSummaryForEmail
  },
  FTT_LR_WEEKLY_HEARING_LIST: {
    extract: extractFttLrtSummary as SummaryExtractor,
    format: formatFttLrtSummaryForEmail
  },
  RPT_EASTERN_WEEKLY_HEARING_LIST: {
    extract: extractFttRptSummary as SummaryExtractor,
    format: formatFttRptSummaryForEmail
  },
  RPT_LONDON_WEEKLY_HEARING_LIST: {
    extract: extractFttRptSummary as SummaryExtractor,
    format: formatFttRptSummaryForEmail
  },
  RPT_MIDLANDS_WEEKLY_HEARING_LIST: {
    extract: extractFttRptSummary as SummaryExtractor,
    format: formatFttRptSummaryForEmail
  },
  RPT_NORTHERN_WEEKLY_HEARING_LIST: {
    extract: extractFttRptSummary as SummaryExtractor,
    format: formatFttRptSummaryForEmail
  },
  RPT_SOUTHERN_WEEKLY_HEARING_LIST: {
    extract: extractFttRptSummary as SummaryExtractor,
    format: formatFttRptSummaryForEmail
  },
  FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST: {
    extract: extractFttRptSummary as SummaryExtractor,
    format: formatFttRptSummaryForEmail
  },
  GRC_WEEKLY_HEARING_LIST: {
    extract: extractGrcSummary as SummaryExtractor,
    format: formatGrcSummaryForEmail
  },
  WPAFCC_WEEKLY_HEARING_LIST: {
    extract: extractWpafccSummary as SummaryExtractor,
    format: formatWpafccSummaryForEmail
  },
  UT_IAC_STATUTORY_APPEALS_DAILY_HEARING_LIST: {
    extract: extractUtiacSaSummary as SummaryExtractor,
    format: formatUtiacSaSummaryForEmail
  },
  UT_IAC_JR_LONDON_DAILY_HEARING_LIST: {
    extract: extractUtiacJrLondonSummary as SummaryExtractor,
    format: formatUtiacJrLeedsSummaryForEmail
  },
  UT_IAC_JR_LEEDS_DAILY_HEARING_LIST: {
    extract: extractUtiacJrLeedsSummary as SummaryExtractor,
    format: formatUtiacJrLeedsSummaryForEmail
  },
  UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST: {
    extract: extractUtiacJrLeedsSummary as SummaryExtractor,
    format: formatUtiacJrLeedsSummaryForEmail
  },
  UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST: {
    extract: extractUtiacJrLeedsSummary as SummaryExtractor,
    format: formatUtiacJrLeedsSummaryForEmail
  },
  UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST: {
    extract: extractUtiacJrLeedsSummary as SummaryExtractor,
    format: formatUtiacJrLeedsSummaryForEmail
  },
  UT_T_AND_CC_DAILY_HEARING_LIST: {
    extract: extractUtccSummary as SummaryExtractor,
    format: formatUtccSummaryForEmail
  },
  UT_LC_DAILY_HEARING_LIST: {
    extract: extractUtlcSummary as SummaryExtractor,
    format: formatUtlcSummaryForEmail
  },
  UT_AAC_DAILY_HEARING_LIST: {
    extract: extractUtaacSummary as SummaryExtractor,
    format: formatUtaacSummaryForEmail
  },
  MAGISTRATES_STANDARD_LIST: {
    extract: extractMagistratesStandardSummary as SummaryExtractor,
    format: formatMagistratesStandardSummaryForEmail
  },
  MAGISTRATES_PUBLIC_LIST: {
    extract: extractMagistratesPublicSummary as SummaryExtractor,
    format: formatMagistratesPublicSummaryForEmail
  },
  MAGISTRATES_ADULT_COURT_LIST_DAILY: {
    extract: extractMagistratesAdultCourtListSummary as SummaryExtractor,
    format: formatMagistratesAdultCourtListSummaryForEmail
  },
  MAGISTRATES_ADULT_COURT_LIST_FUTURE: {
    extract: extractMagistratesAdultCourtListSummary as SummaryExtractor,
    format: formatMagistratesAdultCourtListSummaryForEmail
  },
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY: {
    extract: extractMagistratesPublicAdultCourtSummary as SummaryExtractor,
    format: formatMagistratesPublicAdultCourtSummaryForEmail
  },
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE: {
    extract: extractMagistratesPublicAdultCourtSummary as SummaryExtractor,
    format: formatMagistratesPublicAdultCourtSummaryForEmail
  }
};

export interface NotificationResult {
  totalSubscriptions: number;
  sent: number;
  failed: number;
  skipped: number;
  errors: string[];
  notifiedUserIds: string[];
}

interface UserNotificationResult {
  status: "sent" | "failed" | "skipped";
  error?: string;
}

interface EmailTemplateData {
  templateParameters: TemplateParameters;
  templateId?: string;
  pdfBuffer?: Buffer;
  excelBuffer?: Buffer;
  flatFile?: FlatFileAttachment;
}

export interface SystemAdminNotification {
  requesterEmail: string;
  changeType: string;
  actionResult?: string;
  additionalChangeDetail: string;
}

export async function sendSystemAdminNotification(adminEmails: string[], details: SystemAdminNotification): Promise<void> {
  if (adminEmails.length === 0) {
    return;
  }

  const templateId = getSystemAdminTemplateId();
  const personalisation = {
    requester_email: details.requesterEmail,
    "attempted/succeeded": details.actionResult ?? "succeeded",
    "change-type": details.changeType,
    Additional_change_detail: details.additionalChangeDetail,
    env_name: getEnvName()
  };

  // Best-effort: notification failure must not roll back the delete.
  await Promise.allSettled(
    adminEmails.map(async (emailAddress) => {
      const result = await sendEmail({
        emailAddress,
        templateId,
        templateParameters: personalisation as unknown as TemplateParameters
      });

      if (!result.success) {
        console.error(`Failed to send system admin notification to ${emailAddress}: ${result.error}`);
      }
    })
  );
}

export interface LocationSubscriberRecipient {
  email: string;
  firstName: string | null;
  surname: string | null;
}

export async function sendSubscriptionDeletedNotification(subscribers: LocationSubscriberRecipient[], locationName: string): Promise<void> {
  if (subscribers.length === 0) {
    return;
  }

  const canSend = await canSendOnChannel(OUTBOUND_CHANNEL.SUBSCRIPTION_EMAILS, { operation: "subscription-deleted", recipientCount: subscribers.length });
  if (!canSend) {
    return;
  }

  const templateId = getLocationSubscriptionDeletionTemplateId();
  const personalisation = {
    "location-name": locationName
  };

  // Best-effort: notification failure must not roll back the delete.
  await Promise.allSettled(
    subscribers.map(async (subscriber) => {
      const result = await sendEmail({
        emailAddress: subscriber.email,
        templateId,
        templateParameters: personalisation as unknown as TemplateParameters
      });

      if (!result.success) {
        console.error(`Failed to send subscription deleted notification to ${subscriber.email}: ${result.error}`);
      }
    })
  );
}

async function processUserNotification(
  subscription: SubscriptionWithUser,
  event: PublicationEvent,
  caseValue?: string,
  listTypeName?: string
): Promise<UserNotificationResult> {
  try {
    const validationResult = await validateUserEmail(subscription, event.publicationId);
    if (validationResult) {
      return validationResult;
    }

    const notification = await createNotificationAuditLog({
      subscriptionId: subscription.subscriptionId,
      userId: subscription.userId,
      publicationId: event.publicationId,
      status: "Pending"
    });

    const userName = buildUserName(subscription.user.firstName, subscription.user.surname);
    const emailData = await buildEmailTemplateData(event, userName, listTypeName, caseValue);

    const emailResult = await sendEmail({
      emailAddress: subscription.user.email!,
      templateParameters: emailData.templateParameters,
      templateId: emailData.templateId,
      pdfBuffer: emailData.pdfBuffer,
      excelBuffer: emailData.excelBuffer,
      flatFile: emailData.flatFile
    });

    if (emailResult.success) {
      await updateNotificationStatus(notification.notificationId, "Sent", new Date(), undefined, emailResult.notificationId);
      return { status: "sent" };
    }

    await updateNotificationStatus(notification.notificationId, "Failed", undefined, emailResult.error);
    return { status: "failed", error: `User ${subscription.userId}: ${emailResult.error}` };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { status: "failed", error: `User ${subscription.userId}: ${errorMessage}` };
  }
}

async function validateUserEmail(subscription: SubscriptionWithUser, publicationId: string): Promise<UserNotificationResult | null> {
  if (!subscription.user.email) {
    return skipNotification(subscription, publicationId, "No email address");
  }

  return null;
}

async function skipNotification(subscription: SubscriptionWithUser, publicationId: string, reason: string): Promise<UserNotificationResult> {
  const notification = await createNotificationAuditLog({
    subscriptionId: subscription.subscriptionId,
    userId: subscription.userId,
    publicationId,
    status: "Skipped"
  });

  await updateNotificationStatus(notification.notificationId, "Skipped", undefined, reason);

  return { status: "skipped", error: `User ${subscription.userId}: ${reason}` };
}

async function buildEmailTemplateData(event: PublicationEvent, userName: string, listTypeName?: string, caseValue?: string): Promise<EmailTemplateData> {
  const emailData = await buildListEmailData(event, userName, listTypeName, caseValue);

  return {
    ...emailData,
    templateParameters: {
      ...emailData.templateParameters,
      [IS_MAGISTRATES_MEDIA_PROTOCOL]: isMagistratesMediaProtocol(listTypeName) ? "yes" : "no",
      [IS_NOT_MAGISTRATES_MEDIA_PROTOCOL]: isNotMagistratesMediaProtocol(listTypeName) ? "yes" : "no"
    }
  };
}

async function buildListEmailData(event: PublicationEvent, userName: string, listTypeName?: string, caseValue?: string): Promise<EmailTemplateData> {
  if (event.flatFile) {
    return buildFlatFileEmailData(event, event.flatFile, userName, caseValue);
  }

  const config = listTypeName ? EMAIL_BUILDER_REGISTRY[listTypeName] : undefined;

  const emailData = await buildBaseEmailData(event, userName, config, caseValue);

  return {
    ...emailData,
    templateParameters: {
      ...emailData.templateParameters,
      [IS_MAGISTRATES_MEDIA_PROTOCOL]: isMagistratesMediaProtocol(listTypeName) ? "yes" : "no",
      [IS_NOT_MAGISTRATES_MEDIA_PROTOCOL]: isNotMagistratesMediaProtocol(listTypeName) ? "yes" : "no"
    }
  };
}

async function buildBaseEmailData(
  event: PublicationEvent,
  userName: string,
  config: EmailBuilderConfig | undefined,
  caseValue?: string
): Promise<EmailTemplateData> {
  if (config && event.jsonData) {
    const payloadBytes = event.payloadSizeBytes ?? payloadSizeBytes(event.jsonData);
    if (payloadBytes >= MAX_SUMMARY_PAYLOAD_BYTES) {
      console.log(`Email summary skipped generation: source payload ${payloadBytes} bytes exceeds limit ${MAX_SUMMARY_PAYLOAD_BYTES}`, {
        publicationId: event.publicationId
      });
      return buildFallbackEmailData(event, userName, caseValue);
    }

    return buildEnhancedEmailData(event, userName, config, caseValue);
  }

  return buildFallbackEmailData(event, userName, caseValue);
}

// Flat files are sent as the uploaded document itself, so the derived PDF/Excel
// blobs are never consulted. The flat-file template uses the legacy list_type key.
function buildFlatFileEmailData(event: PublicationEvent, flatFile: FlatFileAttachment, userName: string, caseValue?: string): EmailTemplateData {
  const templateParameters = buildTemplateParameters({
    userName,
    hearingListName: event.hearingListName,
    publicationDate: event.publicationDate,
    locationName: event.locationName,
    caseValue
  });

  return {
    templateParameters: { ...templateParameters, list_type: event.hearingListName },
    templateId: getFlatFileSubscriptionTemplateId(),
    flatFile
  };
}

async function buildEnhancedEmailData(event: PublicationEvent, userName: string, config: EmailBuilderConfig, caseValue?: string): Promise<EmailTemplateData> {
  try {
    const caseSummaryItems = config.extract(event.jsonData);
    const caseSummary = config.format(caseSummaryItems);

    const templateParameters = buildEnhancedTemplateParameters({
      userName,
      hearingListName: event.hearingListName,
      publicationDate: event.publicationDate,
      locationName: event.locationName,
      caseSummary,
      caseValue
    });

    return await buildEmailDataWithFiles(event.publicationId, event.pdfFilePath, templateParameters);
  } catch (error) {
    console.error("Failed to build enhanced template parameters, falling back to standard template:", error);
    return buildFallbackEmailData(event, userName, caseValue);
  }
}

async function buildEmailDataWithFiles(artefactId: string, pdfBlobKey: string | undefined, templateParameters: TemplateParameters): Promise<EmailTemplateData> {
  const pdfBuffer = toLinkableFile(pdfBlobKey ? await downloadBlob(pdfBlobKey, CONTAINER.PUBLICATIONS) : null);
  const excelBuffer = toLinkableFile(await downloadBlob(`${artefactId}.xlsx`, CONTAINER.PUBLICATIONS));

  // Only upload files to Notify when the chosen template links them; the no-links template ignores them
  return {
    templateParameters,
    templateId: getSubscriptionTemplateId({ hasPdf: !!pdfBuffer, hasExcel: !!excelBuffer }),
    pdfBuffer,
    excelBuffer
  };
}

function toLinkableFile(buffer: Buffer | null): Buffer | undefined {
  return buffer && isWithinNotifyAttachmentLimit(buffer) ? buffer : undefined;
}

async function buildFallbackEmailData(event: PublicationEvent, userName: string, caseValue?: string): Promise<EmailTemplateData> {
  const templateParameters = buildTemplateParameters({
    userName,
    hearingListName: event.hearingListName,
    publicationDate: event.publicationDate,
    locationName: event.locationName,
    caseValue
  });

  return await buildEmailDataWithFiles(event.publicationId, event.pdfFilePath, templateParameters);
}

function aggregateResults(results: PromiseSettledResult<UserNotificationResult>[], totalSubscriptions: number): NotificationResult {
  const result: NotificationResult = {
    totalSubscriptions,
    sent: 0,
    failed: 0,
    skipped: 0,
    errors: [],
    notifiedUserIds: []
  };

  for (const settledResult of results) {
    if (settledResult.status === "fulfilled") {
      const userResult = settledResult.value;
      result[userResult.status]++;
      if (userResult.error) {
        result.errors.push(userResult.error);
      }
    } else {
      result.failed++;
      result.errors.push(settledResult.reason?.message || "Unknown error");
    }
  }

  return result;
}

function buildUserName(firstName: string | null, surname: string | null): string {
  const parts = [firstName, surname].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : "User";
}

export interface ListTypePublicationEvent {
  publicationId: string;
  locationId: string;
  locationName: string;
  hearingListName: string;
  publicationDate: Date;
  listTypeId: number;
  language: string;
  jsonData?: unknown;
  payloadSizeBytes?: number;
  pdfFilePath?: string;
  flatFile?: FlatFileAttachment;
}

export async function sendListTypePublicationNotifications(event: ListTypePublicationEvent, excludeUserIds?: string[]): Promise<NotificationResult> {
  const listTypeName = (await prisma.listType.findUnique({ where: { id: event.listTypeId }, select: { name: true } }).catch(() => null))?.name;

  const allSubscribers = await findListTypeSubscribersByListTypeAndLanguage(event.listTypeId, event.language);
  const excludeSet = new Set(excludeUserIds ?? []);
  const subscribers = excludeSet.size > 0 ? allSubscribers.filter((s) => !excludeSet.has(s.userId)) : allSubscribers;

  if (subscribers.length === 0) {
    return { totalSubscriptions: 0, sent: 0, failed: 0, skipped: 0, errors: [], notifiedUserIds: [] };
  }

  const canSend = await canSendOnChannel(OUTBOUND_CHANNEL.SUBSCRIPTION_EMAILS, {
    operation: "list-type-publish",
    artefactId: event.publicationId,
    recipientCount: subscribers.length
  });
  if (!canSend) {
    return buildSuppressedResult(subscribers.length);
  }

  const caseValueByUserId = await buildCaseValueMapFromSubscriptions(subscribers.map((s) => s.userId));

  const results = await Promise.allSettled(
    subscribers.map((subscriber) => processListTypeUserNotification(subscriber, event, listTypeName, caseValueByUserId.get(subscriber.userId)))
  );

  return aggregateResults(results, subscribers.length);
}

function buildSuppressedResult(recipientCount: number): NotificationResult {
  return { totalSubscriptions: recipientCount, sent: 0, failed: 0, skipped: recipientCount, errors: [], notifiedUserIds: [] };
}

async function buildCaseValueMapFromSubscriptions(userIds: string[]): Promise<Map<string, string>> {
  const subscriptions = await findCaseSubscriptionsByUserIds(userIds);
  const map = new Map<string, string>();
  for (const sub of subscriptions) {
    if (!map.has(sub.userId)) {
      map.set(sub.userId, sub.searchValue);
    }
  }
  return map;
}

async function processListTypeUserNotification(
  subscriber: ListTypeSubscriberWithUser,
  event: ListTypePublicationEvent,
  listTypeName?: string,
  caseValue?: string
): Promise<UserNotificationResult> {
  if (!subscriber.user.email) {
    return { status: "skipped", error: `User ${subscriber.userId}: No email address` };
  }

  try {
    const userName = buildUserName(subscriber.user.firstName, subscriber.user.surname);
    const publicationEvent: PublicationEvent = {
      publicationId: event.publicationId,
      locationId: event.locationId,
      locationName: event.locationName,
      hearingListName: event.hearingListName,
      publicationDate: event.publicationDate,
      listTypeId: event.listTypeId,
      jsonData: event.jsonData,
      payloadSizeBytes: event.payloadSizeBytes,
      pdfFilePath: event.pdfFilePath,
      flatFile: event.flatFile
    };
    const emailData = await buildEmailTemplateData(publicationEvent, userName, listTypeName, caseValue);

    const emailResult = await sendEmail({
      emailAddress: subscriber.user.email,
      templateParameters: emailData.templateParameters,
      templateId: emailData.templateId,
      pdfBuffer: emailData.pdfBuffer,
      excelBuffer: emailData.excelBuffer,
      flatFile: emailData.flatFile
    });

    if (emailResult.success) {
      return { status: "sent" };
    }

    return { status: "failed", error: `User ${subscriber.userId}: ${emailResult.error}` };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { status: "failed", error: `User ${subscriber.userId}: ${errorMessage}` };
  }
}

interface CombinedSubscriberEntry {
  subscriber: SubscriptionWithUser | CaseSubscriberWithUser;
  caseValue?: string;
}

function formatCaseValue(caseNumber: string | null, caseName: string | null): string {
  if (caseNumber && caseName) return `${caseNumber} (${caseName})`;
  return caseNumber ?? caseName ?? "";
}

export async function sendLocationAndCaseSubscriptionNotifications(artefactId: string, event: PublicationEvent): Promise<NotificationResult> {
  const validation = validatePublicationEvent(event);
  if (!validation.valid) {
    throw new Error(`Invalid publication event: ${validation.errors.join(", ")}`);
  }

  const locationIdNum = Number.parseInt(event.locationId, 10);
  if (Number.isNaN(locationIdNum)) {
    throw new TypeError(`Invalid location ID: ${event.locationId}`);
  }

  const listTypeName = await findListTypeName(event.listTypeId);
  const subscriberMap = await collectLocationSubscribers(locationIdNum);
  await addCaseSubscribers(subscriberMap, artefactId);

  if (subscriberMap.size === 0) {
    return { totalSubscriptions: 0, sent: 0, failed: 0, skipped: 0, errors: [], notifiedUserIds: [] };
  }

  const canSend = await canSendOnChannel(OUTBOUND_CHANNEL.SUBSCRIPTION_EMAILS, { operation: "publish", artefactId, recipientCount: subscriberMap.size });
  if (!canSend) {
    return buildSuppressedResult(subscriberMap.size);
  }

  const notifiedUserIds = Array.from(subscriberMap.keys());

  const results = await Promise.allSettled(
    Array.from(subscriberMap.values()).map(({ subscriber, caseValue }) =>
      processUserNotification(subscriber as unknown as SubscriptionWithUser, event, caseValue, listTypeName)
    )
  );

  return { ...aggregateResults(results, subscriberMap.size), notifiedUserIds };
}

async function findListTypeName(listTypeId: number | undefined): Promise<string | undefined> {
  if (!listTypeId) {
    return undefined;
  }
  const listType = await prisma.listType.findUnique({ where: { id: listTypeId }, select: { name: true } }).catch(() => null);
  return listType?.name;
}

async function collectLocationSubscribers(locationId: number): Promise<Map<string, CombinedSubscriberEntry>> {
  const locationSubs = await findActiveSubscriptionsByLocation(locationId);
  if (locationSubs.length === 0) {
    return new Map();
  }

  // Location subscribers are enriched with their own case subscription value
  const caseValues = await buildCaseValueMapFromSubscriptions(locationSubs.map((s) => s.userId));
  const subscriberMap = new Map<string, CombinedSubscriberEntry>();
  for (const sub of locationSubs) {
    subscriberMap.set(sub.userId, { subscriber: sub });
  }
  for (const [userId, entry] of subscriberMap) {
    entry.caseValue ??= caseValues.get(userId);
  }
  return subscriberMap;
}

async function addCaseSubscribers(subscriberMap: Map<string, CombinedSubscriberEntry>, artefactId: string) {
  const artefactSearches = await prisma.artefactSearch.findMany({
    where: { artefactId },
    select: { caseNumber: true, caseName: true }
  });

  for (const search of artefactSearches) {
    const caseValue = formatCaseValue(search.caseNumber, search.caseName);
    if (search.caseNumber) {
      mergeCaseMatches(subscriberMap, await findActiveSubscriptionsByCaseNumber(search.caseNumber), caseValue);
    }
    if (search.caseName) {
      mergeCaseMatches(subscriberMap, await findActiveSubscriptionsByCaseName(search.caseName), caseValue);
    }
  }
}

function mergeCaseMatches(subscriberMap: Map<string, CombinedSubscriberEntry>, subs: CaseSubscriberWithUser[], caseValue: string) {
  for (const sub of subs) {
    const existing = subscriberMap.get(sub.userId);
    if (existing) {
      existing.caseValue ??= caseValue;
    } else {
      subscriberMap.set(sub.userId, { subscriber: sub, caseValue });
    }
  }
}
