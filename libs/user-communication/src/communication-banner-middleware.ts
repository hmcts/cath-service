import type { NextFunction, Request, Response } from "express";
import { getAllUsersMessages } from "./user-communication/service.js";

export function communicationBannerMiddleware() {
  return async (_req: Request, res: Response, next: NextFunction) => {
    res.locals.communicationMessages = await getAllUsersMessages(res.locals.locale || "en");
    next();
  };
}
