import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";

interface UserManagementSession {
  userManagement?: {
    filters?: {
      email?: string;
      userId?: string;
      userProvenanceId?: string;
      roles?: string[];
      provenances?: string[];
    };
    page?: number;
  };
}

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as UserManagementSession;

  if (session.userManagement) {
    session.userManagement.filters = {};
    session.userManagement.page = 1;
  }

  res.redirect("/user-management");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
