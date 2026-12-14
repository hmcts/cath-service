import type { Request, Response } from "express";

const ROBOTS_TXT = "User-agent: *\nAllow: /$\nAllow: /assets/\nDisallow: /";

export const GET = async (_req: Request, res: Response) => {
  res.type("text/plain").send(ROBOTS_TXT);
};
