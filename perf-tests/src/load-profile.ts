// No Gatling imports: the simulation turns this into injection steps, and it is unit tested under Node.

// Fixed so nightly runs are comparable with each other. Tune it once the first baseline is recorded.
const NIGHTLY: LoadProfile = { usersPerSecond: 2, rampSeconds: 300, durationSeconds: 1200 };

export function resolveLoadProfile(parameters: LoadParameters): LoadProfile {
  if (parameters.profile === "nightly") return NIGHTLY;
  if (parameters.profile !== "custom") {
    throw new Error(`Unknown profile '${parameters.profile}': use custom or nightly`);
  }

  const profile = {
    usersPerSecond: nonNegativeNumber(parameters.users, "users"),
    rampSeconds: nonNegativeNumber(parameters.rampSeconds, "rampSeconds"),
    durationSeconds: nonNegativeNumber(parameters.durationSeconds, "durationSeconds")
  };

  if (profile.usersPerSecond === 0) {
    throw new Error("Parameter users must be greater than 0");
  }

  return profile;
}

// Read at the same time as the load profile, so a mistyped threshold stops the run before it starts rather than becoming
// NaN and failing every assertion with a message that hides the typo
export function resolveThresholds(parameters: ThresholdParameters): Thresholds {
  return {
    maxP99Ms: nonNegativeNumber(parameters.maxP99Ms, "maxP99Ms"),
    maxFailedPercent: nonNegativeNumber(parameters.maxFailedPercent, "maxFailedPercent")
  };
}

// The page simulations assert three percentiles, as pip-performance's frontEnd simulations did
export function resolvePageThresholds(parameters: PageThresholdParameters): PageThresholds {
  return {
    maxP90Ms: nonNegativeNumber(parameters.maxP90Ms, "maxP90Ms"),
    maxP95Ms: nonNegativeNumber(parameters.maxP95Ms, "maxP95Ms"),
    ...resolveThresholds(parameters)
  };
}

// Number("") is 0, so a blank value is rejected rather than silently becoming a zero-length run
function nonNegativeNumber(value: string, name: string): number {
  const parsed = value.trim() === "" ? Number.NaN : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Parameter ${name} must be a non-negative number, got '${value}'`);
  }
  return parsed;
}

export interface LoadParameters {
  profile: string;
  users: string;
  rampSeconds: string;
  durationSeconds: string;
}

export interface ThresholdParameters {
  maxP99Ms: string;
  maxFailedPercent: string;
}

export interface PageThresholdParameters extends ThresholdParameters {
  maxP90Ms: string;
  maxP95Ms: string;
}

export interface Thresholds {
  maxP99Ms: number;
  maxFailedPercent: number;
}

export interface PageThresholds extends Thresholds {
  maxP90Ms: number;
  maxP95Ms: number;
}

export interface LoadProfile {
  // Open model: new publications arriving per second at peak, each user sending one publication
  usersPerSecond: number;
  rampSeconds: number;
  durationSeconds: number;
}
