import { requireRole, USER_ROLES } from "@hmcts/auth";
import { type ConnectionTestResult, type FailureReason, findThirdPartyUserById, testThirdPartyConnection } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

export const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  const user = await findThirdPartyUserById(id);

  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  renderManagePage(res, user);
};

export const postHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  const user = await findThirdPartyUserById(id);

  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  const result = await testThirdPartyConnection(user.name, user.id);

  // Testing a connection is read-only and not audited; without this the audit middleware would log the render as a generic success
  req.auditMetadata = { shouldLog: false };
  renderManagePage(res, user, toConnectionBanner(result));
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function renderManagePage(res: Response, user: Subscriber, connectionResult?: ConnectionBanner) {
  res.render("manage-third-party-subscribers/view/index", {
    ...en,
    userId: user.id,
    name: user.name,
    createdAt: user.createdAt.toLocaleDateString("en-GB"),
    subscriptionCount: user.subscriptions.length,
    statusLabel: en.statuses[user.status as keyof typeof en.statuses] ?? user.status,
    connectionResult
  });
}

function toConnectionBanner(result: ConnectionTestResult): ConnectionBanner {
  const { connectionTest } = en;
  switch (result.status) {
    case "success":
      return { isSuccess: true, title: connectionTest.succeededTitle, message: connectionTest.succeeded };
    case "missing-configuration":
      return { isSuccess: false, title: connectionTest.failedTitle, message: connectionTest.missingConfiguration };
    case "token-failure":
      return { isSuccess: false, title: connectionTest.failedTitle, message: connectionTest.tokenFailure, reason: describeFailureReason(result.reason) };
    case "destination-failure":
      return {
        isSuccess: false,
        title: connectionTest.failedTitle,
        message: connectionTest.destinationFailure,
        reason: describeFailureReason(result.reason)
      };
    case "error":
      return { isSuccess: false, title: connectionTest.failedTitle, message: connectionTest.error };
  }
}

function describeFailureReason(reason: FailureReason): string {
  const { reasons } = en.connectionTest;
  switch (reason.kind) {
    case "http-status":
      return `${reasons.httpStatus} ${reason.status}`;
    case "invalid-token-response":
      return reasons.invalidTokenResponse;
    case "invalid-url":
      return reasons.invalidUrl;
    case "connection-failed":
      return reasons.connectionFailed;
  }
}

type Subscriber = NonNullable<Awaited<ReturnType<typeof findThirdPartyUserById>>>;

interface ConnectionBanner {
  isSuccess: boolean;
  title: string;
  message: string;
  reason?: string;
}
