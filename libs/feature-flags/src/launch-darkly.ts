import { init, type LDClient, type LDContext } from "@launchdarkly/node-server-sdk";

const INIT_TIMEOUT_SECONDS = 5;

let clientPromise: Promise<LDClient | null> | null = null;

export async function isFeatureEnabled(flagKey: string, contextKey: string, fallback = false): Promise<boolean> {
  const { value } = await evaluateFlag(flagKey, { key: contextKey }, fallback);
  return value;
}

export async function evaluateFlag(flagKey: string, context: LDContext, fallback: boolean): Promise<FlagEvaluation> {
  const client = await getClient();
  if (!client) {
    return { value: fallback, isFallback: true };
  }

  try {
    const detail = await client.variationDetail(flagKey, context, fallback);
    if (detail.reason.kind === "ERROR" || typeof detail.value !== "boolean") {
      return { value: fallback, isFallback: true };
    }
    return { value: detail.value, isFallback: false };
  } catch (error) {
    console.warn(`[FeatureFlags] Failed to evaluate flag ${flagKey}:`, errorMessage(error));
    return { value: fallback, isFallback: true };
  }
}

export async function closeFeatureFlags(): Promise<void> {
  if (!clientPromise) {
    return;
  }

  const client = await clientPromise;
  clientPromise = null;
  client?.close();
}

function getClient(): Promise<LDClient | null> {
  const sdkKey = process.env.CATH_LD_KEY;
  if (!sdkKey) {
    return Promise.resolve(null);
  }

  if (!clientPromise) {
    clientPromise = initialiseClient(sdkKey);
  }
  return clientPromise;
}

async function initialiseClient(sdkKey: string): Promise<LDClient | null> {
  let client: LDClient;
  try {
    client = init(sdkKey);
  } catch (error) {
    console.warn("[FeatureFlags] Failed to create LaunchDarkly client:", errorMessage(error));
    return null;
  }

  try {
    await client.waitForInitialization({ timeout: INIT_TIMEOUT_SECONDS });
  } catch (error) {
    // The SDK keeps reconnecting in the background, so the client is kept and serves fallbacks until it connects
    console.warn("[FeatureFlags] LaunchDarkly did not initialise in time:", errorMessage(error));
  }
  return client;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface FlagEvaluation {
  value: boolean;
  isFallback: boolean;
}
