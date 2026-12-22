import { requireRole, USER_ROLES } from "@hmcts/auth";
import { prisma } from "@hmcts/postgres-prisma";
import { createKeyVaultSecretName, findThirdPartyUserById, hasOauthClientSecret, setSecret } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import { AuditLogAction } from "../../../../../audit-log/logger.js";
import { en } from "./en.js";

export const getHandler = async (req: Request, res: Response) => {
  const id = req.params.id as string;

  const config = (req.session as ThirdPartyOauthConfigSession).thirdPartyOauthConfig;
  if (!config || config.userId !== id) {
    return res.redirect(`/third-party-subscribers/${id}/oauth-config`);
  }

  res.render("third-party-subscribers/[id]/oauth-config/summary/index", {
    ...en,
    userId: id,
    config: {
      destinationUrl: config.destinationUrl,
      tokenUrl: config.tokenUrl,
      scope: config.scope,
      clientId: config.clientId
    }
  });
};

export const postHandler = async (req: Request, res: Response) => {
  const id = req.params.id as string;

  const config = (req.session as ThirdPartyOauthConfigSession).thirdPartyOauthConfig;
  if (!config || config.userId !== id) {
    return res.redirect(`/third-party-subscribers/${id}/oauth-config`);
  }

  const user = (await findThirdPartyUserById(id)) ?? (await prisma.legacyThirdPartyUser.findUnique({ where: { id }, select: { id: true, name: true } }));
  if (!user) {
    return res.redirect("/third-party-subscribers");
  }

  if (!config.clientSecret && !(await hasOauthClientSecret(user.name, id))) {
    return res.redirect(`/third-party-subscribers/${id}/oauth-config`);
  }

  await Promise.all([
    setSecret(createKeyVaultSecretName(user.name, id, "destination-url"), config.destinationUrl),
    setSecret(createKeyVaultSecretName(user.name, id, "token-url"), config.tokenUrl),
    setSecret(createKeyVaultSecretName(user.name, id, "scope"), config.scope),
    setSecret(createKeyVaultSecretName(user.name, id, "client-id"), config.clientId),
    ...(config.clientSecret ? [setSecret(createKeyVaultSecretName(user.name, id, "client-secret"), config.clientSecret)] : [])
  ]);

  delete (req.session as ThirdPartyOauthConfigSession).thirdPartyOauthConfig;

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.UPDATE_THIRD_PARTY_OAUTH_CONFIG,
    entityInfo: `Name: ${user.name}, ID: ${id}`
  };

  res.redirect(`/third-party-subscribers/${id}/oauth-config/success`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

interface ThirdPartyOauthConfigSession {
  thirdPartyOauthConfig?: {
    userId: string;
    destinationUrl: string;
    tokenUrl: string;
    scope: string;
    clientId: string;
    clientSecret?: string;
    isExisting: boolean;
  };
}
