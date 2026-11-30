import { type AccessTokenResult, requestAccessToken, type TokenRequestConfig } from "@hmcts/third-party-user";

const REFRESH_BEFORE_EXPIRY_MS = 60_000;
// Used when the token is not a JWT with an exp claim; Entra ID tokens last at least an hour
const FALLBACK_LIFETIME_MS = 5 * 60_000;

const cache = new Map<string, CachedToken>();

export async function getCachedAccessToken(config: TokenRequestConfig): Promise<AccessTokenResult> {
  const key = `${config.tokenUrl}|${config.clientId}|${config.scope}`;
  const cached = cache.get(key);
  if (cached && Date.now() < cached.refreshAt) {
    return { kind: "token", accessToken: cached.accessToken };
  }

  const result = await requestAccessToken(config);
  if (result.kind === "token") {
    cache.set(key, { accessToken: result.accessToken, refreshAt: readExpiry(result.accessToken) - REFRESH_BEFORE_EXPIRY_MS });
  } else {
    cache.delete(key);
  }
  return result;
}

function readExpiry(accessToken: string): number {
  const payload = accessToken.split(".")[1];
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8"));
    if (typeof claims === "object" && claims !== null && "exp" in claims && typeof claims.exp === "number") {
      return claims.exp * 1000;
    }
  } catch {
    // Not a JWT: fall through to the fallback lifetime
  }
  return Date.now() + FALLBACK_LIFETIME_MS;
}

interface CachedToken {
  accessToken: string;
  refreshAt: number;
}
