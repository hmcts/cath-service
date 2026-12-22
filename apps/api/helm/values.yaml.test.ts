import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodejs = parse(readFileSync(path.join(__dirname, "values.yaml"), "utf8")).nodejs;

describe("api pod sizing and autoscaling", () => {
  // libs/web-core/src/shutdown/graceful-shutdown.ts waits 10s before closing and then up to 90s for
  // background publication work, so the pod must not be killed before that has finished
  it("should give pods at least 120s to drain on termination", () => {
    expect(nodejs.terminationGracePeriodSeconds).toBeGreaterThanOrEqual(120);
  });

  it("should raise the CPU request above the 25m chart default so the HPA CPU target is meaningful", () => {
    expect(nodejs.cpuRequests).toBe("500m");
    expect(nodejs.cpuLimits).toBe("1500m");
  });

  it("should set a memory limit above the request to leave room for Chromium", () => {
    expect(nodejs.memoryRequests).toBe("768Mi");
    expect(nodejs.memoryLimits).toBe("1536Mi");
  });

  it("should scale between 3 and 6 replicas on 70% CPU only", () => {
    expect(nodejs.autoscaling.minReplicas).toBe(3);
    expect(nodejs.autoscaling.maxReplicas).toBe(6);
    expect(nodejs.autoscaling.cpu.averageUtilization).toBe(70);
    expect(nodejs.autoscaling.memory.enabled).toBe(false);
  });

  // The chart renders replicas on the Deployment even with the HPA on, so a value other than the HPA minimum
  // makes each helm upgrade reset the HPA's count or fail on a Helm 4 .spec.replicas conflict
  it("should let a node drain evict only one api pod at a time", () => {
    expect(nodejs.pdb.maxUnavailable).toBe(1);
  });

  it("should set replicas to the HPA minimum", () => {
    expect(nodejs.replicas).toBe(nodejs.autoscaling.minReplicas);
  });
});

describe("Xhibit S3 bucket per environment", () => {
  // LCSU uploads go to the bucket legacy pip-publication-services used: the live bucket in prod and the
  // shared staging bucket everywhere else. Mirrors Sprig: get returns the entry or "", and default
  // replaces "" with the fallback.
  const value: string = nodejs.environment.AWS_S3_XHIBIT_BUCKET_NAME;
  const template = value.match(/^\{\{ get \(dict ((?:`[^`]*` ?)+)\) \.Values\.global\.environment \| default `([^`]+)` \}\}$/);
  const pairs = [...(template?.[1] ?? "").matchAll(/`([^`]*)`/g)].map(([, token]) => token);
  const buckets = new Map(Array.from({ length: pairs.length / 2 }, (_, i) => [pairs[2 * i], pairs[2 * i + 1]]));
  const resolve = (environment: string) => buckets.get(environment) || template?.[2];

  it("should be a get/dict lookup on global.environment with a default", () => {
    expect(template).not.toBeNull();
  });

  it.each([
    ["prod", "xhibit.justice.gov.uk"],
    ["aat", "staging.xhibit.justice.gov.uk"],
    ["preview", "staging.xhibit.justice.gov.uk"],
    ["demo", "staging.xhibit.justice.gov.uk"],
    ["perftest", "staging.xhibit.justice.gov.uk"],
    ["ithc", "staging.xhibit.justice.gov.uk"]
  ])("should resolve %s to %s", (environment, expected) => {
    expect(resolve(environment)).toBe(expected);
  });

  it("should not map any environment to an empty bucket, which default would turn into staging", () => {
    expect([...buckets.values()].filter((bucket) => bucket === "")).toEqual([]);
  });

  it("should use eu-west-1, the region of both Xhibit buckets", () => {
    expect(nodejs.environment.AWS_S3_XHIBIT_REGION).toBe("eu-west-1");
  });
});
