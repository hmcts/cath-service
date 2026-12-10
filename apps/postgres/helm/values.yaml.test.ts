import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodejs = parse(readFileSync(path.join(__dirname, "values.yaml"), "utf8")).nodejs;
const previewNodejs = parse(readFileSync(path.join(__dirname, "../../../helm/cath-service/values.preview.template.yaml"), "utf8"))["cath-postgres"].nodejs;

describe("postgres replicas", () => {
  // This pod runs migrations and the seed on startup and hosts Prisma Studio, so it must never scale out
  it("should run a single replica with no HPA", () => {
    expect(nodejs.replicas).toBe(1);
    expect(nodejs.autoscaling.enabled).toBe(false);
  });
});

describe("postgres keyVaults", () => {
  it("should mount the database URL from the cath vault", () => {
    // Act
    const secrets = nodejs.keyVaults.cath.secrets;

    // Assert
    expect(secrets).toEqual([{ name: "postgres-url", alias: "DATABASE_URL" }]);
  });

  // start.sh only applies SDP access when both SDP_USER and SDP_PASS are set
  it("should mount the SDP login from the cath-sdp vault alongside the cath vault", () => {
    // Act
    const secrets = nodejs.keyVaults["cath-sdp"].secrets;

    // Assert
    expect(Object.keys(nodejs.keyVaults).sort()).toEqual(["cath", "cath-sdp"]);
    expect(secrets).toEqual([
      { name: "CATH-SDP-USER", alias: "SDP_USER" },
      { name: "CATH-SDP-PASS", alias: "SDP_PASS" }
    ]);
  });

  // Preview DBs are throwaway and not an SDP source. A null override fails to render through the umbrella chart, so
  // preview uses the library chart's per-vault disabled flag instead
  it("should disable the cath-sdp vault in preview", () => {
    // Act
    const previewKeyVaults = previewNodejs.keyVaults;

    // Assert
    expect(previewKeyVaults).toEqual({ "cath-sdp": { disabled: true } });
  });
});
