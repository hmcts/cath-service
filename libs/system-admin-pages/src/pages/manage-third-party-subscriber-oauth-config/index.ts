import { requireRole, USER_ROLES } from "@hmcts/auth";
import { prisma } from "@hmcts/postgres-prisma";
import { createKeyVaultSecretName, findThirdPartyUserById, getSecret, hasOauthClientSecret } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "manage-third-party-subscriber-oauth-config/index";

export const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  if (!id) {
    return res.redirect("/manage-third-party-subscribers");
  }

  const user = await findSubscriber(id);
  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  const isChange = req.query.change === "true";
  if (!isChange) {
    delete (req.session as ThirdPartyOauthConfigSession).thirdPartyOauthConfig;
  }

  const sessionConfig = isChange ? findSessionConfig(req, id) : undefined;
  if (sessionConfig) {
    const { isExisting, hasClientSecret } = await resolveExistingState(user.name, id, sessionConfig);
    return res.render(TEMPLATE, {
      ...en,
      clientSecretHint: selectClientSecretHint(sessionConfig),
      userId: user.id,
      buttonText: isExisting ? en.updateButton : en.createButton,
      hasClientSecret,
      data: {
        destinationUrl: sessionConfig.destinationUrl,
        tokenUrl: sessionConfig.tokenUrl,
        scope: sessionConfig.scope,
        clientId: sessionConfig.clientId
      }
    });
  }

  const storedConfig = await readStoredConfig(user.name, id);

  res.render(TEMPLATE, {
    ...en,
    userId: user.id,
    buttonText: storedConfig.isExisting ? en.updateButton : en.createButton,
    hasClientSecret: storedConfig.hasClientSecret,
    data: storedConfig.data
  });
};

export const postHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  if (!id) {
    return res.redirect("/manage-third-party-subscribers");
  }

  const user = await findSubscriber(id);
  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  const body = req.body as OauthConfigForm;
  const data = {
    destinationUrl: body.destinationUrl?.trim() ?? "",
    tokenUrl: body.tokenUrl?.trim() ?? "",
    scope: body.scope?.trim() ?? "",
    clientId: body.clientId?.trim() ?? ""
  };
  const newClientSecret = body.clientSecret?.trim();

  const sessionConfig = findSessionConfig(req, id);
  const { isExisting, hasClientSecret } = await resolveExistingState(user.name, id, sessionConfig);

  const errors: Array<{ text: string; href: string }> = [];
  if (!data.destinationUrl) errors.push({ text: en.destinationUrlRequired, href: "#destinationUrl" });
  if (!data.tokenUrl) errors.push({ text: en.tokenUrlRequired, href: "#tokenUrl" });
  if (!data.scope) errors.push({ text: en.scopeRequired, href: "#scope" });
  if (!data.clientId) errors.push({ text: en.clientIdRequired, href: "#clientId" });
  if (!newClientSecret && !hasClientSecret) errors.push({ text: en.clientSecretRequired, href: "#clientSecret" });

  if (errors.length > 0) {
    return res.render(TEMPLATE, {
      ...en,
      clientSecretHint: selectClientSecretHint(sessionConfig),
      userId: id,
      buttonText: isExisting ? en.updateButton : en.createButton,
      hasClientSecret,
      errors,
      data
    });
  }

  const retainedClientSecret = newClientSecret || sessionConfig?.clientSecret;

  (req.session as ThirdPartyOauthConfigSession).thirdPartyOauthConfig = {
    userId: id,
    ...data,
    ...(retainedClientSecret ? { clientSecret: retainedClientSecret } : {}),
    isExisting
  };

  res.redirect("/manage-third-party-subscriber-oauth-config-summary");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function findSubscriber(id: string) {
  return (await findThirdPartyUserById(id)) ?? (await prisma.legacyThirdPartyUser.findUnique({ where: { id }, select: { id: true, name: true } }));
}

function findSessionConfig(req: Request, id: string) {
  const sessionConfig = (req.session as ThirdPartyOauthConfigSession).thirdPartyOauthConfig;
  return sessionConfig?.userId === id ? sessionConfig : undefined;
}

function selectClientSecretHint(sessionConfig: OauthConfigSessionData | undefined) {
  return sessionConfig?.clientSecret ? en.clientSecretEnteredHint : en.clientSecretHint;
}

async function resolveExistingState(name: string, id: string, sessionConfig: OauthConfigSessionData | undefined) {
  if (!sessionConfig) {
    const { isExisting, hasClientSecret } = await readStoredConfig(name, id);
    return { isExisting, hasClientSecret };
  }

  const hasClientSecret = Boolean(sessionConfig.clientSecret) || (await hasOauthClientSecret(name, id));
  return { isExisting: sessionConfig.isExisting, hasClientSecret };
}

async function readStoredConfig(name: string, id: string) {
  const [destinationUrl, tokenUrl, scope, clientId, hasClientSecret] = await Promise.all([
    getSecret(createKeyVaultSecretName(name, id, "destination-url")),
    getSecret(createKeyVaultSecretName(name, id, "token-url")),
    getSecret(createKeyVaultSecretName(name, id, "scope")),
    getSecret(createKeyVaultSecretName(name, id, "client-id")),
    hasOauthClientSecret(name, id)
  ]);

  return {
    isExisting: Boolean(destinationUrl || tokenUrl || scope || clientId || hasClientSecret),
    hasClientSecret,
    data: {
      destinationUrl: destinationUrl ?? "",
      tokenUrl: tokenUrl ?? "",
      scope: scope ?? "",
      clientId: clientId ?? ""
    }
  };
}

interface OauthConfigForm {
  destinationUrl?: string;
  tokenUrl?: string;
  scope?: string;
  clientId?: string;
  clientSecret?: string;
}

interface OauthConfigSessionData {
  userId: string;
  destinationUrl: string;
  tokenUrl: string;
  scope: string;
  clientId: string;
  clientSecret?: string;
  isExisting: boolean;
}

interface ThirdPartyOauthConfigSession {
  thirdPartyOauthConfig?: OauthConfigSessionData;
}
