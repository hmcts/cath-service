import { describe, expect, it } from "vitest";
import { type Bundle, bundlePath, checkBundle, checkMembers } from "./fix-bundle.js";

const VERIFICATION = "0b1c2d3e-4f50-4617-8829-3a4b5c6d7e8f";
const RUN = "7d3f4c1e-2b6a-4f0e-9c8d-1a2b3c4d5e6f";
const bundle = (overrides: Partial<Bundle> = {}): Bundle => ({
  runId: RUN,
  verificationId: VERIFICATION,
  targets: [
    {
      id: "CROWN_DAILY_LIST",
      kind: "list-type",
      label: "CROWN_DAILY_LIST",
      locales: ["en"],
      findings: [{ id: "f-0123456789", area: "lists", category: "text", change: "changed", detail: "x", pages: ["crown-daily en"] }]
    }
  ],
  ...overrides
});

describe("bundlePath", () => {
  it("should name the target's bundle in its run's fix folder", () => {
    // Act & Assert
    expect(bundlePath(VERIFICATION, RUN, "CROWN_DAILY_LIST")).toBe(`verifications/${VERIFICATION}/runs/${RUN}/fix/crown-daily-list.tar.gz`);
    expect(bundlePath(VERIFICATION, RUN, "/")).toBe(`verifications/${VERIFICATION}/runs/${RUN}/fix/home.tar.gz`);
  });
});

describe("checkMembers", () => {
  it("should accept the findings, results and captures", () => {
    // Act & Assert
    expect(() => checkMembers(["findings.json", "./results.json", "pages/", "pages/lists/crown-daily@verified-media/en/default/pip/page.png"])).not.toThrow();
  });

  it("should refuse a member that steps out of the bundle or is not one of its files", () => {
    // Act & Assert
    expect(() => checkMembers(["findings.json", "pages/../../etc/passwd"])).toThrow(/pages\/\.\.\/\.\.\/etc\/passwd/);
    expect(() => checkMembers(["/etc/passwd"])).toThrow(/\/etc\/passwd/);
    expect(() => checkMembers(["run.sh"])).toThrow(/run\.sh/);
  });
});

describe("checkBundle", () => {
  const expected = { verificationId: VERIFICATION, runId: RUN, target: "CROWN_DAILY_LIST" };

  it("should accept the bundle of the run and target asked for", () => {
    // Act & Assert
    expect(() => checkBundle(bundle(), expected)).not.toThrow();
  });

  it("should refuse another run's bundle", () => {
    // Act & Assert
    expect(() => checkBundle(bundle({ runId: "other" }), expected)).toThrow(`the bundle is run other's, not ${RUN}'s`);
  });

  it("should refuse a bundle of another target, or of more than one", () => {
    // Act & Assert
    expect(() => checkBundle(bundle(), { ...expected, target: "/search" })).toThrow("the bundle is not /search's alone");
    expect(() => checkBundle(bundle({ targets: [...bundle().targets, ...bundle().targets] }), expected)).toThrow("alone");
  });

  it("should refuse findings whose ids are not finding ids", () => {
    // Arrange
    const [target] = bundle().targets;
    const odd = bundle({ targets: [{ ...target, findings: [{ ...target.findings[0], id: "$(rm -rf /)" }] }] });

    // Act & Assert
    expect(() => checkBundle(odd, expected)).toThrow("the bundle's findings are not all findings: $(rm -rf /)");
  });
});
