import { evaluateFlag } from "./launch-darkly.js";

export const OUTBOUND_CHANNEL = {
  SUBSCRIPTION_EMAILS: "cath-send-subscription-emails",
  THIRD_PARTY_PUBLICATIONS: "cath-send-third-party-publications",
  COURTEL: "cath-send-courtel",
  MEDIA_APPLICATION_EMAILS: "cath-send-media-application-emails",
  INACTIVE_ACCOUNT_EMAILS: "cath-send-inactive-account-emails"
} as const;

const SERVICE_CONTEXT = { kind: "service", key: "cath-service" };

export async function canSendOnChannel(channel: OutboundChannel, logContext: Record<string, unknown>): Promise<boolean> {
  const { value, isFallback } = await evaluateFlag(channel, SERVICE_CONTEXT, resolveFallback(channel));
  if (value) {
    return true;
  }

  console.warn("[OutboundSuppressed]", { ...logContext, channel, reason: isFallback ? "flag-unavailable" : "flag-off" });
  return false;
}

function resolveFallback(channel: OutboundChannel): boolean {
  // Media application emails are only triggered in AI CaTH, as applications are not migrated, so they are never duplicates and must still send during an outage
  if (channel === OUTBOUND_CHANNEL.MEDIA_APPLICATION_EMAILS) {
    return true;
  }
  return process.env.OUTBOUND_FLAG_DEFAULT === "on";
}

export type OutboundChannel = (typeof OUTBOUND_CHANNEL)[keyof typeof OUTBOUND_CHANNEL];
