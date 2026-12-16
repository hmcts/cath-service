import { constantUsersPerSec, getParameter, rampUsersPerSec } from "@gatling.io/core";
import { type LoadProfile, resolveLoadProfile } from "./load-profile.js";

// Every simulation takes the same load parameters, so their defaults cannot drift apart
export function loadProfileFromParameters(): LoadProfile {
  return resolveLoadProfile({
    profile: getParameter("profile", "custom"),
    users: getParameter("users", "1"),
    rampSeconds: getParameter("rampSeconds", "10"),
    durationSeconds: getParameter("durationSeconds", "30")
  });
}

export function openInjection(profile: LoadProfile) {
  return profile.rampSeconds > 0
    ? [rampUsersPerSec(0).to(profile.usersPerSecond).during(profile.rampSeconds), constantUsersPerSec(profile.usersPerSecond).during(profile.durationSeconds)]
    : [constantUsersPerSec(profile.usersPerSecond).during(profile.durationSeconds)];
}
