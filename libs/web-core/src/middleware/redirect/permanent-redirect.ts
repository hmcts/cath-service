import type { Request, RequestHandler, Response } from "express";

export function permanentRedirect(target: string): RequestHandler {
  return redirectKeepingQuery(target, 301);
}

export function temporaryRedirect(target: string): RequestHandler {
  return redirectKeepingQuery(target, 302);
}

function redirectKeepingQuery(target: string, status: 301 | 302): RequestHandler {
  return (req: Request, res: Response) => {
    const queryStart = req.originalUrl.indexOf("?");
    const query = queryStart === -1 ? "" : req.originalUrl.slice(queryStart);
    res.redirect(status, `${target}${query}`);
  };
}
