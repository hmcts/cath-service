import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodejs = parse(readFileSync(path.join(__dirname, "values.yaml"), "utf8")).nodejs;

describe("postgres replicas", () => {
  // This pod runs migrations and the seed on startup and hosts Prisma Studio, so it must never scale out
  it("should run a single replica with no HPA", () => {
    expect(nodejs.replicas).toBe(1);
    expect(nodejs.autoscaling.enabled).toBe(false);
  });
});
