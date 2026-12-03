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
