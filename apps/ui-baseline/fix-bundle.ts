import { FINDING_ID } from "./cli-input.js";
import { type FixTarget, slug } from "./fix-targets.js";

// A bundle's members: its two JSON files and the captures under pages/, and nothing that steps out of it
const BUNDLE_MEMBER = /^(?:\.\/)?(?:findings\.json|results\.json|pages(?:\/[A-Za-z0-9@[\]._ ()-]+)*\/?)$/;

// Where the agent hub keeps the bundle of one target of one of its runs
export function bundlePath(verificationId: string, runId: string, target: string): string {
  return `verifications/${verificationId}/runs/${runId}/fix/${slug(target)}.tar.gz`;
}

export function checkMembers(members: string[]): void {
  const bad = members.filter((member) => !BUNDLE_MEMBER.test(member) || member.split("/").some((part) => part === ".."));
  if (bad.length) throw new Error(`the bundle holds files a bundle does not: ${bad.slice(0, 5).join(", ")}`);
}

export function checkBundle(bundle: Bundle, expected: { verificationId: string; runId: string; target: string }): void {
  if (bundle.runId !== expected.runId || bundle.verificationId !== expected.verificationId)
    throw new Error(`the bundle is run ${bundle.runId}'s, not ${expected.runId}'s`);
  if (!Array.isArray(bundle.targets) || bundle.targets.length !== 1 || bundle.targets[0]?.id !== expected.target)
    throw new Error(`the bundle is not ${expected.target}'s alone`);
  const bad = bundle.targets[0].findings.map((finding) => finding.id).filter((id) => typeof id !== "string" || !FINDING_ID.test(id));
  if (!bundle.targets[0].findings.length || bad.length) throw new Error(`the bundle's findings are not all findings: ${bad.join(", ") || "none"}`);
}

export interface Bundle {
  runId: string;
  verificationId: string;
  targets: FixTarget[];
}
