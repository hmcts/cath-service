import type { Request, RequestHandler, Response } from "express";

export function permanentRedirect(target: string): RequestHandler {
  return (req: Request, res: Response) => {
    const queryStart = req.originalUrl.indexOf("?");
    const query = queryStart === -1 ? "" : req.originalUrl.slice(queryStart);
    res.redirect(301, `${target}${query}`);
  };
}
