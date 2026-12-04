import type { Request, Response } from "express";
import { findAdminIdentity } from "../../reverse-users/ai-cath-source.js";
import { addFixtureOgCathAdmin, inspectFixtureOgCathTarget, resetFixtureOgCathTarget } from "../../reverse-users/fixture-target.js";
import { isFixtureTargetActive } from "../../reverse-users/target-factory.js";

const NOT_FIXTURE = { error: "The migration target is not the fixture" };

// The reverse E2E spec reads this before it starts any run, and refuses to go on unless it answers target: "fixture".
// It is a 404 whenever the target is anything else, so a misconfigured environment never reaches a real OG CaTH.
export const GET = async (_req: Request, res: Response) => {
  if (!isFixtureTargetActive()) return res.status(404).json(NOT_FIXTURE);
  return res.json({ target: "fixture", users: inspectFixtureOgCathTarget() });
};

// Gives the signed-in admin an OG CaTH account in the fixture, as an SSO SYSTEM_ADMIN, as signing in to OG CaTH would,
// so their reverse run has a requester for PI_AAD creates. Their AI CaTH sign-in identity gives the provenance ID.
export const POST = async (req: Request, res: Response) => {
  if (!isFixtureTargetActive()) return res.status(404).json(NOT_FIXTURE);
  if (!req.user?.id) return res.status(401).json({ error: "Sign in as the admin to seed" });

  const identity = await findAdminIdentity(req.user.id);
  if (identity?.userProvenance !== "SSO") return res.status(400).json({ error: "The signed-in user is not an SSO user in AI CaTH" });

  const userId = addFixtureOgCathAdmin({ provenanceUserId: identity.userProvenanceId, email: req.user.email });
  return res.status(201).json({ target: "fixture", userId });
};

export const DELETE = async (_req: Request, res: Response) => {
  if (!isFixtureTargetActive()) return res.status(404).json(NOT_FIXTURE);
  resetFixtureOgCathTarget();
  return res.json({ target: "fixture", reset: true });
};
