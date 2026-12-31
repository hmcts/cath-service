const PI_TEAM_RECIPIENT_ENV = "PI_TEAM_EMAIL";
// Domain labels exclude "." so there is only one way to split the domain, which keeps matching linear
// Keep in step with libs/list-types/common/src/conversion/validators.ts and libs/system-admin-pages/src/court-maintenance/validation.ts.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const ENV_DISPLAY_NAMES: Record<string, string> = {
  prod: "Production",
  aat: "AAT",
  demo: "Demo",
  perftest: "Perftest"
};

export function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} environment variable is not set`);
  }
  return value;
}

// Both internal reports go to the PI team, whose address is mounted once from the
// pip-team-email Key Vault secret as PI_TEAM_EMAIL (the legacy name).
export function getPiTeamRecipient(): string {
  const recipient = getRequiredEnv(PI_TEAM_RECIPIENT_ENV);
  if (!EMAIL_PATTERN.test(recipient)) {
    throw new Error(`${PI_TEAM_RECIPIENT_ENV} is not a valid email address`);
  }
  return recipient;
}

export function getEnvDisplayName(): string {
  const envName = process.env.ENV_NAME;
  if (!envName) {
    return "Local";
  }
  return ENV_DISPLAY_NAMES[envName] ?? envName;
}
