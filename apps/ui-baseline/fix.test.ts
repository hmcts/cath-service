import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fixMarker } from "./fix-targets.js";

const execFileAsync = promisify(execFile);
const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), "fix.ts");
const VERIFICATION = "0b1c2d3e-4f50-4617-8829-3a4b5c6d7e8f";
const RUN = "7d3f4c1e-2b6a-4f0e-9c8d-1a2b3c4d5e6f";
const finding = (id: string, pages: string[]) => ({ id, area: "lists", category: "text", change: "changed", detail: id, pages });

async function fix(...args: string[]) {
  return execFileAsync(process.execPath, ["--import", "tsx", FIX, ...args]);
}

describe("fix.ts plan", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "ui-baseline-fix-"));
    const bundle = path.join(dir, "bundle");
    await mkdir(path.join(bundle, "pages/lists/crown-daily/en/default/pip"), { recursive: true });
    await mkdir(path.join(bundle, "pages/lists/crown-daily/cy/default/cath"), { recursive: true });
    await writeFile(path.join(bundle, "pages/lists/crown-daily/en/default/pip/page.html"), "<p>pip</p>");
    await writeFile(path.join(bundle, "pages/lists/crown-daily/cy/default/cath/page.html"), "<p>cath</p>");
    await writeFile(
      path.join(bundle, "findings.json"),
      JSON.stringify({
        runId: RUN,
        verificationId: VERIFICATION,
        targets: [
          {
            id: "CROWN_DAILY_LIST",
            kind: "list-type",
            label: "CROWN_DAILY_LIST",
            locales: ["cy", "en"],
            findings: [finding("f-0000000001", ["crown-daily en"]), finding("f-0000000002", ["crown-daily cy"])]
          }
        ]
      })
    );
    // Matching pairs, so no evidence is rendered and no browser is needed
    await writeFile(
      path.join(bundle, "results.json"),
      JSON.stringify([
        { area: "lists", id: "crown-daily", locale: "en", state: "default", verdict: "match" },
        { area: "lists", id: "crown-daily", locale: "cy", state: "default", verdict: "match" }
      ])
    );
    await writeFile(path.join(dir, "run.json"), JSON.stringify({ verificationId: VERIFICATION, runId: RUN, target: "CROWN_DAILY_LIST" }));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("should write the ticked findings and the captures of the pages they are on", async () => {
    // Act
    await fix("plan", "--dir", dir, "--findings", "f-0000000001");

    // Assert
    const planned = JSON.parse(await readFile(path.join(dir, "plan.json"), "utf-8"));
    const group = JSON.parse(await readFile(path.join(dir, "group/findings.json"), "utf-8"));
    expect(planned).toMatchObject({ target: "CROWN_DAILY_LIST", key: "crown-daily-list", findings: 1, open: null, sharedPr: null });
    expect(group.targets[0].findings.map((f: { id: string }) => f.id)).toEqual(["f-0000000001"]);
    expect(existsSync(path.join(dir, "group/pages/lists/crown-daily/en/default/pip/page.html"))).toBe(true);
    expect(existsSync(path.join(dir, "group/pages/lists/crown-daily/cy"))).toBe(false);
  }, 30_000);

  it("should leave the target out when an open fix covers it, and name an open shared fix", async () => {
    // Arrange
    const open = [
      { number: 12, url: "https://github.com/pr/12", body: fixMarker("another-run", ["CROWN_DAILY_LIST"]) },
      { number: 13, url: "https://github.com/pr/13", body: fixMarker("another-run", ["shared"]) }
    ];
    await writeFile(path.join(dir, "open-prs.json"), JSON.stringify(open));

    // Act
    await fix("plan", "--dir", dir, "--open-prs", path.join(dir, "open-prs.json"));

    // Assert
    const planned = JSON.parse(await readFile(path.join(dir, "plan.json"), "utf-8"));
    expect(planned.open).toEqual({ number: 12, url: "https://github.com/pr/12" });
    expect(planned.sharedPr).toBe(13);
    expect(existsSync(path.join(dir, "group"))).toBe(false);
  }, 30_000);

  it("should fail for a finding the bundle does not have", async () => {
    // Act & Assert
    await expect(fix("plan", "--dir", dir, "--findings", "f-9999999999")).rejects.toThrow(/no finding f-9999999999/);
  }, 30_000);
});
