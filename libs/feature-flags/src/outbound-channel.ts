import { evaluateFlag } from "./launch-darkly.js";

export const OUTBOUND_CHANNEL = {
  SUBSCRIPTION_EMAILS: "cath-send-subscription-emails",
  THIRD_PARTY_PUBLICATIONS: "cath-send-third-party-publications",
  COURTEL: "cath-send-courtel",
  ACCOUNT_EMAILS: "cath-send-account-emails"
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
  // Account emails are only triggered in AI CaTH, so they are never duplicates and must still send during an outage
  if (channel === OUTBOUND_CHANNEL.ACCOUNT_EMAILS) {
    return true;
  }
  return process.env.OUTBOUND_FLAG_DEFAULT === "on";
}

export type OutboundChannel = (typeof OUTBOUND_CHANNEL)[keyof typeof OUTBOUND_CHANNEL];
