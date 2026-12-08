import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSdpAccessSql } from "./generate-sdp-access-sql.js";

const USERNAME = "cath_sdp_reader";
const PASSWORD = generatePassword();
const SDP_VIEWS = ["sdp_mat_view_artefact", "sdp_mat_view_location", "sdp_mat_view_pi_user", "sdp_mat_view_subscription"];

describe("generateSdpAccessSql", () => {
  it("should wrap the access changes in one transaction that takes the advisory lock first", () => {
    // Act
    const statements = generateSdpAccessSql(USERNAME, PASSWORD).split("\n");

    // Assert
    expect(statements[0]).toBe("BEGIN;");
    expect(statements[1]).toBe("SELECT pg_advisory_xact_lock(630630);");
    expect(statements.at(-1)).toBe("COMMIT;");
  });

  it("should create the role if missing and set its password outside the dollar-quoted block", () => {
    // Act
    const sql = generateSdpAccessSql(USERNAME, PASSWORD);

    // Assert
    expect(sql).toContain(`CREATE ROLE "${USERNAME}" LOGIN;`);
    expect(sql).toContain("EXCEPTION WHEN duplicate_object OR unique_violation THEN");
    expect(sql).toContain(`ALTER ROLE "${USERNAME}" WITH LOGIN PASSWORD '${PASSWORD}';`);
    expect(sql.slice(sql.indexOf("DO $$"), sql.lastIndexOf("$$;"))).not.toContain(PASSWORD);
  });

  it("should revoke everything and grant SELECT on the four SDP views only", () => {
    // Act
    const sql = generateSdpAccessSql(USERNAME, PASSWORD);

    // Assert
    expect(sql).toContain(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM "${USERNAME}";`);
    const grants = sql.split("\n").filter((line) => line.startsWith("GRANT"));
    expect(grants).toEqual([`GRANT SELECT ON TABLE ${SDP_VIEWS.map((view) => `"${view}"`).join(", ")} TO "${USERNAME}";`]);
  });

  it("should not refresh the views, which is the refresh-views cron's job", () => {
    // Act
    const sql = generateSdpAccessSql(USERNAME, PASSWORD);

    // Assert
    expect(sql).not.toContain("REFRESH");
  });

  it("should double single quotes in the password", () => {
    // Arrange
    const [first, second] = [generatePassword(), generatePassword()];

    // Act
    const sql = generateSdpAccessSql(USERNAME, `${first}'${second}'`);

    // Assert
    expect(sql).toContain(`PASSWORD '${first}''${second}''';`);
  });

  it("should keep a password containing $$ out of the dollar-quoted block", () => {
    // Arrange
    const password = `${generatePassword()}$$${generatePassword()}`;

    // Act
    const sql = generateSdpAccessSql(USERNAME, password);

    // Assert
    expect(sql).toContain(`PASSWORD '${password}';`);
    expect(sql.slice(sql.indexOf("DO $$"), sql.indexOf("$$;") + 3)).not.toContain(password);
  });

  it.each([
    ["an empty username", ""],
    ["a hyphen", "bad-name"],
    ["an uppercase letter", "Cath_sdp"],
    ["a leading digit", "1cath"],
    ["a quote", 'x"; DROP ROLE postgres; --'],
    ["more than 63 characters", `a${"b".repeat(63)}`]
  ])("should reject a username with %s", (_description, username) => {
    // Act
    const generate = () => generateSdpAccessSql(username, PASSWORD);

    // Assert
    expect(generate).toThrow("SDP username must match");
  });

  it("should reject an empty password", () => {
    // Act
    const generate = () => generateSdpAccessSql(USERNAME, "");

    // Assert
    expect(generate).toThrow("SDP password must not be empty");
  });
});

// start.sh runs the module directly with SDP_USER and SDP_PASS from the mounted Key Vault secrets.
describe("generate-sdp-access-sql when run directly", () => {
  const MODULE_PATH = fileURLToPath(new URL("./generate-sdp-access-sql.ts", import.meta.url));
  const originalArgv = process.argv;

  afterEach(() => {
    process.argv = originalArgv;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("should write the access SQL for SDP_USER and SDP_PASS to stdout", async () => {
    // Arrange
    process.argv = [originalArgv[0], MODULE_PATH];
    vi.stubEnv("SDP_USER", USERNAME);
    vi.stubEnv("SDP_PASS", PASSWORD);
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.resetModules();

    // Act
    await import("./generate-sdp-access-sql.js");

    // Assert
    expect(write).toHaveBeenCalledWith(generateSdpAccessSql(USERNAME, PASSWORD));
  });

  it("should refuse to generate SQL when SDP_USER and SDP_PASS are not set", async () => {
    // Arrange
    process.argv = [originalArgv[0], MODULE_PATH];
    vi.stubEnv("SDP_USER", undefined);
    vi.stubEnv("SDP_PASS", undefined);
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.resetModules();

    // Act
    const run = import("./generate-sdp-access-sql.js");

    // Assert
    await expect(run).rejects.toThrow("SDP username must match");
    expect(write).not.toHaveBeenCalled();
  });
});

function generatePassword() {
  return randomBytes(16).toString("hex");
}
