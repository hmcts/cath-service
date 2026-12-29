import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// The preview deploy cannot merge into this chart's keyVaults list: Helm replaces arrays
// rather than merging them, so helm/cath-service/values.preview.template.yaml restates the
// whole list to swap the SSO app registration. These tests fail if the two drift apart, or
// if a -dev secret ever reaches the file aat and Flux deploy from.
const ALLOWED_NAME_OVERRIDES: Record<string, { base: string; preview: string }> = {
  SSO_CLIENT_ID: { base: "sso-client-id", preview: "sso-client-id-dev" },
  SSO_CLIENT_SECRET: { base: "sso-client-secret", preview: "sso-client-secret-dev" }
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

function readSecrets(relativePath: string, extract: (doc: any) => unknown): Map<string, string> {
  const doc = parse(readFileSync(path.join(REPO_ROOT, relativePath), "utf8"));
  const secrets = extract(doc) as Array<{ name: string; alias: string }>;
  return new Map(secrets.map(({ name, alias }) => [alias, name]));
}

const base = readSecrets("apps/web/helm/values.yaml", (d) => d.nodejs.keyVaults.cath.secrets);
const preview = readSecrets("helm/cath-service/values.preview.template.yaml", (d) => d["cath-web"].nodejs.keyVaults.cath.secrets);

describe("web keyVaults parity between values.yaml and values.preview.template.yaml", () => {
  it("should expose the same set of aliases in both files", () => {
    expect([...preview.keys()].sort()).toEqual([...base.keys()].sort());
  });

  it("should map every alias to the same secret name apart from the documented SSO overrides", () => {
    const differing = [...base.entries()].filter(([alias, name]) => preview.get(alias) !== name).map(([alias]) => alias);

    expect(differing.sort()).toEqual(Object.keys(ALLOWED_NAME_OVERRIDES).sort());
  });

  it.each(Object.entries(ALLOWED_NAME_OVERRIDES))(
    "should point %s at the dev app registration in preview only",
    (alias, { base: baseName, preview: previewName }) => {
      expect(base.get(alias)).toBe(baseName);
      expect(preview.get(alias)).toBe(previewName);
    }
  );
});

describe("aat and Flux must never deploy a -dev secret", () => {
  // values.yaml is the subchart default for the aat pipeline deploy and for the Flux-managed
  // cath-web release. A -dev secret here would point aat at the wrong app registration.
  it("should not reference any -dev secret in values.yaml", () => {
    const devNames = [...base.values()].filter((name) => name.endsWith("-dev"));

    expect(devNames).toEqual([]);
  });

  it("should reference only the SSO overrides as -dev secrets in the preview template", () => {
    const devAliases = [...preview.entries()].filter(([, name]) => name.endsWith("-dev")).map(([alias]) => alias);

    expect(devAliases.sort()).toEqual(Object.keys(ALLOWED_NAME_OVERRIDES).sort());
  });
});

describe("Front Door hostname ownership", () => {
  // Only the Flux cath-web release may serve cath.{env}.platform.hmcts.net. If the pipeline
  // release inherits it too, traefik can route Front Door traffic to a pod whose BASE_URL
  // yields a redirect URI the SSO app registration does not accept.
  it("should clear additionalIngressHosts for the pipeline release", () => {
    const template = parse(readFileSync(path.join(REPO_ROOT, "helm/cath-service/values.template.yaml"), "utf8"));

    expect(template["cath-web"].nodejs.additionalIngressHosts).toEqual([]);
  });
});

describe("pipeline values templates", () => {
  // hmcts/cnp-githubactions-library helm-deploy renders these with envsubst, which only
  // substitutes $VAR and ${VAR}. A ${VAR:-default} is left verbatim, so the pod receives the
  // literal text: ENABLE_TEST_SUPPORT was never "true" and the test-support routes 404ed.
  it.each(["helm/cath-service/values.template.yaml", "helm/cath-service/values.preview.template.yaml"])(
    "should not use shell-style variable defaults in %s",
    (relativePath) => {
      const template = readFileSync(path.join(REPO_ROOT, relativePath), "utf8");

      expect(template.match(/\$\{\w+:[-=?+][^}]*\}/g) ?? []).toEqual([]);
    }
  );
});

describe("test data clean-up switch", () => {
  // The screen deletes data permanently. Turning it on for PROD must be a deliberate, reviewed change
  // that updates this test, never a side effect of another edit to values.yaml.
  it("should ship ENABLE_TEST_DATA_CLEANUP off", () => {
    const values = parse(readFileSync(path.join(REPO_ROOT, "apps/web/helm/values.yaml"), "utf8"));

    expect(values.nodejs.environment.ENABLE_TEST_DATA_CLEANUP).toBe("false");
  });
});

describe("reverse users migration target (#1492)", () => {
  // Writes to OG CaTH are on in non-prod only (plan Decision U8): PROD is enabled by an agreed change at cut-over
  const NON_PROD_HTTP = "{{ if ne .Values.global.environment `prod` }}http{{ end }}";

  it("should write over HTTP in every environment but prod", () => {
    const values = parse(readFileSync(path.join(REPO_ROOT, "apps/web/helm/values.yaml"), "utf8"));

    expect(values.nodejs.environment.MIGRATION_REVERSE_TARGET).toBe(NON_PROD_HTTP);
  });

  it("should use the in-memory fixture in preview, which deploys as aat and would otherwise write to OG CaTH staging", () => {
    const preview = parse(readFileSync(path.join(REPO_ROOT, "helm/cath-service/values.preview.template.yaml"), "utf8"));

    expect(preview["cath-web"].nodejs.environment.MIGRATION_REVERSE_TARGET).toBe("fixture");
  });

  it("should not set the target in the pipeline template, so aat takes the values.yaml condition", () => {
    const template = parse(readFileSync(path.join(REPO_ROOT, "helm/cath-service/values.template.yaml"), "utf8"));

    expect(template["cath-web"]?.nodejs?.environment?.MIGRATION_REVERSE_TARGET).toBeUndefined();
  });

  it("should default local development to the fixture", () => {
    const example = readFileSync(path.join(REPO_ROOT, "apps/web/.env.example"), "utf8");

    expect(example).toMatch(/^MIGRATION_REVERSE_TARGET=fixture$/m);
  });
});

describe("web pod sizing and autoscaling", () => {
  const nodejs = parse(readFileSync(path.join(REPO_ROOT, "apps/web/helm/values.yaml"), "utf8")).nodejs;

  // libs/web-core/src/shutdown/graceful-shutdown.ts waits 10s before closing and then up to 90s for
  // background publication work, so the pod must not be killed before that has finished
  it("should give pods at least 120s to drain on termination", () => {
    expect(nodejs.terminationGracePeriodSeconds).toBeGreaterThanOrEqual(120);
  });

  it("should raise the CPU request above the 25m chart default so the HPA CPU target is meaningful", () => {
    expect(nodejs.cpuRequests).toBe("250m");
    expect(nodejs.cpuLimits).toBe("1000m");
  });

  it("should set a memory limit above the request to leave room for Chromium", () => {
    expect(nodejs.memoryRequests).toBe("512Mi");
    expect(nodejs.memoryLimits).toBe("1Gi");
  });

  it("should scale between 2 and 4 replicas on 70% CPU only", () => {
    expect(nodejs.autoscaling.minReplicas).toBe(2);
    expect(nodejs.autoscaling.maxReplicas).toBe(4);
    expect(nodejs.autoscaling.cpu.averageUtilization).toBe(70);
    expect(nodejs.autoscaling.memory.enabled).toBe(false);
  });

  // The chart renders replicas on the Deployment even with the HPA on, so a value other than the HPA minimum
  // makes each helm upgrade reset the HPA's count or fail on a Helm 4 .spec.replicas conflict
  it("should set replicas to the HPA minimum", () => {
    expect(nodejs.replicas).toBe(nodejs.autoscaling.minReplicas);
  });
});

describe("E2E target releases run a single pod", () => {
  // Preview and the pipeline's cath-service-<env> releases are E2E targets: fixtures held in process memory need
  // every request on the same pod, and the HPA would take .spec.replicas away from Helm. Without the HPA,
  // replicas is the pod count, and the base values set it to the HPA minimum used by the Flux releases
  const E2E_TARGETS = ["helm/cath-service/values.preview.template.yaml", "helm/cath-service/values.template.yaml"].flatMap((template) =>
    ["cath-web", "cath-api"].map((release) => [template, release])
  );

  it.each(E2E_TARGETS)("should disable autoscaling and run one pod in %s for %s", (template, release) => {
    const nodejs = parse(readFileSync(path.join(REPO_ROOT, template), "utf8"))[release].nodejs;

    expect(nodejs.autoscaling.enabled).toBe(false);
    expect(nodejs.replicas).toBe(1);
  });
});

describe("Crime IDAM base URL per environment", () => {
  // Flux's cath-web and the pipeline's cath-service-<env> release share the crime-idam-client-id
  // secret, so both must take the IdP host from this chart default. Hardcoding SIT sent the aat
  // pipeline release to SIT while Flux sent the same client to PRP.
  // Mirrors Sprig: get returns the entry or "", and default replaces "" with the fallback.
  const value: string = parse(readFileSync(path.join(REPO_ROOT, "apps/web/helm/values.yaml"), "utf8")).nodejs.environment.CRIME_IDAM_BASE_URL;
  const template = value.match(/^https:\/\/\{\{ get \(dict ((?:`[^`]*` ?)+)\) \.Values\.global\.environment \| default `([^`]+)` \}\}$/);
  const pairs = [...(template?.[1] ?? "").matchAll(/`([^`]*)`/g)].map(([, token]) => token);
  const hosts = new Map(Array.from({ length: pairs.length / 2 }, (_, i) => [pairs[2 * i], pairs[2 * i + 1]]));
  const resolve = (environment: string) => `https://${hosts.get(environment) || template?.[2]}`;

  it("should be a get/dict lookup on global.environment with a default", () => {
    expect(template).not.toBeNull();
  });

  it.each([
    ["aat", "https://login.prp.cjscp.org.uk"],
    ["prod", "https://login.cjscp.org.uk"],
    ["demo", "https://login.sit.cjscp.org.uk"],
    ["perftest", "https://login.sit.cjscp.org.uk"],
    ["ithc", "https://login.sit.cjscp.org.uk"],
    ["preview", "https://login.sit.cjscp.org.uk"]
  ])("should resolve %s to %s", (environment, expected) => {
    expect(resolve(environment)).toBe(expected);
  });

  it("should not map any environment to an empty host, which default would turn into SIT", () => {
    expect([...hosts.values()].filter((host) => host === "")).toEqual([]);
  });
});
