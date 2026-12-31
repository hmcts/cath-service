import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodejs = parse(readFileSync(path.join(__dirname, "values.yaml"), "utf8")).nodejs;
const previewNodejs = parse(readFileSync(path.join(__dirname, "../../../helm/cath-service/values.preview.template.yaml"), "utf8"))["cath-postgres"].nodejs;
const pipelineNodejs = parse(readFileSync(path.join(__dirname, "../../../helm/cath-service/values.template.yaml"), "utf8"))["cath-postgres"].nodejs;

describe("postgres replicas", () => {
  // This pod runs migrations and the seed on startup (and hosts Prisma Studio in preview), so it must never scale out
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

// Prisma Studio is an unauthenticated read/write UI on the admin login, so only preview may run or expose it (#2041)
describe("postgres ingress and Prisma Studio", () => {
  it("should not set an ingressHost in the subchart values used by the Flux releases", () => {
    // Act
    const ingressHost = nodejs.ingressHost;

    // Assert
    expect(ingressHost).toBeUndefined();
  });

  // Without this, the pipeline releases would expose Studio, and removing only one host would let them inherit the Flux host
  it("should not set an ingressHost in the pipeline values template", () => {
    // Act
    const ingressHost = pipelineNodejs.ingressHost;

    // Assert
    expect(ingressHost).toBeUndefined();
  });

  // The base chart also renders an Ingress when registerAdditionalDns is enabled, even without an ingressHost
  it("should not enable registerAdditionalDns in the subchart values or the pipeline values template", () => {
    // Act
    const subchartDns = nodejs.registerAdditionalDns?.enabled;
    const pipelineDns = pipelineNodejs.registerAdditionalDns?.enabled;

    // Assert
    expect(subchartDns).not.toBe(true);
    expect(pipelineDns).not.toBe(true);
  });

  it("should not set ENABLE_PRISMA_STUDIO in the subchart values or the pipeline values template", () => {
    // Act
    const subchartEnvironment = nodejs.environment ?? {};
    const pipelineEnvironment = pipelineNodejs.environment ?? {};

    // Assert
    expect(subchartEnvironment).not.toHaveProperty("ENABLE_PRISMA_STUDIO");
    expect(pipelineEnvironment).not.toHaveProperty("ENABLE_PRISMA_STUDIO");
  });

  it("should expose Prisma Studio on the preview postgres host and enable it", () => {
    // Act
    const { ingressHost, environment } = previewNodejs;

    // Assert
    expect(ingressHost).toBe("{{ .Release.Name }}-postgres.preview.platform.hmcts.net");
    expect(environment).toEqual({
      POSTGRES_DATABASE: "{{ .Release.Name }}",
      ENABLE_PRISMA_STUDIO: "true"
    });
  });
});
