import { createOrUpdateUser } from "@hmcts/account/repository/query";
import type { UserProfile } from "@hmcts/auth";
import { exchangeCodeForToken, extractUserInfoFromToken, getCftIdamConfig, isRejectedCFTRole } from "@hmcts/auth";
import type { Request, Response } from "express";

export const GET = async (req: Request, res: Response) => {
  const code = req.query.code as string;
  const lng = req.session.lng || "en";

  if (!code) {
    console.error("CFT IDAM callback: No authorization code received");
    return res.redirect(`/sign-in?error=no_code&lng=${lng}`);
  }

  const state = req.query.state as string;
  const expectedState = req.session.cftOauthState as string | undefined;
  delete req.session.cftOauthState;

  if (!state || state !== expectedState) {
    console.error("CFT IDAM callback: OAuth state mismatch");
    return res.redirect(`/sign-in?error=invalid_state&lng=${lng}`);
  }

  try {
    const config = getCftIdamConfig();

    const tokenResponse = await exchangeCodeForToken(code, config);
    const userInfo = extractUserInfoFromToken(tokenResponse);

    if (isRejectedCFTRole(userInfo.roles)) {
      console.log(`CFT IDAM user ${userInfo.id} rejected due to role: ${userInfo.roles.join(", ")}`);
      return res.redirect(`/cft-rejected-login?lng=${lng}`);
    }

    // Create or update user record in database
    let dbUser: Awaited<ReturnType<typeof createOrUpdateUser>>;
    try {
      dbUser = await createOrUpdateUser({
        email: userInfo.email,
        firstName: userInfo.firstName,
        surname: userInfo.surname,
        userProvenance: "CFT_IDAM",
        userProvenanceId: userInfo.id,
        role: "VERIFIED"
      });
    } catch (error) {
      console.error("CFT callback: failed to create/update user", {
        error,
        userEmail: userInfo.email,
        userId: userInfo.id
      });
      return res.redirect(`/sign-in?error=db_error&lng=${lng}`);
    }

    const user: UserProfile = {
      id: dbUser.userId,
      email: userInfo.email,
      displayName: userInfo.displayName,
      role: "VERIFIED",
      provenance: "CFT_IDAM",
      idToken: tokenResponse.id_token
    };

    req.session.regenerate((err: Error | null) => {
      if (err) {
        console.error("CFT IDAM callback: Session regeneration failed", err);
        return res.redirect(`/sign-in?error=session_failed&lng=${lng}`);
      }

      req.login(user, (loginErr: Error | null) => {
        if (loginErr) {
          console.error("CFT IDAM callback: Login failed", loginErr);
          return res.redirect(`/sign-in?error=login_failed&lng=${lng}`);
        }

        req.session.save((saveErr: Error | null) => {
          if (saveErr) {
            console.error("CFT IDAM callback: Session save failed", saveErr);
            return res.redirect(`/sign-in?error=session_save_failed&lng=${lng}`);
          }

          // Clean up language from session and redirect with language parameter
          delete req.session.lng;
          res.redirect(`/account-home?lng=${lng}`);
        });
      });
    });
  } catch (error) {
    console.error("CFT IDAM callback error:", error);
    const lng = req.session.lng || "en";
    return res.redirect(`/sign-in?error=auth_failed&lng=${lng}`);
  }
};
