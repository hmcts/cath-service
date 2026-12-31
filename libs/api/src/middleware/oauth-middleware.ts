import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import jwksClient, { type JwksClient } from "jwks-rsa";

export const API_ROLE = {
  PUBLISHER: "api.publisher.user",
  B2C: "api.request.b2c"
} as const;

// One message for every way a bearer token can fail — absent, malformed, unverifiable or
// expired. Publishers reach CaTH through APIM, which phrases OAuth rejections this way, so a
// token problem reads the same whether it was caught at the gateway or here. Deliberately says
// nothing about *which* check failed: that detail is logged, not returned.
const OAUTH_FAILURE_MESSAGE = "Access denied due to invalid OAuth information";

// The JWKS client caches signing keys and rate-limits key fetches internally, so it must
// outlive a single request. Keyed by tenant because the tenant is read from env per request.
const JWKS_CLIENTS = new Map<string, JwksClient>();

/**
 * Middleware to authenticate API requests using OAuth 2.0
 * Validates bearer token and checks for required app role
 */
export function authenticateApi(requiredRole: ApiRole = API_ROLE.PUBLISHER) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;

      if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).json(authError(401, OAUTH_FAILURE_MESSAGE));
      }

      const token = authHeader.substring(7); // Remove "Bearer " prefix

      // Validate token and extract claims
      const claims = await validateToken(token);

      // Check for required app role
      if (!hasRequiredRole(claims, requiredRole)) {
        return res.status(403).json(authError(403, `Insufficient permissions. Required role: ${requiredRole}`));
      }

      // Attach claims to request for downstream use
      (req as any).apiUser = {
        appId: claims.appid || claims.azp,
        roles: claims.roles || []
      };

      next();
    } catch (error) {
      // The message names the failed check; it never contains the token or its claims.
      console.error("API authentication error:", error instanceof Error ? error.message : "unknown error");
      return res.status(401).json(authError(401, OAUTH_FAILURE_MESSAGE));
    }
  };
}

/**
 * Auth rejections carry the status code in the body as well as the status line, matching the
 * shape APIM returns for the same failures — a publisher cannot tell whether the request was
 * rejected at the gateway or here.
 */
function authError(statusCode: number, message: string): AuthErrorBody {
  return { statusCode, message };
}

async function validateToken(token: string): Promise<any> {
  // Key Vault secrets are injected into process.env by the properties volume,
  // keyed by the alias declared in apps/api/helm/values.yaml
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.CATH_SERVICE_API_CLIENT_ID;

  if (!tenantId || !clientId) {
    throw new Error("Azure AD configuration not found. Ensure AZURE_TENANT_ID and CATH_SERVICE_API_CLIENT_ID are set in Key Vault or environment variables.");
  }

  const client = getJwksClient(tenantId);

  return new Promise((resolve, reject) => {
    // Decode token to get kid (key ID) without verification
    const decoded = jwt.decode(token, { complete: true });

    if (!decoded || typeof decoded === "string") {
      return reject(new Error("Invalid token format"));
    }

    const kid = decoded.header.kid;
    if (!kid) {
      return reject(new Error("Token missing kid (key ID) in header"));
    }

    // Get signing key from Azure AD
    client.getSigningKey(kid, (err, key) => {
      if (err || !key) {
        return reject(new Error(`Failed to fetch signing key: ${err?.message || "Key not found"}`));
      }

      const signingKey = key.getPublicKey();

      // Verify token signature and validate claims
      jwt.verify(
        token,
        signingKey,
        {
          algorithms: ["RS256"],
          issuer: [`https://login.microsoftonline.com/${tenantId}/v2.0`, `https://sts.windows.net/${tenantId}/`],
          audience: clientId
        },
        (verifyErr, decodedToken) => {
          if (verifyErr) {
            return reject(new Error(`Token verification failed: ${verifyErr.message}`));
          }

          resolve(decodedToken);
        }
      );
    });
  });
}

function getJwksClient(tenantId: string): JwksClient {
  const existing = JWKS_CLIENTS.get(tenantId);
  if (existing) {
    return existing;
  }

  const client = jwksClient({
    jwksUri: `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`,
    cache: true,
    cacheMaxAge: 86400000, // Cache keys for 24 hours
    rateLimit: true
  });
  JWKS_CLIENTS.set(tenantId, client);
  return client;
}

function hasRequiredRole(claims: any, requiredRole: string): boolean {
  const roles = claims.roles || [];
  return Array.isArray(roles) && roles.includes(requiredRole);
}

export interface AuthErrorBody {
  statusCode: number;
  message: string;
}

type ApiRole = (typeof API_ROLE)[keyof typeof API_ROLE];
